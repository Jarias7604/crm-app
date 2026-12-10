import { getLocalDayKey } from './followUpStatus';
import { getLeadStatusCategory, isCancelledFollowUp, isTerminalLeadStatus } from './leadLifecycle';
import { DEFAULT_TIMEZONE, formatTimeInZone } from './timezone';

const ES_MONTHS_SHORT = [
    'ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN',
    'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC',
];

const ES_MONTHS_LOWER = [
    'ene', 'feb', 'mar', 'abr', 'may', 'jun',
    'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

const ES_WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EXPLICIT_SCHEDULED_TS_REGEX = /T\d{2}:\d{2}:00(\.0+)?(Z|[+-]\d{2}(:?\d{2})?)?$/i;
const MIDNIGHT_OR_NOON_SENTINEL_REGEX = /T(00|12):00:00(\.0+)?$/i;

export type NextFollowUpTone = 'none' | 'overdue' | 'today' | 'tomorrow' | 'upcoming';

export interface NextFollowUpDisplay {
    hasDate: boolean;
    dateLabel: string;
    timeLabel: string | null;
    badgeLabel: string | null;
    tone: NextFollowUpTone;
    scheduledDay: string | null;
    diffDays: number | null;
}

export interface LastActivityDisplay {
    hasDate: boolean;
    dateLabel: string;
    relLabel: string;
    tone: 'fresh' | 'warn' | 'stale' | 'none';
    localDay: string | null;
    hoursAgo: number;
}

export interface NextTriggerFollowUpRecord {
    id?: string | null;
    date?: string | null;
    notes?: string | null;
    action_type?: string | null;
    completed?: boolean | null;
    cancelled_at?: string | null;
    cancelled_reason?: string | null;
    assigned_to?: string | null;
    assigned_profile?: { full_name?: string | null; email?: string | null } | null;
    profiles?: { full_name?: string | null; email?: string | null } | null;
    meet_link?: string | null;
    calendar_html_link?: string | null;
}

export interface NextTriggerDisplay {
    hasTrigger: boolean;
    statusType: 'upcoming' | 'today' | 'overdue' | 'none' | 'closed_won' | 'closed_lost' | 'closed_discarded';
    statusBadge: string;
    relativeLabel: string;
    formattedDate: string;
    formattedTime: string | null;
    actionLabel: string;
    notes: string;
    assigneeName: string | null;
    meetUrl: string | null;
    scheduledDay: string | null;
    activeFollowUpId: string | null;
    activeFollowUpDate: string | null;
    activeFollowUpActionType: string | null;
}

export function dayKeyToUtcDayIndex(dayKey: string): number {
    const [y, m, d] = dayKey.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Pure calendar-day arithmetic on a YYYY-MM-DD key.
 * Uses UTC noon internally so negative/positive browser offsets NEVER shift the result.
 */
export function addDaysToDayKey(dayKey: string, deltaDays: number): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    if (!y || !m || !d) return dayKey;
    const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
    const yy = shifted.getUTCFullYear();
    const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(shifted.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

export function formatDayKeySpanishShort(dayKey: string): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    if (!y || !m || !d) return '—';
    const mon = ES_MONTHS_SHORT[m - 1] || '';
    return `${String(d).padStart(2, '0')} ${mon} ${y}`;
}

export function formatDayKeySpanishCompact(dayKey: string): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    if (!y || !m || !d) return '—';
    const mon = ES_MONTHS_LOWER[m - 1] || '';
    return `${String(d).padStart(2, '0')} ${mon}`;
}

export function formatDayKeySpanishWeekday(dayKey: string): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    if (!y || !m || !d) return 'No agendado';
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const wd = ES_WEEKDAYS_SHORT[dt.getUTCDay()] || '';
    const mon = ES_MONTHS_LOWER[m - 1] || '';
    return `${wd} ${String(d).padStart(2, '0')} de ${mon}, ${y}`;
}

/**
 * Formats any ISO timestamp, bare YYYY-MM-DD, or Date strictly in the company's IANA timezone.
 * Eliminates UTC `.substring(0, 10)` off-by-one-day bugs after 6:00 PM El Salvador / 7:00 PM EST.
 */
