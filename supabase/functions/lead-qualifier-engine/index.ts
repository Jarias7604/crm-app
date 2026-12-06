import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  DEFAULT_ASSISTANT_NAME,
  DEFAULT_ASSISTANT_ROLE_TITLE,
  DEFAULT_BUSINESS_HOURS,
  DEFAULT_FIRST_TOUCH_TEMPLATE,
  DEFAULT_FOLLOWUP_DELAYS_HOURS,
  DEFAULT_FOLLOWUP_PROMPT,
  DEFAULT_HANDOFF_AFTER_HOURS_REPLY,
  DEFAULT_HANDOFF_BUSINESS_REPLY,
  DEFAULT_HANDOFF_KEYWORDS,
  DEFAULT_PAIN_PLAYBOOKS,
  DEFAULT_QUALIFIER_SYSTEM_PROMPT,
  DEFAULT_TZ,
  SILENT_FOLLOWUP_MAX_PER_RUN,
  buildAdvisorWhatsAppAlert,
  buildAssistantIdentityInstruction,
  buildConsultativeEscalationReply,
  sanitizeCompanyBrandName,
  calculateOpenAiCostUsd,
  countPreviousSlotOffers,
  detectAsyncMaterialOrFrictionIntent,
  detectExplicitHandoffIntent,
  evaluateFollowupAntiBanGate,
  evaluateSilentFollowupEligibility,
  extractLeadFirstName,
  filterPersonalBusyGoogleEvents,
  generateAvailableDemoSlots,
  getZonedParts,
  isExplicitScheduleRequest,
  isGoogleSheetsLead,
  isWithinBusinessHours,
  matchPainPlaybook,
  normalizeFollowupDelays,
  parseFollowupAiJson,
  parseQualifierAiJson,
  renderFirstTouchMessage,
  resolveEscalationRecipientIds,
  resolveNoWhatsAppRecipientIds,
  resolveWaSessionStateFromBridge,
  selectNextAdvisorFromRules,
  type AdvisorAlertEventType,
  type BusinessHoursConfig,
  type DemoSlot,
  type PainPlaybook,
  type RoutingRuleLike,
} from './helpers.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sheets-sync-secret',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeWaDigits(raw?: string | null): string {
  const d = String(raw || '').replace(/\D+/g, '');
  if (!d) return '';
  if (d.length === 8 && /^[267]/.test(d)) return `503${d}`;
  return d;
}

