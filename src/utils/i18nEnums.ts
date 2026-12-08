// Safe UI label translators for database-backed enums.
// IMPORTANT: Never alter database values ('Prospecto', 'En seguimiento', 'Cerrado', etc.) —
// only translate the human-readable UI label displayed to the user.

const LEAD_STATUS_EN: Record<string, string> = {
    'Prospecto': 'Prospect',
    'Llamada fría': 'Cold Call',
    'En Nutrición': 'Nurturing',
    'Lead calificado': 'Qualified Lead',
    'En seguimiento': 'Follow-up',
    'Negociación': 'Negotiation',
    'Cerrado': 'Closed Won',
    'Cliente': 'Client',
    'Perdido': 'Lost',
    'Erróneo': 'Invalid',
};

const LEAD_PRIORITY_EN: Record<string, string> = {
    very_high: 'Very High',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
};

const LEAD_PRIORITY_ES: Record<string, string> = {
    very_high: 'Muy Alta',
    high: 'Alta',
    medium: 'Media',
    low: 'Baja',
};

const LEAD_SOURCE_EN: Record<string, string> = {
    facebook_ads: 'Facebook Ads',
    whatsapp: 'WhatsApp',
    redes_sociales: 'Social Media',
    referidos: 'Referrals',
    sitio_web: 'Website',
    visita_campo: 'Field Visit',
    llamada_fria: 'Cold Call',
    evento: 'Event',
    otro: 'Other',
    google_sheets: 'Google Sheets',
};

const ACTION_TYPE_EN: Record<string, string> = {
    call: 'Call',
    email: 'Email',
    meeting: 'Meeting',
    whatsapp: 'WhatsApp',
    other: 'Other',
};

const ACTION_TYPE_ES: Record<string, string> = {
    call: 'Llamada',
    email: 'Correo',
    meeting: 'Reunión',
    whatsapp: 'WhatsApp',
    other: 'Otro',
};

export function translateLeadStatusLabel(status: string | null | undefined, lang: string = 'es'): string {
    const raw = String(status || '').trim();
    if (!raw) return '';
    if (lang.toLowerCase().startsWith('en')) {
        return LEAD_STATUS_EN[raw] || raw;
    }
    return raw;
}

export function translateLeadPriorityLabel(priority: string | null | undefined, lang: string = 'es'): string {
    const raw = String(priority || '').trim().toLowerCase();
    if (!raw) return '';
    return lang.toLowerCase().startsWith('en')
        ? LEAD_PRIORITY_EN[raw] || raw
        : LEAD_PRIORITY_ES[raw] || raw;
}

export function translateLeadSourceLabel(source: string | null | undefined, lang: string = 'es'): string {
    const raw = String(source || '').trim();
    if (!raw) return '';
    if (lang.toLowerCase().startsWith('en')) {
        return LEAD_SOURCE_EN[raw.toLowerCase()] || raw;
    }
    return raw;
}

export function translateFollowUpActionLabel(action: string | null | undefined, lang: string = 'es'): string {
    const raw = String(action || '').trim().toLowerCase();
    if (!raw) return '';
    return lang.toLowerCase().startsWith('en')
        ? ACTION_TYPE_EN[raw] || raw
        : ACTION_TYPE_ES[raw] || raw;
}