export function formatDateInCompanyZone(
    input: string | Date | null | undefined,
    ianaTimezone: string = DEFAULT_TIMEZONE,
    style: 'short_upper' | 'day_month' | 'weekday_full' | 'ymd' = 'short_upper',
): string {
    const tz = ianaTimezone?.trim() || DEFAULT_TIMEZONE;
    const dayKey = getLocalDayKey(input, tz);
    if (!dayKey) return '—';
    if (style === 'ymd') return dayKey;
    if (style === 'day_month') return formatDayKeySpanishCompact(dayKey);
    if (style === 'weekday_full') return formatDayKeySpanishWeekday(dayKey);
    return formatDayKeySpanishShort(dayKey);
}

/**
 * Determines whether a stored follow-up string carries an explicit clock time
 * (as opposed to a date-only YYYY-MM-DD or synthetic noon/midnight placeholder).
 */
export function isExplicitTimeTimestamp(raw: string | null | undefined): boolean {
    if (!raw) return false;
    const trimmed = String(raw).trim();
    if (!trimmed || DATE_ONLY_REGEX.test(trimmed)) return false;
    if (!trimmed.includes('T') && !trimmed.includes(' ')) return false;
    if (MIDNIGHT_OR_NOON_SENTINEL_REGEX.test(trimmed)) return false;
    return true;
}

/**
 * Accepts date-only values AND real scheduled timestamps (including PostgreSQL `+00:00`
 * and `Z` formats with `:00` seconds), while still filtering legacy auto-campaign
 * sub-second timestamps (non-zero seconds like `:47.182Z`).
 */
export function isValidScheduledNextFollowUpRaw(raw: string | null | undefined): boolean {
    if (!raw) return false;
    const trimmed = String(raw).trim();
    if (!trimmed) return false;
    if (DATE_ONLY_REGEX.test(trimmed)) return true;
    const normalized = trimmed.includes(' ') && !trimmed.includes('T')
        ? trimmed.replace(' ', 'T')
        : trimmed;
    if (!normalized.includes('T')) return false;
    return EXPLICIT_SCHEDULED_TS_REGEX.test(normalized);
}

/**
 * Formats an event timestamp (date + 12h/24h time) strictly in the company's IANA timezone.
 */
export function formatDateTimeInCompanyZone(
    input: string | Date | null | undefined,
    ianaTimezone: string = DEFAULT_TIMEZONE,
    options?: { includeYear?: boolean; use12h?: boolean },
): string {
    if (!input) return 'Sin fecha';
    const tz = ianaTimezone?.trim() || DEFAULT_TIMEZONE;
    const rawStr = typeof input === 'string' ? input.trim() : input.toISOString();
    const dayKey = getLocalDayKey(input, tz);
    if (!dayKey) return 'Sin fecha';
    const datePart = options?.includeYear
        ? formatDayKeySpanishShort(dayKey).toLowerCase()
        : formatDayKeySpanishCompact(dayKey);

    if (typeof input === 'string' && !isExplicitTimeTimestamp(rawStr)) {
        return datePart;
    }

    try {
        const timePart = formatTimeInZone(rawStr, tz, options?.use12h ?? true);
        return timePart ? `${datePart} · ${timePart}` : datePart;
    } catch {
        return datePart;
    }
}

/**
 * Formats a lead's `last_follow_up_at` for the Leads table column `ÚLTIMO SEGUIMIENTO`
 * strictly in the company's IANA timezone (fixing the UTC-next-day bug after 6:00 PM SV).
 */
export function formatLastActivityDisplay(
    lastFollowUpAt: string | null | undefined,
    ianaTimezone: string = DEFAULT_TIMEZONE,
    now: Date = new Date(),
): LastActivityDisplay {
    const tz = ianaTimezone?.trim() || DEFAULT_TIMEZONE;
    if (!lastFollowUpAt) {
        return {
            hasDate: false,
            dateLabel: '—',
            relLabel: '',
            tone: 'none',
            localDay: null,
            hoursAgo: Infinity,
        };
    }

    const parsed = new Date(lastFollowUpAt);
    const localDay = getLocalDayKey(lastFollowUpAt, tz);
    if (Number.isNaN(parsed.getTime()) || !localDay) {
        return {
            hasDate: false,
            dateLabel: '—',
            relLabel: '',
            tone: 'none',
            localDay: null,
            hoursAgo: Infinity,
        };
    }

    const diffMs = Math.max(0, now.getTime() - parsed.getTime());
    const hoursAgo = Math.floor(diffMs / 3_600_000);
    const todayDay = getLocalDayKey(now, tz) || localDay;
    const daysAgoCalendar = Math.max(0, dayKeyToUtcDayIndex(todayDay) - dayKeyToUtcDayIndex(localDay));

    let relLabel: string;
    if (hoursAgo < 1) {
        relLabel = 'Hace menos de 1h';
    } else if (daysAgoCalendar === 0) {
        relLabel = `Hoy · hace ${hoursAgo}h`;
    } else if (daysAgoCalendar === 1) {
        relLabel = hoursAgo < 24 ? `Ayer · hace ${hoursAgo}h` : 'Ayer';
    } else {
        relLabel = `Hace ${daysAgoCalendar}d`;
    }

    const tone: LastActivityDisplay['tone'] =
        hoursAgo < 24 ? 'fresh' : hoursAgo < 48 ? 'warn' : 'stale';

    return {
        hasDate: true,
        dateLabel: formatDayKeySpanishShort(localDay),
        relLabel,
        tone,
        localDay,
        hoursAgo,
    };
}

