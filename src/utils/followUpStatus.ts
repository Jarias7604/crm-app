import { DEFAULT_TIMEZONE, localToUtcISO } from './timezone';

/**
 * Same-Day Follow-Up Status Engine (with Retroactive Same-Day Credit)
 *
 * Business rule (Arias CRM Calendar):
 * - Every scheduled follow-up belongs to its calendar day (00:00:00 → 23:59:59)
 *   in the company's IANA timezone (e.g. America/El_Salvador).
 * - The scheduled hour is a reference/reminder ONLY: performing the follow-up
 *   earlier or later on the SAME day (up to 23:59:59) always counts as completed
 *   on time (green) and NEVER turns red during that day.
 * - Retroactive same-day credit: if a historical follow-up was left uncompleted
 *   (or had completed_at stamped on a later day by legacy logic), we cross-check
 *   real same-day CRM activity (call_activities or next follow-up created that
 *   exact day for the same lead). If the advisor DID work the lead on that day
 *   (<= 23:59:59), it receives credit and renders GREEN (Completado).
 * - If the day ended (00:00:00 of the next day in company timezone) with NO
 *   same-day completion or activity, it stays RED (Vencido sin hacer / Fuera de fecha),
 *   even if the advisor contacted the lead on the following day.
 */

export type FollowUpDeadlineStatus =
    | 'completed'       // Completed on or before 23:59:59 of its scheduled day (or credited via same-day activity)
    | 'pending'         // Not completed yet, and scheduled day is today or future
    | 'overdue'         // Not completed, and scheduled day already ended (> 23:59:59) with no same-day activity
    | 'completed_late'; // Marked completed on a later day (> scheduled day) with no same-day activity — counts as NOT done that day

export interface FollowUpStatusInput {
    id?: string | null;
    lead_id?: string | null;
    lead?: { id?: string | null } | null;
    action_type?: string | null;
    date?: string | null;
    created_at?: string | null;
    completed?: boolean | null;
    completed_at?: string | null;
}

export interface SameDayActivityEvidence {
    lead_id?: string | null;
    call_date?: string | null;
    action_type?: string | null;
}

export interface SameDayFollowUpEvidence {
    id?: string | null;
    lead_id?: string | null;
    lead?: { id?: string | null } | null;
    date?: string | null;
    created_at?: string | null;
}

interface ActivityCreditEntry {
    timestampMs: number;
    iso: string;
    actionType: string;
}

interface FollowUpCreationCreditEntry {
    id: string;
    createdMs: number;
    createdIso: string;
    scheduledMs: number;
}

export interface SameDayCreditIndex {
    activitiesByLeadDay: Map<string, ActivityCreditEntry[]>;
    creationsByLeadDay: Map<string, FollowUpCreationCreditEntry[]>;
}

