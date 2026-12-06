// Pure deterministic helpers for support-group-ai (zero Deno-only imports so Node tests can verify every rule).

export const SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP = 12;
export const SUPPORT_AI_DEFAULT_CONFIDENCE_THRESHOLD = 0.85;
export const SUPPORT_AI_GROUP_COOLDOWN_MS = 90 * 1000;
export const SUPPORT_AI_DEFAULT_ASSISTANT_NAME = 'Ari';

export type SupportAiMode = 'off' | 'copilot' | 'auto';
export type SupportAiGroupScope = 'all_client_groups' | 'selected';
export type SupportAiEscalationKind =
  | 'new_issue'
  | 'low_confidence'
  | 'confused'
  | 'frustrated'
  | 'critical_outage'
  | 'unapproved_solution';

export interface SupportAiConfigRow {
  company_id: string;
  mode: SupportAiMode;
  assistant_name: string;
  confidence_threshold: number;
  group_scope: SupportAiGroupScope;
  selected_group_jids: string[];
  human_pause_minutes: number;
  auto_reply_delay_seconds: number;
  max_auto_replies_per_hour: number;
  alarm_sound_enabled: boolean;
  alarm_repeat_minutes: number;
  sla_minutes: number;
  sla_notify_user_ids: string[];
}

export interface SupportAiMediaItem {
  storage_path?: string;
  url: string;
  file_name: string;
  mime: string;
  mediatype: 'image' | 'document' | 'video';
}

export interface SupportAiSolutionLite {
  id: string;
  title: string;
  category: string;
  symptom_summary: string;
  symptom_keywords: string[];
  answer_text: string;
  media_items: SupportAiMediaItem[];
  auto_approved: boolean;
  is_active: boolean;
}

export function buildDefaultSupportAiConfig(companyId: string): SupportAiConfigRow {
  return {
    company_id: companyId,
    mode: 'off',
    assistant_name: SUPPORT_AI_DEFAULT_ASSISTANT_NAME,
    confidence_threshold: SUPPORT_AI_DEFAULT_CONFIDENCE_THRESHOLD,
    group_scope: 'all_client_groups',
    selected_group_jids: [],
    human_pause_minutes: 10,
    auto_reply_delay_seconds: 30,
    max_auto_replies_per_hour: 8,
    alarm_sound_enabled: true,
    alarm_repeat_minutes: 2,
    sla_minutes: 10,
    sla_notify_user_ids: [],
  };
}

export function clampSupportAiConfigPatch(input: Record<string, any>): Partial<SupportAiConfigRow> {
  const out: Partial<SupportAiConfigRow> = {};
  if (input.mode === 'off' || input.mode === 'copilot' || input.mode === 'auto') {
    out.mode = input.mode;
  }
  if (typeof input.assistant_name === 'string') {
    const cleanName = input.assistant_name.trim().slice(0, 40);
    if (cleanName) out.assistant_name = cleanName;
  }
  if (input.confidence_threshold !== undefined) {
    const n = Number(input.confidence_threshold);
    if (Number.isFinite(n)) out.confidence_threshold = Math.min(0.99, Math.max(0.5, Number(n.toFixed(2))));
  }
  if (input.group_scope === 'all_client_groups' || input.group_scope === 'selected') {
    out.group_scope = input.group_scope;
  }
  if (Array.isArray(input.selected_group_jids)) {
    out.selected_group_jids = Array.from(
      new Set(
        input.selected_group_jids
          .map((x: any) => String(x || '').trim())
          .filter((x: string) => x.endsWith('@g.us')),
      ),
    );
  }
  if (input.human_pause_minutes !== undefined) {
    const n = Math.round(Number(input.human_pause_minutes));
    if (Number.isFinite(n)) out.human_pause_minutes = Math.min(120, Math.max(0, n));
  }
  if (input.auto_reply_delay_seconds !== undefined) {
    const n = Math.round(Number(input.auto_reply_delay_seconds));
    if (Number.isFinite(n)) out.auto_reply_delay_seconds = Math.min(180, Math.max(0, n));
  }
  if (input.max_auto_replies_per_hour !== undefined) {
    const n = Math.round(Number(input.max_auto_replies_per_hour));
    if (Number.isFinite(n)) {
      out.max_auto_replies_per_hour = Math.min(SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP, Math.max(1, n));
    }
  }
  if (typeof input.alarm_sound_enabled === 'boolean') {
    out.alarm_sound_enabled = input.alarm_sound_enabled;
  }
  if (input.alarm_repeat_minutes !== undefined) {
    const n = Math.round(Number(input.alarm_repeat_minutes));
    if (Number.isFinite(n)) out.alarm_repeat_minutes = Math.min(30, Math.max(1, n));
  }
  if (input.sla_minutes !== undefined) {
    const n = Math.round(Number(input.sla_minutes));
    if (Number.isFinite(n)) out.sla_minutes = Math.min(120, Math.max(1, n));
  }
  if (Array.isArray(input.sla_notify_user_ids)) {
    out.sla_notify_user_ids = Array.from(
      new Set(
        input.sla_notify_user_ids
          .map((x: any) => String(x || '').trim())
          .filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)),
      ),
    );
  }
  return out;
}