/**
 * Returns a human-readable short timezone label (e.g. "El Salvador (UTC-6)") for UI clarity.
 */
export function getShortTimezoneLabel(ianaTimezone: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
    const tz = ianaTimezone?.trim() || DEFAULT_TIMEZONE;
    const city = tz.includes('/') ? tz.split('/').pop()!.replace(/_/g, ' ') : tz;
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            timeZoneName: 'shortOffset',
        }).formatToParts(now);
        const offset = parts.find((p) => p.type === 'timeZoneName')?.value?.replace('GMT', 'UTC') || '';
        return offset ? `${city} (${offset})` : city;
    } catch {
        return city;
    }
}

/**
 * Single Source of Truth for the Lead Detail Panel `NEXT TRIGGER` banner & card.
 * Guarantees 100% alignment with `LeadTable` (`formatNextFollowUpDisplay`) and `Calendar`:
 * - Always computes today/tomorrow/overdue via calendar-day diff in `companyTimezone`
 *   (fixes both the 1-hour browser-TZ mismatch AND the `Math.round` afternoon bug).
 * - Accepts PostgreSQL `+00:00` timestamps cleanly (fixes silent `null` drop on `next_followup_date`).
 * - Exposes `activeFollowUpId` & `activeFollowUpDate` so "Reprogramar" supersedes cleanly.
 */
