// Pure, testable helper functions for google-calendar-sync Edge Function

export interface CallerProfileLike {
    id: string;
    role?: string | null;
    company_id?: string | null;
    email?: string | null;
    is_platform_owner?: boolean | null;
    custom_role_id?: string | null;
    permissions?: Record<string, any> | null;
}

export interface CalendarIntegrationLike {
    id: string;
    user_id: string;
    company_id?: string | null;
    google_email?: string | null;
    is_active?: boolean;
}

const TEAM_CALENDAR_ADMIN_ROLES = new Set([
    'super_admin',
    'company_admin',
    'admin',
    'manager',
    'supervisor',
]);

export function hasTeamCalendarAuthority(callerProfile: CallerProfileLike | null | undefined): boolean {
    if (!callerProfile) return false;
    if (callerProfile.is_platform_owner === true) return true;

    const role = String(callerProfile.role || '').toLowerCase().trim();
    if (role === 'super_admin') return true;
    if (!callerProfile.custom_role_id && TEAM_CALENDAR_ADMIN_ROLES.has(role)) return true;

    const perms = callerProfile.permissions;
    if (perms && typeof perms === 'object') {
        if (
            perms.calendar_view_team === true ||
            perms.CALENDAR_VIEW_TEAM === true ||
            perms.calendar_view_all === true ||
            perms.CALENDAR_VIEW_ALL === true ||
            perms.followups_view_all === true ||
            perms.FOLLOWUPS_VIEW_ALL === true
        ) {
            return true;
        }
    }

    return false;
}

/**
 * Enforces strict multi-tenant SaaS authorization before editing a Google Calendar integration's event.
 */
export function canCallerManageCalendarIntegration(params: {
    isServiceRole: boolean;
    callerProfile: CallerProfileLike | null;
    targetIntegration: CalendarIntegrationLike | null;
}): { allowed: boolean; isTeamAdmin: boolean; reason?: string } {
    const { isServiceRole, callerProfile, targetIntegration } = params;

    if (!targetIntegration) {
        return { allowed: false, isTeamAdmin: false, reason: 'Integración de Google Calendar no encontrada o inactiva.' };
    }

    if (isServiceRole) {
        return { allowed: true, isTeamAdmin: true };
    }

    if (!callerProfile) {
        return { allowed: false, isTeamAdmin: false, reason: 'No autorizado. Inicia sesión nuevamente.' };
    }

    const isSuperAdmin =
        callerProfile.is_platform_owner === true ||
        String(callerProfile.role || '').toLowerCase().trim() === 'super_admin';

    if (isSuperAdmin) {
        return { allowed: true, isTeamAdmin: true };
    }

    // Strict fail-closed multi-tenant boundary
    if (!callerProfile.company_id || !targetIntegration.company_id || callerProfile.company_id !== targetIntegration.company_id) {
        return { allowed: false, isTeamAdmin: false, reason: 'No tienes permiso para modificar eventos de otra empresa.' };
    }

    // Own calendar integration
    if (targetIntegration.user_id === callerProfile.id) {
        return { allowed: true, isTeamAdmin: hasTeamCalendarAuthority(callerProfile) };
    }

    // Team calendar admin/manager within same company
    if (hasTeamCalendarAuthority(callerProfile)) {
        return { allowed: true, isTeamAdmin: true };
    }

    return {
        allowed: false,
        isTeamAdmin: false,
        reason: 'Solo el organizador de la reunión o un administrador del equipo puede editar este evento.',
    };
}

/**
 * Merges desired attendee emails against existing Google Calendar attendees so existing RSVPs,
 * display names, and flags (`organizer`, `optional`) are preserved instead of wiped.
 */
