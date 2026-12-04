import { DEFAULT_TIMEZONE, getHourAndMinuteInZone, localToUtcISO } from './timezone';

export interface GoogleIntegrationSummary {
    id: string;
    google_email?: string | null;
}

export interface GoogleEventEditTarget {
    integrationId: string | null;
    calendarId: string;
    ownerEmail: string | null;
    organizerEmail: string | null;
    isOtherUserCalendar: boolean;
}

/**
 * Extracts the real Google Calendar event ID from a CRM calendar item.
 * Always prefers `_rawEvent.id` so IDs containing hyphens or recurrence suffixes are never mangled.
 */
export function extractGoogleEventId(initialEvent: any): string {
    const rawId = initialEvent?._rawEvent?.id;
    if (typeof rawId === 'string' && rawId.trim()) {
        return rawId.trim();
    }

    const idStr = String(initialEvent?.id || '').trim();
    if (!idStr) return '';

    if (idStr.startsWith('google-')) {
        return idStr.slice('google-'.length);
    }

    return idStr;
}

/**
 * Scores a raw Google Calendar event copy returned by `fetch_events_multi`.
 * Higher score = more authoritative copy for editing (organizer > primary > attendee copy).
 */
export function scoreGoogleEventCopy(ev: any): number {
    if (!ev || typeof ev !== 'object') return -1;
    let score = 0;

    if (ev.organizer?.self === true) score += 100;

    const orgEmail = String(ev.organizer?.email || '').toLowerCase().trim();
    const intEmail = String(ev._integrationEmail || '').toLowerCase().trim();
    if (orgEmail && intEmail && orgEmail === intEmail) score += 60;

    if (ev._isPrimary === true) score += 20;
    if (ev.creator?.self === true) score += 10;
    if (ev._integrationId) score += 5;

    return score;
}

/**
 * Picks the most authoritative copy when the same Google event appears across multiple team calendars.
 * Guarantees that if Advisor A organized a meeting and Admin B is an attendee, we keep Advisor A's
 * organizer copy so editing works on the real owner calendar with full permissions.
 */
export function pickPreferredGoogleEventCopy(existing: any, candidate: any): any {
    if (!existing) return candidate;
    if (!candidate) return existing;
    return scoreGoogleEventCopy(candidate) > scoreGoogleEventCopy(existing) ? candidate : existing;
}

/**
 * Resolves which Google Calendar integration + calendar_id should receive `update_event`.
 */
export function resolveEventEditTarget(
    initialEvent: any,
    userIntegration: GoogleIntegrationSummary | null,
): GoogleEventEditTarget {
    const raw = initialEvent?._rawEvent || {};
    const eventIntegrationId =
        typeof raw._integrationId === 'string' && raw._integrationId.trim()
            ? raw._integrationId.trim()
            : null;
    const integrationId = eventIntegrationId || userIntegration?.id || null;
    const calendarId =
        typeof raw._calendarId === 'string' && raw._calendarId.trim()
            ? raw._calendarId.trim()
            : 'primary';

    const organizerEmail =
        (typeof raw.organizer?.email === 'string' && raw.organizer.email.trim()) ||
        (typeof raw._integrationEmail === 'string' && raw._integrationEmail.trim()) ||
        null;

    const ownerEmail =
        (typeof raw._integrationEmail === 'string' && raw._integrationEmail.trim()) ||
        organizerEmail ||
        userIntegration?.google_email ||
        null;

    const isOtherUserCalendar = Boolean(
        eventIntegrationId &&
        (!userIntegration?.id || eventIntegrationId !== userIntegration.id)
    );

    return {
        integrationId,
        calendarId,
        ownerEmail,
        organizerEmail,
        isOtherUserCalendar,
    };
}

/**
 * Extracts `YYYY-MM-DD` and `HH:mm` from an ISO timestamp strictly in the target IANA timezone,
 * completely independent of the user's browser/OS local timezone (e.g. NY UTC-5 viewing El Salvador UTC-6).
 */
export function getDateAndTimeInZone(
    isoStr: string,
    ianaTimezone: string = DEFAULT_TIMEZONE,
): { date: string; time: string } {
    const tz = ianaTimezone || DEFAULT_TIMEZONE;
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) {
        return { date: '', time: '09:00' };
    }

    try {
        const dateStr = new Intl.DateTimeFormat('sv', {
            timeZone: tz,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(d); // "YYYY-MM-DD"

        const { hour, minute } = getHourAndMinuteInZone(isoStr, tz);
        const safeHour = ((hour % 24) + 24) % 24;
        const safeMin = ((minute % 60) + 60) % 60;
        const timeStr = `${String(safeHour).padStart(2, '0')}:${String(safeMin).padStart(2, '0')}`;

        return { date: dateStr, time: timeStr };
    } catch {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mi = String(d.getMinutes()).padStart(2, '0');
        return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${mi}` };
    }
}

/**
 * Converts a form date + time from one IANA timezone to another while preserving
 * the exact underlying UTC instant (used when changing the timezone selector in Edit Mode).
 */
export function convertFormTimeBetweenZones(
    dateStr: string,
    timeStr: string,
    fromTimezone: string,
    toTimezone: string,
): { date: string; time: string } {
    if (!dateStr || !timeStr || fromTimezone === toTimezone) {
        return { date: dateStr, time: timeStr };
    }
    try {
        const utcIso = localToUtcISO(`${dateStr}T${timeStr}`, fromTimezone);
        return getDateAndTimeInZone(utcIso, toTimezone);
    } catch {
        return { date: dateStr, time: timeStr };
    }
}

/**
 * Normalizes and deduplicates a list of attendee emails while preserving order.
 */
export function normalizeAttendeeEmails(emails: Array<string | null | undefined>): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of emails || []) {
        const clean = String(raw || '').trim().toLowerCase();
        if (!clean || !clean.includes('@') || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
    }
    return out;
}