export function computeNextTriggerDisplay(params: {
    lead: {
        status?: string | null;
        next_followup_date?: string | null;
        next_followup_assignee?: string | null;
        assigned_to?: string | null;
        next_action_notes?: string | null;
        internal_won_date?: string | null;
        lost_notes?: string | null;
    };
    followUps: NextTriggerFollowUpRecord[];
    callActivities?: Array<{ notes?: string | null }>;
    teamMembers?: Array<{ id?: string; full_name?: string | null; email?: string | null }>;
    lossReasonLabel?: string | null;
    isAutoCampaignNote?: (notes?: string | null) => boolean;
    isAutoIntakeNote?: (notes?: string | null) => boolean;
    ianaTimezone?: string;
    now?: Date;
}): NextTriggerDisplay {
    const {
        lead,
        followUps,
        callActivities = [],
        teamMembers = [],
        lossReasonLabel = null,
        isAutoCampaignNote = () => false,
        isAutoIntakeNote = () => false,
        ianaTimezone = DEFAULT_TIMEZONE,
        now = new Date(),
    } = params;

    const tz = ianaTimezone?.trim() || DEFAULT_TIMEZONE;
    const todayDay = getLocalDayKey(now, tz) || getLocalDayKey(new Date(), DEFAULT_TIMEZONE) || '';
    const leadLifecycleCategory = getLeadStatusCategory(lead.status);
    const isTerminalLead = isTerminalLeadStatus(lead.status);

    const toSortMs = (raw?: string | null): number => {
        if (!raw) return 0;
        const trimmed = String(raw).trim();
        const normalized = DATE_ONLY_REGEX.test(trimmed) ? `${trimmed}T12:00:00Z` : trimmed;
        const ms = new Date(normalized).getTime();
        return Number.isNaN(ms) ? 0 : ms;
    };

    const sortedFollowUps = [...(followUps || [])]
        .filter((f) => f && f.date && !isAutoCampaignNote(f.notes) && !isCancelledFollowUp(f))
        .sort((a, b) => toSortMs(a.date) - toSortMs(b.date));

    // 1. Earliest pending follow-up for today or future in company timezone
    const upcomingFu = sortedFollowUps.find((f) => {
        if (f.completed) return false;
        const dayKey = getLocalDayKey(f.date, tz);
        return Boolean(dayKey && todayDay && dayKey >= todayDay);
    });

    // Terminal statuses never display red overdue warnings
    if (isTerminalLead && !(leadLifecycleCategory === 'won' && upcomingFu)) {
        if (leadLifecycleCategory === 'won') {
            const wonDateFormatted = lead.internal_won_date
                ? formatDateInCompanyZone(lead.internal_won_date, tz, 'short_upper')
                : null;
            const validWonDate = wonDateFormatted && wonDateFormatted !== '—' ? wonDateFormatted : null;
            return {
                hasTrigger: false,
                statusType: 'closed_won',
                statusBadge: 'CICLO GANADO · SIN SEGUIMIENTO COMERCIAL PENDIENTE',
                relativeLabel: validWonDate ? `Cerrado ${validWonDate}` : String(lead.status || 'Cerrado'),
                formattedDate: validWonDate || 'Ciclo cerrado',
                formattedTime: null,
                actionLabel: '✅ Cliente ganado — agenda comercial cerrada',
                notes: lead.next_action_notes || 'Sin seguimiento comercial pendiente. Si deseas agendar entrega u onboarding, usa + Post-venta.',
                assigneeName: null,
                meetUrl: null,
                scheduledDay: null,
                activeFollowUpId: null,
                activeFollowUpDate: null,
                activeFollowUpActionType: null,
            };
        }
        if (leadLifecycleCategory === 'lost') {
            return {
                hasTrigger: false,
                statusType: 'closed_lost',
                statusBadge: 'CICLO CERRADO (PERDIDO) · SIN SEGUIMIENTO REQUERIDO',
                relativeLabel: lossReasonLabel || 'Perdido',
                formattedDate: 'Sin seguimiento requerido',
                formattedTime: null,
                actionLabel: lossReasonLabel ? `Motivo: ${lossReasonLabel}` : 'Trato marcado como perdido',
                notes: lead.lost_notes || 'Prospecto marcado como perdido. Los seguimientos pendientes fueron cerrados automáticamente.',
                assigneeName: null,
                meetUrl: null,
                scheduledDay: null,
                activeFollowUpId: null,
                activeFollowUpDate: null,
                activeFollowUpActionType: null,
            };
        }
        return {
            hasTrigger: false,
            statusType: 'closed_discarded',
            statusBadge: 'CONTACTO DESCARTADO (ERRÓNEO) · EXCLUIDO DE AGENDA',
            relativeLabel: 'Descartado',
            formattedDate: 'Excluido de seguimiento',
            formattedTime: null,
            actionLabel: '⚠️ Contacto erróneo / inválido',
            notes: lead.lost_notes || 'Contacto descartado como erróneo. Excluido automáticamente de agenda y campañas.',
            assigneeName: null,
            meetUrl: null,
            scheduledDay: null,
            activeFollowUpId: null,
            activeFollowUpDate: null,
            activeFollowUpActionType: null,
        };
    }

    // 2. Fallback to lead.next_followup_date (now properly accepting PostgreSQL +00:00!) or latest pending follow-up
    const rawLeadNext = String(lead.next_followup_date || '').trim();
    const validLeadNext = isValidScheduledNextFollowUpRaw(rawLeadNext) ? rawLeadNext : null;
    const latestPendingFu = [...sortedFollowUps].reverse().find((f) => !f.completed) || null;
    const latestScheduledFu = latestPendingFu || (sortedFollowUps.length > 0 ? sortedFollowUps[sortedFollowUps.length - 1] : null);

    let rawDateStr = '';
    let targetFu: NextTriggerFollowUpRecord | null = null;

    if (upcomingFu && upcomingFu.date) {
        rawDateStr = String(upcomingFu.date);
        targetFu = upcomingFu;
    } else if (validLeadNext) {
        const leadNextMs = toSortMs(validLeadNext);
        const latestFuMs = latestPendingFu ? toSortMs(latestPendingFu.date) : 0;
        if (!latestPendingFu || leadNextMs >= latestFuMs) {
            rawDateStr = validLeadNext;
            targetFu = latestPendingFu && getLocalDayKey(validLeadNext, tz) === getLocalDayKey(latestPendingFu.date, tz)
                ? latestPendingFu
                : null;
        } else {
            rawDateStr = String(latestPendingFu.date || '');
            targetFu = latestPendingFu;
        }
    } else if (latestPendingFu?.date) {
        rawDateStr = String(latestPendingFu.date);
        targetFu = latestPendingFu;
    }

    const scheduledDay = rawDateStr ? getLocalDayKey(rawDateStr, tz) : null;
    const hasExplicitTime = isExplicitTimeTimestamp(rawDateStr);

    let statusType: NextTriggerDisplay['statusType'] = 'none';
    let statusBadge = 'Sin Próximo Seguimiento Agendado';
    let relativeLabel = '';

    if (scheduledDay && todayDay) {
        const diffDays = dayKeyToUtcDayIndex(scheduledDay) - dayKeyToUtcDayIndex(todayDay);
        if (diffDays === 0) {
            statusType = 'today';
            statusBadge = leadLifecycleCategory === 'won' ? 'POST-VENTA / ONBOARDING HOY' : 'PROGRAMADO PARA HOY';
            relativeLabel = 'Hoy';
        } else if (diffDays > 0) {
            statusType = 'upcoming';
            statusBadge = leadLifecycleCategory === 'won' ? 'POST-VENTA / ONBOARDING AGENDADO' : 'PRÓXIMA CITA / SEGUIMIENTO AGENDADO';
            relativeLabel = diffDays === 1 ? 'Mañana' : `En ${diffDays} días`;
        } else {
            statusType = 'overdue';
            statusBadge = 'SEGUIMIENTO VENCIDO · REQUIERE REAGENDAR';
            const overdueDays = Math.abs(diffDays);
            relativeLabel = overdueDays === 1 ? 'Ayer' : `Hace ${overdueDays} días`;
        }
    }

    const formattedDate = scheduledDay ? formatDayKeySpanishWeekday(scheduledDay) : 'No agendado';
    let formattedTime: string | null = null;
    if (scheduledDay && hasExplicitTime) {
        try {
            formattedTime = formatTimeInZone(rawDateStr, tz, true) || null;
        } catch {
            formattedTime = null;
        }
    }

    const effectiveFu = targetFu || latestScheduledFu;
    const rawActionType = effectiveFu?.action_type || 'call';
    const fallbackLeadNote =
        !targetFu && isAutoIntakeNote(lead.next_action_notes)
            ? ''
            : String(lead.next_action_notes || '');
    const combinedNotes = String(targetFu?.notes || fallbackLeadNote || callActivities[0]?.notes || '').trim();
    const isMeetingNote = /reuni[oó]n|demo|meet|zoom|presentaci[oó]n|entrega/i.test(combinedNotes);
    const actionLabel =
        rawActionType === 'meeting' || isMeetingNote
            ? '🎥 Reunión / Compromiso Agendado'
            : rawActionType === 'whatsapp'
                ? '💬 Seguimiento por WhatsApp'
                : rawActionType === 'email'
                    ? '✉️ Seguimiento por Correo'
                    : '📞 Llamada de Seguimiento';

    const assigneeId = effectiveFu?.assigned_to || lead.next_followup_assignee || lead.assigned_to;
    const memberMatch = Array.isArray(teamMembers) ? teamMembers.find((m) => m?.id === assigneeId) : null;
    const assigneeName =
        effectiveFu?.assigned_profile?.full_name ||
        effectiveFu?.profiles?.full_name ||
        memberMatch?.full_name ||
        (typeof memberMatch?.email === 'string' ? memberMatch.email.split('@')[0] : null) ||
        null;

    const meetUrl = effectiveFu?.meet_link || effectiveFu?.calendar_html_link || null;

    return {
        hasTrigger: Boolean(scheduledDay),
        statusType,
        statusBadge,
        relativeLabel,
        formattedDate,
        formattedTime,
        actionLabel,
        notes: combinedNotes || 'Sin nota de acuerdo registrada para el próximo contacto.',
        assigneeName,
        meetUrl,
        scheduledDay,
        activeFollowUpId: upcomingFu?.id ? String(upcomingFu.id) : (targetFu && !targetFu.completed && targetFu.id ? String(targetFu.id) : null),
        activeFollowUpDate: rawDateStr || null,
        activeFollowUpActionType: effectiveFu?.action_type || null,
    };
}

