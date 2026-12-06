export const EARLY_UNTOUCHED_LEAD_STATUSES = [
    '',
    'Prospecto',
    'Llamada fría',
    'En Nutrición',
] as const;

export const PROTECTED_LEAD_STATUSES = ['Cliente', 'Cerrado'] as const;

export const DISCARD_LEAD_STATUSES = ['Perdido', 'Erróneo'] as const;

export const ALLOWED_LEAD_STATUSES = [
    'Prospecto',
    'Llamada fría',
    'En Nutrición',
    'Lead calificado',
    'En seguimiento',
    'Cotizado',
    'Negociación',
    'En Negociación',
    'Cerrado',
    'Cliente',
    'Perdido',
    'Erróneo',
] as const;

export function canAutoMarkLeadErroneo(status?: string | null): boolean {
    const clean = String(status || '').trim();
    return (EARLY_UNTOUCHED_LEAD_STATUSES as readonly string[]).includes(clean);
}

export function shouldPauseAiOnLeadStatus(status?: string | null): boolean {
    const clean = String(status || '').trim();
    return clean === 'Perdido' || clean === 'Erróneo' || clean === 'Cliente' || clean === 'Cerrado';
}

export function resolveCircleLeadStatus(input: {
    leadStatus?: string | null;
    metaLeadStatus?: string | null;
    isNonWaError: boolean;
    hasManualOverride?: boolean;
}): string | null {
    const lead = String(input.leadStatus || '').trim() || null;
    const meta = String(input.metaLeadStatus || '').trim() || null;

    // 1. Real lead stages (Perdido, En seguimiento, Cotizado, Cliente, Cerrado, etc.)
    // are the single source of truth and must NEVER be hijacked back to Erróneo.
    if (lead && !canAutoMarkLeadErroneo(lead)) {
        return lead;
    }

    // 2. If an agent explicitly overrode the stage from CRM/Chat, honor it.
    if (input.hasManualOverride) {
        return lead || meta;
    }

    // 3. "Sin WhatsApp" (exists:false) is NOT a stage: a number without WhatsApp can still be
    // called, so the lead keeps its real stage and the UI shows the "Sin WhatsApp – Llamar" label.
    // (isNonWaError is kept in the signature for backwards compatibility only.)
    return lead || meta;
}

/** True when WhatsApp confirmed the number has no account and the client never wrote back. */
export function isSinWhatsAppLlamar(input: {
    noAccountFlag?: boolean | null;
    deliveryError?: string | null;
    existsFalseDetected?: boolean | null;
    hasClientLine: boolean;
}): boolean {
    if (input.hasClientLine) return false;
    return Boolean(input.noAccountFlag || String(input.deliveryError || '').trim() || input.existsFalseDetected);
}

export const SIN_WHATSAPP_LABEL = 'Sin WhatsApp – Llamar';

/** "50376606262" / "+503 7660 6262" -> "+503 7660-6262"; other countries -> "+<digits>". */
export function formatPhoneForHumans(raw?: string | null): string {
    const d = String(raw || '').split('@')[0].replace(/\D/g, '');
    if (!d) return '';
    if (d.length === 11 && d.startsWith('503')) return `+503 ${d.slice(3, 7)}-${d.slice(7)}`;
    if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4)}`;
    return `+${d}`;
}

/** tel: href (keeps the number exactly as stored; adds "+" only when it already has a country code). */
export function buildTelHref(raw?: string | null): string {
    const d = String(raw || '').split('@')[0].replace(/\D/g, '');
    if (!d) return '';
    return d.length > 8 ? `tel:+${d}` : `tel:${d}`;
}
export const SIN_WHATSAPP_TOOLTIP =
    'WhatsApp confirmó que este número no tiene cuenta. La IA se pausó. Llama al cliente por teléfono.';