function formatSvTime(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('es-SV', {
      timeZone: DEFAULT_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

interface AuthContext {
  isInternal: boolean;
  isCronAnon?: boolean;
  userId: string | null;
  companyId: string | null;
  isPlatformAdmin: boolean;
  fullName: string;
}

let cachedQualCronSecret: string | null = null;
let cachedQualCronSecretAt = 0;

async function isValidQualifierCronRequest(req: Request, supabase: any): Promise<boolean> {
  const provided = String(req.headers.get('x-cron-secret') || '').trim();
  if (!provided || provided.length < 32) return false;
  if (
    cachedQualCronSecret &&
    Date.now() - cachedQualCronSecretAt < 5 * 60 * 1000 &&
    cachedQualCronSecret.length === provided.length
  ) {
    let diff = 0;
    for (let i = 0; i < provided.length; i++) {
      diff |= cachedQualCronSecret.charCodeAt(i) ^ provided.charCodeAt(i);
    }
    if (diff === 0) return true;
  }
  const { data, error } = await supabase.rpc('verify_lead_qualifier_cron_secret', { p_secret: provided });
  if (error) {
    console.error('[lead-qualifier-engine] cron secret verify error:', error.message);
    return false;
  }
  if (data === true) {
    cachedQualCronSecret = provided;
    cachedQualCronSecretAt = Date.now();
    return true;
  }
  return false;
}

async function resolveAuth(req: Request, supabase: any): Promise<AuthContext | null> {
  const configuredSecret = (Deno.env.get('SHEETS_SYNC_SECRET') || '').trim();
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  const reqSecret = (req.headers.get('x-sheets-sync-secret') || '').trim();
  const authHeader = req.headers.get('Authorization') || '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (
    (configuredSecret && reqSecret === configuredSecret) ||
    (serviceKey && (reqSecret === serviceKey || bearer === serviceKey))
  ) {
    return {
      isInternal: true,
      userId: null,
      companyId: null,
      isPlatformAdmin: true,
      fullName: 'Sistema CRM',
    };
  }

  // Dedicated x-cron-secret verification (replaces insecure ANON_KEY / unauthenticated bypass)
  if (await isValidQualifierCronRequest(req, supabase)) {
    return {
      isInternal: true,
      isCronAnon: true,
      userId: null,
      companyId: null,
      isPlatformAdmin: false,
      fullName: 'Cron Seguimiento IA',
    };
  }

  if (!bearer) return null;
  const { data: userData, error } = await supabase.auth.getUser(bearer);
  if (error || !userData?.user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, company_id, role, is_active, is_platform_owner, full_name')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (!profile || profile.is_active === false) return null;
  const isPlatformAdmin = profile.role === 'super_admin' || profile.is_platform_owner === true;

  return {
    isInternal: false,
    userId: profile.id,
    companyId: profile.company_id || null,
    isPlatformAdmin,
    fullName: String(profile.full_name || 'Asesor CRM'),
  };
}

function canAccessCompany(auth: AuthContext, targetCompanyId: string | null | undefined): boolean {
  if (!targetCompanyId) return false;
  if (auth.isInternal || auth.isPlatformAdmin) return true;
  return Boolean(auth.companyId && auth.companyId === targetCompanyId);
}

interface NormalizedConfig {
  company_id: string;
  is_enabled: boolean;
  mode: 'draft' | 'auto';
  response_24_7: boolean;
  allowed_sources: string[];
  max_ai_turns: number;
  timezone: string;
  business_hours: BusinessHoursConfig;
  assistant_name: string;
  assistant_role_title: string;
  company_brand_name: string;
  system_prompt: string;
  first_touch_template: string;
  handoff_reply_business_hours: string;
  handoff_reply_after_hours: string;
  handoff_keywords: string[];
  pain_playbooks: PainPlaybook[];
  demo_duration_minutes: number;
  demo_buffer_minutes: number;
  notify_on_urgent_intake: boolean;
  notify_on_handoff: boolean;
  notify_on_demo_booked: boolean;
  notify_advisors_24_7: boolean;
  notify_admins_on_all_handoffs: boolean;
  notify_channels: { whatsapp: boolean; crm_alert: boolean; email: boolean };
  sla_escalation_minutes: number;
  sla_backup_user_id: string | null;
  crm_base_url: string;
  sync_google_calendar_busy: boolean;
  ignore_unaccepted_calendar_invites: boolean;
  ai_monthly_budget_usd: number;
  followup_enabled: boolean;
  followup_only_business_hours: boolean;
  followup_max_attempts: number;
  followup_delays_hours: number[];
  followup_prompt: string;
  followup_escalate_on_exhausted: boolean;
  followup_enforce_budget: boolean;
}

async function loadCompanyConfig(supabase: any, companyId: string): Promise<NormalizedConfig> {
  const [{ data }, { data: compRow }] = await Promise.all([
    supabase
      .from('lead_qualifier_configs')
      .select('*')
      .eq('company_id', companyId)
      .maybeSingle(),
    supabase
      .from('companies')
      .select('name')
      .eq('id', companyId)
      .maybeSingle(),
  ]);

  const maxFollowupAttempts = Math.max(1, Math.min(6, Number(data?.followup_max_attempts) || 3));
  const companyBrandName = sanitizeCompanyBrandName(compRow?.name);

  return {
    company_id: companyId,
    is_enabled: Boolean(data?.is_enabled ?? false),
    mode: data?.mode === 'auto' ? 'auto' : 'draft',
    response_24_7: typeof data?.response_24_7 === 'boolean' ? data.response_24_7 : true,
    allowed_sources:
      Array.isArray(data?.allowed_sources) && data.allowed_sources.length > 0
        ? data.allowed_sources
        : ['facebook_ads', 'google_sheets'],
    max_ai_turns: Math.max(1, Math.min(20, Number(data?.max_ai_turns) || 6)),
    timezone: String(data?.timezone || DEFAULT_TZ),
    business_hours: {
      ...DEFAULT_BUSINESS_HOURS,
      ...(data?.business_hours && typeof data.business_hours === 'object' ? data.business_hours : {}),
    },
    assistant_name: String(data?.assistant_name || '').trim().slice(0, 40) || DEFAULT_ASSISTANT_NAME,
    assistant_role_title:
      String(data?.assistant_role_title || '').trim().slice(0, 80) || DEFAULT_ASSISTANT_ROLE_TITLE,
    company_brand_name: companyBrandName,
    system_prompt: String(data?.system_prompt || '').trim() || DEFAULT_QUALIFIER_SYSTEM_PROMPT,
    first_touch_template: String(data?.first_touch_template || '').trim() || DEFAULT_FIRST_TOUCH_TEMPLATE,
    handoff_reply_business_hours:
      String(data?.handoff_reply_business_hours || '').trim() || DEFAULT_HANDOFF_BUSINESS_REPLY,
    handoff_reply_after_hours:
      String(data?.handoff_reply_after_hours || '').trim() || DEFAULT_HANDOFF_AFTER_HOURS_REPLY,
    handoff_keywords:
      Array.isArray(data?.handoff_keywords) && data.handoff_keywords.length > 0
        ? data.handoff_keywords
        : DEFAULT_HANDOFF_KEYWORDS,
    pain_playbooks:
      Array.isArray(data?.pain_playbooks) && data.pain_playbooks.length > 0
        ? data.pain_playbooks
        : DEFAULT_PAIN_PLAYBOOKS,
    demo_duration_minutes: Math.max(15, Math.min(120, Number(data?.demo_duration_minutes) || 30)),
    demo_buffer_minutes: Math.max(0, Math.min(60, Number(data?.demo_buffer_minutes ?? 15))),
    notify_on_urgent_intake: Boolean(data?.notify_on_urgent_intake ?? false),
    notify_on_handoff: typeof data?.notify_on_handoff === 'boolean' ? data.notify_on_handoff : true,
    notify_on_demo_booked: typeof data?.notify_on_demo_booked === 'boolean' ? data.notify_on_demo_booked : true,
    notify_advisors_24_7: typeof data?.notify_advisors_24_7 === 'boolean' ? data.notify_advisors_24_7 : true,
    notify_admins_on_all_handoffs: Boolean(data?.notify_admins_on_all_handoffs ?? false),
    notify_channels: {
      whatsapp: data?.notify_channels?.whatsapp ?? true,
      crm_alert: data?.notify_channels?.crm_alert ?? true,
      email: Boolean(data?.notify_channels?.email ?? false),
    },
    sla_escalation_minutes: Math.max(1, Math.min(240, Number(data?.sla_escalation_minutes) || 15)),
    sla_backup_user_id: data?.sla_backup_user_id || null,
    crm_base_url: String(data?.crm_base_url || 'https://ariascrm.com').replace(/\/+$/, ''),
    sync_google_calendar_busy:
      typeof data?.sync_google_calendar_busy === 'boolean' ? data.sync_google_calendar_busy : true,
    ignore_unaccepted_calendar_invites:
      typeof data?.ignore_unaccepted_calendar_invites === 'boolean' ? data.ignore_unaccepted_calendar_invites : true,
    ai_monthly_budget_usd: Number(data?.ai_monthly_budget_usd) > 0 ? Number(data.ai_monthly_budget_usd) : 20,
    followup_enabled: Boolean(data?.followup_enabled ?? false),
    followup_only_business_hours:
      typeof data?.followup_only_business_hours === 'boolean' ? data.followup_only_business_hours : true,
    followup_max_attempts: maxFollowupAttempts,
    followup_delays_hours: normalizeFollowupDelays(
      data?.followup_delays_hours || DEFAULT_FOLLOWUP_DELAYS_HOURS,
      maxFollowupAttempts,
    ),
    followup_prompt: String(data?.followup_prompt || '').trim() || DEFAULT_FOLLOWUP_PROMPT,
    followup_escalate_on_exhausted:
      typeof data?.followup_escalate_on_exhausted === 'boolean' ? data.followup_escalate_on_exhausted : true,
    followup_enforce_budget:
      typeof data?.followup_enforce_budget === 'boolean' ? data.followup_enforce_budget : true,
  };
}

function isSourceAllowed(allowedSources: string[], rawSource?: string | null): boolean {
  const allowed = (allowedSources || []).map((s) => s.toLowerCase().trim()).filter(Boolean);
  if (allowed.length === 0 || allowed.includes('all')) return true;
  const norm = String(rawSource || '').toLowerCase().trim();
  if (!norm) return allowed.includes('google_sheets') || allowed.includes('facebook_ads');
  if (allowed.includes(norm)) return true;
  if (norm.includes('sheet') && allowed.includes('google_sheets')) return true;
  if (
    (norm.includes('facebook') ||
      norm.includes('meta') ||
      norm.includes('fb') ||
      norm.includes('instagram') ||
      norm.includes('ig')) &&
    allowed.includes('facebook_ads')
  ) {
    return true;
  }
  return false;
}

function findFieldValue(fields: Record<string, any> | undefined, aliases: string[]): string {
  if (!fields || typeof fields !== 'object') return '';
  const entries = Object.entries(fields);
  const normAliases = aliases.map((a) =>
    a
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim(),
  );
  for (const [k, v] of entries) {
    const nk = k
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();
    if (normAliases.some((a) => nk === a || nk.includes(a))) {
      const s = String(v ?? '').trim();
      if (s && s !== '—' && s !== '-') return s;
    }
  }
  return '';
}

function extractLeadDiagnostic(lead: any, productLabel: string | null) {
  const fields = (lead?.raw_meta_payload?.fields || {}) as Record<string, any>;
  const notesBlock = `${lead?.next_action_notes || ''}\n${lead?.notes || ''}`;
  const noteMatch = (label: string) => {
    const m = notesBlock.match(new RegExp(`${label}\\s*:\\s*([^\\n|]+)`, 'i'));
    return m ? m[1].trim() : '';
  };

  const painText =
    findFieldValue(fields, ['PUNTO DE MEJORA', 'AREA DE MEJORA', 'NECESIDAD']) ||
    noteMatch('Punto de Mejora') ||
    '';
  const urgencyText =
    findFieldValue(fields, ['URGENCIA DE PROJECTO', 'URGENCIA DE PROYECTO', 'URGENCIA', 'PLAZO']) ||
    noteMatch('Urgencia') ||
    '';
  const volumeText =
    findFieldValue(fields, ['FACTURAS ANUAL', 'FACTURAS ANUALES']) ||
    noteMatch('Facturas anuales') ||
    '';
  const roleTitle =
    findFieldValue(fields, ['CARGO', 'PUESTO', 'ROL']) ||
    noteMatch('Cargo') ||
    '';
  const methodText =
    findFieldValue(fields, ['METODO DE GESTION ACTUAL', 'METODO ACTUAL']) || '';
  const projectsText =
    findFieldValue(fields, ['CANTIDAD DE PROYECTOS DISPONIBLES', 'PROYECTOS DISPONIBLES']) || '';
  const adName =
    String(lead?.meta_campaign_name || '') ||
    findFieldValue(fields, ['ANUNCIO DE CONVERSION', 'ANUNCIO', 'CAMPAIGN']) ||
    '';
  const comments =
    findFieldValue(fields, ['COMENTARIOS SOBRE PROSPECTO', 'COMENTARIOS', 'NOTAS']) || '';

  return {
    productLabel,
    painText,
    urgencyText,
    volumeText,
    roleTitle,
    methodText,
    projectsText,
    adName,
    comments,
  };
}

function isUrgentIntake(urgencyText: string, priority?: string | null): boolean {
  if (priority === 'very_high') return true;
  return /\b(lo antes posible|inmediato|urgente|esta semana|hoy|ya)\b/i.test(urgencyText || '');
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

async function loadOpenAiKey(supabase: any, companyId: string): Promise<string> {
  const { data: rows } = await supabase
    .from('marketing_integrations')
    .select('company_id, settings, is_active')
    .eq('provider', 'openai')
    .eq('is_active', true);

  if (Array.isArray(rows) && rows.length > 0) {
    const own = rows.find((r: any) => r.company_id === companyId && r.settings?.apiKey);
    if (own?.settings?.apiKey) return String(own.settings.apiKey).trim();
    const anyRow = rows.find((r: any) => r.settings?.apiKey);
    if (anyRow?.settings?.apiKey) return String(anyRow.settings.apiKey).trim();
  }
  return String(Deno.env.get('OPENAI_API_KEY') || '').trim();
}

async function ensureLeadTicket(
  supabase: any,
  companyId: string,
  lead: any,
  activeFlag: boolean,
  qualifierStatus: string,
): Promise<{ ticketId: string; metadata: Record<string, any> } | null> {
  const digits = normalizeWaDigits(lead?.phone);
  if (!digits) return null;
  const jid = `${digits}@s.whatsapp.net`;

  const { data: existingByLead } = await supabase
    .from('tickets')
    .select('id, metadata, status')
    .eq('company_id', companyId)
    .eq('lead_id', lead.id)
    .eq('metadata->>source', 'whatsapp_evolution')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const existing = existingByLead || (
    await supabase
      .from('tickets')
      .select('id, metadata, status')
      .eq('company_id', companyId)
      .eq('metadata->>whatsapp_jid', jid)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
  ).data;

  if (existing?.id) {
    const nextMeta = {
      ...(existing.metadata || {}),
      wa_scope: 'lead',
      wa_scope_locked: true,
      support_channel: 'ventas',
      ai_qualifier_enrolled: true,
      ai_qualifier_active: activeFlag,
      ai_qualifier_status: qualifierStatus,
    };
    await supabase
      .from('tickets')
      .update({
        lead_id: lead.id,
        lead_name: lead.name,
        status: existing.status === 'closed' ? 'open' : existing.status,
        metadata: nextMeta,
      })
      .eq('id', existing.id);
    return { ticketId: existing.id, metadata: nextMeta };
  }

  const instance = await resolveEvolutionInstance(supabase);
  const initMeta = {
    source: 'whatsapp_evolution',
    whatsapp_jid: jid,
    whatsapp_phone: digits,
    whatsapp_instance: instance,
    wa_scope: 'lead',
    wa_scope_locked: true,
    wa_scope_reason: 'lead_qualifier_enrolled',
    support_channel: 'ventas',
    is_existing_client: false,
    is_technical_ticket: false,
    whatsapp_message_count: 0,
    ai_qualifier_enrolled: true,
    ai_qualifier_active: activeFlag,
    ai_qualifier_status: qualifierStatus,
  };

  const { data: created, error: cErr } = await supabase
    .from('tickets')
    .insert({
      company_id: companyId,
      lead_id: lead.id,
      lead_name: lead.name,
      assigned_to: lead.assigned_to || null,
      title: `[WhatsApp · Lead] ${lead.name}`,
      description: `Calificador Comercial IA · ${lead.company_name || lead.name}\n\n💬 Historial de WhatsApp:`,
      status: 'open',
      priority: lead.priority || 'medium',
      metadata: initMeta,
    })
    .select('id, metadata')
    .single();

  if (cErr) {
    if (String(cErr.code) === '23505') {
      const { data: winner } = await supabase
        .from('tickets')
        .select('id, metadata')
        .eq('company_id', companyId)
        .eq('metadata->>whatsapp_jid', jid)
        .in('status', ['new', 'open', 'pending'])
        .maybeSingle();
      if (winner?.id) return { ticketId: winner.id, metadata: winner.metadata || initMeta };
    }
    throw cErr;
  }

  return { ticketId: created.id, metadata: created.metadata || initMeta };
}

async function enqueueLeadWhatsApp(
  supabase: any,
  input: {
    companyId: string;
    lead: any;
    text: string;
    activeAfter: boolean;
    qualifierStatus: string;
    actorUserId?: string | null;
    existingTicketId?: string | null;
    processedWaMessageId?: string | null;
  },
): Promise<{ ticketId: string | null; outboxId: string | null; metaPatch: Record<string, any> }> {
  const digits = normalizeWaDigits(input.lead?.phone);
  if (!digits || !input.text.trim()) {
    return { ticketId: input.existingTicketId || null, outboxId: null, metaPatch: {} };
  }
  const jid = `${digits}@s.whatsapp.net`;
  const instance = await resolveEvolutionInstance(supabase);

  let ticketId = input.existingTicketId || null;
  let currentMeta: Record<string, any> = {};
  if (ticketId) {
    const { data: tRow } = await supabase
      .from('tickets')
      .select('id, metadata')
      .eq('id', ticketId)
      .maybeSingle();
    currentMeta = (tRow?.metadata || {}) as Record<string, any>;
  } else {
    const ensured = await ensureLeadTicket(
      supabase,
      input.companyId,
      input.lead,
      input.activeAfter,
      input.qualifierStatus,
    );
    ticketId = ensured?.ticketId || null;
    currentMeta = ensured?.metadata || {};
  }

  const nowIso = new Date().toISOString();
  const cleanText = input.text.trim();
  const metaPatch = {
    ai_qualifier_enrolled: true,
    ai_qualifier_active: input.activeAfter,
    ai_qualifier_status: input.qualifierStatus,
    last_message_at: nowIso,
    last_whatsapp_message: cleanText.slice(0, 200),
    last_whatsapp_at: nowIso,
    last_message_from: 'staff',
    last_staff_reply_at: nowIso,
    last_staff_reply_by: 'Calificador IA',
    whatsapp_message_count: Number(currentMeta.whatsapp_message_count || 0) + 1,
    ...(input.processedWaMessageId ? { ai_qualifier_last_msg_id: input.processedWaMessageId } : {}),
  };

  let commentId: string | null = null;
  if (ticketId) {
    await supabase
      .from('tickets')
      .update({
        metadata: { ...currentMeta, ...metaPatch },
        updated_at: nowIso,
      })
      .eq('id', ticketId);

    const { data: comment } = await supabase
      .from('ticket_comments')
      .insert({
        ticket_id: ticketId,
        company_id: input.companyId,
        author_id: input.actorUserId || null,
        body: `[${formatSvTime()}] 👨‍💻 Calificador IA: ${input.text.trim()}`,
        is_internal: false,
      })
      .select('id')
      .maybeSingle();
    commentId = comment?.id || null;
  }

  const { data: outbox, error: obErr } = await supabase
    .from('whatsapp_outbox')
    .insert({
      company_id: input.companyId,
      ticket_id: ticketId,
      comment_id: commentId,
      instance,
      number: jid,
      kind: 'text',
      payload: { text: input.text.trim() },
      status: 'pending',
      created_by: input.actorUserId || null,
    })
    .select('id')
    .single();

  if (obErr) {
    console.warn('[lead-qualifier-engine] enqueueLeadWhatsApp error:', obErr.message);
    return { ticketId, outboxId: null, metaPatch };
  }

  return { ticketId, outboxId: outbox?.id || null, metaPatch };
}

async function enqueueDirectAdvisorWhatsApp(
  supabase: any,
  companyId: string,
  advisorPhone: string | null | undefined,
  text: string,
  createdBy?: string | null,
): Promise<{ sent: boolean; outboxId?: string; reason?: string }> {
  const digits = normalizeWaDigits(advisorPhone);
  if (!digits) return { sent: false, reason: 'Asesor sin teléfono WhatsApp registrado en Perfil' };
  const instance = await resolveEvolutionInstance(supabase);
  const { data: outbox, error } = await supabase
    .from('whatsapp_outbox')
    .insert({
      company_id: companyId,
      ticket_id: null,
      comment_id: null,
      instance,
      number: `${digits}@s.whatsapp.net`,
      kind: 'text',
      payload: { text: text.trim() },
      status: 'pending',
      created_by: createdBy || null,
    })
    .select('id')
    .single();
  if (error) return { sent: false, reason: error.message };
  return { sent: true, outboxId: outbox?.id };
}

async function notifyAdvisors(
  supabase: any,
  cfg: NormalizedConfig,
  input: {
    eventType: AdvisorAlertEventType;
    lead: any;
    diagnostic: ReturnType<typeof extractLeadDiagnostic>;
    recipientIds: string[];
    summary?: string | null;
    demoSlotLabel?: string | null;
    meetLink?: string | null;
    advisorName?: string | null;
    actorUserId?: string | null;
  },
): Promise<{ whatsappCount: number; crmCount: number }> {
  const uniqueIds = [...new Set(input.recipientIds.filter(Boolean))];
  if (uniqueIds.length === 0) return { whatsappCount: 0, crmCount: 0 };

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, phone, is_active')
    .in('id', uniqueIds);

  const withinHours = isWithinBusinessHours(new Date(), cfg.business_hours, cfg.timezone);
  const allowWhatsApp =
    cfg.notify_channels.whatsapp &&
    (cfg.notify_advisors_24_7 ||
      withinHours ||
      input.eventType === 'sla_escalation' ||
      input.eventType === 'followup_exhausted' ||
      input.eventType === 'friction_alert' ||
      input.eventType === 'async_material_request');

  const waText = buildAdvisorWhatsAppAlert({
    eventType: input.eventType,
    lead: {
      id: input.lead.id,
      name: input.lead.name,
      company_name: input.lead.company_name,
      phone: input.lead.phone,
      productLabel: input.diagnostic.productLabel,
    },
    painText: input.diagnostic.painText,
    urgencyText: input.diagnostic.urgencyText,
    roleTitle: input.diagnostic.roleTitle,
    summary: input.summary || null,
    demoSlotLabel: input.demoSlotLabel || null,
    meetLink: input.meetLink || null,
    advisorName: input.advisorName || null,
    crmBaseUrl: cfg.crm_base_url,
  });

  const titleByEvent: Record<AdvisorAlertEventType, string> = {
    urgent_intake: `🔥 Lead caliente: ${input.lead.name}`,
    handoff_human: `🙋 Lead pide asesor humano: ${input.lead.name}`,
    async_material_request: `🎬 Lead pide video/info antes de demo: ${input.lead.name}`,
    friction_alert: `⚠️ Alerta fricción — atender lead: ${input.lead.name}`,
    demo_booked: `📅 Demo agendada (${input.demoSlotLabel || 'Meet'}): ${input.lead.name}`,
    sla_escalation: `⏱️ SLA sin respuesta (${input.advisorName || 'Asesor'}): ${input.lead.name}`,
    followup_exhausted: `🔔 Seguimiento IA completado (${input.lead.name}): requiere llamada`,
    no_whatsapp: `📵 Sin WhatsApp — llamar por teléfono: ${input.lead.name}`,
  };

  let whatsappCount = 0;
  let crmCount = 0;
  const sentWaPhones = new Set<string>();

  for (const prof of profiles || []) {
    if (prof.is_active === false) continue;

    if (cfg.notify_channels.crm_alert) {
      const { error: nErr } = await supabase.from('notifications').insert({
        company_id: cfg.company_id,
        user_id: prof.id,
        lead_id: input.lead.id,
        type: `qualifier_${input.eventType}`,
        title: titleByEvent[input.eventType],
        body: [
          input.diagnostic.painText ? `Dolor: ${input.diagnostic.painText}` : null,
          input.summary || null,
          input.meetLink ? `Meet: ${input.meetLink}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 280),
        read: false,
        push_sent: false,
        scheduled_for: new Date().toISOString(),
      });
      if (!nErr) crmCount++;
    }

    if (allowWhatsApp && prof.phone) {
      const digits = normalizeWaDigits(prof.phone);
      if (digits && !sentWaPhones.has(digits)) {
        sentWaPhones.add(digits);
        const res = await enqueueDirectAdvisorWhatsApp(supabase, cfg.company_id, prof.phone, waText, input.actorUserId);
        if (res.sent) whatsappCount++;
      }
    }
  }

  return { whatsappCount, crmCount };
}

async function pickAdvisorForLead(
  supabase: any,
  companyId: string,
  lead: any,
  advanceRoundRobin = false,
): Promise<{
  advisorId: string | null;
  advisorName: string | null;
  advisorEmail: string | null;
  extraIds: string[];
  ruleId: string | null;
  strategy: 'fixed' | 'round_robin' | null;
  nextIndex: number;
}> {
  const { data: rules } = await supabase
    .from('lead_demo_routing_rules')
    .select('*')
    .eq('company_id', companyId)
    .eq('is_active', true)
    .order('priority', { ascending: true });

  const pick = selectNextAdvisorFromRules((rules || []) as RoutingRuleLike[], lead?.interested_product_id || null);

  if (advanceRoundRobin && pick.rule && pick.rule.strategy === 'round_robin' && pick.advisorId) {
    await supabase
      .from('lead_demo_routing_rules')
      .update({ last_assigned_index: pick.nextIndex })
      .eq('id', pick.rule.id);
  }

  let advisorId = pick.advisorId || lead?.assigned_to || null;
  let extraIds = pick.notifyExtraUserIds || [];

  if (!advisorId) {
    const { data: fallbackAdmin } = await supabase
      .from('profiles')
      .select('id')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .in('role', ['company_admin', 'super_admin'])
      .limit(1)
      .maybeSingle();
    advisorId = fallbackAdmin?.id || null;
  }

  if (!advisorId) {
    return {
      advisorId: null,
      advisorName: null,
      advisorEmail: null,
      extraIds,
      ruleId: pick.rule?.id || null,
      strategy: pick.rule?.strategy || null,
      nextIndex: pick.nextIndex,
    };
  }

  const { data: prof } = await supabase
    .from('profiles')
    .select('id, full_name, email')
    .eq('id', advisorId)
    .maybeSingle();

  return {
    advisorId,
    advisorName: prof?.full_name || prof?.email || 'Asesor Comercial',
    advisorEmail: prof?.email || null,
    extraIds,
    ruleId: pick.rule?.id || null,
    strategy: pick.rule?.strategy || null,
    nextIndex: pick.nextIndex,
  };
}

async function logAiUsage(
  supabase: any,
  entry: {
    companyId: string;
    feature: string;
    model: string;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    audioSeconds?: number;
    leadId?: string | null;
    ticketId?: string | null;
    metadata?: Record<string, any>;
  },
): Promise<void> {
  if (!entry.companyId) return;
  try {
    const estimatedCostUsd = calculateOpenAiCostUsd({
      model: entry.model,
      promptTokens: entry.promptTokens,
      completionTokens: entry.completionTokens,
      audioSeconds: entry.audioSeconds,
    });
    await supabase.from('ai_usage_logs').insert({
      company_id: entry.companyId,
      feature: entry.feature,
      provider: 'openai',
      model: entry.model,
      prompt_tokens: entry.promptTokens || 0,
      completion_tokens: entry.completionTokens || 0,
      total_tokens: entry.totalTokens || (entry.promptTokens || 0) + (entry.completionTokens || 0),
      audio_seconds: entry.audioSeconds || 0,
      estimated_cost_usd: estimatedCostUsd,
      lead_id: entry.leadId || null,
      ticket_id: entry.ticketId || null,
      metadata: entry.metadata || {},
    });
  } catch (e: any) {
    console.warn('[lead-qualifier-engine] logAiUsage warn:', e?.message || e);
  }
}

async function getCompanyMonthlyAiSpendUsd(
  supabase: any,
  companyId: string,
  timezone = DEFAULT_TZ,
): Promise<number> {
  try {
    const parts = getZonedParts(new Date(), timezone || DEFAULT_TZ);
    const monthStart = new Date(Date.UTC(parts.year, parts.month - 1, 1, 6, 0, 0)).toISOString();
    const { data, error } = await supabase
      .from('ai_usage_logs')
      .select('estimated_cost_usd')
      .eq('company_id', companyId)
      .gte('created_at', monthStart)
      .limit(5000);
    if (error || !Array.isArray(data)) return 0;
    return data.reduce((sum: number, row: any) => sum + (Number(row.estimated_cost_usd) || 0), 0);
  } catch {
    return 0;
  }
}

async function loadBusyIntervals(
  supabase: any,
  cfg: NormalizedConfig,
  companyId: string,
  advisorId: string | null,
  advisorEmail?: string | null,
): Promise<Array<{ start: string; end: string }>> {
  const nowIso = new Date().toISOString();
  const maxIso = new Date(Date.now() + 11 * 86_400_000).toISOString();
  const busy: Array<{ start: string; end: string }> = [];

  // Priority rule: only meetings/demos block demo slots; secondary follow-ups (call, whatsapp, email, quote) do not.
  let fuQ = supabase
    .from('follow_ups')
    .select('date')
    .eq('company_id', companyId)
    .eq('completed', false)
    .in('action_type', ['meeting', 'demo'])
    .gte('date', nowIso)
    .lte('date', maxIso);
  if (advisorId) {
    fuQ = fuQ.eq('assigned_to', advisorId);
  }
  const { data: fus } = await fuQ;
  for (const row of fus || []) {
    if (row?.date) {
      const startMs = new Date(row.date).getTime();
      if (Number.isFinite(startMs)) {
        busy.push({ start: new Date(startMs).toISOString(), end: new Date(startMs + 30 * 60_000).toISOString() });
      }
    }
  }

  let bkQ = supabase
    .from('booking_appointments')
    .select('start_time, end_time')
    .eq('company_id', companyId)
    .in('status', ['confirmed', 'scheduled', 'pending'])
    .gte('end_time', nowIso)
    .lte('start_time', maxIso);
  if (advisorId) {
    bkQ = bkQ.eq('user_id', advisorId);
  }
  const { data: bks } = await bkQ;
  for (const row of bks || []) {
    if (row?.start_time && row?.end_time) {
      busy.push({ start: row.start_time, end: row.end_time });
    }
  }

  // Advisor's own primary Google Calendar (never falls back to another team member's calendar)
  if (cfg.sync_google_calendar_busy && advisorId) {
    try {
      const { data: ownCal } = await supabase
        .from('calendar_integrations')
        .select('id, google_email')
        .eq('company_id', companyId)
        .eq('provider', 'google')
        .eq('is_active', true)
        .eq('user_id', advisorId)
        .limit(1)
        .maybeSingle();

      if (ownCal?.id) {
        const supabaseUrl = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL') || '';
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
        if (supabaseUrl) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 3500);
          try {
            const gcalRes = await fetch(`${supabaseUrl}/functions/v1/google-calendar-sync`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(serviceKey ? { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey } : {}),
              },
              body: JSON.stringify({
                action: 'fetch_primary_events',
                integration_id: ownCal.id,
                time_min: nowIso,
                time_max: maxIso,
              }),
              signal: ctrl.signal,
            });
            if (gcalRes.ok) {
              const gcalJson = await gcalRes.json().catch(() => null);
              if (gcalJson?.success && Array.isArray(gcalJson.events)) {
                const personalBusy = filterPersonalBusyGoogleEvents(gcalJson.events, {
                  advisorEmail: gcalJson.google_email || ownCal.google_email || advisorEmail || null,
                  ignoreUnacceptedInvites: cfg.ignore_unaccepted_calendar_invites,
                  ignoreAllDayEvents: true,
                });
                busy.push(...personalBusy);
              }
            }
          } finally {
            clearTimeout(timer);
          }
        }
      }
    } catch (calErr: any) {
      console.warn('[lead-qualifier-engine] loadBusyIntervals Google Calendar warn:', calErr?.message || calErr);
    }
  }

  return busy;
}

async function callQualifierOpenAi(input: {
  apiKey: string;
  cfg: NormalizedConfig;
  lead: any;
  diagnostic: ReturnType<typeof extractLeadDiagnostic>;
  playbook: PainPlaybook | null;
  historyLines: string[];
  incomingMessage: string;
  availableSlots: DemoSlot[];
  offeredSlots: DemoSlot[];
}) {
  const slotsText = (input.offeredSlots.length > 0 ? input.offeredSlots : input.availableSlots)
    .map((s) => `${s.index}) ${s.label}`)
    .join('\n');

  const knownProfileLines = [
    `- Nombre: ${input.lead.name || 'Prospecto'}`,
    `- Empresa: ${input.lead.company_name || 'No indicada'}`,
    input.diagnostic.productLabel ? `- Producto de interés: ${input.diagnostic.productLabel}` : null,
    input.diagnostic.roleTitle ? `- Cargo: ${input.diagnostic.roleTitle}` : null,
    input.diagnostic.painText ? `- Punto de Mejora / Dolor: ${input.diagnostic.painText}` : null,
    input.diagnostic.volumeText ? `- Facturas anuales: ${input.diagnostic.volumeText}` : null,
    input.diagnostic.urgencyText ? `- Urgencia: ${input.diagnostic.urgencyText}` : null,
    input.diagnostic.methodText ? `- Gestión actual: ${input.diagnostic.methodText}` : null,
    input.diagnostic.projectsText ? `- Proyectos disponibles: ${input.diagnostic.projectsText}` : null,
    input.diagnostic.comments ? `- Comentarios del form: ${input.diagnostic.comments}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const playbookContext = input.playbook
    ? [
        `PLAYBOOK ASIGNADO (${input.playbook.label}):`,
        `- Módulos fuertes a destacar: ${input.playbook.strong_modules}`,
        `- Propuesta de valor: ${input.playbook.value_proposition}`,
        `- Pregunta sugerida si falta contexto: ${input.playbook.qualifying_question}`,
      ].join('\n')
    : '';

  const prevSlotsOfferedCount = countPreviousSlotOffers(input.historyLines);
  const userExplicitlyAskedSchedule = isExplicitScheduleRequest(input.incomingMessage);
  const shortNumericOrMinimalReply =
    input.incomingMessage.trim().length <= 18 && !userExplicitlyAskedSchedule;

  const systemContent = [
    input.cfg.system_prompt,
    '',
    buildAssistantIdentityInstruction({
      assistantName: input.cfg.assistant_name,
      roleTitle: input.cfg.assistant_role_title,
      companyBrandName: input.cfg.company_brand_name,
    }),
    '',
    'DATOS QUE EL PROSPECTO YA DIO EN EL FORMULARIO (úsalos, NO repitas preguntas sobre lo que ya está aquí):',
    knownProfileLines,
    '',
    playbookContext,
    '',
    'HORARIOS REALES DISPONIBLES PARA DEMO POR GOOGLE MEET:',
    slotsText || 'Sin horarios automáticos disponibles (ofrece pasar a asesor humano).',
    '',
    'REGLAS ESTRICTAS DE PSICOLOGÍA CONSULTIVA Y CERO INSISTENCIA:',
    '- Responde SIEMPRE en JSON válido con exactamente estas claves:',
    '  {"reply": string, "action": "continue"|"offer_slots"|"book_demo"|"handoff_human"|"close_not_interested", "selected_slot_index": number|null, "detected_pain": string|null, "detected_volume": string|null, "summary_for_advisor": string}',
    `- ESTADO DE HORARIOS YA OFRECIDOS EN ESTE CHAT: ${prevSlotsOfferedCount} vez/veces.`,
    prevSlotsOfferedCount >= 1 && !userExplicitlyAskedSchedule
      ? '- PROHIBICIÓN ABSOLUTA: Ya ofreciste horarios antes en esta conversación. NO vuelvas a pegar opciones "1) ... 2) ... 3) ..." ni uses "offer_slots". Escucha lo que pidió el prospecto; si quiere material/video o duda de agendar, valida con empatía y usa "handoff_human".'
      : '- Usa "offer_slots" e incluye las opciones numeradas 1, 2, 3 SOLO cuando ya entendiste el dolor real del prospecto Y él mostró disposición para ver una demo en vivo (o pidió horarios explícitamente).',
    shortNumericOrMinimalReply && prevSlotsOfferedCount === 0
      ? '- DESCUBRIMIENTO ANTES DE VENDER: El prospecto acaba de responder muy breve (ej. una cantidad). NO lances demo ni horarios todavía. Usa "continue", valida su dato y haz UNA sola pregunta astuta y cercana para descubrir qué dolor o reto operativo quieren resolver primero.'
      : '- Antes de proponer demo, demuestra que escuchaste su dolor real conectándolo en 1 frase con cómo nuestro sistema le quita ese problema.',
    '- NUNCA discutas con "Sin embargo, lo mejor es una demo en vivo". Si pide video/info/brochure primero, dice estar muy ocupado o debe revisarlo con socios: acepta con amabilidad, pregunta qué 2–3 áreas puntuales quiere ver para enfocar el material y usa "handoff_human".',
    '- Usa "book_demo" y coloca selected_slot_index (1, 2 o 3) SOLO cuando el prospecto haya elegido o confirmado uno de los horarios ofrecidos.',
    '- Usa "handoff_human" si pide hablar con una persona, pide llamada inmediata, pide video/material previo, pide contrato o muestra cualquier señal de fricción/molestia.',
    '- Si el mensaje parece un saludo automático de WhatsApp Business (ej. "Gracias por comunicarte con... ¿Cómo podemos ayudarte?"), responde breve en 1–2 líneas reiterando que le escribes por su registro reciente en Arias Defense sobre su punto de mejora y pregunta qué reto puntual les gustaría resolver primero.',
    '- Mensaje breve, cálido, humano, máximo 4 líneas en WhatsApp y máximo 1 pregunta por mensaje.',
  ].join('\n');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.35,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemContent },
        {
          role: 'user',
          content: [
            input.historyLines.length > 0 ? `HISTORIAL RECIENTE:\n${input.historyLines.join('\n')}` : 'HISTORIAL RECIENTE: (primer intercambio)',
            '',
            `ÚLTIMO MENSAJE DEL PROSPECTO:\n${input.incomingMessage}`,
          ].join('\n'),
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const rawContent = data?.choices?.[0]?.message?.content || '';
  const usage = {
    model: String(data?.model || 'gpt-4o-mini'),
    promptTokens: Number(data?.usage?.prompt_tokens) || 0,
    completionTokens: Number(data?.usage?.completion_tokens) || 0,
    totalTokens: Number(data?.usage?.total_tokens) || 0,
  };
  return {
    output: parseQualifierAiJson(rawContent),
    usage,
  };
}

async function callFollowupOpenAi(input: {
  apiKey: string;
  cfg: NormalizedConfig;
  lead: any;
  diagnostic: ReturnType<typeof extractLeadDiagnostic>;
  playbook: PainPlaybook | null;
  historyLines: string[];
  availableSlots: DemoSlot[];
  attemptNumber: number;
  maxAttempts: number;
  lastAiAction: string | null;
  promptOverride?: string | null;
}) {
  const slotsText = input.availableSlots.map((s) => `${s.index}) ${s.label}`).join('\n');
  const knownProfileLines = [
    `- Nombre: ${input.lead.name || 'Prospecto'}`,
    `- Empresa: ${input.lead.company_name || 'No indicada'}`,
    input.diagnostic.productLabel ? `- Producto de interés: ${input.diagnostic.productLabel}` : null,
    input.diagnostic.roleTitle ? `- Cargo: ${input.diagnostic.roleTitle}` : null,
    input.diagnostic.painText ? `- Punto de Mejora / Dolor: ${input.diagnostic.painText}` : null,
    input.diagnostic.volumeText ? `- Facturas anuales: ${input.diagnostic.volumeText}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const playbookContext = input.playbook
    ? `PLAYBOOK (${input.playbook.label}): ${input.playbook.strong_modules} — ${input.playbook.value_proposition}`
    : '';

  const contextSituation =
    input.lastAiAction === 'offer_slots'
      ? 'SITUACIÓN ACTUAL: En nuestro último mensaje ya le propusimos horarios para la Demo y el prospecto dejó en visto sin elegir día ni hora.'
      : 'SITUACIÓN ACTUAL: El prospecto recibió nuestro último mensaje comercial y dejó de responder antes de agendar su Demo.';

  const systemContent = [
    String(input.promptOverride || '').trim() || input.cfg.followup_prompt || DEFAULT_FOLLOWUP_PROMPT,
    '',
    buildAssistantIdentityInstruction({
      assistantName: input.cfg.assistant_name,
      roleTitle: input.cfg.assistant_role_title,
      companyBrandName: input.cfg.company_brand_name,
    }),
    '',
    `INTENTO DE SEGUIMIENTO ACTUAL: #${input.attemptNumber} de ${input.maxAttempts}.`,
    contextSituation,
    '',
    'DATOS CONOCIDOS DEL PROSPECTO (NO vuelvas a preguntar lo que ya sabes):',
    knownProfileLines,
    playbookContext,
    '',
    'HORARIOS FRESCOS DISPONIBLES PARA DEMO POR GOOGLE MEET (usa EXACTAMENTE estos si incluyes horarios):',
    slotsText || 'Sin horarios calculados (pregunta qué día y hora prefiere o si desea hablar con asesor).',
    '',
    'RESPUESTA EN JSON VÁLIDO EXCLUSIVAMENTE:',
    '{"reply": string, "offers_slots": boolean, "summary": string}',
    '- Si el intento es #1 tras ofrecer horarios, puedes preguntar de forma amable cuál horario le sirve mejor (o qué otro día prefiere) O incluir 2–3 horarios frescos.',
    '- Si el intento es #2, incluye los horarios frescos numerados 1, 2, 3 tal cual aparecen arriba (offers_slots: true) o invita a que nos indique su día/hora o si ya está listo para iniciar.',
    '- Si es el último intento, sé breve y sin presión, dejando claro que podemos agendar cuando guste o conectarlo si ya está listo para arrancar.',
    '- Máximo 4 líneas reales de WhatsApp, cálido, natural, sin sonar a bot repetitivo.',
  ].join('\n');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.45,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemContent },
        {
          role: 'user',
          content:
            input.historyLines.length > 0
              ? `HISTORIAL RECIENTE DEL CHAT:\n${input.historyLines.join('\n')}\n\nGenera el mensaje de seguimiento #${input.attemptNumber} ahora.`
              : `No hay historial previo en comentarios. El último paso fue: ${input.lastAiAction || 'primer contacto'}. Genera el seguimiento #${input.attemptNumber}.`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI follow-up error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const rawContent = data?.choices?.[0]?.message?.content || '';
  const usage = {
    model: String(data?.model || 'gpt-4o-mini'),
    promptTokens: Number(data?.usage?.prompt_tokens) || 0,
    completionTokens: Number(data?.usage?.completion_tokens) || 0,
    totalTokens: Number(data?.usage?.total_tokens) || 0,
  };
  return {
    output: parseFollowupAiJson(rawContent),
    usage,
  };
}

async function createDemoFollowUpAndMeet(
  supabase: any,
  cfg: NormalizedConfig,
  input: {
    lead: any;
    slot: DemoSlot;
    advisorId: string | null;
    advisorEmail: string | null;
    diagnostic: ReturnType<typeof extractLeadDiagnostic>;
    summary: string;
  },
): Promise<{ followUpId: string | null; meetLink: string | null }> {
  const notesText = [
    `🤖 Demo 30 min agendada automáticamente por Calificador IA`,
    input.diagnostic.painText ? `Dolor: ${input.diagnostic.painText}` : null,
    input.diagnostic.urgencyText ? `Urgencia: ${input.diagnostic.urgencyText}` : null,
    input.summary ? `Contexto IA: ${input.summary}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const { data: followUp, error: fuErr } = await supabase
    .from('follow_ups')
    .insert({
      lead_id: input.lead.id,
      company_id: cfg.company_id,
      user_id: input.advisorId || input.lead.assigned_to || null,
      assigned_to: input.advisorId || input.lead.assigned_to || null,
      date: input.slot.startIso,
      action_type: 'meeting',
      notes: notesText,
      completed: false,
      state: 'pending',
    })
    .select('id')
    .maybeSingle();

  if (fuErr) {
    console.warn('[lead-qualifier-engine] create follow_up warn:', fuErr.message);
  }

  let meetLink: string | null = null;
  let integrationRow: any = null;

  if (input.advisorId) {
    const { data: ownCal } = await supabase
      .from('calendar_integrations')
      .select('id, user_id, google_email')
      .eq('company_id', cfg.company_id)
      .eq('provider', 'google')
      .eq('is_active', true)
      .eq('user_id', input.advisorId)
      .limit(1)
      .maybeSingle();
    integrationRow = ownCal;
  }
  if (!integrationRow) {
    const { data: anyCal } = await supabase
      .from('calendar_integrations')
      .select('id, user_id, google_email')
      .eq('company_id', cfg.company_id)
      .eq('provider', 'google')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    integrationRow = anyCal;
  }

  if (integrationRow?.id) {
    try {
      const supabaseUrl = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL') || '';
      const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
      const attendees = [input.lead.email, input.advisorEmail]
        .filter((e): e is string => Boolean(e && String(e).includes('@')));

      const gcalRes = await fetch(`${supabaseUrl}/functions/v1/google-calendar-sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(serviceKey ? { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey } : {}),
        },
        body: JSON.stringify({
          action: 'create_event',
          integration_id: integrationRow.id,
          event: {
            title: `Demo ${input.diagnostic.productLabel || 'Arias CRM/ERP'} — ${input.lead.company_name || input.lead.name}`,
            description: notesText,
            start: input.slot.startIso,
            end: input.slot.endIso,
            attendees,
            add_meet_link: true,
            send_invites: true,
            follow_up_id: followUp?.id || undefined,
            timezone: cfg.timezone || DEFAULT_TZ,
          },
        }),
      });
      if (gcalRes.ok) {
        const gcalJson = await gcalRes.json().catch(() => null);
        meetLink = gcalJson?.meet_link || gcalJson?.html_link || null;
      }
    } catch (calErr: any) {
      console.warn('[lead-qualifier-engine] google-calendar-sync warn:', calErr?.message || calErr);
    }
  }

  return { followUpId: followUp?.id || null, meetLink };
}

async function upsertLeadAiMemory(
  supabase: any,
  companyId: string,
  leadId: string,
  patch: { stage?: string; factsPatch?: Record<string, any> },
) {
  const { data: existing } = await supabase
    .from('lead_ai_memory')
    .select('known_facts, conversation_stage')
    .eq('lead_id', leadId)
    .maybeSingle();

  const mergedFacts = {
    ...(existing?.known_facts && typeof existing.known_facts === 'object' ? existing.known_facts : {}),
    ...(patch.factsPatch || {}),
  };

  await supabase.from('lead_ai_memory').upsert(
    {
      lead_id: leadId,
      company_id: companyId,
      known_facts: mergedFacts,
      conversation_stage: patch.stage || existing?.conversation_stage || 'nuevo',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'lead_id' },
  );
}

async function executeHandoff(
  supabase: any,
  cfg: NormalizedConfig,
  input: {
    lead: any;
    ticketId: string | null;
    diagnostic: ReturnType<typeof extractLeadDiagnostic>;
    reason: string;
    summary: string;
    turnCount: number;
    sendWhatsAppReply: boolean;
    waMessageId?: string | null;
    customReply?: string | null;
    eventType?: AdvisorAlertEventType;
  },
) {
  const picked = await pickAdvisorForLead(supabase, cfg.company_id, input.lead, true);
  const firstName = extractLeadFirstName(input.lead.name) || '';
  const withinHours = isWithinBusinessHours(new Date(), cfg.business_hours, cfg.timezone);
  const replyTemplate = withinHours ? cfg.handoff_reply_business_hours : cfg.handoff_reply_after_hours;
  const fallbackReply = replyTemplate
    .replace(/\{nombre\}/gi, firstName)
    .replace(/\{asesor\}/gi, picked.advisorName || 'un asesor comercial')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const replyMsg = (input.customReply && input.customReply.trim()) ? input.customReply.trim() : fallbackReply;

  let metaPatch: Record<string, any> = {
    ai_qualifier_active: false,
    ai_qualifier_status: 'handed_off',
    ai_qualifier_handoff_reason: input.reason,
  };
  let ticketId = input.ticketId;

  if (input.sendWhatsAppReply) {
    const sent = await enqueueLeadWhatsApp(supabase, {
      companyId: cfg.company_id,
      lead: input.lead,
      text: replyMsg,
      activeAfter: false,
      qualifierStatus: 'handed_off',
      existingTicketId: input.ticketId,
      processedWaMessageId: input.waMessageId || null,
    });
    ticketId = sent.ticketId;
    metaPatch = { ...sent.metaPatch, ...metaPatch };
  }

  const now = new Date();
  const deadline = new Date(now.getTime() + cfg.sla_escalation_minutes * 60_000);
  const alertEvent: AdvisorAlertEventType = input.eventType || 'handoff_human';
  const notePrefix =
    alertEvent === 'async_material_request'
      ? '🎬 Pide video/info previa'
      : alertEvent === 'friction_alert'
        ? '⚠️ Alerta fricción'
        : '🙋 Pide asesor';

  if (picked.advisorId) {
    await supabase
      .from('leads')
      .update({
        assigned_to: picked.advisorId,
        assigned_at: now.toISOString(),
        next_action_notes: `${notePrefix} (${picked.advisorName}): ${input.summary || input.reason}`,
      })
      .eq('id', input.lead.id);
  }

  await supabase.from('lead_qualifier_sessions').upsert(
    {
      company_id: cfg.company_id,
      lead_id: input.lead.id,
      ticket_id: ticketId,
      status: 'handed_off',
      mode: cfg.mode,
      turn_count: input.turnCount,
      last_ai_action: 'handoff_human',
      assigned_advisor_id: picked.advisorId,
      handoff_reason: input.reason,
      handoff_summary: input.summary || input.reason,
      handoff_at: now.toISOString(),
      sla_deadline_at: deadline.toISOString(),
      advisor_notified_at: now.toISOString(),
    },
    { onConflict: 'lead_id' },
  );

  if (cfg.notify_on_handoff) {
    // 100% dynamic multi-tenant tiered escalation:
    // Tier 1 (Minute 0) = rule advisor + rule extras.
    // Tier 2 (SLA backup + active company_admins) joins immediately ONLY on friction_alert,
    // when notify_admins_on_all_handoffs=true, or if Tier 1 has zero configured recipients.
    let adminIds: string[] = [];
    const needsAdminsNow =
      alertEvent === 'friction_alert' ||
      cfg.notify_admins_on_all_handoffs ||
      (!picked.advisorId && picked.extraIds.length === 0);
    if (needsAdminsNow) {
      const { data: companyAdmins } = await supabase
        .from('profiles')
        .select('id')
        .eq('company_id', cfg.company_id)
        .eq('is_active', true)
        .eq('role', 'company_admin');
      adminIds = (companyAdmins || []).map((a: any) => String(a.id)).filter(Boolean);
    }
    const targets = resolveEscalationRecipientIds({
      eventType: alertEvent,
      advisorId: picked.advisorId,
      ruleExtraUserIds: picked.extraIds,
      slaBackupUserId: cfg.sla_backup_user_id,
      companyAdminIds: adminIds,
      notifyAdminsOnAllHandoffs: cfg.notify_admins_on_all_handoffs,
    });
    await notifyAdvisors(supabase, cfg, {
      eventType: alertEvent,
      lead: input.lead,
      diagnostic: input.diagnostic,
      recipientIds: targets,
      summary: input.summary || input.reason,
      advisorName: picked.advisorName,
    });
  }

  return { replyMsg, picked, metaPatch, ticketId };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, error: 'Missing Supabase env vars' }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action || '').trim();
    const auth = await resolveAuth(req, supabase);
    if (!auth) return json({ ok: false, error: 'Unauthorized' }, 401);
    if (auth.isCronAnon && action !== 'run_silent_followups' && action !== 'check_sla_escalations') {
      return json({ ok: false, error: 'Unauthorized cron action' }, 401);
    }
    const companyId = String(payload?.company_id || auth.companyId || '').trim();

    // ── Silent Lead Auto-Follow-up Sweep (pg_cron / manual admin) ───────────
    if (action === 'run_silent_followups') {
      if (auth.isCronAnon && payload?.company_id) {
        return json({ ok: false, error: 'Forbidden company filter for cron' }, 403);
      }
      if (companyId && !canAccessCompany(auth, companyId)) {
        return json({ ok: false, error: 'Forbidden' }, 403);
      }

      const dryRun = Boolean(payload?.dry_run && !auth.isCronAnon);
      const now = new Date();
      const nowIso = now.toISOString();

      // Anti-Ban & Session Health Gate: unified budget on +503 7971-8911
      // AI reserved 4/h · 20/24h + Team reactivations 8/h · 20/24h = max 12/h · 40/24h cold.
      // Human replies to existing active clients NEVER starve AI follow-ups.
      const hourCutoffMs = now.getTime() - 60 * 60 * 1000;
      const dayCutoffMs = now.getTime() - 24 * 60 * 60 * 1000;
      const [wdRowRes, healRowRes, reactRateRes, aiOutboxDayRes] = await Promise.all([
        supabase.from('whatsapp_bridge_state').select('value').eq('key', 'evo_watchdog').maybeSingle(),
        supabase.from('whatsapp_bridge_state').select('value').eq('key', 'evo_heal').maybeSingle(),
        supabase.from('whatsapp_bridge_state').select('value').eq('key', 'reactivation_rate').maybeSingle(),
        supabase
          .from('whatsapp_outbox')
          .select('number, created_at, outbox_category')
          .is('created_by', null)
          .neq('status', 'error')
          .gte('created_at', new Date(dayCutoffMs).toISOString())
          .order('created_at', { ascending: false })
          .limit(500),
      ]);
      const waConnState = resolveWaSessionStateFromBridge(wdRowRes?.data?.value, healRowRes?.data?.value);
      const aiHourNums = new Set<string>();
      const aiDayNums = new Set<string>();
      for (const r of (aiOutboxDayRes?.data || []) as Array<{ number?: string; created_at?: string }>) {
        const t = Date.parse(String(r.created_at || ''));
        if (!Number.isFinite(t) || t < dayCutoffMs) continue;
        const norm = String(r.number || '').replace(/\D/g, '');
        if (!norm) continue;
        aiDayNums.add(norm);
        if (t >= hourCutoffMs) aiHourNums.add(norm);
      }
      const reactTsList: number[] = Array.isArray(reactRateRes?.data?.value?.timestamps)
        ? (reactRateRes.data.value.timestamps as string[])
            .map((s) => Date.parse(String(s)))
            .filter((t) => Number.isFinite(t) && t >= dayCutoffMs)
        : [];
      const teamReactHour = reactTsList.filter((t) => t >= hourCutoffMs).length;
      const teamReactDay = reactTsList.length;

      const aiLastHour = aiHourNums.size;
      const aiLast24h = aiDayNums.size;
      const outboxLastHour = aiLastHour + teamReactHour;
      const outboxLast24h = aiLast24h + teamReactDay;
      const initialGate = evaluateFollowupAntiBanGate({
        connectionState: waConnState,
        sentInRun: 0,
        outboxLastHour,
        outboxLast24h,
        aiLastHour,
        aiLast24h,
      });
      if (!dryRun && !initialGate.allowed) {
        return json({
          ok: true,
          dry_run: false,
          skipped_all: true,
          reason: initialGate.reason,
          wa_connection_state: waConnState,
          ai_last_hour: aiLastHour,
          ai_last_24h: aiLast24h,
          team_reactivation_last_hour: teamReactHour,
          team_reactivation_last_24h: teamReactDay,
          outbox_last_hour: outboxLastHour,
          outbox_last_24h: outboxLast24h,
          sent: 0,
          escalated: 0,
          due: 0,
        });
      }

      let sessQ = supabase
        .from('lead_qualifier_sessions')
        .select('*, leads(*)')
        .eq('status', 'active')
        .is('followup_exhausted_at', null)
        .order('updated_at', { ascending: true })
        .limit(40);
      if (companyId) {
        sessQ = sessQ.eq('company_id', companyId);
      }

      const { data: activeSessions, error: sessErr } = await sessQ;
      if (sessErr) {
        return json({ ok: false, error: sessErr.message }, 500);
      }

      const cfgCache = new Map<string, NormalizedConfig>();
      const spendCache = new Map<string, number>();
      const keyCache = new Map<string, string>();
      const reasonCounts: Record<string, number> = {};
      const bumpReason = (r: string) => {
        reasonCounts[r] = (reasonCounts[r] || 0) + 1;
      };

      let sentCount = 0;
      let escalatedCount = 0;
      let skippedCount = 0;
      let dueCount = 0;
      const previewItems: Array<{ lead_id: string; lead_name: string; next_attempt: number; hours_silent: number }> = [];

      for (const sess of activeSessions || []) {
        if (!dryRun) {
          const iterGate = evaluateFollowupAntiBanGate({
            connectionState: waConnState,
            sentInRun: sentCount,
            outboxLastHour: outboxLastHour + sentCount,
            outboxLast24h: outboxLast24h + sentCount,
            aiLastHour: aiLastHour + sentCount,
            aiLast24h: aiLast24h + sentCount,
          });
          if (!iterGate.allowed) {
            bumpReason(iterGate.reason);
            break;
          }
        } else if (sentCount >= SILENT_FOLLOWUP_MAX_PER_RUN) {
          break;
        }
        const lead = sess?.leads;
        if (!lead?.id) {
          skippedCount++;
          bumpReason('missing_lead');
          continue;
        }

        const cId = String(sess.company_id);
        let cCfg = cfgCache.get(cId);
        if (!cCfg) {
          cCfg = await loadCompanyConfig(supabase, cId);
          cfgCache.set(cId, cCfg);
        }

        let monthSpend = spendCache.get(cId);
        if (monthSpend === undefined) {
          monthSpend = await getCompanyMonthlyAiSpendUsd(supabase, cId, cCfg.timezone);
          spendCache.set(cId, monthSpend);
        }

        let ticketMeta: Record<string, any> | null = null;
        if (sess.ticket_id) {
          const { data: tRow } = await supabase
            .from('tickets')
            .select('id, metadata')
            .eq('id', sess.ticket_id)
            .maybeSingle();
          ticketMeta = (tRow?.metadata || null) as Record<string, any> | null;
        }

        const decision = evaluateSilentFollowupEligibility({
          now,
          session: sess,
          config: cCfg,
          leadStatus: lead.status,
          ticketMeta,
          monthSpentUsd: monthSpend,
        });

        if (!decision.eligible) {
          if (decision.reason === 'human_staff_replied') {
            await supabase
              .from('lead_qualifier_sessions')
              .update({
                status: 'human_takeover',
                handoff_reason: `Asesor (${ticketMeta?.last_staff_reply_by || 'CRM'}) tomó el chat`,
                handoff_at: nowIso,
                updated_at: nowIso,
              })
              .eq('id', sess.id);
          } else if (
            !dryRun &&
            ['terminal_lead_status', 'ticket_qualifier_inactive', 'whatsapp_delivery_error', 'max_attempts_reached'].includes(
              decision.reason,
            )
          ) {
            // Prevent permanently-ineligible rows from starving the top-40 queue
            await supabase
              .from('lead_qualifier_sessions')
              .update({
                followup_exhausted_at: nowIso,
                updated_at: nowIso,
              })
              .eq('id', sess.id);
          } else if (!dryRun) {
            // Bump updated_at so waiting sessions rotate cleanly past the .limit(40) window
            await supabase
              .from('lead_qualifier_sessions')
              .update({ updated_at: nowIso })
              .eq('id', sess.id);
          }
          skippedCount++;
          bumpReason(decision.reason);
          continue;
        }

        dueCount++;
        if (dryRun) {
          previewItems.push({
            lead_id: lead.id,
            lead_name: String(lead.name || 'Prospecto'),
            next_attempt: decision.nextAttempt,
            hours_silent: decision.hoursSilent,
          });
          continue;
        }

        if (decision.action === 'escalate_exhausted') {
          let productLabel: string | null = null;
          if (lead.interested_product_id) {
            const { data: pr } = await supabase
              .from('lead_products')
              .select('name')
              .eq('id', lead.interested_product_id)
              .maybeSingle();
            productLabel = pr?.name || null;
          }
          const diagnostic = extractLeadDiagnostic(lead, productLabel);
          const picked = await pickAdvisorForLead(supabase, cId, lead, false);
          const targets = [picked.advisorId, ...picked.extraIds].filter(Boolean) as string[];

          if (targets.length > 0) {
            await notifyAdvisors(supabase, cCfg, {
              eventType: 'followup_exhausted',
              lead,
              diagnostic,
              recipientIds: targets,
              summary: `La IA envió ${cCfg.followup_max_attempts} seguimientos sin respuesta. Última acción: ${sess.last_ai_action || 'contacto'}. Conviene llamada telefónica.`,
              advisorName: picked.advisorName,
            });
          }

          await supabase
            .from('lead_qualifier_sessions')
            .update({
              followup_exhausted_at: nowIso,
              last_ai_action: 'followup_exhausted',
            })
            .eq('id', sess.id);

          escalatedCount++;
          bumpReason('escalated_exhausted');
          continue;
        }

        // Atomic claim so concurrent cron runs never double-send the same follow-up attempt
        const prevCount = Math.max(0, Number(sess.followup_count) || 0);
        const { data: claimedRow } = await supabase
          .from('lead_qualifier_sessions')
          .update({
            followup_count: prevCount + 1,
            last_followup_at: nowIso,
          })
          .eq('id', sess.id)
          .eq('status', 'active')
          .eq('followup_count', prevCount)
          .select('id')
          .maybeSingle();

        if (!claimedRow?.id) {
          skippedCount++;
          bumpReason('claimed_by_other_worker');
          continue;
        }

        let apiKey = keyCache.get(cId);
        if (apiKey === undefined) {
          apiKey = await loadOpenAiKey(supabase, cId);
          keyCache.set(cId, apiKey);
        }

        if (!apiKey) {
          await supabase
            .from('lead_qualifier_sessions')
            .update({ followup_count: prevCount, last_followup_at: sess.last_followup_at || null })
            .eq('id', sess.id);
          skippedCount++;
          bumpReason('missing_openai_key');
          continue;
        }

        try {
          let productLabel: string | null = null;
          if (lead.interested_product_id) {
            const { data: pr } = await supabase
              .from('lead_products')
              .select('name')
              .eq('id', lead.interested_product_id)
              .maybeSingle();
            productLabel = pr?.name || null;
          }
          const diagnostic = extractLeadDiagnostic(lead, productLabel);
          const playbook = matchPainPlaybook(cCfg.pain_playbooks, {
            painText: diagnostic.painText,
            productLabel,
            adName: diagnostic.adName,
          });

          let historyLines: string[] = [];
          if (sess.ticket_id) {
            const { data: cmts } = await supabase
              .from('ticket_comments')
              .select('body, is_internal')
              .eq('ticket_id', sess.ticket_id)
              .eq('is_internal', false)
              .order('created_at', { ascending: false })
              .limit(12);
            historyLines = (cmts || [])
              .reverse()
              .map((c: any) => String(c.body || '').trim())
              .filter(Boolean);
          }

          const pickedForSlots = await pickAdvisorForLead(supabase, cId, lead, false);
          const busy = await loadBusyIntervals(
            supabase,
            cCfg,
            cId,
            pickedForSlots.advisorId,
            pickedForSlots.advisorEmail,
          );
          const freshSlots = generateAvailableDemoSlots({
            now,
            businessHours: cCfg.business_hours,
            timezone: cCfg.timezone,
            durationMinutes: cCfg.demo_duration_minutes,
            bufferMinutes: cCfg.demo_buffer_minutes,
            busyIntervals: busy,
            count: 3,
          });

          const { output: aiOut, usage: aiUsage } = await callFollowupOpenAi({
            apiKey,
            cfg: cCfg,
            lead,
            diagnostic,
            playbook,
            historyLines,
            availableSlots: freshSlots,
            attemptNumber: decision.nextAttempt,
            maxAttempts: cCfg.followup_max_attempts,
            lastAiAction: sess.last_ai_action || null,
          });

          const replyText =
            aiOut.reply ||
            `Hola${extractLeadFirstName(lead.name) ? `, ${extractLeadFirstName(lead.name)}` : ''}, ¿pudiste revisar nuestra propuesta para la demo? Si prefieres otro día u hora, indícanos cuál te queda mejor o si ya estás listo para iniciar.`;

          const sent = await enqueueLeadWhatsApp(supabase, {
            companyId: cId,
            lead,
            text: replyText,
            activeAfter: true,
            qualifierStatus: 'active',
            existingTicketId: sess.ticket_id || null,
          });

          if (!sent.outboxId) {
            throw new Error('No se pudo encolar WhatsApp de seguimiento');
          }

          const stepCost = calculateOpenAiCostUsd({
            model: aiUsage.model,
            promptTokens: aiUsage.promptTokens,
            completionTokens: aiUsage.completionTokens,
          });
          spendCache.set(cId, (spendCache.get(cId) || 0) + stepCost);

          await logAiUsage(supabase, {
            companyId: cId,
            feature: 'lead_qualifier_followup',
            model: aiUsage.model,
            promptTokens: aiUsage.promptTokens,
            completionTokens: aiUsage.completionTokens,
            totalTokens: aiUsage.totalTokens,
            leadId: lead.id,
            ticketId: sent.ticketId,
            metadata: {
              attempt: decision.nextAttempt,
              max_attempts: cCfg.followup_max_attempts,
              prior_action: sess.last_ai_action || null,
              offers_slots: aiOut.offers_slots,
            },
          });

          await supabase
            .from('lead_qualifier_sessions')
            .update({
              ticket_id: sent.ticketId,
              last_ai_sent_at: nowIso,
              last_ai_action: aiOut.offers_slots ? 'offer_slots' : 'silent_followup',
              offered_slots: aiOut.offers_slots && freshSlots.length > 0 ? freshSlots : sess.offered_slots || [],
            })
            .eq('id', sess.id);

          sentCount++;
          bumpReason('sent_followup');
        } catch (err: any) {
          console.warn('[lead-qualifier-engine] silent followup error:', err?.message || err);
          await supabase
            .from('lead_qualifier_sessions')
            .update({
              followup_count: prevCount,
              last_followup_at: sess.last_followup_at || null,
            })
            .eq('id', sess.id);
          skippedCount++;
          bumpReason('send_error');
        }
      }

      return json({
        ok: true,
        dry_run: dryRun,
        checked: (activeSessions || []).length,
        due: dueCount,
        sent: sentCount,
        escalated: escalatedCount,
        skipped: skippedCount,
        reasons: reasonCounts,
        ...(dryRun ? { preview: previewItems } : {}),
      });
    }

    // ── SLA Escalation Sweep (cron/manual per company or global internal) ─────
    if (action === 'check_sla_escalations') {
      if (companyId && !canAccessCompany(auth, companyId)) {
        return json({ ok: false, error: 'Forbidden' }, 403);
      }
      const nowIso = new Date().toISOString();
      let q = supabase
        .from('lead_qualifier_sessions')
        .select('*, leads(*)')
        .in('status', ['handed_off', 'max_turns'])
        .is('sla_escalated_at', null)
        .lte('sla_deadline_at', nowIso)
        .limit(30);
      if (companyId) q = q.eq('company_id', companyId);

      const { data: overdue } = await q;
      let escalated = 0;

      for (const sess of overdue || []) {
        if (!sess.leads?.id) continue;
        const cfg = await loadCompanyConfig(supabase, sess.company_id);
        const { data: slaAdmins } = await supabase
          .from('profiles')
          .select('id')
          .eq('company_id', sess.company_id)
          .eq('is_active', true)
          .in('role', ['company_admin', 'super_admin']);
        const slaAdminIds = (slaAdmins || []).map((a: any) => String(a.id)).filter(Boolean);
        const slaTargets = resolveEscalationRecipientIds({
          eventType: 'sla_escalation',
          advisorId: sess.assigned_advisor_id,
          slaBackupUserId: cfg.sla_backup_user_id,
          companyAdminIds: slaAdminIds,
        });
        if (slaTargets.length === 0) continue;

        let advisorName = 'Asesor asignado';
        if (sess.assigned_advisor_id) {
          const { data: adv } = await supabase
            .from('profiles')
            .select('full_name')
            .eq('id', sess.assigned_advisor_id)
            .maybeSingle();
          if (adv?.full_name) advisorName = adv.full_name;
        }

        let productLabel: string | null = null;
        if (sess.leads.interested_product_id) {
          const { data: pr } = await supabase
            .from('lead_products')
            .select('name')
            .eq('id', sess.leads.interested_product_id)
            .maybeSingle();
          productLabel = pr?.name || null;
        }

        const diagnostic = extractLeadDiagnostic(sess.leads, productLabel);
        await notifyAdvisors(supabase, cfg, {
          eventType: 'sla_escalation',
          lead: sess.leads,
          diagnostic,
          recipientIds: slaTargets,
          summary: sess.handoff_summary || sess.handoff_reason || 'Superó el tiempo SLA sin respuesta',
          advisorName,
          actorUserId: auth.userId,
        });

        await supabase
          .from('lead_qualifier_sessions')
          .update({ sla_escalated_at: nowIso })
          .eq('id', sess.id);
        escalated++;
      }

      return json({ ok: true, checked: (overdue || []).length, escalated });
    }

    if (!companyId) return json({ ok: false, error: 'company_id es requerido' }, 400);
    if (!canAccessCompany(auth, companyId)) return json({ ok: false, error: 'Forbidden' }, 403);

    const cfg = await loadCompanyConfig(supabase, companyId);

    // ── Test Executive Advisor WhatsApp Alert ───────────────────────────────
    if (action === 'send_test_advisor_alert') {
      const advisorUserId = String(payload?.advisor_user_id || auth.userId || '').trim();
      if (!advisorUserId) return json({ ok: false, error: 'Selecciona un usuario del equipo para probar' }, 400);

      const { data: prof } = await supabase
        .from('profiles')
        .select('id, full_name, phone, company_id')
        .eq('id', advisorUserId)
        .maybeSingle();
      if (!prof || (!auth.isPlatformAdmin && prof.company_id !== companyId)) {
        return json({ ok: false, error: 'Asesor no pertenece a la empresa' }, 404);
      }

      const { data: sampleLead } = await supabase
        .from('leads')
        .select('id, name, company_name, phone')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const msg = buildAdvisorWhatsAppAlert({
        eventType: 'demo_booked',
        lead: sampleLead || {
          id: '00000000-0000-0000-0000-000000000000',
          name: 'Lead de Prueba',
          company_name: 'Empresa Demo S.A.',
          phone: '+50370000000',
          productLabel: 'ERP',
        },
        painText: 'Inventarios y productos (Prueba de alerta)',
        urgencyText: 'Lo antes posible',
        roleTitle: 'Gerente / Propietario',
        demoSlotLabel: 'Prueba del sistema · Notificación instantánea',
        meetLink: 'https://meet.google.com/prueba-crm',
        summary: `Alerta ejecutiva de prueba disparada para ${prof.full_name || 'Asesor'}.`,
        crmBaseUrl: cfg.crm_base_url,
      });

      const waRes = await enqueueDirectAdvisorWhatsApp(supabase, companyId, prof.phone, msg, auth.userId);
      if (!waRes.sent) {
        return json({ ok: false, error: waRes.reason || 'No se pudo encolar WhatsApp al asesor' }, 400);
      }
      return json({ ok: true, outbox_id: waRes.outboxId, to_phone: prof.phone, to_name: prof.full_name });
    }

    // ── "Sin WhatsApp – Llamar" alert (internal only, fired by bridge ack on exists:false) ──
    if (action === 'notify_no_whatsapp') {
      if (!auth.isInternal || auth.isCronAnon) return json({ ok: false, error: 'Forbidden' }, 403);
      const leadId = String(payload?.lead_id || '').trim();
      const ticketId = String(payload?.ticket_id || '').trim();
      if (!leadId) return json({ ok: false, error: 'lead_id requerido' }, 400);

      const { data: lead } = await supabase
        .from('leads')
        .select('*')
        .eq('id', leadId)
        .eq('company_id', companyId)
        .maybeSingle();
      if (!lead) return json({ ok: false, error: 'Lead no encontrado' }, 404);

      let ticketMeta: Record<string, any> = {};
      if (ticketId) {
        const { data: tRow } = await supabase
          .from('tickets')
          .select('id, metadata')
          .eq('id', ticketId)
          .eq('company_id', companyId)
          .maybeSingle();
        ticketMeta = (tRow?.metadata || {}) as Record<string, any>;
        // Idempotent: never alert twice for the same chat.
        if (ticketMeta.wa_no_account_notified_at) {
          return json({ ok: true, skipped: 'already_notified' });
        }
      }

      const { data: lastSess } = await supabase
        .from('lead_qualifier_sessions')
        .select('assigned_advisor_id')
        .eq('company_id', companyId)
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const { data: admins } = await supabase
        .from('profiles')
        .select('id')
        .eq('company_id', companyId)
        .eq('is_active', true)
        .in('role', ['company_admin', 'super_admin']);
      const recipients = resolveNoWhatsAppRecipientIds({
        leadAssignedTo: lead.assigned_to || null,
        sessionAdvisorId: lastSess?.assigned_advisor_id || null,
        slaBackupUserId: cfg.sla_backup_user_id,
        companyAdminIds: (admins || []).map((a: any) => String(a.id)).filter(Boolean),
      });

      let productLabel: string | null = null;
      if (lead.interested_product_id) {
        const { data: pr } = await supabase
          .from('lead_products')
          .select('name')
          .eq('id', lead.interested_product_id)
          .maybeSingle();
        productLabel = pr?.name || null;
      }
      const diagnostic = extractLeadDiagnostic(lead, productLabel);
      const res = await notifyAdvisors(supabase, cfg, {
        eventType: 'no_whatsapp',
        lead,
        diagnostic,
        recipientIds: recipients,
        summary: 'WhatsApp confirmó que este número no tiene cuenta. La IA se pausó. Llama al cliente por teléfono.',
        actorUserId: null,
      });

      if (ticketId) {
        await supabase
          .from('tickets')
          .update({ metadata: { ...ticketMeta, wa_no_account_notified_at: new Date().toISOString() } })
          .eq('id', ticketId)
          .eq('company_id', companyId);
      }
      return json({ ok: true, recipients: recipients.length, ...res });
    }

async function enrollSingleLead(
  supabase: any,
  cfg: NormalizedConfig,
  lead: any,
  opts?: { actorUserId?: string | null; overrideSource?: string | null; skipSourceCheck?: boolean },
) {
  const effectiveSource = opts?.overrideSource || (isGoogleSheetsLead(lead) ? 'google_sheets' : lead.source);
  if (!opts?.skipSourceCheck && !isSourceAllowed(cfg.allowed_sources, effectiveSource)) {
    return { ok: true, skipped: true, reason: 'source_not_allowed', lead_id: lead.id };
  }
  if (!normalizeWaDigits(lead.phone)) {
    return { ok: true, skipped: true, reason: 'no_valid_phone', lead_id: lead.id };
  }
  if (lead.whatsapp_unreachable_at) {
    // WhatsApp already confirmed this number has no account: never re-send, advisor must call.
    return { ok: true, skipped: true, reason: 'sin_whatsapp_llamar', lead_id: lead.id };
  }

  let productLabel: string | null = null;
  if (lead.interested_product_id) {
    const { data: pr } = await supabase
      .from('lead_products')
      .select('name')
      .eq('id', lead.interested_product_id)
      .maybeSingle();
    productLabel = pr?.name || null;
  }

  const diagnostic = extractLeadDiagnostic(lead, productLabel);
  const playbook = matchPainPlaybook(cfg.pain_playbooks, {
    painText: diagnostic.painText,
    productLabel,
    adName: diagnostic.adName,
  });

  const firstMsg = renderFirstTouchMessage(cfg.first_touch_template, playbook, {
    name: lead.name,
    companyName: lead.company_name,
    painText: diagnostic.painText,
    senderSignature: cfg.company_brand_name,
    assistantName: cfg.assistant_name,
    assistantRoleTitle: cfg.assistant_role_title,
  });

  if (cfg.notify_on_urgent_intake && isUrgentIntake(diagnostic.urgencyText, lead.priority)) {
    const picked = await pickAdvisorForLead(supabase, cfg.company_id, lead, true);
    const recipients = [picked.advisorId, ...picked.extraIds].filter(Boolean) as string[];
    await notifyAdvisors(supabase, cfg, {
      eventType: 'urgent_intake',
      lead,
      diagnostic,
      recipientIds: recipients,
      summary: diagnostic.comments || 'Ingresó con urgencia alta en el formulario.',
      actorUserId: opts?.actorUserId || null,
    });
  }

  const withinHours = isWithinBusinessHours(new Date(), cfg.business_hours, cfg.timezone);
  if (cfg.mode === 'draft' || (cfg.mode === 'auto' && !cfg.response_24_7 && !withinHours)) {
    const isAfterHoursQueued = cfg.mode === 'auto' && !cfg.response_24_7 && !withinHours;
    await supabase.from('lead_qualifier_sessions').upsert(
      {
        company_id: cfg.company_id,
        lead_id: lead.id,
        status: 'draft_pending',
        mode: cfg.mode,
        turn_count: 0,
        matched_playbook_id: playbook?.id || null,
        first_message_draft: firstMsg,
        last_ai_draft: firstMsg,
        last_ai_action: isAfterHoursQueued ? 'queued_after_hours' : 'first_touch_draft',
      },
      { onConflict: 'lead_id' },
    );
    return {
      ok: true,
      lead_id: lead.id,
      mode: cfg.mode,
      status: 'draft_pending',
      draft: firstMsg,
      ...(isAfterHoursQueued ? { reason: 'outside_business_hours' } : {}),
    };
  }

  const sent = await enqueueLeadWhatsApp(supabase, {
    companyId: cfg.company_id,
    lead,
    text: firstMsg,
    activeAfter: true,
    qualifierStatus: 'active',
    actorUserId: opts?.actorUserId || null,
  });

  await supabase.from('lead_qualifier_sessions').upsert(
    {
      company_id: cfg.company_id,
      lead_id: lead.id,
      ticket_id: sent.ticketId,
      status: 'active',
      mode: 'auto',
      turn_count: 1,
      matched_playbook_id: playbook?.id || null,
      first_message_draft: firstMsg,
      last_ai_draft: firstMsg,
      last_ai_action: 'first_touch_sent',
      last_ai_sent_at: new Date().toISOString(),
    },
    { onConflict: 'lead_id' },
  );

  return {
    ok: true,
    lead_id: lead.id,
    mode: 'auto',
    status: 'active',
    outbox_id: sent.outboxId,
    ticket_id: sent.ticketId,
  };
}

    // ── Enroll New Lead from Sheets/Meta ────────────────────────────────────
    if (action === 'enroll_new_lead') {
      const leadId = String(payload?.lead_id || '').trim();
      if (!leadId) return json({ ok: false, error: 'lead_id es requerido' }, 400);
      if (!cfg.is_enabled) return json({ ok: true, skipped: true, reason: 'qualifier_disabled' });

      const { data: lead } = await supabase
        .from('leads')
        .select('*')
        .eq('company_id', companyId)
        .eq('id', leadId)
        .maybeSingle();
      if (!lead) return json({ ok: false, error: 'Lead no encontrado' }, 404);

      const res = await enrollSingleLead(supabase, cfg, lead, {
        overrideSource: payload?.source ? String(payload.source) : null,
      });
      return json(res);
    }

    // ── Enroll Batch Leads from Pending Google Sheets Queue ─────────────────
    if (action === 'enroll_batch_leads') {
      if (!cfg.is_enabled) {
        return json(
          {
            ok: false,
            error: 'Primero enciende el Motor IA arriba y pulsa Guardar Cambios antes de activar leads de la cola.',
          },
          400,
        );
      }

      const rawIds = Array.isArray(payload?.lead_ids) ? payload.lead_ids : [];
      const uniqueIds = [...new Set(rawIds.map((id: any) => String(id || '').trim()).filter(Boolean))].slice(0, 50);
      if (uniqueIds.length === 0) {
        return json({ ok: false, error: 'Selecciona al menos un lead.' }, 400);
      }

      const { data: existingSessions } = await supabase
        .from('lead_qualifier_sessions')
        .select('lead_id')
        .eq('company_id', companyId)
        .in('lead_id', uniqueIds);
      const existingSet = new Set((existingSessions || []).map((s: any) => s.lead_id));

      const results: any[] = [];
      let enrolledCount = 0;
      let skippedCount = 0;

      const remainingIds: string[] = [];
      for (const id of uniqueIds) {
        if (existingSet.has(id)) {
          skippedCount++;
          results.push({ lead_id: id, skipped: true, reason: 'already_enrolled' });
        } else {
          remainingIds.push(id);
        }
      }

      if (remainingIds.length > 0) {
        // Anti-Ban & session health gate for batch cold outreach: NEVER dump 50 cold messages at once.
        let batchAutoSlotsLeft = cfg.mode === 'auto' ? 0 : 0;
        let waBatchState: string | null = null;
        if (cfg.mode === 'auto') {
          const nowBatch = Date.now();
          const hrCut = nowBatch - 60 * 60 * 1000;
          const dayCut = nowBatch - 24 * 60 * 60 * 1000;
          const [wdB, healB, rateB, aiObB] = await Promise.all([
            supabase.from('whatsapp_bridge_state').select('value').eq('key', 'evo_watchdog').maybeSingle(),
            supabase.from('whatsapp_bridge_state').select('value').eq('key', 'evo_heal').maybeSingle(),
            supabase.from('whatsapp_bridge_state').select('value').eq('key', 'reactivation_rate').maybeSingle(),
            supabase
              .from('whatsapp_outbox')
              .select('number, created_at')
              .is('created_by', null)
              .neq('status', 'error')
              .gte('created_at', new Date(dayCut).toISOString())
              .order('created_at', { ascending: false })
              .limit(500),
          ]);
          waBatchState = resolveWaSessionStateFromBridge(wdB?.data?.value, healB?.data?.value);
          const aiHr = new Set<string>();
          const aiDy = new Set<string>();
          for (const r of (aiObB?.data || []) as Array<{ number?: string; created_at?: string }>) {
            const t = Date.parse(String(r.created_at || ''));
            const n = String(r.number || '').replace(/\D/g, '');
            if (!Number.isFinite(t) || !n) continue;
            aiDy.add(n);
            if (t >= hrCut) aiHr.add(n);
          }
          const rTs: number[] = Array.isArray(rateB?.data?.value?.timestamps)
            ? (rateB.data.value.timestamps as string[]).map((s) => Date.parse(String(s))).filter((t) => Number.isFinite(t) && t >= dayCut)
            : [];
          const gate = evaluateFollowupAntiBanGate({
            connectionState: waBatchState,
            sentInRun: 0,
            outboxLastHour: aiHr.size + rTs.filter((t) => t >= hrCut).length,
            outboxLast24h: aiDy.size + rTs.length,
            aiLastHour: aiHr.size,
            aiLast24h: aiDy.size,
          });
          batchAutoSlotsLeft = gate.allowed ? gate.remainingInRun : 0;
        }

        const { data: leadsToEnroll } = await supabase
          .from('leads')
          .select('*')
          .eq('company_id', companyId)
          .in('id', remainingIds);

        const foundSet = new Set<string>();
        for (const lead of leadsToEnroll || []) {
          foundSet.add(lead.id);
          // Once remaining Anti-Ban slots are exhausted (or WA disconnected), enroll remaining leads as safe drafts
          const effectiveCfg =
            cfg.mode === 'auto' && batchAutoSlotsLeft <= 0
              ? { ...cfg, mode: 'draft' as const }
              : cfg;
          const res = await enrollSingleLead(supabase, effectiveCfg, lead, {
            actorUserId: auth.userId,
            skipSourceCheck: true,
          });
          if (!res.skipped && effectiveCfg.mode === 'auto') {
            batchAutoSlotsLeft = Math.max(0, batchAutoSlotsLeft - 1);
          }
          if (res.skipped) skippedCount++;
          else enrolledCount++;
          results.push(res);
        }
        for (const id of remainingIds) {
          if (!foundSet.has(id)) {
            skippedCount++;
            results.push({ lead_id: id, skipped: true, reason: 'lead_not_found' });
          }
        }
      }

      return json({
        ok: true,
        mode: cfg.mode,
        enrolled_count: enrolledCount,
        skipped_count: skippedCount,
        results,
      });
    }

    // ── Approve & Send Draft from CRM UI ────────────────────────────────────
    if (action === 'approve_and_send_draft') {
      const leadId = String(payload?.lead_id || '').trim();
      if (!leadId) return json({ ok: false, error: 'lead_id es requerido' }, 400);

      const [{ data: session }, { data: lead }] = await Promise.all([
        supabase.from('lead_qualifier_sessions').select('*').eq('company_id', companyId).eq('lead_id', leadId).maybeSingle(),
        supabase.from('leads').select('*').eq('company_id', companyId).eq('id', leadId).maybeSingle(),
      ]);
      if (!lead) return json({ ok: false, error: 'Lead no encontrado' }, 404);

      const textToSend = String(
        payload?.message_text || session?.last_ai_draft || session?.first_message_draft || '',
      ).trim();
      if (!textToSend) return json({ ok: false, error: 'No hay mensaje borrador para enviar' }, 400);

      const sent = await enqueueLeadWhatsApp(supabase, {
        companyId,
        lead,
        text: textToSend,
        activeAfter: true,
        qualifierStatus: 'active',
        actorUserId: auth.userId,
        existingTicketId: session?.ticket_id || null,
      });
      if (!sent.outboxId) {
        return json({ ok: false, error: 'El lead no tiene un teléfono WhatsApp válido' }, 400);
      }

      await supabase.from('lead_qualifier_sessions').upsert(
        {
          company_id: companyId,
          lead_id: lead.id,
          ticket_id: sent.ticketId,
          status: 'active',
          mode: cfg.mode,
          turn_count: Math.max(1, Number(session?.turn_count || 0) + (session?.status === 'draft_pending' ? 0 : 1)),
          matched_playbook_id: session?.matched_playbook_id || null,
          first_message_draft: session?.first_message_draft || textToSend,
          last_ai_draft: null,
          last_ai_action: 'draft_approved_sent',
          last_ai_sent_at: new Date().toISOString(),
        },
        { onConflict: 'lead_id' },
      );

      return json({ ok: true, status: 'active', outbox_id: sent.outboxId, ticket_id: sent.ticketId });
    }

    // ── Dry-Run Simulator (never sends real WhatsApps or mutates DB) ─────────
    if (action === 'simulate_conversation') {
      const incoming = String(payload?.incoming_message || '').trim();
      const simLead = {
        id: '00000000-0000-0000-0000-000000000000',
        name: String(payload?.lead_name || 'Evany Susana Ortiz'),
        company_name: String(payload?.company_name || 'Susana Calvo Salón'),
        phone: '+50378889900',
        raw_meta_payload: {
          fields: {
            'PUNTO DE MEJORA': String(payload?.pain_text || 'Inventarios y productos'),
            'FACTURAS ANUAL': String(payload?.volume_text || '2,000 - 5,000'),
            'URGENCIA DE PROYECTO': String(payload?.urgency_text || 'Lo antes posible'),
            CARGO: String(payload?.role_title || 'Propietaria'),
          },
        },
      };
      const diag = extractLeadDiagnostic(simLead, String(payload?.product_label || 'ERP'));
      const pb = matchPainPlaybook(cfg.pain_playbooks, {
        painText: diag.painText,
        productLabel: diag.productLabel,
      });

      const simulatedNow = payload?.simulated_iso ? new Date(payload.simulated_iso) : new Date();
      const withinHours = isWithinBusinessHours(simulatedNow, cfg.business_hours, cfg.timezone);

      if (!incoming) {
        const firstMsg = renderFirstTouchMessage(cfg.first_touch_template, pb, {
          name: simLead.name,
          companyName: simLead.company_name,
          painText: diag.painText,
          senderSignature: cfg.company_brand_name,
          assistantName: cfg.assistant_name,
          assistantRoleTitle: cfg.assistant_role_title,
        });
        return json({
          ok: true,
          simulation: {
            stage: 'first_touch',
            within_business_hours: withinHours,
            will_respond_at_this_hour: withinHours || cfg.response_24_7,
            matched_playbook: pb?.label || null,
            reply: firstMsg,
            action: 'first_touch',
            offered_slots: [],
          },
        });
      }

      const handoffCheck = detectExplicitHandoffIntent(incoming, cfg.handoff_keywords);
      const asyncOrFrictionSim = detectAsyncMaterialOrFrictionIntent(incoming);
      if (handoffCheck.isHandoff || asyncOrFrictionSim.kind !== 'none') {
        const picked = await pickAdvisorForLead(supabase, companyId, simLead);
        const firstName = extractLeadFirstName(simLead.name);
        const tpl = withinHours ? cfg.handoff_reply_business_hours : cfg.handoff_reply_after_hours;
        const reply =
          asyncOrFrictionSim.kind !== 'none'
            ? buildConsultativeEscalationReply({
                kind: asyncOrFrictionSim.kind,
                leadName: simLead.name,
                advisorName: picked.advisorName,
                playbook: pb,
                mentionsPartners: asyncOrFrictionSim.mentionsPartners,
              })
            : tpl
                .replace(/\{nombre\}/gi, firstName)
                .replace(/\{asesor\}/gi, picked.advisorName || 'nuestro asesor')
                .replace(/\s+,/g, ',');
        const simEventType: AdvisorAlertEventType =
          asyncOrFrictionSim.kind === 'friction_or_decline'
            ? 'friction_alert'
            : asyncOrFrictionSim.kind === 'async_material_request'
              ? 'async_material_request'
              : 'handoff_human';
        return json({
          ok: true,
          simulation: {
            stage: 'handoff_human',
            within_business_hours: withinHours,
            will_respond_at_this_hour: withinHours || cfg.response_24_7,
            matched_playbook: pb?.label || null,
            reply,
            action: 'handoff_human',
            handoff_reason: asyncOrFrictionSim.reason || handoffCheck.reason,
            assigned_advisor: picked.advisorName,
            advisor_alert_preview: buildAdvisorWhatsAppAlert({
              eventType: simEventType,
              lead: simLead,
              painText: diag.painText,
              urgencyText: diag.urgencyText,
              roleTitle: diag.roleTitle,
              summary: asyncOrFrictionSim.reason || handoffCheck.reason,
              crmBaseUrl: cfg.crm_base_url,
            }),
            offered_slots: [],
          },
        });
      }

      const pickedSim = await pickAdvisorForLead(supabase, companyId, simLead);
      const simBusy = await loadBusyIntervals(supabase, cfg, companyId, pickedSim.advisorId, pickedSim.advisorEmail);
      const slots = generateAvailableDemoSlots({
        now: simulatedNow,
        businessHours: cfg.business_hours,
        timezone: cfg.timezone,
        durationMinutes: cfg.demo_duration_minutes,
        bufferMinutes: cfg.demo_buffer_minutes,
        busyIntervals: simBusy,
        count: 3,
      });

      const apiKey = await loadOpenAiKey(supabase, companyId);
      if (!apiKey) {
        return json({ ok: false, error: 'No hay clave de OpenAI activa en Marketing Integrations ni OPENAI_API_KEY' }, 400);
      }

      const history = Array.isArray(payload?.history) ? payload.history.map((h: any) => String(h)) : [];
      const offeredPrev = Array.isArray(payload?.offered_slots) ? payload.offered_slots : [];
      const { output: aiOut, usage: aiUsage } = await callQualifierOpenAi({
        apiKey,
        cfg,
        lead: simLead,
        diagnostic: diag,
        playbook: pb,
        historyLines: history,
        incomingMessage: incoming,
        availableSlots: slots,
        offeredSlots: offeredPrev,
      });

      await logAiUsage(supabase, {
        companyId,
        feature: 'lead_qualifier_sim',
        model: aiUsage.model,
        promptTokens: aiUsage.promptTokens,
        completionTokens: aiUsage.completionTokens,
        totalTokens: aiUsage.totalTokens,
        metadata: { action: aiOut.action },
      });

      return json({
        ok: true,
        simulation: {
          stage: aiOut.action,
          within_business_hours: withinHours,
          will_respond_at_this_hour: withinHours || cfg.response_24_7,
          matched_playbook: pb?.label || null,
          reply: aiOut.reply,
          action: aiOut.action,
          selected_slot_index: aiOut.selected_slot_index,
          offered_slots: aiOut.action === 'offer_slots' ? slots : offeredPrev,
          summary_for_advisor: aiOut.summary_for_advisor,
        },
      });
    }

    // ── Dry-Run Silent Follow-up Simulator (0 WhatsApps, 0 DB session edits) ─
    if (action === 'simulate_followup') {
      const attemptNumber = Math.max(1, Math.min(6, Number(payload?.attempt_number) || 1));
      const simLead = {
        id: '00000000-0000-0000-0000-000000000000',
        name: String(payload?.lead_name || 'Frank Castellanos'),
        company_name: String(payload?.company_name || 'Distribuidora Castellanos'),
        phone: '+50370000000',
        raw_meta_payload: {
          fields: {
            'PUNTO DE MEJORA': String(payload?.pain_text || 'Compra, venta, facturación e inventario'),
            'FACTURAS ANUAL': String(payload?.volume_text || '2,000 - 5,000'),
            'URGENCIA DE PROYECTO': String(payload?.urgency_text || 'Lo antes posible'),
          },
        },
      };
      const diag = extractLeadDiagnostic(simLead, String(payload?.product_label || 'ERP'));
      const pb = matchPainPlaybook(cfg.pain_playbooks, {
        painText: diag.painText,
        productLabel: diag.productLabel,
      });

      const simulatedNow = new Date();
      const withinHours = isWithinBusinessHours(simulatedNow, cfg.business_hours, cfg.timezone);
      const pickedSim = await pickAdvisorForLead(supabase, companyId, simLead, false);
      const simBusy = await loadBusyIntervals(
        supabase,
        cfg,
        companyId,
        pickedSim.advisorId,
        pickedSim.advisorEmail,
      );
      const slots = generateAvailableDemoSlots({
        now: simulatedNow,
        businessHours: cfg.business_hours,
        timezone: cfg.timezone,
        durationMinutes: cfg.demo_duration_minutes,
        bufferMinutes: cfg.demo_buffer_minutes,
        busyIntervals: simBusy,
        count: 3,
      });

      const apiKey = await loadOpenAiKey(supabase, companyId);
      if (!apiKey) {
        return json({ ok: false, error: 'No hay clave de OpenAI activa en Marketing Integrations ni OPENAI_API_KEY' }, 400);
      }

      const lastAiAction = String(payload?.last_ai_action || 'offer_slots').trim();
      const defaultHistory =
        lastAiAction === 'offer_slots'
          ? [
              '👤 Prospecto: Compra, venta, facturación e inventario',
              '🤖 IA: Hola Frank, claro, nuestro ERP abarca compra, venta, facturación e inventario, todo en un solo lugar. ¿Te gustaría agendar una demo?',
              '👤 Prospecto: Ok',
              '🤖 IA: ¡Excelente, Frank! Te propongo agendar una demo para mostrarte cómo nuestro ERP puede ayudarte: 1) Lunes 8:00 a. m. 2) Lunes 10:00 a. m. 3) Martes 8:00 a. m.',
            ]
          : [
              `🤖 IA: Hola ${extractLeadFirstName(simLead.name) || 'Frank'}, ¡qué gusto saludarte de parte de Arias Defense! Vimos tu registro sobre ${diag.painText}.`,
            ];

      const history =
        Array.isArray(payload?.history) && payload.history.length > 0
          ? payload.history.map((h: any) => String(h))
          : defaultHistory;

      const { output: aiOut, usage: aiUsage } = await callFollowupOpenAi({
        apiKey,
        cfg,
        lead: simLead,
        diagnostic: diag,
        playbook: pb,
        historyLines: history,
        availableSlots: slots,
        attemptNumber,
        maxAttempts: cfg.followup_max_attempts,
        lastAiAction,
        promptOverride: payload?.followup_prompt_override ? String(payload.followup_prompt_override) : null,
      });

      const estimatedCostUsd = calculateOpenAiCostUsd({
        model: aiUsage.model,
        promptTokens: aiUsage.promptTokens,
        completionTokens: aiUsage.completionTokens,
      });

      await logAiUsage(supabase, {
        companyId,
        feature: 'lead_qualifier_sim',
        model: aiUsage.model,
        promptTokens: aiUsage.promptTokens,
        completionTokens: aiUsage.completionTokens,
        totalTokens: aiUsage.totalTokens,
        metadata: { action: 'simulate_followup', attempt: attemptNumber },
      });

      return json({
        ok: true,
        simulation: {
          attempt_number: attemptNumber,
          within_business_hours: withinHours,
          will_send_now: withinHours || !cfg.followup_only_business_hours,
          reply: aiOut.reply,
          offers_slots: aiOut.offers_slots,
          offered_slots: aiOut.offers_slots ? slots : [],
          summary: aiOut.summary,
          tokens: aiUsage.totalTokens,
          estimated_cost_usd: estimatedCostUsd,
        },
      });
    }

    // ── Live Inbound WhatsApp Reply Processor ───────────────────────────────
    if (action === 'process_inbound_reply') {
      const leadId = String(payload?.lead_id || '').trim();
      const ticketId = String(payload?.ticket_id || '').trim() || null;
      const waMessageId = String(payload?.wa_message_id || '').trim() || null;
      const incomingText = String(payload?.message_text || '').trim();
      if (!leadId || !incomingText) {
        return json({ ok: true, handled: false, reason: 'missing_lead_or_text' });
      }
      if (!cfg.is_enabled) {
        return json({ ok: true, handled: false, reason: 'qualifier_disabled' });
      }

      const [{ data: lead }, { data: session }, ticketRes] = await Promise.all([
        supabase.from('leads').select('*').eq('company_id', companyId).eq('id', leadId).maybeSingle(),
        supabase.from('lead_qualifier_sessions').select('*').eq('company_id', companyId).eq('lead_id', leadId).maybeSingle(),
        ticketId
          ? supabase.from('tickets').select('id, metadata').eq('id', ticketId).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      if (!lead) return json({ ok: true, handled: false, reason: 'lead_not_found' });
      if (session && ['paused', 'human_takeover', 'closed', 'closed_discarded', 'max_turns'].includes(session.status)) {
        return json({ ok: true, handled: false, reason: `session_${session.status}` });
      }
      if (waMessageId && ticketRes?.data?.metadata?.ai_qualifier_last_msg_id === waMessageId) {
        return json({ ok: true, handled: false, reason: 'duplicate_wa_message_id' });
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const withinHours = isWithinBusinessHours(now, cfg.business_hours, cfg.timezone);
      if (!withinHours && !cfg.response_24_7) {
        return json({ ok: true, handled: false, reason: 'outside_business_hours_24_7_off' });
      }

      const recoveredNow = Boolean(session?.recovered_after_followup || Number(session?.followup_count || 0) > 0);
      if (session?.id) {
        await supabase
          .from('lead_qualifier_sessions')
          .update({
            last_lead_reply_at: nowIso,
            followup_count: 0,
            last_followup_at: null,
            followup_exhausted_at: null,
            recovered_after_followup: recoveredNow,
          })
          .eq('id', session.id);
      }

      let productLabel: string | null = null;
      if (lead.interested_product_id) {
        const { data: pr } = await supabase
          .from('lead_products')
          .select('name')
          .eq('id', lead.interested_product_id)
          .maybeSingle();
        productLabel = pr?.name || null;
      }
      const diagnostic = extractLeadDiagnostic(lead, productLabel);
      const playbook = matchPainPlaybook(cfg.pain_playbooks, {
        painText: diagnostic.painText,
        productLabel,
        adName: diagnostic.adName,
      });

      const currentTurns = Number(session?.turn_count || 0);
      if (currentTurns >= cfg.max_ai_turns) {
        const handoff = await executeHandoff(supabase, cfg, {
          lead,
          ticketId,
          diagnostic,
          reason: `Máximo de turnos IA (${cfg.max_ai_turns}) alcanzado`,
          summary: incomingText.slice(0, 180),
          turnCount: currentTurns,
          sendWhatsAppReply: true,
          waMessageId,
        });
        await supabase
          .from('lead_qualifier_sessions')
          .update({ status: 'max_turns' })
          .eq('company_id', companyId)
          .eq('lead_id', leadId);
        return json({
          ok: true,
          handled: true,
          action: 'max_turns_handoff',
          reply_text: handoff.replyMsg,
          ticket_meta_patch: handoff.metaPatch,
        });
      }

      // 1. Check explicit handoff keywords OR async-video/friction signals FIRST (zero-insistence deterministic escalation)
      const asyncOrFriction = detectAsyncMaterialOrFrictionIntent(incomingText);
      if (asyncOrFriction.kind !== 'none') {
        const pickedPreview = await pickAdvisorForLead(supabase, companyId, lead, false);
        const consultativeReply = buildConsultativeEscalationReply({
          kind: asyncOrFriction.kind,
          leadName: lead.name,
          advisorName: pickedPreview.advisorName,
          playbook,
          mentionsPartners: asyncOrFriction.mentionsPartners,
        });
        const handoff = await executeHandoff(supabase, cfg, {
          lead,
          ticketId,
          diagnostic,
          reason: asyncOrFriction.reason || 'Requiere atención personalizada',
          summary: `${asyncOrFriction.reason || 'Escalado'}. Mensaje del lead: "${incomingText.slice(0, 180)}"`,
          turnCount: currentTurns + 1,
          sendWhatsAppReply: true,
          waMessageId,
          customReply: consultativeReply,
          eventType: asyncOrFriction.kind === 'friction_or_decline' ? 'friction_alert' : 'async_material_request',
        });
        return json({
          ok: true,
          handled: true,
          action: 'handoff_human',
          reply_text: handoff.replyMsg,
          ticket_meta_patch: handoff.metaPatch,
        });
      }

      const handoffIntent = detectExplicitHandoffIntent(incomingText, cfg.handoff_keywords);
      if (handoffIntent.isHandoff) {
        const handoff = await executeHandoff(supabase, cfg, {
          lead,
          ticketId,
          diagnostic,
          reason: handoffIntent.reason || 'Solicitó asesor humano',
          summary: `Mensaje del lead: "${incomingText.slice(0, 160)}"`,
          turnCount: currentTurns + 1,
          sendWhatsAppReply: true,
          waMessageId,
        });
        return json({
          ok: true,
          handled: true,
          action: 'handoff_human',
          reply_text: handoff.replyMsg,
          ticket_meta_patch: handoff.metaPatch,
        });
      }

      const apiKey = await loadOpenAiKey(supabase, companyId);
      if (!apiKey) {
        return json({ ok: true, handled: false, reason: 'missing_openai_key' });
      }

      let historyLines: string[] = [];
      if (ticketId) {
        const { data: cmts } = await supabase
          .from('ticket_comments')
          .select('body, is_internal')
          .eq('ticket_id', ticketId)
          .eq('is_internal', false)
          .order('created_at', { ascending: false })
          .limit(12);
        historyLines = (cmts || [])
          .reverse()
          .map((c: any) => String(c.body || '').trim())
          .filter(Boolean);
      }

      const pickedForSlots = await pickAdvisorForLead(supabase, companyId, lead, false);
      const busy = await loadBusyIntervals(
        supabase,
        cfg,
        companyId,
        pickedForSlots.advisorId,
        pickedForSlots.advisorEmail,
      );
      const freshSlots = generateAvailableDemoSlots({
        now,
        businessHours: cfg.business_hours,
        timezone: cfg.timezone,
        durationMinutes: cfg.demo_duration_minutes,
        bufferMinutes: cfg.demo_buffer_minutes,
        busyIntervals: busy,
        count: 3,
      });

      const prevOffered = Array.isArray(session?.offered_slots) ? (session.offered_slots as DemoSlot[]) : [];
      const { output: aiOut, usage: aiUsage } = await callQualifierOpenAi({
        apiKey,
        cfg,
        lead,
        diagnostic,
        playbook,
        historyLines,
        incomingMessage: incomingText,
        availableSlots: freshSlots,
        offeredSlots: prevOffered,
      });

      await logAiUsage(supabase, {
        companyId,
        feature: 'lead_qualifier',
        model: aiUsage.model,
        promptTokens: aiUsage.promptTokens,
        completionTokens: aiUsage.completionTokens,
        totalTokens: aiUsage.totalTokens,
        leadId,
        ticketId,
        metadata: { action: aiOut.action, turn: currentTurns + 1 },
      });

      if (aiOut.action === 'handoff_human') {
        const handoff = await executeHandoff(supabase, cfg, {
          lead,
          ticketId,
          diagnostic,
          reason: 'IA detectó intención de hablar con humano / material personalizado',
          summary: aiOut.summary_for_advisor || incomingText.slice(0, 160),
          turnCount: currentTurns + 1,
          sendWhatsAppReply: true,
          waMessageId,
          customReply: aiOut.reply && aiOut.reply.length >= 25 ? aiOut.reply : null,
        });
        return json({
          ok: true,
          handled: true,
          action: 'handoff_human',
          reply_text: handoff.replyMsg,
          ticket_meta_patch: handoff.metaPatch,
        });
      }

      if (aiOut.action === 'book_demo') {
        const slotPool = prevOffered.length > 0 ? prevOffered : freshSlots;
        const chosenSlot =
          slotPool.find((s) => s.index === aiOut.selected_slot_index) ||
          slotPool[0] ||
          null;

        if (!chosenSlot) {
          const handoff = await executeHandoff(supabase, cfg, {
            lead,
            ticketId,
            diagnostic,
            reason: 'Sin espacios libres automáticos para demo',
            summary: aiOut.summary_for_advisor || incomingText.slice(0, 160),
            turnCount: currentTurns + 1,
            sendWhatsAppReply: true,
            waMessageId,
          });
          return json({
            ok: true,
            handled: true,
            action: 'handoff_human',
            reply_text: handoff.replyMsg,
            ticket_meta_patch: handoff.metaPatch,
          });
        }

        const picked = pickedForSlots;
        if (picked.ruleId && picked.strategy === 'round_robin' && picked.advisorId) {
          await supabase
            .from('lead_demo_routing_rules')
            .update({ last_assigned_index: picked.nextIndex })
            .eq('id', picked.ruleId);
        }
        const { followUpId, meetLink } = await createDemoFollowUpAndMeet(supabase, cfg, {
          lead,
          slot: chosenSlot,
          advisorId: picked.advisorId,
          advisorEmail: picked.advisorEmail,
          diagnostic,
          summary: aiOut.summary_for_advisor || incomingText.slice(0, 160),
        });

        const firstName = extractLeadFirstName(lead.name);
        const confirmMsg = [
          aiOut.reply || `¡Excelente${firstName ? `, ${firstName}` : ''}! Tu demo de 30 min quedó confirmada para el *${chosenSlot.label}* con ${picked.advisorName}.`,
          meetLink ? `🎥 Enlace Google Meet: ${meetLink}` : null,
        ]
          .filter(Boolean)
          .join('\n\n');

        const sent = await enqueueLeadWhatsApp(supabase, {
          companyId,
          lead,
          text: confirmMsg,
          activeAfter: false,
          qualifierStatus: 'demo_booked',
          existingTicketId: ticketId,
          processedWaMessageId: waMessageId,
        });

        await supabase
          .from('leads')
          .update({
            status: 'Lead calificado',
            assigned_to: picked.advisorId || lead.assigned_to,
            next_followup_date: chosenSlot.startIso,
            next_followup_assignee: picked.advisorId || lead.assigned_to,
            next_action_notes: `📅 Demo IA: ${chosenSlot.label}${meetLink ? ` · Meet: ${meetLink}` : ''}`,
          })
          .eq('id', lead.id);

        await upsertLeadAiMemory(supabase, companyId, lead.id, {
          stage: 'calificado',
          factsPatch: {
            detected_pain: aiOut.detected_pain || diagnostic.painText || null,
            detected_volume: aiOut.detected_volume || diagnostic.volumeText || null,
            booked_demo_slot: chosenSlot.label,
            booked_meet_link: meetLink,
          },
        });

        await supabase.from('lead_qualifier_sessions').upsert(
          {
            company_id: companyId,
            lead_id: lead.id,
            ticket_id: sent.ticketId,
            status: 'demo_booked',
            mode: cfg.mode,
            turn_count: currentTurns + 1,
            matched_playbook_id: playbook?.id || null,
            last_ai_action: 'book_demo',
            offered_slots: slotPool,
            booked_start_time: chosenSlot.startIso,
            booked_end_time: chosenSlot.endIso,
            booked_meet_link: meetLink,
            booked_follow_up_id: followUpId,
            assigned_advisor_id: picked.advisorId,
            handoff_summary: aiOut.summary_for_advisor || null,
            advisor_notified_at: now.toISOString(),
            last_ai_sent_at: new Date().toISOString(),
            last_lead_reply_at: nowIso,
            followup_count: 0,
            last_followup_at: null,
            followup_exhausted_at: null,
            recovered_after_followup: recoveredNow,
          },
          { onConflict: 'lead_id' },
        );

        if (cfg.notify_on_demo_booked) {
          const targets = [picked.advisorId, ...picked.extraIds].filter(Boolean) as string[];
          await notifyAdvisors(supabase, cfg, {
            eventType: 'demo_booked',
            lead,
            diagnostic,
            recipientIds: targets,
            summary: aiOut.summary_for_advisor || incomingText.slice(0, 160),
            demoSlotLabel: chosenSlot.label,
            meetLink,
            advisorName: picked.advisorName,
          });
        }

        return json({
          ok: true,
          handled: true,
          action: 'book_demo',
          reply_text: confirmMsg,
          slot: chosenSlot,
          meet_link: meetLink,
          ticket_meta_patch: sent.metaPatch,
        });
      }

      if (aiOut.action === 'close_not_interested') {
        const replyMsg = aiOut.reply || 'Entiendo perfectamente, quedamos a tus órdenes cuando necesites apoyo con Facturación DTE o ERP. ¡Éxitos!';
        const sent = await enqueueLeadWhatsApp(supabase, {
          companyId,
          lead,
          text: replyMsg,
          activeAfter: false,
          qualifierStatus: 'closed',
          existingTicketId: ticketId,
          processedWaMessageId: waMessageId,
        });
        await supabase.from('lead_qualifier_sessions').upsert(
          {
            company_id: companyId,
            lead_id: lead.id,
            ticket_id: sent.ticketId,
            status: 'closed',
            mode: cfg.mode,
            turn_count: currentTurns + 1,
            matched_playbook_id: playbook?.id || null,
            last_ai_action: 'close_not_interested',
          },
          { onConflict: 'lead_id' },
        );
        return json({
          ok: true,
          handled: true,
          action: 'close_not_interested',
          reply_text: replyMsg,
          ticket_meta_patch: sent.metaPatch,
        });
      }

      // Post-LLM anti-slot-spam circuit breaker: NEVER repeat numbered slots twice in a row when the lead did not ask to schedule
      const prevSlotOffersInChat = countPreviousSlotOffers(historyLines);
      const looksLikeSlotSpam =
        prevSlotOffersInChat >= 1 &&
        !isExplicitScheduleRequest(incomingText) &&
        (aiOut.action === 'offer_slots' || (/\b1\)\s+/.test(aiOut.reply) && /\b2\)\s+/.test(aiOut.reply)));
      if (looksLikeSlotSpam) {
        const pickedPreview = await pickAdvisorForLead(supabase, companyId, lead, false);
        const safeReply = buildConsultativeEscalationReply({
          kind: 'async_material_request',
          leadName: lead.name,
          advisorName: pickedPreview.advisorName,
          playbook,
          mentionsPartners: /\bsocios?\b/i.test(incomingText),
        });
        const handoff = await executeHandoff(supabase, cfg, {
          lead,
          ticketId,
          diagnostic,
          reason: 'Anti-insistencia: evitó repetir horarios y escaló a asesor para atención personalizada',
          summary: aiOut.summary_for_advisor || `Último mensaje del lead: "${incomingText.slice(0, 160)}"`,
          turnCount: currentTurns + 1,
          sendWhatsAppReply: true,
          waMessageId,
          customReply: safeReply,
          eventType: 'async_material_request',
        });
        return json({
          ok: true,
          handled: true,
          action: 'handoff_human',
          reply_text: handoff.replyMsg,
          ticket_meta_patch: handoff.metaPatch,
        });
      }

      // Standard continue or offer_slots turn
      const nextOffered = aiOut.action === 'offer_slots' ? freshSlots : prevOffered;
      const replyText =
        aiOut.reply ||
        (aiOut.action === 'offer_slots' && freshSlots.length > 0
          ? `¿Cuál de estos horarios te queda mejor para una demo breve de 30 min?\n${freshSlots.map((s) => `${s.index}) ${s.label}`).join('\n')}`
          : 'Gracias por compartirnos ese dato. ¿Cómo te gustaría avanzar?');

      const sent = await enqueueLeadWhatsApp(supabase, {
        companyId,
        lead,
        text: replyText,
        activeAfter: true,
        qualifierStatus: 'active',
        existingTicketId: ticketId,
        processedWaMessageId: waMessageId,
      });

      if (aiOut.detected_pain || aiOut.detected_volume) {
        await upsertLeadAiMemory(supabase, companyId, lead.id, {
          factsPatch: {
            ...(aiOut.detected_pain ? { detected_pain: aiOut.detected_pain } : {}),
            ...(aiOut.detected_volume ? { detected_volume: aiOut.detected_volume } : {}),
          },
        });
      }

      await supabase.from('lead_qualifier_sessions').upsert(
        {
          company_id: companyId,
          lead_id: lead.id,
          ticket_id: sent.ticketId,
          status: 'active',
          mode: cfg.mode,
          turn_count: currentTurns + 1,
          matched_playbook_id: playbook?.id || null,
          last_ai_action: aiOut.action,
          offered_slots: nextOffered,
          last_ai_sent_at: new Date().toISOString(),
          last_lead_reply_at: nowIso,
          followup_count: 0,
          last_followup_at: null,
          followup_exhausted_at: null,
          recovered_after_followup: recoveredNow,
        },
        { onConflict: 'lead_id' },
      );

      return json({
        ok: true,
        handled: true,
        action: aiOut.action,
        reply_text: replyText,
        ticket_meta_patch: sent.metaPatch,
      });
    }

    return json({ ok: false, error: `Acción desconocida: ${action}` }, 400);
  } catch (err: any) {
    console.error('[lead-qualifier-engine] Error:', err?.message || err);
    return json({ ok: false, error: err?.message || 'Internal Error' }, 500);
  }
});