export function normalizeTextForMatch(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s¿?¡!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ignores pure greetings, acknowledgements, thumbs-up, and closing courtesy replies
 * so the Support AI never spams WhatsApp groups or triggers false alarms.
 */
export function isNonActionableGroupMessage(text: string, hasImageMedia: boolean): boolean {
  if (hasImageMedia) return false;
  const raw = String(text || '').trim();
  if (!raw) return true;
  // Pure emojis / punctuation
  const stripped = normalizeTextForMatch(raw).replace(/[¿?¡!]/g, '').trim();
  if (!stripped) return true;

  // Very short acknowledgements without question marks
  const exactIgnore = new Set([
    'ok',
    'okay',
    'okey',
    'va',
    'vale',
    'listo',
    'gracias',
    'muchas gracias',
    'mil gracias',
    'de acuerdo',
    'perfecto',
    'excelente',
    'entendido',
    'enterado',
    'enterada',
    'recibido',
    'bueno',
    'bien',
    'super',
    'genial',
    'si',
    'no',
    'claro',
    'dale',
    'ya',
    'ya quedo',
    'ya funciono',
    'ya esta',
    'solucionado',
    'resuelto',
    'bendiciones',
    'saludos',
    'buen dia',
    'buenos dias',
    'buenas tardes',
    'buenas noches',
    'hola',
    'hola buen dia',
    'hola buenos dias',
    'hola buenas tardes',
    'hola buenas noches',
    'feliz dia',
    'feliz tarde',
    'feliz noche',
    'gracias buen dia',
    'muchas gracias buen dia',
    'excelente muchas gracias',
    'perfecto gracias',
    'ok gracias',
    'listo gracias',
  ]);
  if (exactIgnore.has(stripped)) return true;

  // Courtesy closure phrase (<= 6 words, no question mark, no error keywords)
  const words = stripped.split(' ').filter(Boolean);
  if (
    !raw.includes('?') &&
    words.length <= 6 &&
    /^(ok|okay|listo|gracias|muchas gracias|excelente|perfecto|entendido|enterado|ya quedo|ya funciono|buenos dias|buenas tardes|buenas noches|saludos|bendiciones)\b/.test(
      stripped,
    ) &&
    !/\b(error|falla|no puedo|no deja|ayuda|problema|bloque|caido|imprim|factura|dte|clave|usuario|sistema|lento|cobro)\b/.test(
      stripped,
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Detects strong customer frustration or critical system outages that MUST escalate
 * immediately to a human technician without automatic AI replies.
 */
export function detectFrustrationOrCriticalSignal(text: string): {
  detected: boolean;
  kind: 'frustrated' | 'critical_outage' | null;
  reason: string;
} {
  const norm = normalizeTextForMatch(text);
  if (!norm) return { detected: false, kind: null, reason: '' };

  const criticalPatterns: RegExp[] = [
    /\bsistema caido\b/,
    /\bservidor caido\b/,
    /\bno podemos facturar\b/,
    /\bestamos parados\b/,
    /\bperdiendo ventas\b/,
    /\bclientes haciendo cola\b/,
    /\bse borro todo\b/,
    /\bse borraron los datos\b/,
    /\bperdida de datos\b/,
    /\bemergencia\b/,
    /\bcolapso\b/,
    /\bninguna caja\b/,
  ];
  for (const rx of criticalPatterns) {
    if (rx.test(norm)) {
      return {
        detected: true,
        kind: 'critical_outage',
        reason: 'Posible falla crítica o bloqueo operativo en el cliente',
      };
    }
  }

  const frustrationPatterns: RegExp[] = [
    /\bnadie responde\b/,
    /\bnadie contesta\b/,
    /\bpesimo servicio\b/,
    /\bmal servicio\b/,
    /\bno sirve\b/,
    /\bestoy molesto\b/,
    /\bestamos molestos\b/,
    /\bharto\b/,
    /\bcansado de\b/,
    /\bcancelar el servicio\b/,
    /\bquitar el sistema\b/,
    /\bno voy a pagar\b/,
    /\bquiero hablar con (un|el) (gerente|encargado|jefe|humano|tecnico)\b/,
    /\bhace horas esperando\b/,
    /\bsiempre lo mismo\b/,
    /\bya van varias veces\b/,
  ];
  for (const rx of frustrationPatterns) {
    if (rx.test(norm)) {
      return {
        detected: true,
        kind: 'frustrated',
        reason: 'Cliente muestra molestia o pide atención humana urgente',
      };
    }
  }

  return { detected: false, kind: null, reason: '' };
}

export function isGroupAllowedByConfig(config: SupportAiConfigRow, groupJid: string): boolean {
  if (!config || config.mode === 'off') return false;
  if (!groupJid || !groupJid.endsWith('@g.us')) return false;
  if (config.group_scope === 'selected') {
    return Array.isArray(config.selected_group_jids) && config.selected_group_jids.includes(groupJid);
  }
  return true;
}

export interface SupportGateInput {
  mode: SupportAiMode;
  confidence: number;
  threshold: number;
  matchedSolution: SupportAiSolutionLite | null;
  aiSaysNeedsHuman: boolean;
  aiReason: string;
  hasFrustrationSignal: boolean;
  frustrationKind: 'frustrated' | 'critical_outage' | null;
  frustrationReason: string;
  humanRepliedRecently: boolean;
  waConnected: boolean;
  autoSentLastHour: number;
  maxAutoPerHour: number;
  groupInCooldown: boolean;
}

export interface SupportGateDecision {
  status: 'draft_ready' | 'auto_queued' | 'needs_tech' | 'ignored';
  escalationKind: SupportAiEscalationKind | null;
  reason: string;
  shouldAutoSend: boolean;
}

/**
 * Pure deterministic Semáforo de Confianza IA:
 * - Frustration / critical outage => ALWAYS immediate silent escalation (`needs_tech`)
 * - Confidence < threshold OR no matched solution OR AI uncertain => ALWAYS silent escalation (`needs_tech`)
 * - Confidence >= threshold + Copilot mode => `draft_ready` (1-click send for tech)
 * - Confidence >= threshold + Auto mode:
 *     - Solution NOT `auto_approved` => silent escalation (`needs_tech`, still attaches suggestion)
 *     - Tech recently replied / WA offline / Anti-ban cap / group cooldown => `draft_ready` (safe fallback)
 *     - Otherwise => `auto_queued` (delayed auto-reply with pre-send human check)
 */
export function evaluateSupportConfidenceGate(input: SupportGateInput): SupportGateDecision {
  if (input.mode === 'off') {
    return { status: 'ignored', escalationKind: null, reason: 'Asistente IA apagado', shouldAutoSend: false };
  }

  if (input.hasFrustrationSignal) {
    return {
      status: 'needs_tech',
      escalationKind: input.frustrationKind || 'frustrated',
      reason: input.frustrationReason || 'Cliente molesto o falla crítica detectada',
      shouldAutoSend: false,
    };
  }

  const threshold = Number.isFinite(input.threshold) ? input.threshold : SUPPORT_AI_DEFAULT_CONFIDENCE_THRESHOLD;
  const conf = Number.isFinite(input.confidence) ? Math.min(1, Math.max(0, input.confidence)) : 0;

  if (!input.matchedSolution || !input.matchedSolution.is_active) {
    return {
      status: 'needs_tech',
      escalationKind: 'new_issue',
      reason: input.aiReason || 'Problema nuevo sin solución guardada en la base',
      shouldAutoSend: false,
    };
  }

  if (input.aiSaysNeedsHuman) {
    return {
      status: 'needs_tech',
      escalationKind: 'confused',
      reason: input.aiReason || 'El mensaje requiere revisión directa de un técnico',
      shouldAutoSend: false,
    };
  }

  if (conf < threshold) {
    return {
      status: 'needs_tech',
      escalationKind: 'low_confidence',
      reason:
        input.aiReason ||
        `Confianza insuficiente (${Math.round(conf * 100)}% < ${Math.round(threshold * 100)}%) para responder automáticamente`,
      shouldAutoSend: false,
    };
  }

  if (input.mode === 'copilot') {
    return {
      status: 'draft_ready',
      escalationKind: null,
      reason: input.aiReason || `Sugerencia lista (${Math.round(conf * 100)}%): ${input.matchedSolution.title}`,
      shouldAutoSend: false,
    };
  }

  // Auto mode requires explicit admin approval on the matched solution
  if (!input.matchedSolution.auto_approved) {
    return {
      status: 'needs_tech',
      escalationKind: 'unapproved_solution',
      reason: `Coincide con "${input.matchedSolution.title}", pero esta guía aún no está aprobada para envío automático`,
      shouldAutoSend: false,
    };
  }

  // Safe anti-ban & human-in-the-loop degradations (never spam or talk over techs)
  if (input.humanRepliedRecently) {
    return {
      status: 'draft_ready',
      escalationKind: null,
      reason: 'Pausa automática porque un técnico respondió recientemente; sugerencia lista en 1 clic',
      shouldAutoSend: false,
    };
  }

  if (!input.waConnected) {
    return {
      status: 'draft_ready',
      escalationKind: null,
      reason: 'WhatsApp desconectado: se guardó como sugerencia para enviar al reconectar',
      shouldAutoSend: false,
    };
  }

  const effectiveCap = Math.min(
    SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP,
    Math.max(1, Math.round(input.maxAutoPerHour || 8)),
  );
  if (input.autoSentLastHour >= effectiveCap || input.groupInCooldown) {
    return {
      status: 'draft_ready',
      escalationKind: null,
      reason: input.groupInCooldown
        ? 'Enfriamiento activo en este grupo: sugerencia lista para envío manual'
        : `Tope anti-ban alcanzado (${input.autoSentLastHour}/${effectiveCap}/h): sugerencia lista para envío manual`,
      shouldAutoSend: false,
    };
  }

  return {
    status: 'auto_queued',
    escalationKind: null,
    reason: input.aiReason || `Envío automático programado (${Math.round(conf * 100)}%): ${input.matchedSolution.title}`,
    shouldAutoSend: true,
  };
}

export function shouldTriggerSupportGroupAi(params: {
  isCatchup: boolean;
  msgAgeMs: number;
  isStaff: boolean;
  fromMe: boolean;
  isGroup: boolean;
  scope: string;
  hasTextOrImage: boolean;
}): boolean {
  if (params.isCatchup) return false;
  if (params.isStaff || params.fromMe) return false;
  if (!params.isGroup) return false;
  if (params.scope !== 'soporte') return false;
  if (!params.hasTextOrImage) return false;
  if (params.msgAgeMs > 15 * 60 * 1000) return false;
  return true;
}

export function normalizeWaPhoneDigits(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 8) return '';
  if (digits.length === 8) return `503${digits}`;
  return digits;
}

export function resolveSupportSlaRecipients(params: {
  configuredUserIds: string[];
  companyMembers: Array<{ id: string; role: string; is_active?: boolean | null; phone?: string | null; full_name?: string | null }>;
}): Array<{ id: string; full_name: string; phone: string }> {
  const activeMembers = (params.companyMembers || []).filter(
    (m) => m && m.is_active !== false && normalizeWaPhoneDigits(m.phone),
  );
  const byId = new Map(activeMembers.map((m) => [m.id, m]));

  const chosen: typeof activeMembers = [];
  for (const uid of params.configuredUserIds || []) {
    const member = byId.get(uid);
    if (member) chosen.push(member);
  }

  // Dynamic fallback ONLY if the company left sla_notify_user_ids empty -> notify active company_admins
  if (chosen.length === 0) {
    for (const m of activeMembers) {
      if (m.role === 'company_admin') chosen.push(m);
    }
  }

  const deduped: Array<{ id: string; full_name: string; phone: string }> = [];
  const seenPhones = new Set<string>();
  for (const m of chosen) {
    const phone = normalizeWaPhoneDigits(m.phone);
    if (!phone || seenPhones.has(phone)) continue;
    seenPhones.add(phone);
    deduped.push({
      id: m.id,
      full_name: String(m.full_name || 'Soporte').trim(),
      phone,
    });
  }
  return deduped;
}

export function resolveBridgeWaState(wdVal: any, healVal: any): string {
  const wdAt = wdVal?.checked_at ? new Date(wdVal.checked_at).getTime() : 0;
  const healAt = healVal?.at ? new Date(healVal.at).getTime() : 0;
  if (healAt > wdAt && healVal?.connection_after) return String(healVal.connection_after);
  if (wdVal?.connection_state) return String(wdVal.connection_state);
  if (healVal?.connection_after) return String(healVal.connection_after);
  return 'open';
}
