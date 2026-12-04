import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
import { corsHeaders } from "../_shared/cors.ts";
import {
    buildCandidateIntegrationsForEdit,
    buildGooglePatchPayload,
    canCallerManageCalendarIntegration,
} from "./helpers.ts";

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(supabaseUrl, supabaseKey);

// --- Helper: Fetch and merge events for ONE integration ---
async function fetchGoogleEvents(integration: any) {
    let accessToken = integration.access_token;

    // Refresh token if expired (or within 60s of expiring)
    const expiresAt = new Date(integration.token_expires_at);
    const isExpired = expiresAt.getTime() - Date.now() < 60_000;

    if (isExpired) {
        const refreshResponse = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: GOOGLE_CLIENT_ID!,
                client_secret: GOOGLE_CLIENT_SECRET!,
                refresh_token: integration.refresh_token,
                grant_type: 'refresh_token',
            })
        });

        const tokens = await refreshResponse.json();
        if (!tokens.error) {
            accessToken = tokens.access_token;
            await supabase
                .from('calendar_integrations')
                .update({
                    access_token: tokens.access_token,
                    token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
                    last_synced_at: new Date().toISOString(),
                })
                .eq('id', integration.id);
        } else {
            await supabase
                .from('calendar_integrations')
                .update({ is_active: false })
                .eq('id', integration.id);
            throw new Error(`Token expirado para ${integration.google_email}.`);
        }
    }

    const timeMin = new Date();
    timeMin.setDate(timeMin.getDate() - 60);
    const timeMax = new Date();
    timeMax.setDate(timeMax.getDate() + 90);

    const allEvents: any[] = [];
    let calendarsToFetch: Array<{ id: string; summary: string; primary?: boolean }> = [];

    try {
        const calListResponse = await fetch(
            'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=50',
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const calListData = await calListResponse.json();

        if (!calListData.error && calListData.items) {
            calendarsToFetch = calListData.items.filter((cal: any) => cal.accessRole !== 'freeBusyReader');
        } else {
            calendarsToFetch = [{ id: 'primary', summary: 'Google Calendar', primary: true }];
        }
    } catch {
        calendarsToFetch = [{ id: 'primary', summary: 'Google Calendar', primary: true }];
    }

    const eventFetches = calendarsToFetch.map(async (cal) => {
        try {
            const url = [
                'https://www.googleapis.com/calendar/v3/calendars/',
                encodeURIComponent(cal.id),
                '/events?timeMin=', timeMin.toISOString(),
                '&timeMax=', timeMax.toISOString(),
                '&singleEvents=true&orderBy=startTime&maxResults=500'
            ].join('');

            const eventsResponse = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
            const eventsData = await eventsResponse.json();

            if (!eventsData.error && eventsData.items) {
                const tagged = eventsData.items.map((ev: any) => ({
                    ...ev,
                    _calendarId: cal.id,
                    _calendarName: cal.summary,
                    _isPrimary: cal.primary === true,
                    _integrationId: integration.id,
                    _integrationEmail: integration.google_email || null,
                    _integrationUserId: integration.user_id || null,
                    _integrationCompanyId: integration.company_id || null,
                }));
                allEvents.push(...tagged);
            }
        } catch {}
    });

    await Promise.all(eventFetches);

    // Update last synced
    await supabase.from('calendar_integrations').update({ last_synced_at: new Date().toISOString() }).eq('id', integration.id);

    return { events: allEvents, calendars_synced: calendarsToFetch.length };
}