/**
 * Formats a lead's `next_followup_date` for the Leads table column `PRÓXIMO SEGUIMIENTO`.
 * Strictly aligns with Arias CRM's company-timezone 11:59 p.m. full-day rule and terminal status closure rules:
 * - Closed / Lost / Erroneous leads never display misleading overdue badges (`—`).
 * - Active leads scheduled for today remain valid until 23:59:59 (`Hoy`).
 * - Active leads strictly before today (`diffDays < 0`) highlight in red (`Vencido`).
 */
export function formatNextFollowUpDisplay(
    lead: { next_followup_date?: string | null; status?: string | null },
    ianaTimezone: string = DEFAULT_TIMEZONE,
    now: Date = new Date(),
): NextFollowUpDisplay {
    const tz = ianaTimezone?.trim() || DEFAULT_TIMEZONE;
    const raw = lead?.next_followup_date ? String(lead.next_followup_date).trim() : '';

    if (!raw || isTerminalLeadStatus(lead?.status)) {
        return {
            hasDate: false,
            dateLabel: '—',
            timeLabel: null,
            badgeLabel: null,
            tone: 'none',
            scheduledDay: null,
            diffDays: null,
        };
    }

    const scheduledDay = getLocalDayKey(raw, tz);
    if (!scheduledDay) {
        return {
            hasDate: false,
            dateLabel: '—',
            timeLabel: null,
            badgeLabel: null,
            tone: 'none',
            scheduledDay: null,
            diffDays: null,
        };
    }

    const todayDay = getLocalDayKey(now, tz) || scheduledDay;
    const diffDays = dayKeyToUtcDayIndex(scheduledDay) - dayKeyToUtcDayIndex(todayDay);
    const dateLabel = formatDayKeySpanishShort(scheduledDay);

    let timeLabel: string | null = null;
    if (!DATE_ONLY_REGEX.test(raw)) {
        try {
            const formatted = formatTimeInZone(raw, tz, true);
            if (formatted) timeLabel = formatted;
        } catch {
            timeLabel = null;
        }
    }

    let tone: NextFollowUpTone;
    let badgeLabel: string;

    if (diffDays < 0) {
        tone = 'overdue';
        badgeLabel = diffDays === -1 ? 'Vencido ayer' : `Vencido ${Math.abs(diffDays)}d`;
    } else if (diffDays === 0) {
        tone = 'today';
        badgeLabel = timeLabel ? `Hoy · ${timeLabel}` : 'Hoy';
    } else if (diffDays === 1) {
        tone = 'tomorrow';
        badgeLabel = timeLabel ? `Mañana · ${timeLabel}` : 'Mañana';
    } else {
        tone = 'upcoming';
        badgeLabel = `En ${diffDays}d`;
    }

    return {
        hasDate: true,
        dateLabel,
        timeLabel,
        badgeLabel,
        tone,
        scheduledDay,
        diffDays,
    };
}

