import { DEFAULT_TIMEZONE, localToUtcISO } from './timezone';

/**
 * Same-Day Follow-Up Status Engine
 *
 * Business rule (Arias CRM Calendar):
 * - Every scheduled follow-up belongs to its calendar day (00:00:00 → 23:59:59)
 *   in the company's IANA timezone (e.g. America/El_Salvador).
 * - The scheduled hour is a reference/reminder ONLY: performing the follow-up
 *   earlier or later on the SAME day (up to 23:59:59) always counts as completed
 *   on time (green) and NEVER turns red during that day.
 * - If the day ends (00:00:00 of the next day in company timezone) without the
 *   follow-up being completed, it becomes overdue / missed (red).
 * - Completing or acting on the lead on a LATER day does NOT retroactively mark
 *   a past day's missed follow-up as completed on time — that day stays missed.
 */

export type FollowUpDeadlineStatus =
    | 'completed'       // Completed on or before 23:59:59 of its scheduled day
    | 'pending'         // Not completed yet, and scheduled day is today or future
    | 'overdue'         // Not completed, and scheduled day already ended (> 23:59:59)
    | 'completed_late'; // Marked completed on a later day (> scheduled day) — counts as NOT done that day

export interface FollowUpStatusInput {
    date?: string | null;
    completed?: boolean | null;
    completed_at?: string | null;
}