async function ensureValidGoogleAccessToken(integration: any): Promise<string> {
    let accessToken = integration.access_token;
    const expiresAt = new Date(integration.token_expires_at);
    const isExpired = expiresAt.getTime() - Date.now() < 60_000;

    if (isExpired) {
        const refreshResponse = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: GOOGLE_CLIENT_ID!,
                client_secret: GOOGLE_CLIENT_SECRET!,
                refresh_token: integration.refresh_token,
                grant_type: 'refresh_token',
            })
        });
        const tokens = await refreshResponse.json();
        if (tokens.error) {
            await supabase
                .from('calendar_integrations')
                .update({ is_active: false })
                .eq('id', integration.id);
            throw new Error(`Token expirado para ${integration.google_email || integration.id}.`);
        }
        accessToken = tokens.access_token;
        await supabase.from('calendar_integrations').update({
            access_token: tokens.access_token,
            token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
            last_synced_at: new Date().toISOString(),
        }).eq('id', integration.id);
    }

    return accessToken;
}

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const body = await req.json();
        const { action, code, redirect_uri, user_id, company_id, integration_id, integration_sources } = body;

        // ─── ACTION: exchange_code ───────────────────────────────────────────────
        if (action === 'exchange_code') {
            const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    code,
                    client_id: GOOGLE_CLIENT_ID!,
                    client_secret: GOOGLE_CLIENT_SECRET!,
                    redirect_uri,
                    grant_type: 'authorization_code',
                })
            });

            const tokens = await tokenResponse.json();
            if (tokens.error) throw new Error(tokens.error_description || tokens.error);

            const profileResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
                headers: { Authorization: `Bearer ${tokens.access_token}` }
            });
            const googleProfile = await profileResponse.json();

            const { data, error } = await supabase
                .from('calendar_integrations')
                .upsert({
                    user_id,
                    company_id,
                    provider: 'google',
                    provider_account_id: googleProfile.id || googleProfile.email,
                    google_email: googleProfile.email,
                    access_token: tokens.access_token,
                    refresh_token: tokens.refresh_token,
                    token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
                    is_active: true,
                    last_synced_at: new Date().toISOString(),
                }, { onConflict: 'company_id,user_id,provider' })
                .select()
                .single();

            if (error) throw error;

            return new Response(JSON.stringify({ success: true, integration: data }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // ─── ACTION: fetch_events (Legacy, single integration) ───────────────────
        if (action === 'fetch_events') {
            const { data: integration, error: intError } = await supabase
                .from('calendar_integrations')
                .select('*')
                .eq('id', integration_id)
                .single();

            if (intError || !integration) throw new Error('Integration not found');

            const { events, calendars_synced } = await fetchGoogleEvents(integration);
            
            events.sort((a, b) => {
                const aStart = a.start?.dateTime || a.start?.date || '';
                const bStart = b.start?.dateTime || b.start?.date || '';
                return aStart.localeCompare(bStart);
            });

            return new Response(JSON.stringify({ success: true, events, total: events.length, calendars_synced }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // ─── ACTION: fetch_events_multi ──────────────────────────────────────────
        if (action === 'fetch_events_multi') {
            if (!integration_sources || !Array.isArray(integration_sources)) {
                throw new Error('integration_sources array is required');
            }

            // integration_sources -> [{ integration_id, group_name, color, calendar_id }]
            const integrationIds = integration_sources.map((s: any) => s.integration_id).filter(Boolean);

            if (integrationIds.length === 0) {
                return new Response(JSON.stringify({ success: true, events: [], total: 0 }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            const { data: integrations, error: intError } = await supabase
                .from('calendar_integrations')
                .select('*')
                .in('id', integrationIds)
                .eq('is_active', true);

            if (intError) throw new Error('Failed to fetch integrations');

            const allEvents: any[] = [];
            
            // Run all integration fetches in parallel
            const fetchPromises = integrations.map(async (integration) => {
                try {
                    const sourceConfig = integration_sources.find((s: any) => s.integration_id === integration.id);
                    const { events } = await fetchGoogleEvents(integration);
                    
                    // Tag each event with the UI group metadata
                    const tagged = events.map(ev => ({
                        ...ev,
                        _groupName: sourceConfig?.group_name || 'Calendario',
                        _groupColor: sourceConfig?.color || '#4285F4',
                        _sourceCalendarId: sourceConfig?.calendar_id || 'personal'
                    }));
                    
                    allEvents.push(...tagged);
                } catch (e) {
                    console.error(`Failed to fetch for integration ${integration.id}:`, e);
                }
            });

            await Promise.all(fetchPromises);

            // Global sort
            allEvents.sort((a, b) => {
                const aStart = a.start?.dateTime || a.start?.date || '';
                const bStart = b.start?.dateTime || b.start?.date || '';
                return aStart.localeCompare(bStart);
            });

            return new Response(JSON.stringify({ success: true, events: allEvents, total: allEvents.length }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // ─── ACTION: create_event (Google Meet Scheduler) ───────────────────────
        if (action === 'create_event') {
            const { integration_id, event } = body;

            if (!integration_id || !event) throw new Error('integration_id and event are required');

            // Fetch integration
            const { data: integration, error: intError } = await supabase
                .from('calendar_integrations')
                .select('*')
                .eq('id', integration_id)
                .eq('is_active', true)
                .single();

            if (intError || !integration) throw new Error('Google Calendar integration not found or inactive');

            // Refresh token if expired (same pattern as fetchGoogleEvents)
            let accessToken = integration.access_token;
            const expiresAt = new Date(integration.token_expires_at);
            const isExpired = expiresAt.getTime() - Date.now() < 60_000;

            if (isExpired) {
                const refreshResponse = await fetch('https://oauth2.googleapis.com/token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: new URLSearchParams({
                        client_id: GOOGLE_CLIENT_ID!,
                        client_secret: GOOGLE_CLIENT_SECRET!,
                        refresh_token: integration.refresh_token,
                        grant_type: 'refresh_token',
                    })
                });
                const tokens = await refreshResponse.json();
                if (tokens.error) throw new Error(`Token refresh failed: ${tokens.error}`);
                accessToken = tokens.access_token;
                await supabase.from('calendar_integrations').update({
                    access_token: tokens.access_token,
                    token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
                }).eq('id', integration.id);
            }

            // Build Google Calendar event body
            const timezone = event.timezone || 'America/El_Salvador';
            const eventBody: any = {
                summary: event.title,
                description: event.description || '',
                start: { dateTime: event.start, timeZone: timezone },
                end:   { dateTime: event.end,   timeZone: timezone },
                attendees: (event.attendees || []).map((email: string) => ({ email })),
                reminders: {
                    useDefault: false,
                    overrides: [
                        { method: 'email',  minutes: 24 * 60 }, // 24h before
                        { method: 'popup',  minutes: 30 },       // 30min before
                    ],
                },
            };

            // Attach Google Meet conference if requested
            const conferenceDataVersion = event.add_meet_link ? 1 : 0;
            if (event.add_meet_link) {
                eventBody.conferenceData = {
                    createRequest: {
                        requestId: crypto.randomUUID(),
                        conferenceSolutionKey: { type: 'hangoutsMeet' },
                    },
                };
            }

            // sendUpdates: 'all' sends email invites to all attendees automatically
            const sendUpdates = event.send_invites ? 'all' : 'none';

            const createResponse = await fetch(
                `https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=${conferenceDataVersion}&sendUpdates=${sendUpdates}`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(eventBody),
                }
            );

            const createdEvent = await createResponse.json();

            // Log for debugging in Supabase Edge Function logs
            if (!createResponse.ok || createdEvent.error) {
                const errDetail = createdEvent.error
                    ? `[${createdEvent.error.code}] ${createdEvent.error.message}`
                    : `HTTP ${createResponse.status}`;
                console.error('Google Calendar API create_event failed:', errDetail);
                console.error('Response body:', JSON.stringify(createdEvent).substring(0, 800));
                // Return 200 with success:false so the Supabase client
                // can read the real error message (instead of generic "non-2xx")
                return new Response(JSON.stringify({
                    success: false,
                    error: `Google Calendar: ${errDetail}`,
                }), {
                    status: 200,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            // Extract Meet link from conference data
            const meetLink = createdEvent.conferenceData?.entryPoints
                ?.find((ep: any) => ep.entryPointType === 'video')?.uri || null;

            // Persist Meet link + event ID back to the CRM follow-up record
            if (event.follow_up_id && meetLink) {
                await supabase
                    .from('follow_ups')
                    .update({
                        google_event_id: createdEvent.id,
                        meet_link: meetLink,
                        calendar_html_link: createdEvent.htmlLink,
                    })
                    .eq('id', event.follow_up_id);
            }

            return new Response(JSON.stringify({
                success:         true,
                google_event_id: createdEvent.id,
                meet_link:       meetLink,
                html_link:       createdEvent.htmlLink,
                event:           createdEvent,
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // ─── ACTION: update_event ───────────────────────────────────────────────
        if (action === 'update_event') {
            const {
                integration_id,
                event_id,
                event,
                calendar_id,
                organizer_email,
                company_id: requestedCompanyId,
            } = body;

            if (!integration_id || !event_id || !event) throw new Error('integration_id, event_id and event are required');

            // 1. Authenticate caller (service_role internal call OR Supabase Auth user JWT)
            const authHeader = req.headers.get('Authorization') || '';
            const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
            const isServiceRole = Boolean(bearerToken && supabaseKey && bearerToken === supabaseKey);
            let callerProfile: any = null;

            if (!isServiceRole) {
                if (!bearerToken) {
                    return new Response(JSON.stringify({ success: false, error: 'No autorizado. Inicia sesión nuevamente.' }), {
                        status: 200,
                        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                    });
                }
                const { data: authData, error: authErr } = await supabase.auth.getUser(bearerToken);
                if (authErr || !authData?.user) {
                    return new Response(JSON.stringify({ success: false, error: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' }), {
                        status: 200,
                        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                    });
                }
                const { data: prof } = await supabase
                    .from('profiles')
                    .select('id, role, company_id, email, full_name, is_platform_owner, custom_role_id')
                    .eq('id', authData.user.id)
                    .maybeSingle();

                callerProfile = prof || null;
                if (callerProfile?.custom_role_id) {
                    const { data: perms } = await supabase.rpc('get_user_permissions', {
                        user_id: callerProfile.id,
                    });
                    if (perms && typeof perms === 'object') {
                        callerProfile = { ...callerProfile, permissions: perms };
                    }
                }
            }

            // 2. Fetch requested integration & enforce multi-tenant RBAC
            const { data: requestedIntegration, error: intError } = await supabase
                .from('calendar_integrations')
                .select('*')
                .eq('id', integration_id)
                .eq('is_active', true)
                .single();

            if (intError || !requestedIntegration) {
                return new Response(JSON.stringify({ success: false, error: 'Integración de Google Calendar no encontrada o inactiva.' }), {
                    status: 200,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            const authCheck = canCallerManageCalendarIntegration({
                isServiceRole,
                callerProfile,
                targetIntegration: requestedIntegration,
            });

            if (!authCheck.allowed) {
                return new Response(JSON.stringify({ success: false, error: authCheck.reason || 'Sin permisos para editar esta reunión.' }), {
                    status: 200,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            // 3. Build same-company candidate integrations so team admins automatically hit the true organizer calendar
            const isSuperAdmin = Boolean(
                isServiceRole ||
                callerProfile?.is_platform_owner === true ||
                String(callerProfile?.role || '').toLowerCase() === 'super_admin'
            );
            const effectiveCompanyId =
                (isSuperAdmin && requestedCompanyId) ? requestedCompanyId : requestedIntegration.company_id;

            let companyIntegrations: any[] = [];
            if (authCheck.isTeamAdmin && effectiveCompanyId) {
                const { data: compInts } = await supabase
                    .from('calendar_integrations')
                    .select('*')
                    .eq('company_id', effectiveCompanyId)
                    .eq('provider', 'google')
                    .eq('is_active', true);
                companyIntegrations = compInts || [];
            }

            const candidates = buildCandidateIntegrationsForEdit({
                requestedIntegration,
                companyIntegrations,
                allowCompanyFallback: authCheck.isTeamAdmin,
                organizerEmail: organizer_email || event.organizer_email || null,
                allowedCompanyId: effectiveCompanyId,
            });

            // 4. Locate the authoritative event copy via GET before PATCHing (prefer organizer.self === true)
            let organizerMatch: { integration: any; accessToken: string; calId: string; existingEvent: any } | null = null;
            let fallbackMatch: { integration: any; accessToken: string; calId: string; existingEvent: any } | null = null;
            let lastTokenError: string | null = null;

            for (const candidate of candidates) {
                let candidateToken: string;
                try {
                    candidateToken = await ensureValidGoogleAccessToken(candidate);
                } catch (tokErr: any) {
                    lastTokenError = tokErr?.message || 'Token expirado';
                    continue;
                }

                const calIdsToTry: string[] = [];
                if (candidate.id === requestedIntegration.id && calendar_id && calendar_id !== 'primary') {
                    calIdsToTry.push(String(calendar_id));
                }
                calIdsToTry.push('primary');

                for (const calId of calIdsToTry) {
                    try {
                        const getRes = await fetch(
                            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(event_id)}`,
                            { headers: { Authorization: `Bearer ${candidateToken}` } }
                        );
                        if (!getRes.ok) continue;
                        const existingEvent = await getRes.json();
                        if (!existingEvent || existingEvent.error || existingEvent.status === 'cancelled') continue;

                        if (existingEvent.organizer?.self === true) {
                            organizerMatch = { integration: candidate, accessToken: candidateToken, calId, existingEvent };
                            break;
                        }
                        if (!fallbackMatch) {
                            fallbackMatch = { integration: candidate, accessToken: candidateToken, calId, existingEvent };
                        }
                    } catch {
                        // Try next calendar/candidate
                    }
                }

                if (organizerMatch) break;
            }

            const chosen = organizerMatch || fallbackMatch;
            if (!chosen) {
                return new Response(JSON.stringify({
                    success: false,
                    error: lastTokenError && candidates.length === 1
                        ? `Google Calendar Update: ${lastTokenError}`
                        : 'No se encontró esta reunión en Google Calendar. Verifica que el calendario del organizador esté conectado en el CRM.',
                }), {
                    status: 200,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            // 5. Build safe PATCH payload (preserves Google Meet conferenceData, reminders, RSVPs)
            const { payload: patchBody, conferenceDataVersion } = buildGooglePatchPayload(event, chosen.existingEvent);
            const sendUpdates = event.send_invites ? 'all' : 'none';
            const patchQs = `sendUpdates=${sendUpdates}${conferenceDataVersion ? '&conferenceDataVersion=1' : ''}`;

            const updateResponse = await fetch(
                `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(chosen.calId)}/events/${encodeURIComponent(event_id)}?${patchQs}`,
                {
                    method: 'PATCH',
                    headers: {
                        Authorization: `Bearer ${chosen.accessToken}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(patchBody),
                }
            );

            const updatedEvent = await updateResponse.json();

            if (!updateResponse.ok || updatedEvent.error) {
                const errDetail = updatedEvent.error
                    ? `[${updatedEvent.error.code}] ${updatedEvent.error.message}`
                    : `HTTP ${updateResponse.status}`;
                console.error('Google Calendar API update_event failed:', errDetail, 'calendar:', chosen.integration.google_email, chosen.calId);
                return new Response(JSON.stringify({
                    success: false,
                    error: `Google Calendar Update: ${errDetail}`,
                }), {
                    status: 200,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            // 6. Sync linked CRM follow_up record (preserving meet_link if present/generated)
            const { data: followUps } = await supabase
                .from('follow_ups')
                .select('id')
                .eq('google_event_id', event_id);

            if (followUps && followUps.length > 0) {
                const followUpIds = followUps.map((f: any) => f.id);
                const newMeetLink =
                    updatedEvent.conferenceData?.entryPoints?.find((ep: any) => ep.entryPointType === 'video')?.uri ||
                    updatedEvent.hangoutLink ||
                    undefined;

                const followUpPatch: Record<string, any> = {
                    date: event.start,
                    notes: event.description || '',
                };
                if (newMeetLink) {
                    followUpPatch.meet_link = newMeetLink;
                }

                await supabase
                    .from('follow_ups')
                    .update(followUpPatch)
                    .in('id', followUpIds);
            }

            return new Response(JSON.stringify({
                success: true,
                event: updatedEvent,
                updated_calendar_email: chosen.integration.google_email || null,
                used_calendar_id: chosen.calId,
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // ─── ACTION: fetch_primary_events (Advisor Primary Calendar Only) ───────
        if (action === 'fetch_primary_events') {
            const { integration_id: targetIntId, time_min, time_max } = body;
            if (!targetIntId) throw new Error('integration_id is required');

            const { data: integration, error: intError } = await supabase
                .from('calendar_integrations')
                .select('*')
                .eq('id', targetIntId)
                .eq('is_active', true)
                .single();

            if (intError || !integration) {
                return new Response(JSON.stringify({ success: false, events: [], error: 'Integration not found or inactive' }), {
                    status: 200,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            const accessToken = await ensureValidGoogleAccessToken(integration);
            const minIso = time_min || new Date().toISOString();
            const maxIso = time_max || new Date(Date.now() + 11 * 86_400_000).toISOString();

            const url = [
                'https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=',
                encodeURIComponent(minIso),
                '&timeMax=',
                encodeURIComponent(maxIso),
                '&singleEvents=true&orderBy=startTime&maxResults=250',
            ].join('');

            const eventsRes = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
            const eventsData = await eventsRes.json();

            if (!eventsRes.ok || eventsData.error) {
                return new Response(JSON.stringify({
                    success: false,
                    events: [],
                    error: eventsData?.error?.message || `HTTP ${eventsRes.status}`,
                }), {
                    status: 200,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }

            return new Response(JSON.stringify({
                success: true,
                google_email: integration.google_email || null,
                events: Array.isArray(eventsData.items) ? eventsData.items : [],
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        throw new Error('Invalid action');

    } catch (error: any) {
        console.error('google-calendar-sync unhandled error:', error.message);
        // Return 200 with error details so frontend can display the real message
        return new Response(JSON.stringify({ success: false, error: error.message || 'Error desconocido' }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});