/**
 * Date-aware comparator for Leads table follow-up columns (`next_followup_date` & `last_follow_up_at`).
 * ALWAYS keeps empty/unscheduled/terminal leads at the bottom regardless of sort direction (`asc` / `desc`).
 */
export function compareLeadFollowUpDates(
    leadA: { next_followup_date?: string | null; last_follow_up_at?: string | null; status?: string | null },
    leadB: { next_followup_date?: string | null; last_follow_up_at?: string | null; status?: string | null },
    field: 'next_followup_date' | 'last_follow_up_at',
    direction: 'asc' | 'desc',
): number {
    const getMs = (lead: typeof leadA): number | null => {
        if (field === 'next_followup_date' && isTerminalLeadStatus(lead?.status)) {
            return null;
        }
        const raw = lead?.[field];
        if (!raw) return null;
        const normalized = DATE_ONLY_REGEX.test(String(raw).trim()) ? `${String(raw).trim()}T12:00:00Z` : String(raw);
        const ms = new Date(normalized).getTime();
        return Number.isNaN(ms) ? null : ms;
    };

    const msA = getMs(leadA);
    const msB = getMs(leadB);

    if (msA === null && msB === null) return 0;
    if (msA === null) return 1; // Always push empty/terminal rows to the bottom
    if (msB === null) return -1;

    return direction === 'asc' ? msA - msB : msB - msA;
}

/**
 * Inserts `next_followup_date` directly to the right of `last_follow_up_at`
 * so existing users with saved `localStorage` column order/visibility immediately
 * see both follow-up columns side-by-side without losing their custom layout.
 */
export function insertNextFollowUpColumnInOrder(
    cols: string[],
    options?: { allowInsert?: boolean },
): string[] {
    if (options?.allowInsert === false || cols.includes('next_followup_date')) {
        return cols;
    }
    const next = [...cols];
    const anchorIdx = next.indexOf('last_follow_up_at');
    if (anchorIdx >= 0) {
        next.splice(anchorIdx + 1, 0, 'next_followup_date');
    } else {
        const createdIdx = next.indexOf('created_at');
        if (createdIdx >= 0) next.splice(createdIdx, 0, 'next_followup_date');
        else next.push('next_followup_date');
    }
    return next;
}
