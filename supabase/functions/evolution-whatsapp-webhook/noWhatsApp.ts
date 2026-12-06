// Pure helpers for the "Sin WhatsApp – Llamar" flow (WhatsApp answered exists:false).
// Professional rule: a number without a WhatsApp account is NOT an erroneous lead —
// the advisor can still call it. We never touch leads.status here.

export const NO_WHATSAPP_DELIVERY_ERROR = 'Sin cuenta de WhatsApp';
export const NO_WHATSAPP_SESSION_REASON = 'Número sin cuenta de WhatsApp (exists:false)';
export const NO_WHATSAPP_CLOSABLE_SESSION_STATUSES = [
  'active',
  'pending_first_touch',
  'waiting_reply',
  'draft_pending',
  'paused',
];

export function isExistsFalseError(errorText?: string | null): boolean {
  return /"exists"\s*:\s*false/i.test(String(errorText || ''));
}

/** "50376606262@s.whatsapp.net" -> "+503 7660-6262"; other countries -> "+<digits>". */
export function formatWaPhoneForHumans(raw?: string | null): string {
  const d = String(raw || '').split('@')[0].replace(/\D/g, '');
  if (!d) return 'este número';
  if (d.length === 11 && d.startsWith('503')) return `+503 ${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `+${d}`;
}

export function buildNoWhatsAppSystemNote(raw?: string | null): string {
  return `Sistema: WhatsApp confirmó que ${formatWaPhoneForHumans(raw)} no tiene cuenta. IA pausada. Llamar por teléfono.`;
}

/** Ticket metadata after exists:false. Keeps wa_lead_status untouched (Lead = source of truth). */
export function buildNoWhatsAppTicketMeta(curMeta: Record<string, any>, nowIso: string): Record<string, any> {
  return {
    ...curMeta,
    wa_delivery_error: NO_WHATSAPP_DELIVERY_ERROR,
    wa_no_account: true,
    wa_no_account_at: curMeta.wa_no_account_at || nowIso,
    ai_qualifier_active: false,
    wa_attended_at: nowIso,
  };
}

/** Ticket metadata after a real successful send: the number does have WhatsApp now. */
export function clearNoWhatsAppTicketMeta(curMeta: Record<string, any>): Record<string, any> {
  const next = { ...curMeta };
  delete next.wa_delivery_error;
  delete next.wa_no_account;
  delete next.wa_no_account_at;
  delete next.wa_no_account_notified_at;
  return next;
}
