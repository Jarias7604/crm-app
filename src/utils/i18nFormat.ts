import { format as dateFnsFormat } from 'date-fns';
import { es as esLocale, enUS as enLocale } from 'date-fns/locale';
import i18n from '../i18n';

export function getActiveLang(langOverride?: string): 'es' | 'en' {
    const raw = (langOverride || i18n.language || 'es').toLowerCase();
    return raw.startsWith('en') ? 'en' : 'es';
}

export function isEnglish(langOverride?: string): boolean {
    return getActiveLang(langOverride) === 'en';
}

export function getIntlLocale(langOverride?: string): string {
    return isEnglish(langOverride) ? 'en-US' : 'es-SV';
}

export function getDateFnsLocale(langOverride?: string) {
    return isEnglish(langOverride) ? enLocale : esLocale;
}

export function formatLocalizedDate(
    value: Date | string | number | null | undefined,
    pattern?: string,
    langOverride?: string
): string {
    if (!value) return '—';
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    const en = isEnglish(langOverride);
    const fmt = pattern || (en ? 'MMM dd, yyyy' : 'dd MMM yyyy');
    return dateFnsFormat(d, fmt, { locale: getDateFnsLocale(langOverride) });
}

export function formatLocalizedDateTime(
    value: Date | string | number | null | undefined,
    langOverride?: string
): string {
    if (!value) return '—';
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(getIntlLocale(langOverride), {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}