export interface FollowUpStatusResult {
    status: FollowUpDeadlineStatus;
    scheduledDay: string | null;
    todayDay: string;
    completedDay: string | null;
    /** True ONLY when completed on or before 23:59:59 of its scheduled day (including verified same-day activity credit). */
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
    /** True when credit was granted via verified same-day CRM activity (call/WhatsApp/email/next follow-up). */
    creditedRetroactively: boolean;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
/** Minimum gap (ms) after follow-up creation so a call that created a same-day callback never auto-completes that new callback. */
const SAME_DAY_CREATION_GRACE_MS = 15_000;
/** Minimum gap (ms) between follow-up creations so bulk/simultaneous inserts never credit each other. */
const FOLLOWUP_CHAIN_GRACE_MS = 60_000;

function safeZone(ianaTimezone?: string | null): string {
    return ianaTimezone && ianaTimezone.trim() ? ianaTimezone.trim() : DEFAULT_TIMEZONE;
}

function resolveLeadId(item: { lead_id?: string | null; lead?: { id?: string | null } | null }): string | null {
    const raw = item.lead_id || item.lead?.id || null;
    if (!raw || String(raw).startsWith('g')) return null;
    return String(raw);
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
 * Builds an O(1) lookup index of verified same-day CRM activity per (lead_id, YYYY-MM-DD)
 * so historical and current follow-ups that WERE genuinely worked on their scheduled day
 * (00:00 → 23:59:59 in company TZ) always receive fair credit in green, while missed or
 * next-day follow-ups stay red.
 */
export function buildSameDayCreditIndex(
    callActivities: SameDayActivityEvidence[],
    followUps: SameDayFollowUpEvidence[] = [],
    ianaTimezone?: string | null
): SameDayCreditIndex {
    const tz = safeZone(ianaTimezone);
    const activitiesByLeadDay = new Map<string, ActivityCreditEntry[]>();
    const creationsByLeadDay = new Map<string, FollowUpCreationCreditEntry[]>();

    for (const act of callActivities || []) {
        if (!act?.lead_id || !act?.call_date) continue;
        const actionType = (act.action_type || 'call').toLowerCase();
        // Exclude pure stage drag events — require real contact/outreach activity
        if (actionType === 'status_change') continue;
        const dayKey = getLocalDayKey(act.call_date, tz);
        const ts = new Date(act.call_date).getTime();
        if (!dayKey || isNaN(ts)) continue;
        const mapKey = `${act.lead_id}|${dayKey}`;
        let list = activitiesByLeadDay.get(mapKey);
        if (!list) {
            list = [];
            activitiesByLeadDay.set(mapKey, list);
        }
        list.push({ timestampMs: ts, iso: act.call_date, actionType });
    }

    for (const fu of followUps || []) {
        const leadId = resolveLeadId(fu);
        if (!leadId || !fu?.id || !fu?.created_at || !fu?.date) continue;
        const createdDay = getLocalDayKey(fu.created_at, tz);
        const createdMs = new Date(fu.created_at).getTime();
        const scheduledMs = new Date(fu.date).getTime();
        if (!createdDay || isNaN(createdMs) || isNaN(scheduledMs)) continue;
        const mapKey = `${leadId}|${createdDay}`;
        let list = creationsByLeadDay.get(mapKey);
        if (!list) {
            list = [];
            creationsByLeadDay.set(mapKey, list);
        }
        list.push({
            id: String(fu.id),
            createdMs,
            createdIso: fu.created_at,
            scheduledMs,
        });
    }

    return { activitiesByLeadDay, creationsByLeadDay };
}

function findSameDayCreditEvidence(
    followUp: FollowUpStatusInput,
    scheduledDay: string | null,
    creditIndex: SameDayCreditIndex | null | undefined
): string | null {
    if (!creditIndex || !scheduledDay) return null;
    const leadId = resolveLeadId(followUp);
    if (!leadId) return null;

    const mapKey = `${leadId}|${scheduledDay}`;
    const createdMs = followUp.created_at ? new Date(followUp.created_at).getTime() : NaN;
    const scheduledMs = followUp.date ? new Date(followUp.date).getTime() : NaN;
    const isMeeting = (followUp.action_type || '').toLowerCase() === 'meeting';

    // Proof 1: Real contact activity (call / WhatsApp / email / quote / meeting) on the exact same scheduled day
    const dayActs = creditIndex.activitiesByLeadDay.get(mapKey);
    if (dayActs && dayActs.length > 0) {
        for (const act of dayActs) {
            // If this follow-up was created on the same day, ignore an activity that occurred BEFORE/AT creation
            // (e.g. a 10 AM call that scheduled a 4 PM callback for later today).
            if (!isNaN(createdMs) && act.timestampMs <= createdMs + SAME_DAY_CREATION_GRACE_MS) {
                continue;
            }
            // For a Demo/Meeting scheduled later that day, require either a meeting activity or activity >= scheduled start
            if (isMeeting && act.actionType !== 'meeting' && !isNaN(scheduledMs) && act.timestampMs < scheduledMs) {
                continue;
            }
            return act.iso;
        }
    }

    // Proof 2: Advisor returned on scheduledDay and created a subsequent follow-up for a LATER date/time
    const dayCreations = creditIndex.creationsByLeadDay.get(mapKey);
    if (dayCreations && dayCreations.length > 0) {
        for (const cr of dayCreations) {
            if (followUp.id && cr.id === String(followUp.id)) continue;
            if (!isNaN(scheduledMs) && cr.scheduledMs <= scheduledMs) continue;
            if (!isNaN(createdMs) && cr.createdMs < createdMs + FOLLOWUP_CHAIN_GRACE_MS) continue;
            return cr.createdIso;
        }
    }

    return null;
}

/**
 * Evaluates the deadline status of a follow-up using the full-day (00:00 → 23:59:59)
 * rule in the company's timezone, optionally crediting verified same-day activity.
 */
export function evaluateFollowUpStatus(
    followUp: FollowUpStatusInput,
    ianaTimezone?: string | null,
    now: Date = new Date(),
    creditIndex?: SameDayCreditIndex | null
): FollowUpStatusResult {
    const tz = safeZone(ianaTimezone);
    const todayDay = getLocalDayKey(now, tz) || formatInstantDayKey(now, DEFAULT_TIMEZONE);
    const scheduledDay = getLocalDayKey(followUp.date, tz);
    const completedDay = followUp.completed_at ? getLocalDayKey(followUp.completed_at, tz) : null;
    const isPastDay = Boolean(scheduledDay && scheduledDay < todayDay);
    const isCompletedFlag = Boolean(followUp.completed);

    let status: FollowUpDeadlineStatus;
    let creditedRetroactively = false;

    if (isCompletedFlag && (!scheduledDay || !completedDay || completedDay <= scheduledDay)) {
        // Explicitly completed on or before 23:59:59 of its scheduled day (or legacy row without completed_at)
        status = 'completed';
    } else {
        // Check retroactive same-day credit (covers rows left uncompleted OR wrongly stamped next-day by legacy code)
        const sameDayEvidenceIso = findSameDayCreditEvidence(followUp, scheduledDay, creditIndex);
        if (sameDayEvidenceIso) {
            status = 'completed';
            creditedRetroactively = true;
        } else if (isCompletedFlag) {
            // Marked completed on a LATER day with zero same-day evidence — counts as NOT done that day
            status = 'completed_late';
        } else if (isPastDay) {
            status = 'overdue';
        } else {
            status = 'pending';
        }
    }

    const isCompletedOnTime = status === 'completed';
    const isOverdue = status === 'overdue' || status === 'completed_late';
    const isPendingToday = status === 'pending' && scheduledDay === todayDay;

    return {
        status,
        scheduledDay,
        todayDay,
        completedDay: creditedRetroactively ? scheduledDay : completedDay,
        isCompletedOnTime,
        isOverdue,
        isMissed: isOverdue,
        isPendingToday,
        isPastDay,
        canCompleteOnTime: !isPastDay,
        creditedRetroactively,
    };
}

export function isFollowUpCompletedOnTime(
    followUp: FollowUpStatusInput,
    ianaTimezone?: string | null,
    now: Date = new Date(),
    creditIndex?: SameDayCreditIndex | null
): boolean {
    return evaluateFollowUpStatus(followUp, ianaTimezone, now, creditIndex).isCompletedOnTime;
}

export function isFollowUpMissed(
    followUp: FollowUpStatusInput,
    ianaTimezone?: string | null,
    now: Date = new Date(),
    creditIndex?: SameDayCreditIndex | null
): boolean {
    return evaluateFollowUpStatus(followUp, ianaTimezone, now, creditIndex).isMissed;
}