export interface FollowUpStatusResult {
    status: FollowUpDeadlineStatus;
    scheduledDay: string | null;
    todayDay: string;
    completedDay: string | null;
    /** True ONLY when completed on or before 23:59:59 of its scheduled day. */
    isCompletedOnTime: boolean;
    /** True when the scheduled day ended without on-time completion (overdue OR completed_late). */
    isOverdue: boolean;
    /** Alias for isOverdue — represents an unfulfilled commitment for that day. */
    isMissed: boolean;
    /** True when still pending and scheduled for today (valid until 23:59:59). */
    isPendingToday: boolean;
    /** True when scheduled day is strictly before today in the company timezone. */
    isPastDay: boolean;
    /** True when completing now would still count as on-time (scheduled day is today or future). */
    canCompleteOnTime: boolean;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function safeZone(ianaTimezone?: string | null): string {
    return ianaTimezone && ianaTimezone.trim() ? ianaTimezone.trim() : DEFAULT_TIMEZONE;
}

/**
 * Formats a browser-local calendar cell Date (from date-fns grid helpers) as YYYY-MM-DD
 * WITHOUT timezone shifting.
 */
export function formatCalendarCellKey(cellDate: Date): string {
    const y = cellDate.getFullYear();
    const m = String(cellDate.getMonth() + 1).padStart(2, '0');
    const d = String(cellDate.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * Returns the YYYY-MM-DD calendar day key of an instant (ISO timestamp or Date)
 * in the target company IANA timezone.
 *
 * Bare date-only strings ("YYYY-MM-DD") are returned verbatim so UTC midnight
 * does not shift backward by one day in negative UTC offsets.
 */
export function getLocalDayKey(
    input: string | Date | null | undefined,
    ianaTimezone?: string | null
): string | null {
    if (!input) return null;
    if (typeof input === 'string') {
        const trimmed = input.trim();
        if (!trimmed) return null;
        if (DATE_ONLY_REGEX.test(trimmed)) return trimmed;
        const parsed = new Date(trimmed);
        if (isNaN(parsed.getTime())) return null;
        return formatInstantDayKey(parsed, safeZone(ianaTimezone));
    }
    if (isNaN(input.getTime())) return null;
    return formatInstantDayKey(input, safeZone(ianaTimezone));
}

function formatInstantDayKey(date: Date, tz: string): string {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: tz,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(date);
    } catch {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: DEFAULT_TIMEZONE,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(date);
    }
}

/**
 * Returns the exact UTC ISO boundaries [00:00:00.000, 23:59:59.999] of a local
 * day in the company timezone.
 */
export function getDayBoundsUtc(
    dayKeyOrInstant: string | Date,
    ianaTimezone?: string | null
): { dayKey: string; startIso: string; endIso: string } {
    const tz = safeZone(ianaTimezone);
    const dayKey =
        typeof dayKeyOrInstant === 'string' && DATE_ONLY_REGEX.test(dayKeyOrInstant.trim())
            ? dayKeyOrInstant.trim()
            : getLocalDayKey(dayKeyOrInstant, tz) || formatInstantDayKey(new Date(), tz);

    const startIso = localToUtcISO(`${dayKey}T00:00:00`, tz);
    const endBaseIso = localToUtcISO(`${dayKey}T23:59:59`, tz);
    const endIso = new Date(new Date(endBaseIso).getTime() + 999).toISOString();

    return { dayKey, startIso, endIso };
}

/**
 * Returns the exact UTC ISO boundaries [00:00:00.000, 23:59:59.999] for TODAY
 * in the company timezone.
 */
export function getTodayBoundsUtc(
    ianaTimezone?: string | null,
    now: Date = new Date()
): { dayKey: string; startIso: string; endIso: string } {
    return getDayBoundsUtc(now, ianaTimezone);
}

/**
 * Checks if a calendar UI cell Date (or YYYY-MM-DD key) is strictly in the past
 * relative to TODAY in the company timezone.
 */
export function isCalendarDayPast(
    cellDateOrKey: Date | string,
    ianaTimezone?: string | null,
    now: Date = new Date()
): boolean {
    const tz = safeZone(ianaTimezone);
    const cellKey =
        typeof cellDateOrKey === 'string'
            ? getLocalDayKey(cellDateOrKey, tz)
            : formatCalendarCellKey(cellDateOrKey);
    const todayKey = getLocalDayKey(now, tz);
    if (!cellKey || !todayKey) return false;
    return cellKey < todayKey;
}

/**
 * Checks if a calendar UI cell Date (or YYYY-MM-DD key) is TODAY
 * in the company timezone.
 */
export function isCalendarDayToday(
    cellDateOrKey: Date | string,
    ianaTimezone?: string | null,
    now: Date = new Date()
): boolean {
    const tz = safeZone(ianaTimezone);
    const cellKey =
        typeof cellDateOrKey === 'string'
            ? getLocalDayKey(cellDateOrKey, tz)
            : formatCalendarCellKey(cellDateOrKey);
    const todayKey = getLocalDayKey(now, tz);
    if (!cellKey || !todayKey) return false;
    return cellKey === todayKey;
}

/**
 * Checks whether two instants/date strings fall on the same local calendar day
 * in the company timezone.
 */
export function isSameLocalDay(
    a: string | Date | null | undefined,
    b: string | Date | null | undefined,
    ianaTimezone?: string | null
): boolean {
    const ka = getLocalDayKey(a, ianaTimezone);
    const kb = getLocalDayKey(b, ianaTimezone);
    return Boolean(ka && kb && ka === kb);
}

/**
 * Evaluates the deadline status of a follow-up using the full-day (00:00 → 23:59:59)
 * rule in the company's timezone.
 */
export function evaluateFollowUpStatus(
    followUp: FollowUpStatusInput,
    ianaTimezone?: string | null,
    now: Date = new Date()
): FollowUpStatusResult {
    const tz = safeZone(ianaTimezone);
    const todayDay = getLocalDayKey(now, tz) || formatInstantDayKey(now, DEFAULT_TIMEZONE);
    const scheduledDay = getLocalDayKey(followUp.date, tz);
    const completedDay = followUp.completed_at ? getLocalDayKey(followUp.completed_at, tz) : null;
    const isPastDay = Boolean(scheduledDay && scheduledDay < todayDay);
    const isCompletedFlag = Boolean(followUp.completed);

    let status: FollowUpDeadlineStatus;
    if (isCompletedFlag) {
        // Completed on or before 23:59:59 of its scheduled day (or legacy row without completed_at)
        if (!scheduledDay || !completedDay || completedDay <= scheduledDay) {
            status = 'completed';
        } else {
            // Completed on a LATER day (> 23:59:59 of scheduled day) — counts as NOT done that day
            status = 'completed_late';
        }
    } else if (isPastDay) {
        status = 'overdue';
    } else {
        status = 'pending';
    }

    const isCompletedOnTime = status === 'completed';
    const isOverdue = status === 'overdue' || status === 'completed_late';
    const isPendingToday = status === 'pending' && scheduledDay === todayDay;

    return {
        status,
        scheduledDay,
        todayDay,
        completedDay,
        isCompletedOnTime,
        isOverdue,
        isMissed: isOverdue,
        isPendingToday,
        isPastDay,
        canCompleteOnTime: !isPastDay,
    };
}

export function isFollowUpCompletedOnTime(
    followUp: FollowUpStatusInput,
    ianaTimezone?: string | null,
    now: Date = new Date()
): boolean {
    return evaluateFollowUpStatus(followUp, ianaTimezone, now).isCompletedOnTime;
}

export function isFollowUpMissed(
    followUp: FollowUpStatusInput,
    ianaTimezone?: string | null,
    now: Date = new Date()
): boolean {
    return evaluateFollowUpStatus(followUp, ianaTimezone, now).isMissed;
}
