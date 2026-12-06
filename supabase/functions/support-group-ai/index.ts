import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  SUPPORT_AI_DEFAULT_ASSISTANT_NAME,
  SUPPORT_AI_DEFAULT_CONFIDENCE_THRESHOLD,
  SUPPORT_AI_GROUP_COOLDOWN_MS,
  SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP,
  buildDefaultSupportAiConfig,
  clampSupportAiConfigPatch,
  detectFrustrationOrCriticalSignal,
  evaluateSupportConfidenceGate,
  isGroupAllowedByConfig,
  isNonActionableGroupMessage,
  normalizeWaPhoneDigits,
  resolveBridgeWaState,
  resolveSupportSlaRecipients,
  type SupportAiConfigRow,
  type SupportAiMediaItem,
  type SupportAiSolutionLite,
} from './helpers.ts';

const MEDIA_BUCKET = 'whatsapp-media';
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB per solution guide attachment

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret, x-sheets-sync-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function formatSvTime(d = new Date()): string {
  try {
    return new Intl.DateTimeFormat('es-SV', {
      timeZone: 'America/El_Salvador',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

let cachedCronSecret: string | null = null;
let cachedCronSecretAt = 0;

async function isValidSupportAiCronRequest(req: Request, supabase: any): Promise<boolean> {
  const provided = String(req.headers.get('x-cron-secret') || '').trim();
  if (!provided || provided.length < 32) return false;
  if (cachedCronSecret && Date.now() - cachedCronSecretAt < 5 * 60 * 1000 && constantTimeEqual(cachedCronSecret, provided)) {
    return true;
  }
  const { data, error } = await supabase.rpc('verify_support_group_ai_cron_secret', { p_secret: provided });
  if (error) {
    console.error('[support-group-ai] cron secret verify error:', error.message);
    return false;
  }
  if (data === true) {
    cachedCronSecret = provided;
    cachedCronSecretAt = Date.now();
    return true;
  }
  return false;
}

function isServiceRoleRequest(req: Request): boolean {
  const serviceKey = String(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  const syncSecret = String(Deno.env.get('SHEETS_SYNC_SECRET') || '').trim();
  const rawAuth = String(req.headers.get('authorization') || '').trim();
  const bearer = rawAuth.replace(/^Bearer\s+/i, '').trim();
  const apiKeyHeader = String(req.headers.get('apikey') || '').trim();
  const providedSync = String(req.headers.get('x-sheets-sync-secret') || '').trim();

  if (serviceKey && (constantTimeEqual(bearer, serviceKey) || constantTimeEqual(apiKeyHeader, serviceKey))) {
    return true;
  }
  if (syncSecret && providedSync && constantTimeEqual(providedSync, syncSecret)) {
    return true;
  }
  if (serviceKey && providedSync && constantTimeEqual(providedSync, serviceKey)) {
    return true;
  }
  return false;
}

interface CallerContext {
  userId: string;
  companyId: string;
  role: string;
  fullName: string;
  isAdmin: boolean;
}

async function resolveCaller(
  req: Request,
  supabase: any,
  requestedCompanyId?: string,
): Promise<{ caller: CallerContext | null; reason: string }> {
  const rawAuth = String(req.headers.get('authorization') || '').trim();
  const token = rawAuth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return { caller: null, reason: 'missing_token' };
  const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userRes?.user?.id) {
    const r = `getUser:${String(userErr?.message || 'no_user').slice(0, 80)}`;
    console.warn('[support-group-ai] resolveCaller:', r);
    return { caller: null, reason: r };
  }
  const userId = userRes.user.id;
  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('id, company_id, role, full_name, is_active')
    .eq('id', userId)
    .maybeSingle();
  if (profErr || !profile || profile.is_active === false) {
    const r = `profile:${String(profErr?.message || 'missing_or_inactive').slice(0, 80)}`;
    console.warn('[support-group-ai] resolveCaller:', r);
    return { caller: null, reason: r };
  }
  const role = String(profile.role || '');
  const isSuper = role === 'super_admin';
  const companyId =
    isSuper && requestedCompanyId && /^[0-9a-f-]{36}$/i.test(requestedCompanyId)
      ? requestedCompanyId
      : String(profile.company_id || '');
  if (!companyId) return { caller: null, reason: 'missing_company_id' };
  return {
    caller: {
      userId,
      companyId,
      role,
      fullName: String(profile.full_name || 'Soporte Técnico').trim(),
      isAdmin: isSuper || role === 'company_admin',
    },
    reason: 'ok',
  };
}

async function loadCompanyConfig(supabase: any, companyId: string): Promise<SupportAiConfigRow> {
  const { data } = await supabase
    .from('support_ai_configs')
    .select('*')
    .eq('company_id', companyId)
    .maybeSingle();
  if (!data) return buildDefaultSupportAiConfig(companyId);
  return {
    company_id: companyId,
    mode: data.mode === 'copilot' || data.mode === 'auto' ? data.mode : 'off',
    assistant_name: String(data.assistant_name || '').trim().slice(0, 40) || SUPPORT_AI_DEFAULT_ASSISTANT_NAME,
    confidence_threshold: Number(data.confidence_threshold ?? SUPPORT_AI_DEFAULT_CONFIDENCE_THRESHOLD),
    group_scope: data.group_scope === 'selected' ? 'selected' : 'all_client_groups',
    selected_group_jids: Array.isArray(data.selected_group_jids) ? data.selected_group_jids : [],
    human_pause_minutes: Number(data.human_pause_minutes ?? 10),
    auto_reply_delay_seconds: Number(data.auto_reply_delay_seconds ?? 30),
    max_auto_replies_per_hour: Math.min(
      SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP,
      Math.max(1, Number(data.max_auto_replies_per_hour ?? 8)),
    ),
    alarm_sound_enabled: data.alarm_sound_enabled !== false,
    alarm_repeat_minutes: Number(data.alarm_repeat_minutes ?? 2),
    sla_minutes: Number(data.sla_minutes ?? 10),
    sla_notify_user_ids: Array.isArray(data.sla_notify_user_ids) ? data.sla_notify_user_ids : [],
  };
}

async function loadOpenAiKey(supabase: any, companyId: string): Promise<string> {
  try {
    const { data: rows } = await supabase
      .from('marketing_integrations')
      .select('company_id, settings, is_active')
      .eq('provider', 'openai')
      .eq('is_active', true);
    if (Array.isArray(rows) && rows.length > 0) {
      const own = rows.find((r: any) => r.company_id === companyId && r.settings?.apiKey);
      if (own?.settings?.apiKey) return String(own.settings.apiKey).trim();
      const fallback = rows.find((r: any) => r.settings?.apiKey);
      if (fallback?.settings?.apiKey) return String(fallback.settings.apiKey).trim();
    }
  } catch {
    // fall through to env key
  }
  return String(Deno.env.get('OPENAI_API_KEY') || '').trim();
}

async function resolveEvolutionInstance(supabase: any): Promise<string> {
  try {
    const { data } = await supabase
      .from('whatsapp_bridge_state')
      .select('value')
      .eq('key', 'evolution')
      .maybeSingle();
    const inst = String(data?.value?.instance || '').trim();
    if (inst) return inst;
  } catch {
    // fallback
  }
  return 'soporte';
}

async function getWaSessionState(supabase: any): Promise<string> {
  try {
    const [wdRes, healRes] = await Promise.all([
      supabase.from('whatsapp_bridge_state').select('value').eq('key', 'watchdog').maybeSingle(),
      supabase.from('whatsapp_bridge_state').select('value').eq('key', 'heal').maybeSingle(),
    ]);
    return resolveBridgeWaState(wdRes?.data?.value, healRes?.data?.value);
  } catch {
    return 'open';
  }
}

async function refreshSignedMediaItems(
  supabase: any,
  items: any,
  expiresInSec = 60 * 60 * 24,
): Promise<SupportAiMediaItem[]> {
  if (!Array.isArray(items) || items.length === 0) return [];
  const out: SupportAiMediaItem[] = [];
  for (const raw of items.slice(0, 3)) {
    if (!raw || typeof raw !== 'object') continue;
    const storagePath = String(raw.storage_path || '').trim();
    let url = String(raw.url || '').trim();
    if (storagePath) {
      try {
        const { data: signed } = await supabase.storage
          .from(MEDIA_BUCKET)
          .createSignedUrl(storagePath, expiresInSec);
        if (signed?.signedUrl) url = signed.signedUrl;
      } catch {
        // keep existing url fallback
      }
    }
    if (!url && !storagePath) continue;
    const mime = String(raw.mime || 'image/png');
    const mediatype: 'image' | 'document' | 'video' =
      raw.mediatype === 'document' || raw.mediatype === 'video' || raw.mediatype === 'image'
        ? raw.mediatype
        : mime.startsWith('image/')
        ? 'image'
        : mime.startsWith('video/')
        ? 'video'
        : 'document';
    out.push({
      ...(storagePath ? { storage_path: storagePath } : {}),
      url,
      file_name: String(raw.file_name || 'guia').slice(0, 120),
      mime,
      mediatype,
    });
  }
  return out;
}

function decodeBase64Bytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  const bin = atob(cleaned);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function guessExtension(mime: string, fileName: string): string {
  const fromName = fileName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';
  if (fromName && fromName.length <= 5) return fromName;
  if (mime.includes('png')) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('pdf')) return 'pdf';
  if (mime.includes('mp4')) return 'mp4';
  return 'bin';
}

async function enqueueSupportReplyToGroup(params: {
  supabase: any;
  companyId: string;
  ticketId: string;
  groupJid: string;
  replyText: string;
  mediaItems: SupportAiMediaItem[];
  authorUserId: string | null;
  authorLabel: string;
}): Promise<{ ok: boolean; outboxIds: string[]; error?: string }> {
  const { supabase, companyId, ticketId, groupJid, replyText, authorUserId, authorLabel } = params;
  const cleanReply = String(replyText || '').trim();
  const signedMedia = await refreshSignedMediaItems(supabase, params.mediaItems, 60 * 60 * 24);
  if (!cleanReply && signedMedia.length === 0) {
    return { ok: false, outboxIds: [], error: 'Respuesta vacía' };
  }

  const { data: ticket } = await supabase
    .from('tickets')
    .select('id, description, metadata')
    .eq('id', ticketId)
    .eq('company_id', companyId)
    .maybeSingle();

  const meta = (ticket?.metadata || {}) as Record<string, any>;
  const instance = String(meta.evolution_instance || (await resolveEvolutionInstance(supabase)) || 'soporte');
  const nowIso = new Date().toISOString();
  const mediaNote =
    signedMedia.length > 0
      ? ` ${signedMedia.map((m) => (m.mediatype === 'image' ? '🖼️' : '📄') + ' ' + m.file_name).join(' · ')}`
      : '';
  const chatLine = `[${formatSvTime()}] ${authorUserId ? '👨‍💻' : '🤖'} ${authorLabel}: ${cleanReply || 'Guía adjunta'}${mediaNote}`;

  const { data: commentRow } = await supabase
    .from('ticket_comments')
    .insert({
      ticket_id: ticketId,
      company_id: companyId,
      author_id: authorUserId,
      body: chatLine,
      is_internal: false,
    })
    .select('id')
    .maybeSingle();

  const commentId = commentRow?.id || null;
  const outboxIds: string[] = [];

  if (signedMedia.length === 0) {
    const { data: ob, error: obErr } = await supabase
      .from('whatsapp_outbox')
      .insert({
        company_id: companyId,
        ticket_id: ticketId,
        comment_id: commentId,
        instance,
        number: groupJid,
        kind: 'text',
        payload: { text: cleanReply },
        status: 'pending',
        created_by: authorUserId,
      })
      .select('id')
      .single();
    if (obErr) return { ok: false, outboxIds, error: obErr.message };
    if (ob?.id) outboxIds.push(ob.id);
  } else {
    // First attachment carries the step-by-step caption; additional attachments follow cleanly
    for (let i = 0; i < signedMedia.length; i++) {
      const m = signedMedia[i];
      const { data: ob, error: obErr } = await supabase
        .from('whatsapp_outbox')
        .insert({
          company_id: companyId,
          ticket_id: ticketId,
          comment_id: i === 0 ? commentId : null,
          instance,
          number: groupJid,
          kind: 'media',
          payload: {
            url: m.url,
            mimetype: m.mime,
            fileName: m.file_name,
            mediatype: m.mediatype,
            caption: i === 0 ? cleanReply : '',
          },
          status: 'pending',
          created_by: authorUserId,
        })
        .select('id')
        .single();
      if (obErr) {
        if (i === 0) return { ok: false, outboxIds, error: obErr.message };
      } else if (ob?.id) {
        outboxIds.push(ob.id);
      }
    }
  }

  if (ticket) {
    const desc = String(ticket.description || '');
    const nextDesc = desc.includes('💬 Historial de WhatsApp:')
      ? `${desc}\n${chatLine}`
      : `${desc}\n\n💬 Historial de WhatsApp:\n${chatLine}`;
    try {
      await supabase
        .from('tickets')
        .update({
          description: nextDesc,
          updated_at: nowIso,
          metadata: {
            ...meta,
            last_whatsapp_message_at: nowIso,
            last_whatsapp_preview: (cleanReply || signedMedia[0]?.file_name || '').slice(0, 200),
            last_whatsapp_from_me: true,
          },
        })
        .eq('id', ticketId);
    } catch {
      // non-fatal
    }
  }

  return { ok: true, outboxIds };
}

async function classifyMessageWithOpenAi(params: {
  openAiKey: string;
  assistantName: string;
  groupName: string;
  senderName: string;
  messageText: string;
  imageSignedUrl: string | null;
  recentTurns: string[];
  solutions: SupportAiSolutionLite[];
}): Promise<{
  matched_solution_id: string | null;
  confidence: number;
  needs_human: boolean;
  reason: string;
  custom_reply: string;
}> {
  if (!params.openAiKey || params.solutions.length === 0) {
    return {
      matched_solution_id: null,
      confidence: 0,
      needs_human: true,
      reason:
        params.solutions.length === 0
          ? 'Aún no hay soluciones guardadas en la Base de Soluciones'
          : 'Sin clave de IA configurada para analizar el mensaje',
      custom_reply: '',
    };
  }

  const catalog = params.solutions.map((s) => ({
    id: s.id,
    titulo: s.title,
    categoria: s.category,
    cuando_aplica: s.symptom_summary,
    palabras_clave: s.symptom_keywords,
    respuesta_base: s.answer_text,
    tiene_imagenes_o_guia: (s.media_items || []).length > 0,
  }));

  const safeName = String(params.assistantName || SUPPORT_AI_DEFAULT_ASSISTANT_NAME).trim() || SUPPORT_AI_DEFAULT_ASSISTANT_NAME;
  const systemPrompt = [
    `Eres ${safeName}, especialista de soporte técnico en grupos de WhatsApp.`,
    'Tu trabajo es comparar el mensaje del cliente (y su captura de pantalla si existe) SOLO contra el catálogo de soluciones aprobadas de la empresa.',
    'REGLAS DE ORO:',
    '1. NUNCA inventes soluciones técnicas que no estén en el catálogo.',
    '2. Si el problema es nuevo, ambiguo, confuso, requiere revisión de base de datos/servidor, o el cliente está molesto, devuelve matched_solution_id = null, needs_human = true y confidence <= 0.45.',
    '3. Solo asigna confidence >= 0.85 si estás muy seguro de que el problema coincide directamente con UNA solución del catálogo.',
    `4. Si coincide, redacta custom_reply en español claro, humano, cordial y corto basado fielmente en respuesta_base (sin inventar pasos). NUNCA menciones "IA", "bot" ni "asistente virtual"; preséntate naturalmente como ${safeName} si saludas.`,
    '5. Devuelve SIEMPRE JSON exacto con: {"matched_solution_id": string|null, "confidence": number (0 a 1), "needs_human": boolean, "reason": string corto en español claro para el técnico, "custom_reply": string}.',
  ].join('\n');

  const userText = [
    `Grupo: ${params.groupName || 'Grupo de cliente'}`,
    `Cliente: ${params.senderName || 'Cliente'}`,
    params.recentTurns.length > 0 ? `Contexto reciente:\n${params.recentTurns.join('\n')}` : '',
    `Mensaje actual del cliente: "${params.messageText || '(envió una imagen sin texto)'}"`,
    `Catálogo de soluciones de la empresa:\n${JSON.stringify(catalog)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const userContent: any = params.imageSignedUrl
    ? [
        { type: 'text', text: userText },
        { type: 'image_url', image_url: { url: params.imageSignedUrl, detail: 'low' } },
      ]
    : userText;

  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.openAiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.1,
      max_tokens: 450,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    console.warn('[support-group-ai] OpenAI error:', resp.status, errText.slice(0, 200));
    return {
      matched_solution_id: null,
      confidence: 0,
      needs_human: true,
      reason: 'No se pudo analizar automáticamente; requiere revisión técnica',
      custom_reply: '',
    };
  }

  const data = await resp.json();
  const raw = String(data?.choices?.[0]?.message?.content || '{}');
  try {
    const parsed = JSON.parse(raw);
    return {
      matched_solution_id: typeof parsed.matched_solution_id === 'string' && parsed.matched_solution_id ? parsed.matched_solution_id : null,
      confidence: Math.min(1, Math.max(0, Number(parsed.confidence || 0))),
      needs_human: parsed.needs_human === true,
      reason: String(parsed.reason || '').trim().slice(0, 220),
      custom_reply: String(parsed.custom_reply || '').trim(),
    };
  } catch {
    return {
      matched_solution_id: null,
      confidence: 0,
      needs_human: true,
      reason: 'Respuesta de análisis ambigua; escalado a técnico',
      custom_reply: '',
    };
  }
}

async function handleEvaluateInbound(supabase: any, body: any): Promise<Response> {
  const companyId = String(body?.company_id || '').trim();
  const ticketId = String(body?.ticket_id || '').trim();
  const groupJid = String(body?.group_jid || '').trim();
  const groupName = String(body?.group_name || '').trim();
  const senderName = String(body?.sender_name || 'Cliente').trim();
  const messageText = String(body?.message_text || '').trim();
  const mediaPath = String(body?.media_path || '').trim() || null;
  const waMessageId = String(body?.wa_message_id || '').trim() || null;

  if (!companyId || !ticketId || !groupJid) {
    return json({ ok: false, error: 'Missing required inbound fields' }, 400);
  }

  const config = await loadCompanyConfig(supabase, companyId);
  if (!isGroupAllowedByConfig(config, groupJid)) {
    return json({ ok: true, handled: false, reason: 'group_or_mode_disabled' });
  }

  if (isNonActionableGroupMessage(messageText, Boolean(mediaPath))) {
    return json({ ok: true, handled: false, reason: 'non_actionable_greeting' });
  }

  // Idempotency guard per WhatsApp message ID
  let existingEventId: string | null = null;
  if (waMessageId) {
    const { data: existing } = await supabase
      .from('support_ai_events')
      .select('id, trigger_media_path, status')
      .eq('company_id', companyId)
      .eq('trigger_wa_message_id', waMessageId)
      .maybeSingle();
    if (existing) {
      // Allow single re-evaluation ONLY if the image just finished downloading for this same message
      if (existing.trigger_media_path || !mediaPath || ['auto_sent', 'taken'].includes(existing.status)) {
        return json({ ok: true, handled: false, reason: 'already_evaluated', event_id: existing.id });
      }
      existingEventId = existing.id;
    }
  }

  const frustration = detectFrustrationOrCriticalSignal(messageText);

  // Load company's active solutions
  const { data: solRows } = await supabase
    .from('support_ai_solutions')
    .select('id, title, category, symptom_summary, symptom_keywords, answer_text, media_items, auto_approved, is_active')
    .eq('company_id', companyId)
    .eq('is_active', true)
    .order('usage_count', { ascending: false })
    .limit(40);
  const solutions: SupportAiSolutionLite[] = (solRows || []).map((s: any) => ({
    ...s,
    symptom_keywords: Array.isArray(s.symptom_keywords) ? s.symptom_keywords : [],
    media_items: Array.isArray(s.media_items) ? s.media_items : [],
  }));

  // Check recent human staff reply in this ticket (pause AI if tech is actively handling chat)
  let humanRepliedRecently = false;
  if (config.human_pause_minutes > 0) {
    const cutoffIso = new Date(Date.now() - config.human_pause_minutes * 60 * 1000).toISOString();
    const [staffCommentsRes, staffWaRes] = await Promise.all([
      supabase
        .from('ticket_comments')
        .select('id')
        .eq('ticket_id', ticketId)
        .eq('is_internal', false)
        .not('author_id', 'is', null)
        .gte('created_at', cutoffIso)
        .limit(1),
      supabase
        .from('whatsapp_messages')
        .select('id')
        .eq('ticket_id', ticketId)
        .eq('from_me', true)
        .gte('message_ts', cutoffIso)
        .limit(1),
    ]);
    humanRepliedRecently =
      (staffCommentsRes?.data?.length || 0) > 0 || (staffWaRes?.data?.length || 0) > 0;
  }

  // Check recent context (last 4 non-internal comments)
  const { data: recentComments } = await supabase
    .from('ticket_comments')
    .select('body')
    .eq('ticket_id', ticketId)
    .eq('is_internal', false)
    .order('created_at', { ascending: false })
    .limit(4);
  const recentTurns = (recentComments || [])
    .reverse()
    .map((c: any) => String(c.body || '').slice(0, 260))
    .filter(Boolean);

  // Check hourly anti-ban count + per-group cooldown + WhatsApp state
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const cooldownCutoff = new Date(Date.now() - SUPPORT_AI_GROUP_COOLDOWN_MS).toISOString();
  const [waState, hourlyRes, groupRecentRes] = await Promise.all([
    getWaSessionState(supabase),
    supabase
      .from('support_ai_events')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .in('status', ['auto_queued', 'auto_sent'])
      .gte('created_at', oneHourAgo),
    supabase
      .from('support_ai_events')
      .select('id')
      .eq('company_id', companyId)
      .eq('group_jid', groupJid)
      .in('status', ['auto_queued', 'auto_sent'])
      .gte('created_at', cooldownCutoff)
      .limit(1),
  ]);

  let matchedSolution: SupportAiSolutionLite | null = null;
  let confidence = 0;
  let aiSaysNeedsHuman = false;
  let aiReason = '';
  let suggestedReply = '';

  if (!frustration.detected) {
    let imageSignedUrl: string | null = null;
    if (mediaPath) {
      try {
        const { data: signed } = await supabase.storage
          .from(MEDIA_BUCKET)
          .createSignedUrl(mediaPath, 300);
        if (signed?.signedUrl) imageSignedUrl = signed.signedUrl;
      } catch {
        // continue with text only
      }
    }

    const openAiKey = await loadOpenAiKey(supabase, companyId);
    const aiRes = await classifyMessageWithOpenAi({
      openAiKey,
      assistantName: config.assistant_name,
      groupName,
      senderName,
      messageText,
      imageSignedUrl,
      recentTurns,
      solutions,
    });
    matchedSolution = aiRes.matched_solution_id
      ? solutions.find((s) => s.id === aiRes.matched_solution_id) || null
      : null;
    confidence = aiRes.confidence;
    aiSaysNeedsHuman = aiRes.needs_human;
    aiReason = aiRes.reason;
    suggestedReply = aiRes.custom_reply || matchedSolution?.answer_text || '';
  }

  const decision = evaluateSupportConfidenceGate({
    mode: config.mode,
    confidence,
    threshold: config.confidence_threshold,
    matchedSolution,
    aiSaysNeedsHuman,
    aiReason,
    hasFrustrationSignal: frustration.detected,
    frustrationKind: frustration.kind,
    frustrationReason: frustration.reason,
    humanRepliedRecently,
    waConnected: waState === 'open',
    autoSentLastHour: Number(hourlyRes?.count || 0),
    maxAutoPerHour: config.max_auto_replies_per_hour,
    groupInCooldown: (groupRecentRes?.data?.length || 0) > 0,
  });

  if (decision.status === 'ignored') {
    return json({ ok: true, handled: false, reason: decision.reason });
  }

  const nowIso = new Date().toISOString();
  const autoSendAfter =
    decision.status === 'auto_queued'
      ? new Date(Date.now() + Math.max(0, config.auto_reply_delay_seconds) * 1000).toISOString()
      : null;

  const eventRow = {
    company_id: companyId,
    ticket_id: ticketId,
    group_jid: groupJid,
    group_name: groupName,
    trigger_wa_message_id: waMessageId,
    trigger_sender_name: senderName.slice(0, 120),
    trigger_text: messageText.slice(0, 800),
    trigger_media_path: mediaPath,
    status: decision.status,
    confidence: Number(confidence.toFixed(3)),
    reason: decision.reason.slice(0, 260),
    escalation_kind: decision.escalationKind,
    matched_solution_id: matchedSolution?.id || null,
    suggested_reply: suggestedReply ? suggestedReply.slice(0, 2500) : null,
    suggested_media: matchedSolution?.media_items || [],
    auto_send_after: autoSendAfter,
    updated_at: nowIso,
  };

  let savedEvent: any = null;
  if (existingEventId) {
    const { data } = await supabase
      .from('support_ai_events')
      .update(eventRow)
      .eq('id', existingEventId)
      .select('*')
      .single();
    savedEvent = data;
  } else {
    // Supersede older draft_ready events on the same ticket so UI shows only the freshest suggestion
    if (decision.status === 'draft_ready') {
      try {
        await supabase
          .from('support_ai_events')
          .update({ status: 'dismissed', updated_at: nowIso })
          .eq('ticket_id', ticketId)
          .eq('status', 'draft_ready');
      } catch {
        // non-fatal
      }
    }
    const { data, error } = await supabase
      .from('support_ai_events')
      .insert(eventRow)
      .select('*')
      .single();
    if (error) {
      console.warn('[support-group-ai] insert event error:', error.message);
      return json({ ok: false, error: error.message }, 500);
    }
    savedEvent = data;
  }

  // If auto_reply_delay_seconds === 0 and auto_queued, dispatch right away!
  if (decision.status === 'auto_queued' && config.auto_reply_delay_seconds === 0 && savedEvent?.id) {
    const sendRes = await enqueueSupportReplyToGroup({
      supabase,
      companyId,
      ticketId,
      groupJid,
      replyText: suggestedReply,
      mediaItems: matchedSolution?.media_items || [],
      authorUserId: null,
      authorLabel: 'Asistente IA Soporte',
    });
    if (sendRes.ok) {
      await supabase
        .from('support_ai_events')
        .update({ status: 'auto_sent', sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', savedEvent.id);
      if (matchedSolution?.id) {
        try {
          await supabase
            .from('support_ai_solutions')
            .update({ usage_count: (matchedSolution as any).usage_count ? Number((matchedSolution as any).usage_count) + 1 : 1 })
            .eq('id', matchedSolution.id);
        } catch {
          // non-fatal
        }
      }
      return json({ ok: true, handled: true, status: 'auto_sent', event_id: savedEvent.id });
    }
  }

  return json({
    ok: true,
    handled: true,
    status: decision.status,
    escalation_kind: decision.escalationKind,
    confidence,
    event_id: savedEvent?.id || null,
  });
}

async function handleNotifyStaffReplied(supabase: any, body: any): Promise<Response> {
  const ticketId = String(body?.ticket_id || '').trim();
  const staffName = String(body?.staff_name || 'Técnico').trim();
  const staffUserId = body?.staff_user_id && /^[0-9a-f-]{36}$/i.test(String(body.staff_user_id)) ? String(body.staff_user_id) : null;
  if (!ticketId) return json({ ok: true, updated: 0 });
  const nowIso = new Date().toISOString();

  // Cancel any pending delayed auto-reply immediately so AI NEVER talks over a human technician
  await supabase
    .from('support_ai_events')
    .update({
      status: 'dismissed',
      reason: `Cancelado automáticamente: ${staffName} ya respondió en el grupo`,
      updated_at: nowIso,
    })
    .eq('ticket_id', ticketId)
    .eq('status', 'auto_queued');

  // If a technician replied directly in the escalated group, mark active escalation as taken
  await supabase
    .from('support_ai_events')
    .update({
      status: 'taken',
      taken_by: staffUserId,
      taken_by_name: staffName,
      taken_at: nowIso,
      updated_at: nowIso,
    })
    .eq('ticket_id', ticketId)
    .eq('status', 'needs_tech');

  return json({ ok: true });
}

async function handleCronSweep(supabase: any): Promise<Response> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  let autoSent = 0;
  let autoCancelled = 0;
  let slaAlertsSent = 0;

  const waState = await getWaSessionState(supabase);
  const waConnected = waState === 'open';

  // 1. Dispatch due auto_queued replies (re-checking human reply + anti-ban cap)
  const { data: dueAuto } = await supabase
    .from('support_ai_events')
    .select('*')
    .eq('status', 'auto_queued')
    .lte('auto_send_after', nowIso)
    .order('created_at', { ascending: true })
    .limit(6);

  for (const ev of dueAuto || []) {
    // Re-check if any human tech replied since the event was created
    const [staffC, staffW] = await Promise.all([
      supabase
        .from('ticket_comments')
        .select('id')
        .eq('ticket_id', ev.ticket_id)
        .eq('is_internal', false)
        .not('author_id', 'is', null)
        .gt('created_at', ev.created_at)
        .limit(1),
      supabase
        .from('whatsapp_messages')
        .select('id')
        .eq('ticket_id', ev.ticket_id)
        .eq('from_me', true)
        .gt('message_ts', ev.created_at)
        .limit(1),
    ]);
    if ((staffC?.data?.length || 0) > 0 || (staffW?.data?.length || 0) > 0) {
      await supabase
        .from('support_ai_events')
        .update({
          status: 'dismissed',
          reason: 'Técnico respondió durante la ventana de pausa',
          updated_at: nowIso,
        })
        .eq('id', ev.id);
      autoCancelled++;
      continue;
    }

    const cfg = await loadCompanyConfig(supabase, ev.company_id);
    if (cfg.mode !== 'auto' || !waConnected) {
      await supabase
        .from('support_ai_events')
        .update({
          status: 'draft_ready',
          reason: !waConnected
            ? 'WhatsApp desconectado: quedó como sugerencia lista'
            : 'Modo automático desactivado: quedó como sugerencia lista',
          updated_at: nowIso,
        })
        .eq('id', ev.id);
      continue;
    }

    // Re-check hourly cap
    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    const { count: sentCount } = await supabase
      .from('support_ai_events')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', ev.company_id)
      .eq('status', 'auto_sent')
      .gte('sent_at', oneHourAgo);

    if (Number(sentCount || 0) >= Math.min(SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP, cfg.max_auto_replies_per_hour)) {
      await supabase
        .from('support_ai_events')
        .update({
          status: 'draft_ready',
          reason: 'Tope anti-ban horario alcanzado: quedó como sugerencia manual',
          updated_at: nowIso,
        })
        .eq('id', ev.id);
      continue;
    }

    const sendRes = await enqueueSupportReplyToGroup({
      supabase,
      companyId: ev.company_id,
      ticketId: ev.ticket_id,
      groupJid: ev.group_jid,
      replyText: ev.suggested_reply || '',
      mediaItems: Array.isArray(ev.suggested_media) ? ev.suggested_media : [],
      authorUserId: null,
      authorLabel: 'Asistente IA Soporte',
    });

    if (sendRes.ok) {
      await supabase
        .from('support_ai_events')
        .update({ status: 'auto_sent', sent_at: nowIso, updated_at: nowIso })
        .eq('id', ev.id);
      if (ev.matched_solution_id) {
        const { data: sol } = await supabase
          .from('support_ai_solutions')
          .select('usage_count')
          .eq('id', ev.matched_solution_id)
          .maybeSingle();
        if (sol) {
          await supabase
            .from('support_ai_solutions')
            .update({ usage_count: Number(sol.usage_count || 0) + 1 })
            .eq('id', ev.matched_solution_id);
        }
      }
      autoSent++;
    }
  }

  // 2. Dynamic per-company SLA WhatsApp alerts for unacknowledged `needs_tech` escalations
  if (waConnected) {
    const { data: pendingSla } = await supabase
      .from('support_ai_events')
      .select('*')
      .eq('status', 'needs_tech')
      .is('sla_notified_at', null)
      .order('created_at', { ascending: true })
      .limit(12);

    const cfgCache = new Map<string, SupportAiConfigRow>();
    const instance = await resolveEvolutionInstance(supabase);

    for (const ev of pendingSla || []) {
      let cfg = cfgCache.get(ev.company_id);
      if (!cfg) {
        cfg = await loadCompanyConfig(supabase, ev.company_id);
        cfgCache.set(ev.company_id, cfg);
      }
      const ageMin = (now - new Date(ev.created_at).getTime()) / 60000;
      if (ageMin < cfg.sla_minutes) continue;

      const { data: members } = await supabase
        .from('profiles')
        .select('id, role, is_active, phone, full_name')
        .eq('company_id', ev.company_id)
        .eq('is_active', true);

      const recipients = resolveSupportSlaRecipients({
        configuredUserIds: cfg.sla_notify_user_ids,
        companyMembers: members || [],
      });

      const alertText = [
        `🚨 *Soporte IA — Requiere Técnico (${Math.round(ageMin)} min sin tomar)*`,
        `• *Grupo:* ${ev.group_name || ev.group_jid}`,
        `• *Cliente:* ${ev.trigger_sender_name || 'Cliente'}`,
        `• *Motivo:* ${ev.reason || 'Caso nuevo o requiere revisión técnica'}`,
        ev.trigger_text ? `• *Mensaje:* "${String(ev.trigger_text).slice(0, 180)}"` : '',
        `Ingresa a *Soporte → Chat WhatsApp* y pulsa *"Tomar caso"* para atenderlo y silenciar la alarma.`,
      ]
        .filter(Boolean)
        .join('\n');

      for (const r of recipients) {
        const digits = normalizeWaPhoneDigits(r.phone);
        if (!digits) continue;
        try {
          await supabase.from('whatsapp_outbox').insert({
            company_id: ev.company_id,
            ticket_id: null,
            comment_id: null,
            instance,
            number: `${digits}@s.whatsapp.net`,
            kind: 'text',
            payload: { text: alertText },
            status: 'pending',
            created_by: null,
          });
          slaAlertsSent++;
        } catch (err) {
          console.warn('[support-group-ai] SLA alert enqueue failed:', err);
        }
      }

      await supabase
        .from('support_ai_events')
        .update({ sla_notified_at: nowIso, updated_at: nowIso })
        .eq('id', ev.id);
    }
  }

  return json({ ok: true, wa_connected: waConnected, auto_sent: autoSent, auto_cancelled: autoCancelled, sla_alerts_sent: slaAlertsSent });
}

async function handleExtractFromHistory(supabase: any, caller: CallerContext): Promise<Response> {
  const openAiKey = await loadOpenAiKey(supabase, caller.companyId);
  if (!openAiKey) {
    return json({ ok: false, error: 'Configura primero una clave de OpenAI activa en Integraciones.' }, 400);
  }

  const { data: tickets } = await supabase
    .from('tickets')
    .select('id, lead_name, title, description, solution, metadata, updated_at')
    .eq('company_id', caller.companyId)
    .order('updated_at', { ascending: false })
    .limit(120);

  const groupTickets = (tickets || []).filter((t: any) => {
    const m = (t.metadata || {}) as Record<string, any>;
    const isGrp = m.is_group === true || String(m.whatsapp_jid || '').endsWith('@g.us');
    const scope = String(m.wa_scope || 'soporte');
    return isGrp && scope === 'soporte';
  });

  if (groupTickets.length === 0) {
    return json({ ok: true, inserted: 0, message: 'Aún no hay conversaciones de grupos de soporte en el historial.' });
  }

  const ticketIds = groupTickets.slice(0, 40).map((t: any) => t.id);
  const { data: comments } = await supabase
    .from('ticket_comments')
    .select('ticket_id, body, author_id, is_internal, created_at')
    .in('ticket_id', ticketIds)
    .eq('is_internal', false)
    .order('created_at', { ascending: false })
    .limit(400);

  const byTicket = new Map<string, string[]>();
  for (const c of (comments || []).reverse()) {
    const arr = byTicket.get(c.ticket_id) || [];
    if (arr.length < 10) arr.push(String(c.body || '').slice(0, 260));
    byTicket.set(c.ticket_id, arr);
  }

  const snippets: string[] = [];
  for (const t of groupTickets.slice(0, 35)) {
    const lines = byTicket.get(t.id) || [];
    if (lines.length < 2 && !t.solution) continue;
    snippets.push(
      `--- Grupo: ${t.lead_name || t.title} ---\n${lines.join('\n')}${t.solution ? `\nSolución registrada: ${t.solution}` : ''}`,
    );
  }

  if (snippets.length === 0) {
    return json({ ok: true, inserted: 0, message: 'No se encontraron intercambios suficientes para extraer guías todavía.' });
  }

  const { data: existingSols } = await supabase
    .from('support_ai_solutions')
    .select('title')
    .eq('company_id', caller.companyId);
  const existingTitles = new Set(
    (existingSols || []).map((s: any) => String(s.title || '').toLowerCase().trim()),
  );

  const prompt = [
    'Analiza estas conversaciones reales de grupos de soporte por WhatsApp.',
    'Identifica los 5 a 10 problemas MÁS REPETITIVOS que los técnicos ya resolvieron con instrucciones claras.',
    'Ignora casos únicos de un solo cliente, datos privados (correos, contraseñas, NITs, montos) y saludos.',
    'NO dupliques estos títulos ya existentes: ' + JSON.stringify(Array.from(existingTitles)),
    'Devuelve JSON exacto: {"solutions": [{"title": "Título corto y claro (sin jerga técnica)", "category": "Facturación / DTE | Impresoras | Accesos / Claves | Sistema / Errores | General", "symptom_summary": "Cuándo aplica esta respuesta (1 frase)", "symptom_keywords": ["palabra1", "palabra2", "palabra3"], "answer_text": "Pasos claros y amables para responderle al cliente por WhatsApp (en español)"}]}',
    '\nCONVERSACIONES:\n' + snippets.join('\n\n').slice(0, 18000),
  ].join('\n');

  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openAiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.2,
      max_tokens: 1800,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'Eres un experto en crear bases de conocimiento claras y prácticas para soporte SaaS en español.' },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return json({ ok: false, error: `Error al analizar historial con IA (${resp.status}): ${errText.slice(0, 140)}` }, 502);
  }

  const aiData = await resp.json();
  let extracted: any[] = [];
  try {
    const parsed = JSON.parse(String(aiData?.choices?.[0]?.message?.content || '{}'));
    extracted = Array.isArray(parsed.solutions) ? parsed.solutions : [];
  } catch {
    extracted = [];
  }

  const toInsert: any[] = [];
  for (const s of extracted.slice(0, 10)) {
    const title = String(s?.title || '').trim().slice(0, 140);
    const answerText = String(s?.answer_text || '').trim().slice(0, 2500);
    if (!title || !answerText) continue;
    if (existingTitles.has(title.toLowerCase())) continue;
    existingTitles.add(title.toLowerCase());
    toInsert.push({
      company_id: caller.companyId,
      title,
      category: String(s?.category || 'General').trim().slice(0, 60),
      symptom_summary: String(s?.symptom_summary || '').trim().slice(0, 300),
      symptom_keywords: Array.isArray(s?.symptom_keywords)
        ? s.symptom_keywords.map((k: any) => String(k || '').trim()).filter(Boolean).slice(0, 10)
        : [],
      answer_text: answerText,
      media_items: [],
      auto_approved: false, // Always starts as draft until Admin explicitly approves for Auto mode
      is_active: true,
      created_by: caller.userId,
    });
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await supabase.from('support_ai_solutions').insert(toInsert);
    if (insErr) return json({ ok: false, error: insErr.message }, 500);
  }

  return json({
    ok: true,
    inserted: toInsert.length,
    scanned_groups: groupTickets.length,
    message:
      toInsert.length > 0
        ? `Se extrajeron ${toInsert.length} soluciones repetitivas del historial (en borrador para tu revisión).`
        : 'Tu base ya cubre los problemas repetitivos recientes del historial.',
  });
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceKey) {
    return json({ ok: false, error: 'Server misconfigured' }, 500);
  }
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const action = String(body?.action || '').trim();

  // ── 1. Authenticated 1-minute CRON sweep (auto-reply queue + SLA alerts) ──
  if (action === 'cron_sweep') {
    const okCron = isServiceRoleRequest(req) || (await isValidSupportAiCronRequest(req, supabase));
    if (!okCron) return json({ ok: false, error: 'Cron no autorizado' }, 401);
    return await handleCronSweep(supabase);
  }

  // ── 2. Internal webhook triggers (service_role only) ──────────────────────
  if (action === 'evaluate_inbound') {
    if (!isServiceRoleRequest(req)) return json({ ok: false, error: 'No autorizado' }, 401);
    return await handleEvaluateInbound(supabase, body);
  }
  if (action === 'notify_staff_replied') {
    if (!isServiceRoleRequest(req)) return json({ ok: false, error: 'No autorizado' }, 401);
    return await handleNotifyStaffReplied(supabase, body);
  }

  // ── 3. Authenticated CRM User Actions ─────────────────────────────────────
  const { caller, reason: authReason } = await resolveCaller(req, supabase, body?.company_id);
  if (!caller) return json({ ok: false, error: 'Sesión inválida o expirada', reason: authReason }, 401);

  const adminOnlyActions = new Set([
    'save_config',
    'delete_solution',
    'toggle_solution_approved',
    'extract_from_history',
    'test_evaluate',
  ]);
  if (adminOnlyActions.has(action) && !caller.isAdmin) {
    return json({ ok: false, error: 'Solo los administradores de empresa pueden cambiar esta configuración.' }, 403);
  }

  try {
    if (action === 'get_state') {
      const [config, solRes, evRes, grpRes, ticketGrpRes, teamRes] = await Promise.all([
        loadCompanyConfig(supabase, caller.companyId),
        supabase
          .from('support_ai_solutions')
          .select('*')
          .eq('company_id', caller.companyId)
          .eq('is_active', true)
          .order('auto_approved', { ascending: false })
          .order('usage_count', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('support_ai_events')
          .select('*')
          .eq('company_id', caller.companyId)
          .in('status', ['draft_ready', 'auto_queued', 'needs_tech'])
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('whatsapp_groups')
          .select('group_jid, subject')
          .eq('company_id', caller.companyId)
          .order('updated_at', { ascending: false })
          .limit(200),
        supabase
          .from('tickets')
          .select('id, lead_name, metadata')
          .eq('company_id', caller.companyId)
          .order('updated_at', { ascending: false })
          .limit(200),
        supabase
          .from('profiles')
          .select('id, full_name, email, role, phone, is_active')
          .eq('company_id', caller.companyId)
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
      ]);

      // Refresh signed preview URLs for solution guides and active event attachments
      const solutions = await Promise.all(
        (solRes?.data || []).map(async (s: any) => ({
          ...s,
          media_items: await refreshSignedMediaItems(supabase, s.media_items, 60 * 60 * 6),
        })),
      );
      const events = await Promise.all(
        (evRes?.data || []).map(async (e: any) => ({
          ...e,
          suggested_media: await refreshSignedMediaItems(supabase, e.suggested_media, 60 * 60 * 6),
        })),
      );

      // Build deduplicated list of client support WhatsApp groups
      const groupMap = new Map<string, { jid: string; name: string }>();
      for (const t of ticketGrpRes?.data || []) {
        const m = (t.metadata || {}) as Record<string, any>;
        const jid = String(m.whatsapp_jid || '');
        const scope = String(m.wa_scope || 'soporte');
        if (jid.endsWith('@g.us') && scope === 'soporte') {
          groupMap.set(jid, { jid, name: String(m.whatsapp_group_subject || t.lead_name || jid).trim() });
        }
      }
      for (const g of grpRes?.data || []) {
        const jid = String(g.group_jid || '');
        if (jid.endsWith('@g.us') && !groupMap.has(jid)) {
          groupMap.set(jid, { jid, name: String(g.subject || jid).trim() });
        }
      }

      const groups = Array.from(groupMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));

      return json({
        ok: true,
        is_admin: caller.isAdmin,
        config,
        solutions,
        events,
        groups,
        team: (teamRes?.data || []).map((m: any) => ({
          id: m.id,
          full_name: m.full_name || m.email || 'Usuario',
          email: m.email || '',
          role: m.role || 'agent',
          phone: m.phone || '',
        })),
      });
    }

    if (action === 'save_config') {
      const patch = clampSupportAiConfigPatch(body?.config || body || {});
      const current = await loadCompanyConfig(supabase, caller.companyId);
      const merged = {
        ...current,
        ...patch,
        company_id: caller.companyId,
        updated_by: caller.userId,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase
        .from('support_ai_configs')
        .upsert(merged, { onConflict: 'company_id' })
        .select('*')
        .single();
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, config: data });
    }

    if (action === 'upload_solution_media') {
      const b64 = String(body?.base64 || '');
      const fileName = String(body?.file_name || 'guia').trim().slice(0, 120);
      const mime = String(body?.mime || 'image/png').split(';')[0].trim().toLowerCase();
      if (!b64) return json({ ok: false, error: 'Archivo vacío' }, 400);
      if (
        !mime.startsWith('image/') &&
        mime !== 'application/pdf' &&
        !mime.startsWith('video/')
      ) {
        return json({ ok: false, error: 'Solo se permiten imágenes (PNG/JPG/WebP), PDF o video corto.' }, 400);
      }
      const bytes = decodeBase64Bytes(b64);
      if (bytes.length > MAX_UPLOAD_BYTES) {
        return json({ ok: false, error: 'El archivo excede el límite de 8 MB.' }, 400);
      }
      const ext = guessExtension(mime, fileName);
      const storagePath = `support-solutions/${caller.companyId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(storagePath, bytes, { contentType: mime, upsert: true });
      if (upErr) return json({ ok: false, error: upErr.message }, 500);

      const { data: signed } = await supabase.storage
        .from(MEDIA_BUCKET)
        .createSignedUrl(storagePath, 60 * 60 * 24);
      const mediatype: 'image' | 'document' | 'video' = mime.startsWith('image/')
        ? 'image'
        : mime.startsWith('video/')
        ? 'video'
        : 'document';
      return json({
        ok: true,
        media: {
          storage_path: storagePath,
          url: signed?.signedUrl || '',
          file_name: fileName,
          mime,
          mediatype,
        },
      });
    }

    if (action === 'save_solution') {
      const s = body?.solution || body || {};
      const title = String(s.title || '').trim().slice(0, 140);
      const answerText = String(s.answer_text || '').trim().slice(0, 2500);
      if (!title || !answerText) {
        return json({ ok: false, error: 'Escribe el título del problema y la respuesta paso a paso.' }, 400);
      }

      const rawMedia = Array.isArray(s.media_items) ? s.media_items.slice(0, 3) : [];
      const cleanMedia = rawMedia
        .filter((m: any) => m && (m.storage_path || m.url))
        .map((m: any) => ({
          ...(m.storage_path ? { storage_path: String(m.storage_path) } : {}),
          url: String(m.url || ''),
          file_name: String(m.file_name || 'guia').slice(0, 120),
          mime: String(m.mime || 'image/png'),
          mediatype: m.mediatype === 'document' || m.mediatype === 'video' ? m.mediatype : 'image',
        }));

      const keywords = Array.isArray(s.symptom_keywords)
        ? s.symptom_keywords.map((k: any) => String(k || '').trim()).filter(Boolean).slice(0, 12)
        : String(s.symptom_keywords || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
            .slice(0, 12);

      // Non-admin staff can save draft solutions from chat (auto_approved always forced false)
      const autoApproved = caller.isAdmin ? Boolean(s.auto_approved) : false;

      if (s.id && /^[0-9a-f-]{36}$/i.test(String(s.id))) {
        if (!caller.isAdmin) {
          return json({ ok: false, error: 'Solo el admin puede editar soluciones existentes.' }, 403);
        }
        const { data, error } = await supabase
          .from('support_ai_solutions')
          .update({
            title,
            category: String(s.category || 'General').trim().slice(0, 60),
            symptom_summary: String(s.symptom_summary || '').trim().slice(0, 300),
            symptom_keywords: keywords,
            answer_text: answerText,
            media_items: cleanMedia,
            auto_approved: autoApproved,
            updated_at: new Date().toISOString(),
          })
          .eq('id', s.id)
          .eq('company_id', caller.companyId)
          .select('*')
          .single();
        if (error) return json({ ok: false, error: error.message }, 500);
        return json({
          ok: true,
          solution: { ...data, media_items: await refreshSignedMediaItems(supabase, data.media_items, 60 * 60 * 6) },
        });
      }

      const { data, error } = await supabase
        .from('support_ai_solutions')
        .insert({
          company_id: caller.companyId,
          title,
          category: String(s.category || 'General').trim().slice(0, 60),
          symptom_summary: String(s.symptom_summary || '').trim().slice(0, 300),
          symptom_keywords: keywords,
          answer_text: answerText,
          media_items: cleanMedia,
          auto_approved: autoApproved,
          is_active: true,
          source_ticket_id: s.source_ticket_id && /^[0-9a-f-]{36}$/i.test(String(s.source_ticket_id)) ? s.source_ticket_id : null,
          created_by: caller.userId,
        })
        .select('*')
        .single();
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({
        ok: true,
        solution: { ...data, media_items: await refreshSignedMediaItems(supabase, data.media_items, 60 * 60 * 6) },
      });
    }

    if (action === 'toggle_solution_approved') {
      const id = String(body?.solution_id || '').trim();
      const autoApproved = Boolean(body?.auto_approved);
      if (!id) return json({ ok: false, error: 'Falta solution_id' }, 400);
      const { data, error } = await supabase
        .from('support_ai_solutions')
        .update({ auto_approved: autoApproved, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('company_id', caller.companyId)
        .select('*')
        .single();
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, solution: data });
    }

    if (action === 'delete_solution') {
      const id = String(body?.solution_id || '').trim();
      if (!id) return json({ ok: false, error: 'Falta solution_id' }, 400);
      const { error } = await supabase
        .from('support_ai_solutions')
        .update({ is_active: false, auto_approved: false, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('company_id', caller.companyId);
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    if (action === 'extract_from_history') {
      return await handleExtractFromHistory(supabase, caller);
    }

    if (action === 'send_draft') {
      const eventId = String(body?.event_id || '').trim();
      const overrideText = typeof body?.reply_text === 'string' ? body.reply_text.trim() : null;
      if (!eventId) return json({ ok: false, error: 'Falta event_id' }, 400);
      const { data: ev } = await supabase
        .from('support_ai_events')
        .select('*')
        .eq('id', eventId)
        .eq('company_id', caller.companyId)
        .maybeSingle();
      if (!ev) return json({ ok: false, error: 'Sugerencia no encontrada' }, 404);

      const finalReply = overrideText !== null ? overrideText : String(ev.suggested_reply || '').trim();
      const sendRes = await enqueueSupportReplyToGroup({
        supabase,
        companyId: caller.companyId,
        ticketId: ev.ticket_id,
        groupJid: ev.group_jid,
        replyText: finalReply,
        mediaItems: Array.isArray(ev.suggested_media) ? ev.suggested_media : [],
        authorUserId: caller.userId,
        authorLabel: caller.fullName,
      });
      if (!sendRes.ok) return json({ ok: false, error: sendRes.error || 'No se pudo enviar al grupo' }, 500);

      const nowIso = new Date().toISOString();
      await supabase
        .from('support_ai_events')
        .update({
          status: 'taken',
          taken_by: caller.userId,
          taken_by_name: caller.fullName,
          taken_at: nowIso,
          sent_at: nowIso,
          suggested_reply: finalReply,
          updated_at: nowIso,
        })
        .eq('id', ev.id);

      if (ev.matched_solution_id) {
        const { data: sol } = await supabase
          .from('support_ai_solutions')
          .select('usage_count')
          .eq('id', ev.matched_solution_id)
          .maybeSingle();
        if (sol) {
          await supabase
            .from('support_ai_solutions')
            .update({ usage_count: Number(sol.usage_count || 0) + 1 })
            .eq('id', ev.matched_solution_id);
        }
      }

      return json({ ok: true, outbox_ids: sendRes.outboxIds });
    }

    if (action === 'take_case') {
      const eventId = String(body?.event_id || '').trim();
      const ticketId = String(body?.ticket_id || '').trim();
      if (!eventId && !ticketId) return json({ ok: false, error: 'Falta event_id o ticket_id' }, 400);
      const nowIso = new Date().toISOString();
      let q = supabase
        .from('support_ai_events')
        .update({
          status: 'taken',
          taken_by: caller.userId,
          taken_by_name: caller.fullName,
          taken_at: nowIso,
          updated_at: nowIso,
        })
        .eq('company_id', caller.companyId)
        .in('status', ['needs_tech', 'auto_queued']);
      q = eventId ? q.eq('id', eventId) : q.eq('ticket_id', ticketId);
      const { error } = await q;
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, taken_by: caller.fullName, taken_at: nowIso });
    }

    if (action === 'dismiss_event') {
      const eventId = String(body?.event_id || '').trim();
      if (!eventId) return json({ ok: false, error: 'Falta event_id' }, 400);
      const { error } = await supabase
        .from('support_ai_events')
        .update({ status: 'dismissed', updated_at: new Date().toISOString() })
        .eq('id', eventId)
        .eq('company_id', caller.companyId);
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    return json({ ok: false, error: `Acción no soportada: ${action}` }, 400);
  } catch (err: any) {
    console.error('[support-group-ai] unhandled error:', err);
    return json({ ok: false, error: String(err?.message || 'Error interno') }, 500);
  }
});
