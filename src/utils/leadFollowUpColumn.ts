import { getLocalDayKey } from './followUpStatus';
import { isTerminalLeadStatus } from './leadLifecycle';
import { DEFAULT_TIMEZONE, formatTimeInZone } from './timezone';

const ES_MONTHS_SHORT = [
    'ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN',
    'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC',
];

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

function dayKeyToUtcDayIndex(dayKey: string): number {
    const [y, m, d] = dayKey.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function formatDayKeySpanishShort(dayKey: string): string {
    const [y, m, d] = dayKey.split('-').map(Number);
    if (!y || !m || !d) return '—';
    const mon = ES_MONTHS_SHORT[m - 1] || '';
    return `${String(d).padStart(2, '0')} ${mon} ${y}`;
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