export function mergeGoogleEventAttendees(
    existingAttendees: Array<Record<string, any>> | null | undefined,
    desiredEmails: string[] | null | undefined,
): Array<Record<string, any>> {
    const existingByEmail = new Map<string, Record<string, any>>();
    for (const att of existingAttendees || []) {
        const email = String(att?.email || '').trim().toLowerCase();
        if (email && !existingByEmail.has(email)) {
            existingByEmail.set(email, att);
        }
    }

    const seen = new Set<string>();
    const merged: Array<Record<string, any>> = [];

    for (const rawEmail of desiredEmails || []) {
        const email = String(rawEmail || '').trim().toLowerCase();
        if (!email || !email.includes('@') || seen.has(email)) continue;
        seen.add(email);

        const prev = existingByEmail.get(email);
        if (prev) {
            const preserved: Record<string, any> = { email: prev.email || email };
            if (prev.displayName !== undefined) preserved.displayName = prev.displayName;
            if (prev.responseStatus !== undefined) preserved.responseStatus = prev.responseStatus;
            if (prev.optional !== undefined) preserved.optional = prev.optional;
            if (prev.comment !== undefined) preserved.comment = prev.comment;
            if (prev.additionalGuests !== undefined) preserved.additionalGuests = prev.additionalGuests;
            if (prev.resource !== undefined) preserved.resource = prev.resource;
            merged.push(preserved);
        } else {
            merged.push({ email });
        }
    }

    return merged;
}

/**
 * Builds a PATCH payload (never PUT) so `conferenceData` (Google Meet link), `reminders`,
 * `recurrence`, and `extendedProperties` are ALWAYS preserved by Google Calendar.
 */
export function buildGooglePatchPayload(
    event: {
        title?: string;
        description?: string;
        start: string;
        end: string;
        attendees?: string[];
        timezone?: string;
        add_meet_link?: boolean;
    },
    existingEvent?: Record<string, any> | null,
    conferenceRequestId?: string,
): { payload: Record<string, any>; conferenceDataVersion: 0 | 1 } {
    const timezone = event.timezone || existingEvent?.start?.timeZone || 'America/El_Salvador';
    const payload: Record<string, any> = {
        summary: event.title ?? existingEvent?.summary ?? '',
        description: event.description !== undefined ? event.description : (existingEvent?.description || ''),
        start: { dateTime: event.start, timeZone: timezone },
        end: { dateTime: event.end, timeZone: timezone },
        attendees: mergeGoogleEventAttendees(existingEvent?.attendees, event.attendees || []),
    };

    const alreadyHasMeet = Boolean(
        existingEvent?.hangoutLink ||
        (Array.isArray(existingEvent?.conferenceData?.entryPoints) &&
            existingEvent.conferenceData.entryPoints.some((ep: any) => ep?.entryPointType === 'video' && ep?.uri))
    );

    let conferenceDataVersion: 0 | 1 = 0;
    if (event.add_meet_link === true && !alreadyHasMeet) {
        conferenceDataVersion = 1;
        payload.conferenceData = {
            createRequest: {
                requestId: conferenceRequestId || crypto.randomUUID(),
                conferenceSolutionKey: { type: 'hangoutsMeet' },
            },
        };
    }

    return { payload, conferenceDataVersion };
}

/**
 * Builds an ordered list of candidate integrations (strictly within the same company)
 * for resolving an event's true organizer calendar when editing from a team view.
 */
export function buildCandidateIntegrationsForEdit<T extends CalendarIntegrationLike>(params: {
    requestedIntegration: T;
    companyIntegrations: T[];
    allowCompanyFallback: boolean;
    organizerEmail?: string | null;
    allowedCompanyId?: string | null;
}): T[] {
    const { requestedIntegration, companyIntegrations, allowCompanyFallback, organizerEmail, allowedCompanyId } = params;
    const targetCompanyId = allowedCompanyId || requestedIntegration.company_id;
    const result: T[] = [];
    const seen = new Set<string>();

    const push = (item: T | undefined) => {
        if (!item?.id || seen.has(item.id)) return;
        seen.add(item.id);
        result.push(item);
    };

    const normalizedOrg = String(organizerEmail || '').trim().toLowerCase();

    // 1. If we know the organizer email and caller has team authority, prioritize organizer's own integration first
    if (allowCompanyFallback && normalizedOrg) {
        const orgMatch = companyIntegrations.find(
            (ci) =>
                ci.company_id === targetCompanyId &&
                String(ci.google_email || '').trim().toLowerCase() === normalizedOrg
        );
        if (orgMatch) push(orgMatch);
    }

    // 2. Always include the explicitly requested integration
    push(requestedIntegration);

    // 3. If caller has team authority, include remaining active integrations in the EXACT same company
    if (allowCompanyFallback) {
        for (const ci of companyIntegrations) {
            if (ci.company_id === targetCompanyId) {
                push(ci);
            }
        }
    }

    return result;
}
