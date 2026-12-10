import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
    format, addMonths, subMonths, startOfMonth, endOfMonth,
    startOfWeek, endOfWeek, isSameMonth, isSameDay,
    eachDayOfInterval, addWeeks, subWeeks, addDays, subDays, isToday
} from 'date-fns';
import { es } from 'date-fns/locale';
import {
    ChevronLeft, ChevronRight, Clock, Plus, Phone, Mail,
    CalendarDays, MessageSquare, Video, FileText, SlidersHorizontal,
    CheckCircle2, Circle, RotateCcw, X, Users, ChevronDown, CheckCircle, Calendar as CalendarIcon,
    ExternalLink, AlignLeft, UserPlus, BarChart3
} from 'lucide-react';
import { leadsService } from '../services/leads';
import { supabase } from '../services/supabase';
import { companyCalendarsService } from '../services/companyCalendars';
import { useAuth } from '../auth/AuthProvider';
import { useTimezone } from '../hooks/useTimezone';
import { formatTimeInZone, utcToLocalDate, getHourAndMinuteInZone, DEFAULT_TIMEZONE, localToUtcISO } from '../utils/timezone';
import { pickPreferredGoogleEventCopy } from '../utils/googleCalendarEvent';
import {
    buildSameDayCreditIndex,
    evaluateFollowUpStatus,
    getDayBoundsUtc,
    getLocalDayKey,
    isCalendarDayPast,
    isCalendarDayToday,
    isFollowUpCompletedOnTime,
} from '../utils/followUpStatus';
import GoogleMeetScheduler from '../components/GoogleMeetScheduler';
import NewFollowUpModal from '../components/NewFollowUpModal';
import { CalendarPerformanceReportModal } from '../components/CalendarPerformanceReportModal';
import toast from 'react-hot-toast';

type CalendarEvent = Awaited<ReturnType<typeof leadsService.getCalendarFollowUps>>[number];

/* ─── Action type config ──────────────────────────── */
const ACTION_CONFIG: Record<string, {
    label: string;
    pill: string;       // classes for event pill in grid
    badge: string;      // classes for summary badge background
    badgeText: string;  // classes for badge count text
    dotColor: string;   // dot color for mobile
    Icon: React.ElementType;
}> = {
    call: { label: 'Llamada', pill: 'bg-emerald-50/80 border-emerald-200 text-emerald-950 hover:bg-emerald-100/90 hover:border-emerald-300', badge: 'bg-emerald-50 border border-emerald-200', badgeText: 'text-emerald-700', dotColor: 'bg-emerald-500', Icon: Phone },
    email: { label: 'Email', pill: 'bg-blue-50/80 border-blue-200 text-blue-950 hover:bg-blue-100/90 hover:border-blue-300', badge: 'bg-blue-50 border border-blue-200', badgeText: 'text-blue-700', dotColor: 'bg-blue-500', Icon: Mail },
    whatsapp: { label: 'WhatsApp', pill: 'bg-teal-50/80 border-teal-200 text-teal-950 hover:bg-teal-100/90 hover:border-teal-300', badge: 'bg-teal-50 border border-teal-200', badgeText: 'text-teal-700', dotColor: 'bg-teal-500', Icon: MessageSquare },
    telegram: { label: 'Telegram', pill: 'bg-sky-50/80 border-sky-200 text-sky-950 hover:bg-sky-100/90 hover:border-sky-300', badge: 'bg-sky-50 border border-sky-200', badgeText: 'text-sky-700', dotColor: 'bg-sky-500', Icon: MessageSquare },
    meeting: { label: 'Demo / Reunión', pill: 'bg-violet-50/80 border-violet-200 text-violet-950 hover:bg-violet-100/90 hover:border-violet-300', badge: 'bg-violet-50 border border-violet-200', badgeText: 'text-violet-700', dotColor: 'bg-violet-500', Icon: Video },
    quote: { label: 'Cotización', pill: 'bg-amber-50/80 border-amber-200 text-amber-950 hover:bg-amber-100/90 hover:border-amber-300', badge: 'bg-amber-50 border border-amber-200', badgeText: 'text-amber-700', dotColor: 'bg-amber-500', Icon: FileText },
    google_calendar: { label: 'Google Event', pill: 'bg-indigo-50/80 border-indigo-200 text-indigo-950 hover:bg-indigo-100/90 hover:border-indigo-300', badge: 'bg-[#4285F4]/10 border border-[#4285F4]/20', badgeText: 'text-[#4285F4]', dotColor: 'bg-[#4285F4]', Icon: CalendarIcon },
    outlook_calendar: { label: 'Outlook Event', pill: 'bg-cyan-50/80 border-cyan-200 text-cyan-950 hover:bg-cyan-100/90 hover:border-cyan-300', badge: 'bg-[#0078D4]/10 border border-[#0078D4]/20', badgeText: 'text-[#0078D4]', dotColor: 'bg-[#0078D4]', Icon: CalendarIcon },
};
const getActionCfg = (type: string) => ACTION_CONFIG[type] ?? {
    label: type, pill: 'bg-gray-50 text-gray-700 border-l-2 border-gray-300 hover:bg-gray-100',
    badge: 'bg-gray-50 border border-gray-200', badgeText: 'text-gray-700',
    dotColor: 'bg-gray-400', Icon: CalendarDays,
};

/* ─── Mini Calendar Component ─────────────────────── */
function MiniCalendar({ currentDate, onSelect }: { currentDate: Date; onSelect: (d: Date) => void }) {
    const [mini, setMini] = useState(currentDate);
    useEffect(() => setMini(currentDate), [currentDate]);

    const monthStart = startOfMonth(mini);
    const days = eachDayOfInterval({
        start: startOfWeek(monthStart, { weekStartsOn: 0 }),
        end: endOfWeek(endOfMonth(monthStart), { weekStartsOn: 0 }),
    });
    const weekDays = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

    return (
        <div className="select-none">
            <div className="flex items-center justify-between mb-3">
                <button onClick={() => setMini(subMonths(mini, 1))} className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
                    <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-black text-gray-700 capitalize">
                    {format(mini, 'MMMM yyyy', { locale: es })}
                </span>
                <button onClick={() => setMini(addMonths(mini, 1))} className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
                    <ChevronRight className="w-3.5 h-3.5" />
                </button>
            </div>
            <div className="grid grid-cols-7 mb-1">
                {weekDays.map((d, i) => (
                    <div key={i} className="text-center text-[9px] font-black text-gray-400 uppercase">{d}</div>
                ))}
            </div>
            <div className="grid grid-cols-7 gap-y-0.5">
                {days.map(day => {
                    const inMonth = isSameMonth(day, mini);
                    const today = isToday(day);
                    const sel = isSameDay(day, currentDate);
                    return (
                        <button
                            key={day.toISOString()}
                            onClick={() => { onSelect(day); setMini(day); }}
                            className={`
                                text-[11px] py-0.5 rounded-full font-semibold transition-all mx-auto w-6 h-6 flex items-center justify-center
                                ${sel ? 'bg-indigo-600 text-white shadow-sm' : ''}
                                ${today && !sel ? 'text-indigo-600 font-black ring-1 ring-indigo-400' : ''}
                                ${!inMonth ? 'text-gray-300' : !sel && !today ? 'text-gray-600 hover:bg-gray-100' : ''}
                            `}
                        >
                            {format(day, 'd')}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/* ─── Main Component ──────────────────────────────── */
export default function Calendar() {
    const navigate = useNavigate();
    const { profile } = useAuth();
    const { timezone: rawTimezone } = useTimezone(profile?.company_id);
    const companyTimezone = rawTimezone || DEFAULT_TIMEZONE;
    const isEffectiveAdmin = profile?.role === 'super_admin' || (!profile?.custom_role_id && profile?.role === 'company_admin');
    const isAdmin = isEffectiveAdmin;

    // Permissions to view all team calendar events and use team collaborator filter
    const canViewAllCalendar = useMemo(() => {
        if (isEffectiveAdmin) return true;
        const p = profile?.permissions as Record<string, any> | undefined;
        if (!p) return false;
        return (
            p['calendar_view_team'] === true ||
            p['CALENDAR_VIEW_TEAM'] === true ||
            p['calendar_view_all'] === true ||
            p['CALENDAR_VIEW_ALL'] === true ||
            p['followups_view_all'] === true ||
            p['FOLLOWUPS_VIEW_ALL'] === true
        );
    }, [isEffectiveAdmin, profile?.permissions]);

    const canDeleteFollowUp = useMemo(() => {
        if (isEffectiveAdmin) return true;
        const p = profile?.permissions as Record<string, any> | undefined;
        return p?.['followups_delete'] === true || p?.['FOLLOWUPS_DELETE'] === true;
    }, [isEffectiveAdmin, profile?.permissions]);

    const canAssignOthers = useMemo(() => {
        if (isEffectiveAdmin) return true;
        const p = profile?.permissions as Record<string, any> | undefined;
        return (
            p?.['followups_assign'] === true ||
            p?.['FOLLOWUPS_ASSIGN'] === true
        );
    }, [isEffectiveAdmin, profile?.permissions]);

    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDate, setSelectedDate] = useState(new Date());
    const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month');
    const [selectedAssigneeId, setSelectedAssigneeId] = useState<string | null>(null);
    const [showAssigneeFilter, setShowAssigneeFilter] = useState(false);
    const [dayDetailDate, setDayDetailDate] = useState<Date | null>(null);
    const [dayDetailTab, setDayDetailTab] = useState<'scheduled' | 'executed'>('scheduled');
    const [showCrmEvents, setShowCrmEvents] = useState(true);
    const [showGoogleEvents, setShowGoogleEvents] = useState(false); // Off by default — prevents edge function blocking calendar load
    const [showOutlookEvents, setShowOutlookEvents] = useState(false);
    
    // Google Calendar Event Modal
    const [selectedGoogleEvent, setSelectedGoogleEvent] = useState<any | null>(null);
    const [selectedCrmEvent, setSelectedCrmEvent] = useState<CalendarEvent | null>(null);
    const [editGoogleEvent, setEditGoogleEvent] = useState<any | null>(null);

    // Google Meet Scheduler modal
    const [showMeetScheduler, setShowMeetScheduler] = useState(false);
    const [meetSchedulerDate, setMeetSchedulerDate] = useState<Date | undefined>(undefined);

    // New Follow-up modal
    const [showNewFollowUpModal, setShowNewFollowUpModal] = useState(false);
    const [newFollowUpDate, setNewFollowUpDate] = useState<Date | undefined>(undefined);
    const [newFollowUpLead, setNewFollowUpLead] = useState<{ id: string; name: string } | null>(null);
    const [showPerformanceReport, setShowPerformanceReport] = useState(false);

    // Responsable filter — admins o roles con permiso de ver calendario de equipo
    const [calendarCollabProfiles, setCalendarCollabProfiles] = useState<{ id: string; full_name: string; email?: string | null; role: string; avatar_url?: string | null }[]>([]);
    const [selectedCalendarCollabId, setSelectedCalendarCollabId] = useState<string | undefined>(undefined);
    const [selectedCalendarCollabName, setSelectedCalendarCollabName] = useState<string | null>(null);
    const [isCalendarCollabOpen, setIsCalendarCollabOpen] = useState(false);
    const calendarCollabRef = useRef<HTMLDivElement>(null);
    const queryClient = useQueryClient();

    // Ventana = mes actual exacto en zona horaria de empresa (cubre hasta 23:59:59 del último día)
    const windowStart = useMemo(() =>
        getDayBoundsUtc(format(startOfMonth(currentDate), 'yyyy-MM-dd'), companyTimezone).startIso,
        [currentDate, companyTimezone]
    );
    const windowEnd = useMemo(() =>
        getDayBoundsUtc(format(endOfMonth(currentDate), 'yyyy-MM-dd'), companyTimezone).endIso,
        [currentDate, companyTimezone]
    );

    // Meses adyacentes para prefetch silencioso
    const prevMonthStart = useMemo(() => getDayBoundsUtc(format(startOfMonth(subMonths(currentDate, 1)), 'yyyy-MM-dd'), companyTimezone).startIso, [currentDate, companyTimezone]);
    const prevMonthEnd   = useMemo(() => getDayBoundsUtc(format(endOfMonth(subMonths(currentDate, 1)), 'yyyy-MM-dd'), companyTimezone).endIso,   [currentDate, companyTimezone]);
    const nextMonthStart = useMemo(() => getDayBoundsUtc(format(startOfMonth(addMonths(currentDate, 1)), 'yyyy-MM-dd'), companyTimezone).startIso, [currentDate, companyTimezone]);
    const nextMonthEnd   = useMemo(() => getDayBoundsUtc(format(endOfMonth(addMonths(currentDate, 1)), 'yyyy-MM-dd'), companyTimezone).endIso,   [currentDate, companyTimezone]);

    // When collaborator cannot view team calendar, strictly lock queries to their own profile id
    const effectiveCalendarAssigneeId = canViewAllCalendar ? selectedCalendarCollabId : profile?.id;

    // Query principal — full data con JOINs, ventana = mes actual
    const { data: calendarEventsData, isLoading: loading } = useQuery({
        queryKey: ['calendar-follow-ups', windowStart, windowEnd, effectiveCalendarAssigneeId],
        queryFn: () => leadsService.getCalendarFollowUps(windowStart, windowEnd, effectiveCalendarAssigneeId),
        staleTime: 1 * 60 * 1000,
        gcTime: 15 * 60 * 1000,
        placeholderData: (previousData) => previousData,
    });
    // In-memory security guard: ensure non-admin collaborators without team calendar permission never see others' follow-ups
    const calendarEvents = useMemo(() => {
        const events = calendarEventsData ?? [];
        if (canViewAllCalendar) return events;
        return events.filter(ev => ev.assigned_to === profile?.id);
    }, [calendarEventsData, canViewAllCalendar, profile?.id]);

    // Query de gestiones ejecutadas (call_activities) en el mes para cruzar Agenda vs Actividad Realizada (Rendimiento)
    const { data: calendarCallActivitiesData } = useQuery({
        queryKey: ['calendar-call-activities', windowStart, windowEnd, effectiveCalendarAssigneeId, profile?.company_id],
        queryFn: async () => {
            const simId = localStorage.getItem('simulated_company_id');
            const companyId = simId || profile?.company_id;
            if (!companyId) return [];
            let q = supabase
                .from('call_activities')
                .select('id, user_id, lead_id, call_date, action_type, outcome, notes, lead:leads(id, name, company_name, assigned_to)')
                .eq('company_id', companyId)
                .gte('call_date', windowStart)
                .lte('call_date', windowEnd)
                .order('call_date', { ascending: false })
                .limit(3000);
            if (effectiveCalendarAssigneeId) {
                q = q.eq('user_id', effectiveCalendarAssigneeId);
            }
            const { data } = await q;
            return (data || []) as unknown as Array<{
                id: string;
                user_id: string;
                lead_id: string;
                call_date: string;
                action_type: string;
                outcome: string;
                notes: string | null;
                lead: { id: string; name: string; company_name: string | null; assigned_to?: string | null } | null;
            }>;
        },
        staleTime: 60 * 1000,
        gcTime: 10 * 60 * 1000,
    });

    const calendarCallActivities = useMemo(() => {
        const acts = calendarCallActivitiesData ?? [];
        if (canViewAllCalendar) {
            if (selectedCalendarCollabId) return acts.filter(a => a.user_id === selectedCalendarCollabId);
            return acts;
        }
        return acts.filter(a => a.user_id === profile?.id);
    }, [calendarCallActivitiesData, canViewAllCalendar, profile?.id, selectedCalendarCollabId]);

    // Prefetch silencioso de meses adyacentes — navegación sin spinner
    useEffect(() => {
        const prefetch = (start: string, end: string) =>
            queryClient.prefetchQuery({
                queryKey: ['calendar-follow-ups', start, end, effectiveCalendarAssigneeId],
                queryFn: () => leadsService.getCalendarFollowUps(start, end, effectiveCalendarAssigneeId),
                staleTime: 5 * 60 * 1000,
            });
        const timer = setTimeout(() => {
            prefetch(prevMonthStart, prevMonthEnd);
            prefetch(nextMonthStart, nextMonthEnd);
        }, 1000);
        return () => clearTimeout(timer);
    }, [currentDate, queryClient, prevMonthStart, prevMonthEnd, nextMonthStart, nextMonthEnd, effectiveCalendarAssigneeId]);

    // Realtime: invalidar cache cuando cambia un follow-up de esta empresa
    useEffect(() => {
        if (!profile?.company_id) return;
        const channel = supabase.channel(`calendar-live-${profile.company_id}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'follow_ups', filter: `company_id=eq.${profile.company_id}` },
                () => queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] })
            ).subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [queryClient, profile?.company_id]);

    // Cargar perfiles para filtro de responsable (admins o roles con acceso a calendario de equipo)
    useEffect(() => {
        if (!canViewAllCalendar || !profile?.company_id) return;
        const simId = localStorage.getItem('simulated_company_id');
        const companyId = simId || profile.company_id;
        supabase
            .from('profiles')
            .select('id, full_name, email, role, avatar_url')
            .eq('company_id', companyId)
            .eq('is_active', true)
            .order('full_name')
            .then(({ data }) => { if (data) setCalendarCollabProfiles(data); });
    }, [canViewAllCalendar, profile?.company_id, profile?.role]);

    // Click-outside para cerrar dropdown de responsable
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (calendarCollabRef.current && !calendarCollabRef.current.contains(e.target as Node)) {
                setIsCalendarCollabOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);


    // Real Google Calendar Events from integration (cached across month clicks; Edge Function returns active window)
    const { data: googleEventsData } = useQuery({
        queryKey: ['google-calendar-events', profile?.id, profile?.company_id, canViewAllCalendar],
        queryFn: async () => {
            if (!profile?.id || !profile?.company_id) return [];
            const simId = localStorage.getItem('simulated_company_id');
            const companyId = simId || profile.company_id;

            // Load active company profiles to map Google Calendar event ORGANIZER email -> CRM advisor
            const { data: teamProfilesData } = await supabase
                .from('profiles')
                .select('id, full_name, email, role, avatar_url')
                .eq('company_id', companyId)
                .eq('is_active', true);
            const teamProfiles = teamProfilesData || [];
            const profileByEmail = new Map<string, (typeof teamProfiles)[number]>();
            teamProfiles.forEach(p => {
                if (p.email) profileByEmail.set(p.email.toLowerCase().trim(), p);
            });

            // 1. Get personal integration
            const { data: personalInt } = await supabase
                .from('calendar_integrations')
                .select('id, user_id')
                .eq('user_id', profile.id)
                .eq('provider', 'google')
                .eq('is_active', true)
                .maybeSingle();

            // 2. Get shared calendars
            const sharedCals = await companyCalendarsService.getMyAccessibleCalendars(profile.id);

            // 3. Build sources (deduplicated by integration_id)
            const seenIntegrationIds = new Set<string>();
            const sources: any[] = [];
            if (personalInt) {
                seenIntegrationIds.add(personalInt.id);
                sources.push({ integration_id: personalInt.id, group_name: 'Mi Calendario', color: '#4285F4' });
            }
            sharedCals.forEach((ca: any) => {
                if (ca.calendar?.integration?.id && !seenIntegrationIds.has(ca.calendar.integration.id)) {
                    seenIntegrationIds.add(ca.calendar.integration.id);
                    sources.push({
                        integration_id: ca.calendar.integration.id,
                        group_name: ca.calendar.name,
                        color: ca.calendar.color
                    });
                }
            });

            if (canViewAllCalendar) {
                const { data: companyInts } = await supabase
                    .from('calendar_integrations')
                    .select('id, user_id, google_email')
                    .eq('company_id', companyId)
                    .eq('provider', 'google')
                    .eq('is_active', true);
                (companyInts || []).forEach((ci: any) => {
                    if (ci.id && !seenIntegrationIds.has(ci.id)) {
                        seenIntegrationIds.add(ci.id);
                        const ownerProfile = teamProfiles.find(tp => tp.id === ci.user_id);
                        sources.push({
                            integration_id: ci.id,
                            group_name: ownerProfile?.full_name || ci.google_email || 'Google Calendar',
                            color: '#4285F4'
                        });
                    }
                });
            }

            if (sources.length === 0) return [];

            // 4. Fetch from edge function
            const { data: fn, error } = await supabase.functions.invoke('google-calendar-sync', {
                body: { action: 'fetch_events_multi', integration_sources: sources }
            });
            if (error || !fn?.events) return [];

            // Deduplicate events across multiple team calendars by Google event ID,
            // ALWAYS preferring the true organizer copy (organizer.self === true) over guest copies.
            const uniqueEventsMap = new Map<string, any>();
            (fn.events as any[]).forEach((ev: any) => {
                if (!ev?.id) return;
                const existing = uniqueEventsMap.get(ev.id);
                uniqueEventsMap.set(ev.id, pickPreferredGoogleEventCopy(existing, ev));
            });

            return Array.from(uniqueEventsMap.values()).map((ev: any) => {
                const orgEmail = (ev.organizer?.email || ev.creator?.email || '').toLowerCase().trim();
                let matchedOrganizer = orgEmail ? profileByEmail.get(orgEmail) : undefined;
                if (!matchedOrganizer && Array.isArray(ev.attendees)) {
                    for (const att of ev.attendees) {
                        const attEmail = String(att?.email || '').toLowerCase().trim();
                        if (attEmail && profileByEmail.has(attEmail)) {
                            matchedOrganizer = profileByEmail.get(attEmail);
                            break;
                        }
                    }
                }

                return {
                    id: `google-${ev.id}`,
                    company_id: companyId,
                    lead_id: null,
                    action_type: 'google_calendar',
                    date: ev.start?.dateTime || ev.start?.date || new Date().toISOString(),
                    completed: false,
                    notes: ev.description || ev.location || '',
                    created_at: ev.created || new Date().toISOString(),
                    assigned_to: matchedOrganizer?.id || null,
                    completed_at: null,
                    action_result: null,
                    lead: { id: `g${ev.id}`, name: ev.summary || 'Evento Google', company_name: ev._groupName || ev._calendarName || null, email: orgEmail || null, phone: null },
                    assigned_profile: matchedOrganizer
                        ? {
                              id: matchedOrganizer.id,
                              full_name: matchedOrganizer.full_name,
                              avatar_url: matchedOrganizer.avatar_url || null,
                              role: matchedOrganizer.role || 'user'
                          }
                        : null,
                    _groupColor: ev._groupColor,
                    _rawEvent: ev
                } as any;
            });
        },
        enabled: showGoogleEvents && !!profile?.id,
        staleTime: 10 * 60 * 1000,   // 10 min — edge function is slow, avoid redundant calls
        gcTime: 30 * 60 * 1000,
        refetchOnWindowFocus: false,   // Never re-fire the edge function on tab switch
        refetchOnMount: false,          // Use cache on re-mount (navigating back to calendar)
    });
    const mockGoogleEvents = useMemo(() => {
        if (!showGoogleEvents) return [];
        return googleEventsData ?? [];
    }, [showGoogleEvents, googleEventsData]);

    // Outlook integration is not yet implemented — return empty array
    const mockOutlookEvents = useMemo(() => [], []);

    // Role-based filtering: admins y roles con permisos de equipo ven todos o filtran; agentes ven los suyos
    const filteredEvents = useMemo(() => {
        let baseEvents = calendarEvents.filter(ev => {
            if (ev.action_type === 'meeting') {
                return showCrmEvents || showGoogleEvents;
            }
            return showCrmEvents;
        });
        let events = [...baseEvents, ...mockGoogleEvents];
        if (canViewAllCalendar) {
            if (selectedCalendarCollabId) return events.filter(ev => ev.assigned_to === selectedCalendarCollabId);
            return events;
        }
        return events.filter(ev => ev.assigned_to === profile?.id);
    }, [calendarEvents, showCrmEvents, mockGoogleEvents, canViewAllCalendar, profile?.id, selectedCalendarCollabId]);

    const nextMonth = () => setCurrentDate(addMonths(currentDate, 1));
    const prevMonth = () => setCurrentDate(subMonths(currentDate, 1));
    const nextWeek = () => { setCurrentDate(addWeeks(currentDate, 1)); setSelectedDate(addWeeks(selectedDate, 1)); };
    const prevWeek = () => { setCurrentDate(subWeeks(currentDate, 1)); setSelectedDate(subWeeks(selectedDate, 1)); };

    // Toggle completion on a follow-up — enforces full-day (until 23:59:59) rule
    // Completing on the scheduled day (at any hour) marks it green; past-day overdue items stay missed.
    const handleToggleComplete = useCallback(async (evId: string, currentCompleted: boolean, scheduledDate?: string | null) => {
        if (!currentCompleted && scheduledDate && isCalendarDayPast(scheduledDate, companyTimezone)) {
            toast.error('Este seguimiento venció a las 11:59 p.m. de su día y queda como no realizado. Agenda un nuevo seguimiento para hoy.');
            return;
        }
        try {
            const nextCompleted = !currentCompleted;
            const completedAtIso = nextCompleted ? new Date().toISOString() : null;
            await leadsService.markFollowUpCompleted(evId, nextCompleted);
            // Optimistic update on active query key + invalidate for full consistency
            queryClient.setQueryData<CalendarEvent[]>(
                ['calendar-follow-ups', windowStart, windowEnd, effectiveCalendarAssigneeId],
                (prev) =>
                    (prev ?? []).map(ev =>
                        ev.id === evId
                            ? { ...ev, completed: nextCompleted, completed_at: completedAtIso }
                            : ev
                    )
            );
            queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
            queryClient.invalidateQueries({ queryKey: ['leads'], exact: false });
            toast.success(nextCompleted ? '✅ Seguimiento completado' : '↩️ Marcado como pendiente');
        } catch (err) {
            toast.error('Error al actualizar seguimiento');
        }
    }, [queryClient, companyTimezone, windowStart, windowEnd, effectiveCalendarAssigneeId]);

    // Delete follow-up and update React Query cache
    const handleDeleteFollowUp = useCallback(async (evId: string) => {
        if (!window.confirm('¿Estás seguro de que deseas eliminar este seguimiento?')) return;
        try {
            await leadsService.deleteFollowUp(evId);
            queryClient.setQueryData<CalendarEvent[]>(['calendar-follow-ups', windowStart, windowEnd, effectiveCalendarAssigneeId], (prev) =>
                (prev ?? []).filter(ev => ev.id !== evId)
            );
            // Also invalidate queries to ensure consistency
            queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
            queryClient.invalidateQueries({ queryKey: ['leads'], exact: false });
            setSelectedCrmEvent(null);
            toast.success('🗑️ Seguimiento eliminado');
        } catch (err) {
            toast.error('Error al eliminar seguimiento');
        }
    }, [queryClient, windowStart, windowEnd, effectiveCalendarAssigneeId]);

    // ─── Pre-indexed event map — O(n) once, O(1) per cell lookup ──────────────
    // BEFORE: getDailyEvents filtered ALL events for EACH of 42 grid cells
    //         → 42 cells × 200 events = 8,400+ comparisons on every render
    // NOW:    Build a Map<'yyyy-MM-dd', events[]> once when data changes
    //         → Each cell does a single Map.get() lookup — zero filtering
    const eventsByDay = useMemo(() => {
        const map = new Map<string, CalendarEvent[]>();
        filteredEvents.forEach(ev => {
            if (!ev.date) return;
            const key = format(utcToLocalDate(ev.date, companyTimezone), 'yyyy-MM-dd');
            if (!map.has(key)) map.set(key, []);
            map.get(key)!.push(ev);
        });
        // Sort each day's events by time once (not on every render)
        map.forEach((evs, key) => {
            map.set(key, [...evs].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()));
        });
        return map;
    }, [filteredEvents, companyTimezone]);

    const getDailyEvents = useCallback((date: Date): CalendarEvent[] => {
        return eventsByDay.get(format(date, 'yyyy-MM-dd')) ?? [];
    }, [eventsByDay]);

    const callActivitiesByDay = useMemo(() => {
        const map = new Map<string, typeof calendarCallActivities>();
        calendarCallActivities.forEach(act => {
            if (!act.call_date) return;
            const key = format(utcToLocalDate(act.call_date, companyTimezone), 'yyyy-MM-dd');
            if (!map.has(key)) map.set(key, []);
            map.get(key)!.push(act);
        });
        return map;
    }, [calendarCallActivities, companyTimezone]);

    const getDailyCallActivities = useCallback((date: Date) => {
        return callActivitiesByDay.get(format(date, 'yyyy-MM-dd')) ?? [];
    }, [callActivitiesByDay]);

    // Retroactive same-day credit index: grants green credit to past/current follow-ups
    // that have verified same-day CRM activity (call/WA/email/next follow-up <= 11:59 PM).
    const sameDayCreditIndex = useMemo(
        () => buildSameDayCreditIndex(calendarCallActivities, calendarEvents, companyTimezone),
        [calendarCallActivities, calendarEvents, companyTimezone]
    );

    const evalEventStatus = useCallback(
        (ev: CalendarEvent) => evaluateFollowUpStatus(ev, companyTimezone, new Date(), sameDayCreditIndex),
        [companyTimezone, sameDayCreditIndex]
    );

    const isEventDoneOnTime = useCallback(
        (ev: CalendarEvent) => isFollowUpCompletedOnTime(ev, companyTimezone, new Date(), sameDayCreditIndex),
        [companyTimezone, sameDayCreditIndex]
    );

    /* Summary: count per action type across all TODAY & UPCOMING events (valid all day until 23:59:59) */
    const actionSummary = useMemo(() => {
        const todayKey = getLocalDayKey(new Date(), companyTimezone);
        const counts: Record<string, CalendarEvent[]> = {};
        filteredEvents
            .filter(ev => {
                const evKey = getLocalDayKey(ev.date, companyTimezone);
                return Boolean(evKey && todayKey && evKey >= todayKey);
            })
            .forEach(ev => {
                const t = ev.action_type || 'call';
                if (!counts[t]) counts[t] = [];
                counts[t].push(ev);
            });
        return counts;
    }, [filteredEvents, companyTimezone]);

    /* Helper: get completion stats for a day — full-day rule (00:00 → 23:59:59 in companyTimezone) */
    const getDayProgress = useCallback((date: Date) => {
        const dayEvts = getDailyEvents(date);
        const total = dayEvts.length;
        const completed = dayEvts.filter(ev => isEventDoneOnTime(ev)).length;
        const isPast = isCalendarDayPast(date, companyTimezone);
        return { total, completed, isPast };
    }, [getDailyEvents, companyTimezone, isEventDoneOnTime]);

    /* Unique assignees for the selected day — used by mobile filter */
    const dayAssignees = useMemo(() => {
        const map = new Map<string, { id: string; full_name: string | null; avatar_url: string | null; count: number }>();
        getDailyEvents(selectedDate).forEach(ev => {
            if (ev.assigned_profile?.id) {
                const id = ev.assigned_profile.id;
                if (!map.has(id)) map.set(id, { id, full_name: ev.assigned_profile.full_name ?? null, avatar_url: ev.assigned_profile.avatar_url ?? null, count: 0 });
                map.get(id)!.count++;
            }
        });
        return Array.from(map.values());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [calendarEvents, selectedDate, companyTimezone]);

    const dayEventsTotal = useMemo(() => getDailyEvents(selectedDate).length,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [calendarEvents, selectedDate, companyTimezone]);
    const activeAssignee = selectedAssigneeId ? dayAssignees.find(a => a.id === selectedAssigneeId) ?? null : null;

    const handleMiniSelect = (d: Date) => {
        setCurrentDate(d);
        setSelectedDate(d);
    };

    /* ─── DESKTOP HEADER ──────────────────────────── */
    const renderHeader = () => (
        <div className="hidden md:flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5 pb-3 border-b border-gray-100/50">
            <div>
                <h1 className="text-2xl font-black text-gray-900 tracking-tight">Calendario</h1>
                <p className="text-sm text-gray-400 font-medium capitalize mt-0.5">
                    {format(currentDate, "MMMM yyyy", { locale: es })}
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-start lg:justify-end max-w-full">
                <div className="flex items-center p-1 bg-gray-100/80 rounded-xl mr-1">
                    <button onClick={() => setViewMode('month')} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'month' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-900'}`}>Mes</button>
                    <button onClick={() => { setViewMode('week'); setSelectedDate(startOfWeek(currentDate, { weekStartsOn: 0 })); }} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'week' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-900'}`}>Semana</button>
                    <button onClick={() => setViewMode('day')} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'day' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-900'}`}>Día</button>
                </div>
                <button
                    onClick={() => { setCurrentDate(new Date()); setSelectedDate(new Date()); setViewMode('month'); }}
                    className="px-3.5 h-9 rounded-xl border-2 border-gray-200 text-gray-600 font-bold text-xs hover:bg-gray-50 transition-all"
                >
                    Hoy
                </button>
                <div className="flex items-center bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                    <button onClick={prevMonth} className="p-2 hover:bg-gray-50 text-gray-500 transition-colors">
                        <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2 text-xs font-bold text-gray-700 capitalize min-w-[110px] text-center">
                        {format(currentDate, 'MMMM yyyy', { locale: es })}
                    </span>
                    <button onClick={nextMonth} className="p-2 hover:bg-gray-50 text-gray-500 transition-colors">
                        <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                </div>
                {/* Responsable filter — admins y colaboradores con permisos de seguimiento/calendario */}
                {canViewAllCalendar && (
                    <div className="relative" ref={calendarCollabRef}>
                        <button
                            onClick={() => setIsCalendarCollabOpen(!isCalendarCollabOpen)}
                            className={`flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-bold transition-all ${
                                selectedCalendarCollabId
                                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-200'
                                    : 'bg-white border-gray-200 text-gray-600 hover:text-indigo-600 hover:bg-indigo-50'
                            }`}
                        >
                            <Users className="w-3.5 h-3.5" />
                            <span className="hidden lg:inline max-w-[90px] truncate">
                                {selectedCalendarCollabName || 'Responsable'}
                            </span>
                            <ChevronDown className={`w-3 h-3 transition-transform ${isCalendarCollabOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {isCalendarCollabOpen && (
                            <div className="absolute right-0 top-full mt-2 w-52 bg-white rounded-2xl shadow-2xl border border-indigo-50 z-50 py-2 animate-in fade-in slide-in-from-top-2">
                                <button
                                    onClick={() => { setSelectedCalendarCollabId(undefined); setSelectedCalendarCollabName(null); setIsCalendarCollabOpen(false); }}
                                    className={`w-full text-left px-4 py-2 text-[11px] flex items-center gap-2 transition-colors ${
                                        !selectedCalendarCollabId ? 'bg-indigo-50 text-indigo-600 font-black' : 'text-slate-600 font-bold hover:bg-gray-50'
                                    }`}
                                >
                                    <div className="w-5 h-5 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                                        <Users className="w-3 h-3 text-slate-400" />
                                    </div>
                                    Todos los responsables
                                    {!selectedCalendarCollabId && <CheckCircle className="w-3 h-3 ml-auto shrink-0 text-indigo-600" />}
                                </button>
                                {calendarCollabProfiles.map(member => (
                                    <button
                                        key={member.id}
                                        onClick={() => { setSelectedCalendarCollabId(member.id); setSelectedCalendarCollabName(member.full_name); setIsCalendarCollabOpen(false); }}
                                        className={`w-full text-left px-4 py-2 text-[11px] flex items-center gap-2 transition-colors ${
                                            selectedCalendarCollabId === member.id ? 'bg-indigo-50 text-indigo-600 font-black' : 'text-slate-600 font-bold hover:bg-gray-50'
                                        }`}
                                    >
                                        <div className="w-5 h-5 rounded-full bg-indigo-100 flex items-center justify-center text-[9px] font-black text-indigo-600 shrink-0">
                                            {member.full_name.charAt(0).toUpperCase()}
                                        </div>
                                        <span className="truncate flex-1">{member.full_name}</span>
                                        {selectedCalendarCollabId === member.id && <CheckCircle className="w-3 h-3 shrink-0 text-indigo-600" />}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                <button
                    onClick={() => setShowCrmEvents(!showCrmEvents)}
                    className={`flex items-center gap-1.5 px-2.5 h-9 rounded-xl border text-xs font-bold transition-all shadow-sm ${
                        showCrmEvents 
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-700' 
                            : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                >
                    <Users className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">CRM</span>
                </button>

                <button
                    onClick={() => setShowGoogleEvents(!showGoogleEvents)}
                    className={`flex items-center gap-1.5 px-2.5 h-9 rounded-xl border text-xs font-bold transition-all shadow-sm ${
                        showGoogleEvents 
                            ? 'bg-[#4285F4]/10 border-[#4285F4]/30 text-[#4285F4]' 
                            : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">Google</span>
                </button>

                <button
                    onClick={() => setShowOutlookEvents(!showOutlookEvents)}
                    className={`flex items-center gap-1.5 px-2.5 h-9 rounded-xl border text-xs font-bold transition-all shadow-sm ${
                        showOutlookEvents 
                            ? 'bg-[#0078D4]/10 border-[#0078D4]/30 text-[#0078D4]' 
                            : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span className="hidden lg:inline">Outlook</span>
                </button>

                <button
                    onClick={() => setShowPerformanceReport(true)}
                    className="flex items-center gap-1.5 px-3 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 hover:text-indigo-600 hover:border-indigo-200 hover:bg-indigo-50/50 font-bold text-xs shadow-sm transition-all shrink-0 cursor-pointer"
                    title="Abrir reporte de Agenda, Gestiones, Demos, Cierres y Uso del Tiempo"
                >
                    <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Reporte</span>
                </button>

                <button
                    onClick={() => { setMeetSchedulerDate(new Date()); setShowMeetScheduler(true); }}
                    className="flex items-center gap-1.5 px-3 h-9 rounded-xl bg-gradient-to-r from-[#4285F4] to-[#1a73e8] hover:from-[#3367d6] hover:to-[#1557b0] text-white font-bold text-xs shadow-md shadow-[#4285F4]/30 transition-all shrink-0"
                >
                    <Video className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Nueva Reunión</span>
                    <span className="xl:hidden">Reunión</span>
                </button>
                <button
                    onClick={() => {
                        setNewFollowUpDate(selectedDate || new Date());
                        setShowNewFollowUpModal(true);
                    }}
                    className="flex items-center gap-1.5 px-3 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-200 transition-all ml-1 shrink-0"
                >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden xl:inline">Nuevo Seguimiento</span>
                    <span className="xl:hidden">Seguimiento</span>
                </button>
            </div>
        </div>
    );

    /* ─── MOBILE HEADER ─────────────────────────────── */
    const renderMobileHeader = () => (
        <div className="md:hidden flex items-center justify-between mb-4">
            <div>
                <h1 className="text-xl font-black text-gray-900">Mi Agenda</h1>
                <p className="text-xs text-gray-400 capitalize">
                    {format(selectedDate, "EEEE d 'de' MMMM", { locale: es })}
                </p>
            </div>
            <div className="flex items-center gap-3">
                {dayAssignees.length > 0 && (
                    <>
                        <button
                            onClick={() => setShowAssigneeFilter(true)}
                            className="relative w-9 h-9 rounded-xl flex items-center justify-center transition-all"
                            style={activeAssignee ? {} : { background: 'rgb(238 242 255)' }}
                        >
                            {activeAssignee ? (
                                <>
                                    {activeAssignee.avatar_url ? (
                                        <img
                                            src={activeAssignee.avatar_url}
                                            alt={activeAssignee.full_name ?? ''}
                                            className="w-9 h-9 rounded-xl object-cover ring-2 ring-indigo-300"
                                        />
                                    ) : (
                                        <div className="w-9 h-9 rounded-xl bg-indigo-200 text-indigo-800 flex items-center justify-center text-sm font-black ring-2 ring-indigo-300">
                                            {(activeAssignee.full_name ?? '?').charAt(0).toUpperCase()}
                                        </div>
                                    )}
                                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
                                        {activeAssignee.count}
                                    </span>
                                </>
                            ) : (
                                <SlidersHorizontal className="w-4 h-4 text-indigo-500" strokeWidth={2.5} />
                            )}
                        </button>
                        <span className="text-gray-300 font-light text-lg select-none">|</span>
                    </>
                )}
                <button
                    onClick={() => {
                        setNewFollowUpDate(selectedDate || new Date());
                        setShowNewFollowUpModal(true);
                    }}
                    className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-md shadow-indigo-200"
                >
                    <Plus className="w-4 h-4 text-white" />
                </button>
            </div>
        </div>
    );

    /* ─── DESKTOP SIDEBAR ───────────────────────────── */
    const renderSidebar = () => (
        <div className="hidden md:flex flex-col gap-4 w-48 shrink-0">
            {/* Mini Calendar */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                <MiniCalendar currentDate={currentDate} onSelect={handleMiniSelect} />
            </div>

            {/* Leyenda + Resumen del día seleccionado */}
            {(() => {
                const dayEvts = getDailyEvents(selectedDate);
                const dayActs = getDailyCallActivities(selectedDate);
                const grouped: Record<string, CalendarEvent[]> = {};
                dayEvts.forEach(ev => {
                    const t = ev.action_type || 'call';
                    if (!grouped[t]) grouped[t] = [];
                    grouped[t].push(ev);
                });
                const completedCount = dayEvts.filter(ev => isEventDoneOnTime(ev)).length;
                const totalCount = dayEvts.length;
                const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
                const isSelectedPast = isCalendarDayPast(selectedDate, companyTimezone);
                const barColor = pct === 100
                    ? 'bg-emerald-500'
                    : !isSelectedPast
                        ? (pct > 0 ? 'bg-indigo-500' : 'bg-gray-200')
                        : pct > 50 ? 'bg-amber-500' : pct > 0 ? 'bg-red-500' : 'bg-red-300';
                const textColor = pct === 100
                    ? 'text-emerald-600'
                    : !isSelectedPast
                        ? 'text-indigo-600'
                        : pct > 50 ? 'text-amber-600' : 'text-red-600';
                const extraExecuted = Math.max(0, dayActs.length - completedCount);

                return (
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Leyenda</p>
                        <p className="text-xs font-bold text-indigo-600 capitalize mb-3">
                            {format(selectedDate, "EEEE d 'de' MMMM", { locale: es })}
                        </p>

                        {/* Progress bar */}
                        {totalCount > 0 && (
                            <div className="mb-2.5">
                                <div className="flex items-center justify-between mb-1.5">
                                    <span className="text-[10px] font-black text-gray-500 uppercase">Agenda hoy</span>
                                    <span className={`text-xs font-black ${textColor}`}>
                                        {completedCount}/{totalCount} ({pct}%)
                                    </span>
                                </div>
                                <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                                    <div
                                        className={`h-full rounded-full ${barColor} transition-all duration-500`}
                                        style={{ width: `${pct}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        {/* Cruce directo con Rendimiento: Gestiones ejecutadas en el día */}
                        {(dayActs.length > 0 || totalCount > 0) && (
                            <button
                                type="button"
                                onClick={() => setShowPerformanceReport(true)}
                                className="w-full mb-3 p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50/50 border border-slate-200/80 hover:border-indigo-200 text-left transition-all cursor-pointer group"
                                title="Clic para abrir el reporte comparativo de Agenda, Hechos, Demos, Cierres y Tiempo"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-[9px] font-black text-slate-500 group-hover:text-indigo-700 uppercase tracking-wider">
                                        Gestiones hechas
                                    </span>
                                    <span className="text-xs font-black text-emerald-600">
                                        {dayActs.length}
                                    </span>
                                </div>
                                <p className="text-[9px] font-semibold text-slate-400 mt-0.5 leading-tight">
                                    {completedCount} de agenda · +{extraExecuted} adicionales
                                </p>
                                <span className="mt-1.5 pt-1.5 border-t border-slate-200/60 flex items-center justify-between text-[9px] font-bold text-indigo-600">
                                    <span>Ver reporte y tiempos</span>
                                    <ChevronRight className="w-3 h-3" />
                                </span>
                            </button>
                        )}

                        <div className="space-y-1.5 overflow-y-auto max-h-[128px] pr-0.5">
                            {Object.entries(ACTION_CONFIG)
                                .filter(([type]) => (grouped[type] || []).length > 0)
                                .map(([type, cfg]) => {
                                    const evs = grouped[type] || [];
                                    const doneCount = evs.filter(e => isEventDoneOnTime(e)).length;
                                    const leadIds = Array.from(new Set(
                                        evs
                                            .map(e => (e.lead?.id && !String(e.lead.id).startsWith('g') ? e.lead.id : null))
                                            .filter(Boolean) as string[]
                                    ));
                                    return (
                                        <button
                                            key={type}
                                            onClick={() => {
                                                if (leadIds.length > 0) {
                                                    navigate('/leads', { state: { leadIds, fromCalendar: true } });
                                                } else if (evs.length === 1) {
                                                    const ev = evs[0];
                                                    if (ev.action_type === 'google_calendar') setSelectedGoogleEvent(ev);
                                                    else setSelectedCrmEvent(ev);
                                                } else if (evs.length > 1) {
                                                    setDayDetailDate(selectedDate);
                                                }
                                            }}
                                            title={`${doneCount}/${evs.length} ${cfg.label}(s) completados`}
                                            className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-gray-50 hover:shadow-sm cursor-pointer group transition-all"
                                        >
                                            <span className={`w-2.5 h-2.5 rounded-full ${cfg.dotColor} shrink-0`} />
                                            <span className="flex-1 text-xs font-medium text-gray-700 text-left">
                                                {cfg.label}
                                            </span>
                                            <span className={`min-w-[28px] h-5 px-1.5 rounded-full flex items-center justify-center text-[9px] font-black group-hover:scale-110 transition-transform ${
                                                doneCount === evs.length ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-100 text-indigo-700'
                                            }`}>
                                                {doneCount}/{evs.length}
                                            </span>
                                        </button>
                                    );
                                })}
                        </div>

                        {/* Status Legend */}
                        <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
                            <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-1">Estados</p>
                            <div className="flex items-center gap-2">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                <span className="text-[11px] text-gray-600">Completado</span>
                            </div>
                            <div className="flex items-center gap-2" title="Solo vence al terminar el día (11:59 p.m.) sin haberse hecho">
                                <Circle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                <span className="text-[11px] text-gray-600">Vencido sin hacer</span>
                            </div>
                            <div className="flex items-center gap-2" title="Vigente todo el día agendado hasta las 11:59 p.m.">
                                <div className="w-3.5 h-3.5 rounded-full bg-indigo-500 shrink-0" />
                                <span className="text-[11px] text-gray-600">Pendiente (hasta 11:59 p.m.)</span>
                            </div>
                        </div>
                    </div>
                );
            })()}
            {/* Asignados del día (Agenda vs Gestiones Hechas) */}
            {(() => {
                const dayEvts = getDailyEvents(selectedDate);
                const dayActs = getDailyCallActivities(selectedDate);
                const profileLookup = new Map<string, { full_name: string; avatar_url: string | null }>();
                calendarCollabProfiles.forEach(p => {
                    profileLookup.set(p.id, { full_name: p.full_name || 'Sin nombre', avatar_url: p.avatar_url || null });
                });
                if (profile?.id && !profileLookup.has(profile.id)) {
                    profileLookup.set(profile.id, { full_name: profile.full_name || 'Mi Perfil', avatar_url: (profile as any).avatar_url || null });
                }

                // Group by assigned profile (combining scheduled follow_ups + executed call_activities)
                const assignedMap: Record<string, {
                    id: string;
                    full_name: string;
                    avatar_url: string | null;
                    count: number;
                    executedCount: number;
                    leadIds: string[];
                    events: CalendarEvent[];
                }> = {};

                dayEvts.forEach(ev => {
                    const p = ev.assigned_profile;
                    if (!p) return;
                    if (!assignedMap[p.id]) {
                        assignedMap[p.id] = {
                            id: p.id,
                            full_name: p.full_name || 'Sin nombre',
                            avatar_url: p.avatar_url,
                            count: 0,
                            executedCount: 0,
                            leadIds: [],
                            events: [],
                        };
                    }
                    assignedMap[p.id]!.count += 1;
                    assignedMap[p.id]!.events.push(ev);
                    const realLeadId = ev.lead?.id && !String(ev.lead.id).startsWith('g') ? ev.lead.id : null;
                    if (realLeadId && !assignedMap[p.id]!.leadIds.includes(realLeadId)) {
                        assignedMap[p.id]!.leadIds.push(realLeadId);
                    }
                });

                dayActs.forEach(act => {
                    if (!act.user_id) return;
                    const leadOwnerId = act.lead?.assigned_to || act.user_id;
                    const pInfo = profileLookup.get(act.user_id);
                    if (!assignedMap[act.user_id]) {
                        assignedMap[act.user_id] = {
                            id: act.user_id,
                            full_name: pInfo?.full_name || 'Asesor',
                            avatar_url: pInfo?.avatar_url || null,
                            count: 0,
                            executedCount: 0,
                            leadIds: [],
                            events: [],
                        };
                    }
                    assignedMap[act.user_id]!.executedCount += 1;
                    if (act.lead_id && leadOwnerId === act.user_id && !assignedMap[act.user_id]!.leadIds.includes(act.lead_id)) {
                        assignedMap[act.user_id]!.leadIds.push(act.lead_id);
                    }
                });

                const assignees = Object.values(assignedMap).sort((a, b) => (b.executedCount + b.count) - (a.executedCount + a.count));
                if (assignees.length === 0) return null;

                return (
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                        <div className="flex items-center justify-between mb-2">
                            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Asignados</p>
                            <span className="text-[8px] font-black text-gray-400 uppercase tracking-wider">Agenda · Hechos</span>
                        </div>
                        <div className="space-y-1.5 overflow-y-auto max-h-[140px] pr-0.5">
                            {assignees.map(a => (
                                <button
                                    key={a.id}
                                    onClick={() => {
                                        if (a.leadIds.length > 0) {
                                            navigate('/leads', { state: { leadIds: a.leadIds, assignedFilter: a.id, fromCalendar: true } });
                                        } else if (a.events.length === 1) {
                                            const ev = a.events[0];
                                            if (ev.action_type === 'google_calendar') setSelectedGoogleEvent(ev);
                                            else setSelectedCrmEvent(ev);
                                        } else {
                                            setDayDetailDate(selectedDate);
                                        }
                                    }}
                                    className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-xl hover:bg-gray-50 hover:shadow-sm transition-all group cursor-pointer"
                                    title={`${a.full_name}: ${a.count} agendado(s) hoy · ${a.executedCount} gestión(es) realizada(s) hoy`}
                                >
                                    {a.avatar_url ? (
                                        <img
                                            src={a.avatar_url}
                                            alt={a.full_name}
                                            className="w-6 h-6 rounded-full object-cover shrink-0 ring-2 ring-gray-100"
                                        />
                                    ) : (
                                        <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 text-[10px] font-black">
                                            {a.full_name.charAt(0).toUpperCase()}
                                        </div>
                                    )}
                                    <span className="flex-1 text-[11px] font-medium text-gray-700 text-left truncate group-hover:text-indigo-700 transition-colors">
                                        {a.full_name}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <span
                                            className="min-w-[20px] h-5 px-1 rounded-md flex items-center justify-center text-[9px] font-black bg-indigo-100 text-indigo-700"
                                            title="Agendados en calendario para este día"
                                        >
                                            {a.count}
                                        </span>
                                        <span
                                            className="min-w-[20px] h-5 px-1 rounded-md flex items-center justify-center text-[9px] font-black bg-emerald-100 text-emerald-700"
                                            title="Gestiones realizadas hoy (mismo dato que Rendimiento → Actividad)"
                                        >
                                            {a.executedCount}
                                        </span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                );
            })()}
        </div>
    );

    /* ─── DESKTOP MONTH GRID ────────────────────────── */
    const renderMonthView = () => {
        const monthStart = startOfMonth(currentDate);
        const monthEnd = endOfMonth(monthStart);
        const days = eachDayOfInterval({
            start: startOfWeek(monthStart, { weekStartsOn: 0 }),
            end: endOfWeek(monthEnd, { weekStartsOn: 0 }),
        });
        const weekDays = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

        return (
            <div className="hidden md:flex flex-1 flex-col bg-white rounded-2xl border border-gray-100 shadow-sm">
                {/* Week day headers */}
                <div className="grid grid-cols-7 border-b border-gray-100">
                    {weekDays.map(d => (
                        <div key={d} className="py-3 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest">
                            {d}
                        </div>
                    ))}
                </div>

                {/* Day cells */}
                <div className="grid grid-cols-7 flex-1 divide-x divide-y divide-gray-100">
                    {days.map((day) => {
                        const dayEvents = getDailyEvents(day);
                        const { total, completed, isPast } = getDayProgress(day);
                        const inMonth = isSameMonth(day, monthStart);
                        const isDayToday = isCalendarDayToday(day, companyTimezone);
                        const MAX_VISIBLE = 4;
                        const isDaySelected = isSameDay(day, selectedDate);
                        return (
                            <div
                                key={day.toISOString()}
                                onClick={() => setSelectedDate(day)}
                                onDoubleClick={() => {
                                    if (dayEvents.length > 0) {
                                        const realLeadIds = Array.from(new Set(
                                            dayEvents
                                                .map(e => (e.lead?.id && !String(e.lead.id).startsWith('g') ? e.lead.id : null))
                                                .filter(Boolean) as string[]
                                        ));
                                        if (realLeadIds.length > 0) {
                                            navigate('/leads', { state: { leadIds: realLeadIds, fromCalendar: true } });
                                        } else {
                                            setDayDetailDate(day);
                                        }
                                    }
                                }}
                                className={`min-h-[130px] p-2 flex flex-col transition-colors cursor-pointer
                                    ${!inMonth ? 'bg-gray-50/60' : 'bg-white'}
                                    ${isDayToday && !isDaySelected ? 'bg-indigo-50/30' : ''}
                                    ${isDaySelected ? 'ring-1 ring-inset ring-indigo-200 bg-indigo-50/20' : 'hover:bg-indigo-50/10'}
                                `}
                            >
                                {/* Date number + progress badge */}
                                <div className="flex justify-between items-start mb-1.5">
                                    <span className={`
                                        text-sm font-bold w-7 h-7 flex items-center justify-center rounded-full transition-all
                                        ${isDayToday ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200' : ''}
                                        ${isDaySelected && !isDayToday ? 'text-indigo-600' : ''}
                                        ${!inMonth ? 'text-gray-300' : !isDayToday && !isDaySelected ? 'text-gray-700' : ''}
                                    `}>
                                        {format(day, 'd')}
                                    </span>
                                    {dayEvents.length > 0 && (() => {
                                        const pct = total > 0 ? (completed / total) * 100 : 0;
                                        const bgColor = pct === 100 ? 'bg-emerald-100 text-emerald-700' : isPast && pct < 100 ? 'bg-red-100 text-red-700' : 'bg-indigo-100 text-indigo-700';
                                        return (
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const allLeadIds = Array.from(new Set(
                                                        dayEvents
                                                            .map(ev => (ev.lead?.id && !String(ev.lead.id).startsWith('g') ? ev.lead.id : null))
                                                            .filter(Boolean) as string[]
                                                    ));
                                                    const completedLeadIds = Array.from(new Set(
                                                        dayEvents
                                                            .filter(ev => isEventDoneOnTime(ev))
                                                            .map(ev => (ev.lead?.id && !String(ev.lead.id).startsWith('g') ? ev.lead.id : null))
                                                            .filter(Boolean) as string[]
                                                    ));
                                                    if (allLeadIds.length > 0) {
                                                        navigate('/leads', {
                                                            state: {
                                                                leadIds: allLeadIds,
                                                                completedLeadIds,
                                                                fromCalendar: true,
                                                                calendarDate: format(day, "EEEE d 'de' MMMM", { locale: es })
                                                            }
                                                        });
                                                    } else {
                                                        setDayDetailDate(day);
                                                    }
                                                }}
                                                title={`${completed}/${total} completados — click para ver en Leads`}
                                                className={`min-w-[28px] h-5 px-1.5 rounded-full ${bgColor} text-[9px] font-black transition-all hover:scale-110 flex items-center justify-center gap-0.5`}
                                            >
                                                {pct === 100 && <CheckCircle2 className="w-2.5 h-2.5" />}
                                                {completed}/{total}
                                            </button>
                                        );
                                    })()}
                                </div>

                                {/* Event pills */}
                                <div className="flex flex-col gap-0.5 flex-1">
                                    {dayEvents.slice(0, MAX_VISIBLE).map(ev => {
                                        const cfg = getActionCfg(ev.action_type);
                                        const timeStr = formatTimeInZone(ev.date, companyTimezone);
                                        const fuStatus = evalEventStatus(ev);
                                        const isDone = fuStatus.isCompletedOnTime;
                                        const isOverdue = fuStatus.isOverdue;
                                        return (
                                            <button
                                                key={ev.id}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    if (ev.action_type === 'google_calendar') { setSelectedGoogleEvent(ev); return; }
                                                    if (ev.action_type === 'outlook_calendar') { return; }
                                                    setSelectedCrmEvent(ev);
                                                }}
                                                title={`${ev.lead?.name ?? ev.notes ?? 'Reunión'} · ${timeStr}${isDone ? ' ✅ Completado' : fuStatus.status === 'completed_late' ? ' ⚠️ Vencido (hecho día posterior)' : isOverdue ? ' ⚠️ Vencido sin hacer' : ' · Vigente hasta 11:59 p.m.'}`}
                                                className={`w-full text-left px-1.5 py-1 rounded-md transition-all flex items-center gap-1 ${
                                                    isDone
                                                        ? 'bg-emerald-50 text-emerald-600 border-l-2 border-emerald-400 opacity-70'
                                                        : isOverdue
                                                            ? 'bg-red-50 text-red-700 border-l-2 border-red-400'
                                                            : cfg.pill
                                                }`}
                                            >
                                                {isDone ? (
                                                    <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                                                ) : isOverdue ? (
                                                    <Circle className="w-3 h-3 text-red-400 shrink-0" />
                                                ) : null}
                                                <span className={`text-[10px] font-medium leading-tight flex-1 truncate ${isDone ? 'line-through' : ''}`}>
                                                    {ev.lead?.name ?? ev.notes ?? 'Reunión'}
                                                </span>
                                                {/* Meet link badge — shows if event has a Google Meet link */}
                                                {(ev as any).meet_link && (
                                                    <a
                                                        href={(ev as any).meet_link}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={e => e.stopPropagation()}
                                                        title="Abrir Google Meet"
                                                        className="shrink-0 w-4 h-4 rounded-full bg-[#4285F4] flex items-center justify-center hover:bg-[#3367d6] transition-colors"
                                                    >
                                                        <Video className="w-2.5 h-2.5 text-white" />
                                                    </a>
                                                )}
                                                <span className="text-[9px] opacity-60 shrink-0 leading-tight">
                                                    {timeStr}
                                                </span>
                                            </button>
                                        );
                                    })}
                                    {dayEvents.length > MAX_VISIBLE && (
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setDayDetailDate(day); }}
                                            className="text-[9px] text-indigo-500 font-bold hover:text-indigo-700 text-left pl-1 mt-0.5 transition-colors w-full"
                                        >
                                            + {dayEvents.length - MAX_VISIBLE} más
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>

            </div>
        );
    };

    /* ─── MOBILE: summary badges ──────────────────── */
    const renderMobileSummary = () => {
        const hasSummary = Object.values(actionSummary).some(v => v.length > 0);
        if (!hasSummary) return null;
        return (
            <div className="md:hidden bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-4">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Mis Seguimientos</p>
                <div className="flex flex-wrap gap-2">
                    {Object.keys(ACTION_CONFIG).map(type => {
                        const cfg = getActionCfg(type);
                        const events = actionSummary[type] || [];
                        if (events.length === 0) return null;
                        const Icon = cfg.Icon;
                        const leadIds = events.map(e => e.lead?.id).filter(Boolean);
                        return (
                            <button
                                key={type}
                                onClick={() => navigate('/leads', { state: { leadIds, fromCalendar: true } })}
                                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl ${cfg.badge} hover:shadow-md transition-all`}
                            >
                                <Icon className={`w-3.5 h-3.5 ${cfg.badgeText}`} />
                                <span className={`text-xs font-bold ${cfg.badgeText}`}>{cfg.label}</span>
                                <span className={`min-w-[20px] h-5 rounded-full ${cfg.dotColor} text-white text-[10px] font-black flex items-center justify-center px-1`}>
                                    {events.length}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    };

    /* ─── DESKTOP WEEK GRID ────────────────────────── */
    const renderWeekView = () => {
        const start = startOfWeek(currentDate, { weekStartsOn: 0 });
        const weekDays = Array.from({ length: 7 }).map((_, i) => addDays(start, i));
        const hours = Array.from({ length: 17 }).map((_, i) => i + 6); // 6 AM to 10 PM

        return (
            <div className="hidden md:flex flex-1 flex-col bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden h-[800px]">
                {/* Week day headers */}
                <div className="grid grid-cols-8 border-b border-gray-100 sticky top-0 bg-white z-10">
                    <div className="py-3 px-2 border-r border-gray-100 bg-gray-50"></div>
                    {weekDays.map(d => {
                        const isDayToday = isCalendarDayToday(d, companyTimezone);
                        const isSelected = isSameDay(d, selectedDate);
                        return (
                            <div key={d.toISOString()} onClick={() => setSelectedDate(d)} className={`py-3 text-center flex flex-col items-center justify-center border-r border-gray-100 cursor-pointer hover:bg-gray-50 transition-colors ${isDayToday ? 'bg-indigo-50/30' : ''} ${isSelected ? 'border-b-2 border-b-indigo-500' : ''}`}>
                                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{format(d, 'EEE', { locale: es })}</span>
                                <span className={`text-lg font-black ${isDayToday ? 'text-indigo-600' : 'text-gray-900'}`}>{format(d, 'd')}</span>
                            </div>
                        );
                    })}
                </div>

                {/* Week grid (Scrollable) */}
                <div className="flex-1 overflow-y-auto">
                    <div className="relative" style={{ minHeight: `${hours.length * 60}px` }}>
                        {hours.map(h => (
                            <div key={h} className="grid grid-cols-8 border-b border-gray-50 h-[60px] absolute w-full" style={{ top: `${(h - 6) * 60}px` }}>
                                <div className="text-[10px] font-bold text-gray-400 text-right pr-2 pt-1 border-r border-gray-100 bg-gray-50">{h}:00</div>
                                {weekDays.map((d, i) => (
                                    <div key={i} className="border-r border-gray-50 relative group hover:bg-indigo-50/10 cursor-pointer transition-colors" onClick={() => { setSelectedDate(d); setDayDetailDate(d); }}></div>
                                ))}
                            </div>
                        ))}
                        {/* Events overlay */}
                        {weekDays.map((day, dayIdx) => {
                            const events = getDailyEvents(day);
                            return events.map((ev, evIdx) => {
                                const { hour: startHour, minute: startMin } = getHourAndMinuteInZone(ev.date, companyTimezone);
                                if (startHour < 6 || startHour > 22) return null; // out of view bounds
                                
                                const top = ((startHour - 6) * 60) + startMin;
                                const height = 50; // fixed height for event block
                                const cfg = getActionCfg(ev.action_type);
                                const Icon = cfg.Icon;
                                const fuStatus = evalEventStatus(ev);
                                const isDone = fuStatus.isCompletedOnTime;
                                const isOverdue = fuStatus.isOverdue;
                                return (
                                    <div 
                                        key={ev.id}
                                        onClick={(e) => { e.stopPropagation(); if (ev.action_type === 'google_calendar') { setSelectedGoogleEvent(ev); return; } if (ev.action_type === 'outlook_calendar') { return; } setSelectedCrmEvent(ev); }}
                                        className={`absolute rounded-xl p-2 text-[10px] leading-snug overflow-hidden cursor-pointer hover:z-20 transition-all hover:scale-[1.02] hover:shadow-md border flex flex-col justify-between ${
                                            isDone 
                                                ? 'opacity-55 bg-gray-50 border-gray-200 text-gray-400' 
                                                : isOverdue
                                                    ? 'bg-rose-50/90 border-rose-200 text-rose-800 hover:bg-rose-100/90'
                                                    : `backdrop-blur-[1px] ${cfg.pill}`
                                        }`}
                                        style={{
                                            top: `${top}px`,
                                            height: `${height}px`,
                                            left: `calc(${(dayIdx + 1) * (100 / 8)}% + 3px)`,
                                            width: `calc(${100 / 8}% - 6px)`,
                                            zIndex: 10 + evIdx
                                        }}
                                        title={`${ev.lead?.name || ev.notes || 'Evento'} - ${formatTimeInZone(ev.date, companyTimezone)}`}
                                    >
                                        <div className="flex items-center gap-1 min-w-0">
                                            <Icon className="w-2.5 h-2.5 shrink-0 opacity-80" />
                                            <span className="font-extrabold truncate flex-1 leading-tight">{ev.lead?.name || ev.notes || 'Evento'}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-[8px] font-bold opacity-75 mt-0.5">
                                            <span>{formatTimeInZone(ev.date, companyTimezone)}</span>
                                            {isDone && <CheckCircle2 className="w-2.5 h-2.5 text-emerald-500 shrink-0" />}
                                        </div>
                                    </div>
                                );
                            });
                        })}
                    </div>
                </div>
            </div>
        );
    };

    /* ─── DESKTOP DAY GRID ─────────────────────────── */
    const renderDayView = () => {
        const hours = Array.from({ length: 17 }).map((_, i) => i + 6); // 6 AM to 10 PM
        const dayEvents = getDailyEvents(selectedDate);
        return (
            <div className="hidden md:flex flex-1 flex-col bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden h-[800px]">
                {/* Header */}
                <div className="py-4 border-b border-gray-100 bg-gray-50 flex flex-col items-center justify-center relative">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 flex items-center gap-1 bg-white p-1 rounded-xl shadow-sm border border-gray-200">
                        <button onClick={() => setSelectedDate(subDays(selectedDate, 1))} className="p-1 hover:bg-gray-100 rounded-lg"><ChevronLeft className="w-5 h-5 text-gray-500"/></button>
                        <button onClick={() => setSelectedDate(addDays(selectedDate, 1))} className="p-1 hover:bg-gray-100 rounded-lg"><ChevronRight className="w-5 h-5 text-gray-500"/></button>
                    </div>
                    <span className="text-sm font-black text-gray-500 uppercase tracking-widest">{format(selectedDate, 'EEEE', { locale: es })}</span>
                    <span className="text-3xl font-black text-gray-900">{format(selectedDate, 'd MMMM', { locale: es })}</span>
                </div>
                {/* Day Grid */}
                <div className="flex-1 overflow-y-auto">
                    <div className="relative" style={{ minHeight: `${hours.length * 80}px` }}>
                        {hours.map(h => (
                            <div key={h} className="flex border-b border-gray-50 h-[80px] absolute w-full" style={{ top: `${(h - 6) * 80}px` }}>
                                <div className="w-20 text-xs font-bold text-gray-400 text-right pr-3 pt-2 border-r border-gray-100 bg-gray-50 shrink-0">{h}:00</div>
                                <div className="flex-1 hover:bg-indigo-50/5 transition-colors cursor-pointer" onClick={() => setDayDetailDate(selectedDate)}></div>
                            </div>
                        ))}
                        {/* Events */}
                        {dayEvents.map((ev, evIdx) => {
                            const { hour: startHour, minute: startMin } = getHourAndMinuteInZone(ev.date, companyTimezone);
                            if (startHour < 6 || startHour > 22) return null; // out of bounds
                            const top = ((startHour - 6) * 80) + (startMin / 60 * 80);
                            const height = 70; 
                            const cfg = getActionCfg(ev.action_type);
                            const Icon = cfg.Icon;
                            const fuStatus = evalEventStatus(ev);
                            const isDone = fuStatus.isCompletedOnTime;
                            const isOverdue = fuStatus.isOverdue;
                            return (
                                <div 
                                    key={ev.id}
                                    onClick={(e) => { e.stopPropagation(); if (ev.action_type === 'google_calendar') { setSelectedGoogleEvent(ev); return; } if (ev.action_type === 'outlook_calendar') { return; } setSelectedCrmEvent(ev); }}
                                    className={`absolute left-24 right-4 rounded-2xl p-3.5 cursor-pointer shadow-sm hover:shadow-md hover:scale-[1.005] transition-all flex flex-col justify-between border ${
                                        isDone 
                                            ? 'opacity-55 bg-gray-50 border-gray-200 text-gray-400 font-medium' 
                                            : isOverdue
                                                ? 'bg-rose-50/90 border-rose-200 text-rose-800 hover:bg-rose-100/90'
                                                : `backdrop-blur-[2px] ${cfg.pill}`
                                    }`}
                                    style={{
                                        top: `${top}px`,
                                        height: `${height}px`,
                                    }}
                                >
                                    <div className="flex justify-between items-start gap-4">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <div className={`p-1.5 rounded-lg shrink-0 ${isDone ? 'bg-gray-100 text-gray-400' : 'bg-white/60 shadow-sm text-indigo-600'}`}>
                                                <Icon className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-extrabold text-sm truncate text-gray-900 leading-tight">
                                                    {ev.lead?.name || ev.notes || cfg.label} {ev.lead?.company_name ? ` · ${ev.lead.company_name}` : ''}
                                                </div>
                                                {ev.lead?.name && ev.notes && (
                                                    <div className="text-[11px] mt-0.5 opacity-85 truncate font-medium text-gray-500">
                                                        {ev.notes}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <span className="text-xs font-black text-gray-700 bg-white/50 px-2 py-0.5 rounded-lg shadow-sm border border-gray-100">{formatTimeInZone(ev.date, companyTimezone)}</span>
                                            {isDone && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        );
    };

    /* ─── MOBILE: Week strip + Timeline ──────────── */
    const renderTimelineView = () => {
        const start = startOfWeek(currentDate, { weekStartsOn: 0 });
        const weekDays = Array.from({ length: 7 }).map((_, i) => addDays(start, i));
        const todaysEvents = getDailyEvents(selectedDate)
            .filter(ev => !selectedAssigneeId || ev.assigned_profile?.id === selectedAssigneeId);

        return (
            <div className="md:hidden space-y-4 animate-in slide-in-from-right duration-300">
                {/* Week navigation header */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    {/* Month nav */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-50">
                        <button onClick={prevWeek} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 transition-colors">
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <span className="text-sm font-black text-gray-700 capitalize">
                            {format(currentDate, 'MMMM yyyy', { locale: es })}
                        </span>
                        <button onClick={nextWeek} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 transition-colors">
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>

                    {/* Day pills */}
                    <div className="flex justify-between px-2 py-3">
                        {weekDays.map(day => {
                            const isSelected = isSameDay(day, selectedDate);
                            const isDayToday = isCalendarDayToday(day, companyTimezone);
                            const hasEvents = getDailyEvents(day).length > 0;

                            return (
                                <button
                                    key={day.toISOString()}
                                    onClick={() => setSelectedDate(day)}
                                    className={`flex flex-col items-center gap-1 px-2 py-2 rounded-2xl transition-all ${isSelected
                                        ? 'bg-indigo-600 shadow-lg shadow-indigo-200 scale-105'
                                        : 'hover:bg-gray-50'
                                        }`}
                                >
                                    <span className={`text-[10px] font-black uppercase ${isSelected ? 'text-indigo-200' : 'text-gray-400'}`}>
                                        {format(day, 'EEE', { locale: es })}
                                    </span>
                                    <span className={`text-base font-black ${isSelected ? 'text-white' : isDayToday ? 'text-indigo-600' : 'text-gray-800'
                                        }`}>
                                        {format(day, 'd')}
                                    </span>
                                    {hasEvents && (
                                        <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-indigo-200' : 'bg-indigo-500'}`} />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Events count header with progress */}
                <div className="flex items-center justify-between px-1">
                    <h3 className="font-black text-gray-800 text-sm">
                        {todaysEvents.length > 0
                            ? `${todaysEvents.length} Evento${todaysEvents.length !== 1 ? 's' : ''}`
                            : 'Sin eventos'}
                    </h3>
                    {todaysEvents.length > 0 && (() => {
                        const completed = todaysEvents.filter(ev => isEventDoneOnTime(ev)).length;
                        const total = todaysEvents.length;
                        const pct = Math.round((completed / total) * 100);
                        const isSelectedPast = isCalendarDayPast(selectedDate, companyTimezone);
                        const color = pct === 100
                            ? 'text-emerald-600 bg-emerald-50'
                            : !isSelectedPast
                                ? 'text-indigo-600 bg-indigo-50'
                                : pct > 50 ? 'text-amber-600 bg-amber-50' : 'text-red-600 bg-red-50';
                        return (
                            <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black ${color}`}>
                                {pct === 100 && <CheckCircle2 className="w-3.5 h-3.5" />}
                                {completed}/{total}
                                <span className="font-semibold opacity-70">({pct}%)</span>
                            </span>
                        );
                    })()}
                </div>

                {/* Timeline */}
                {todaysEvents.length > 0 ? (
                    <div className="relative space-y-3 pb-24">
                        {/* Vertical line */}
                        <div className="absolute left-4 top-2 bottom-0 w-0.5 bg-gradient-to-b from-indigo-200 via-gray-100 to-transparent" />

                        {todaysEvents.map(ev => {
                            const cfg = getActionCfg(ev.action_type);
                            const timeStr = formatTimeInZone(ev.date, companyTimezone);
                            const Icon = cfg.Icon;
                            const fuStatus = evalEventStatus(ev);
                            const isDone = fuStatus.isCompletedOnTime;
                            const isOverdue = fuStatus.isOverdue;

                            return (
                                <div key={ev.id} className="relative pl-10">
                                    {/* Timeline dot — green if completed on time, red if overdue (past 11:59 PM) */}
                                    <div className={`absolute left-2 top-4 w-4 h-4 rounded-full shadow-md ring-2 ring-white z-10 flex items-center justify-center ${
                                        isDone ? 'bg-emerald-500' : isOverdue ? 'bg-red-500' : cfg.dotColor
                                    }`}>
                                        {isDone ? (
                                            <CheckCircle2 className="w-2.5 h-2.5 text-white" />
                                        ) : (
                                            <Icon className="w-2.5 h-2.5 text-white" />
                                        )}
                                    </div>

                                    {/* Card */}
                                    <div
                                        onClick={() => { if (ev.action_type === 'google_calendar') { setSelectedGoogleEvent(ev); return; } if (ev.action_type === 'outlook_calendar') { return; } setSelectedCrmEvent(ev); }}
                                        className={`relative p-4 rounded-2xl border shadow-sm active:scale-[0.98] transition-transform cursor-pointer ${
                                            isDone
                                                ? 'bg-emerald-50/50 border-emerald-200'
                                                : isOverdue
                                                    ? 'bg-red-50/30 border-red-200'
                                                    : 'bg-white border-gray-100'
                                        }`}
                                    >
                                        {/* Top row */}
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <span className={`
                                                    inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide
                                                    ${isDone ? 'bg-emerald-100 border border-emerald-200 text-emerald-700' : isOverdue ? 'bg-red-100 border border-red-200 text-red-700' : cfg.badge + ' ' + cfg.badgeText}
                                                `}>
                                                    {isDone ? <CheckCircle2 className="w-2.5 h-2.5" /> : <Icon className="w-2.5 h-2.5" />}
                                                    {isDone ? 'Hecho' : fuStatus.status === 'completed_late' ? '⚠ Fuera de fecha' : isOverdue ? '⚠ Vencido' : cfg.label}
                                                </span>
                                            </div>
                                            <span className="flex items-center gap-1 text-xs font-bold text-gray-400">
                                                <Clock className="w-3 h-3" />
                                                {timeStr}
                                            </span>
                                        </div>

                                        {/* Lead info */}
                                        <h4 className={`font-black text-base leading-tight mb-0.5 ${isDone ? 'text-emerald-800 line-through opacity-70' : 'text-gray-900'}`}>
                                            {ev.lead?.name ?? ev.notes ?? '—'}
                                        </h4>
                                        {ev.lead?.company_name && (
                                            <p className="text-xs text-gray-400 font-medium mb-2">{ev.lead.company_name}</p>
                                        )}
                                        {ev.lead?.name && ev.notes && (
                                            <p className="text-xs text-gray-400 italic bg-gray-50 rounded-lg px-2.5 py-1.5 mt-2 truncate">
                                                "{ev.notes}"
                                            </p>
                                        )}

                                        {/* Quick actions row */}
                                        <div className="flex items-center gap-2 mt-3">
                                            {/* Complete / Undo button — blocked for past-day overdue items */}
                                            {isOverdue ? (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setNewFollowUpDate(new Date());
                                                        setNewFollowUpLead(ev.lead?.id ? { id: ev.lead.id, name: ev.lead.name } : null);
                                                        setShowNewFollowUpModal(true);
                                                    }}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95 bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                                                >
                                                    <CalendarDays className="w-3 h-3" /> Reagendar hoy
                                                </button>
                                            ) : (
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); handleToggleComplete(ev.id, isDone, ev.date); }}
                                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95 ${
                                                        isDone
                                                            ? 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                                                            : 'bg-emerald-500 text-white shadow-md shadow-emerald-200 hover:bg-emerald-600'
                                                    }`}
                                                >
                                                    {isDone ? (
                                                        <><RotateCcw className="w-3 h-3" /> Deshacer</>
                                                    ) : (
                                                        <><CheckCircle2 className="w-3 h-3" /> Completar</>
                                                    )}
                                                </button>
                                            )}
                                            {!isDone && ev.lead?.phone && (
                                                <a
                                                    href={`tel:${ev.lead.phone}`}
                                                    onClick={e => e.stopPropagation()}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-600 rounded-xl text-xs font-bold hover:bg-emerald-100 transition-colors"
                                                >
                                                    <Phone className="w-3 h-3" />
                                                    Llamar
                                                </a>
                                            )}
                                            {!isDone && ev.lead?.email && (
                                                <a
                                                    href={`mailto:${ev.lead.email}`}
                                                    onClick={e => e.stopPropagation()}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-50 text-orange-600 rounded-xl text-xs font-bold hover:bg-orange-100 transition-colors"
                                                >
                                                    <Mail className="w-3 h-3" />
                                                    Email
                                                </a>
                                            )}
                                        </div>
                                        {/* Avatar asignado — esquina inferior derecha */}
                                        {ev.assigned_profile && (
                                            ev.assigned_profile.avatar_url ? (
                                                <img
                                                    src={ev.assigned_profile.avatar_url}
                                                    alt={ev.assigned_profile.full_name ?? ''}
                                                    title={ev.assigned_profile.full_name ?? ''}
                                                    className="absolute top-3 right-3 w-8 h-8 rounded-full object-cover ring-2 ring-white shadow-md"
                                                />
                                            ) : (
                                                <div
                                                    title={ev.assigned_profile.full_name ?? ''}
                                                    className="absolute top-3 right-3 w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-sm font-black ring-2 ring-white shadow-md"
                                                >
                                                    {(ev.assigned_profile.full_name ?? '?').charAt(0).toUpperCase()}
                                                </div>
                                            )
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-16 text-center bg-white rounded-2xl border border-dashed border-gray-200">
                        <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mb-3">
                            <CalendarDays className="w-8 h-8 text-indigo-300" />
                        </div>
                        <p className="text-gray-600 font-bold">¡Día libre!</p>
                        <p className="text-sm text-gray-400 mt-1">No hay seguimientos para hoy</p>
                    </div>
                )}
            </div>
        );
    };

    /* ─── ROOT ──────────────────────────────────────── */
    return (
        <div className="max-w-7xl mx-auto">
            {/* Mobile header */}
            {renderMobileHeader()}

            {/* Assignee filter — premium iOS sheet */}
            {showAssigneeFilter && (
                <div
                    className="fixed inset-0 z-[9999] flex items-end"
                    style={{ backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', background: 'rgba(0,0,0,0.45)' }}
                    onClick={() => setShowAssigneeFilter(false)}
                >
                    <div
                        className="w-full rounded-t-[32px] overflow-hidden"
                        style={{ background: 'rgba(255,255,255,0.97)', boxShadow: '0 -8px 40px rgba(0,0,0,0.18)' }}
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Handle */}
                        <div className="flex justify-center pt-3 pb-1">
                            <div className="w-12 h-1.5 rounded-full bg-gray-300/80" />
                        </div>

                        {/* Title */}
                        <div className="px-6 pt-3 pb-4">
                            <p className="text-[11px] font-black text-gray-400 uppercase tracking-[0.12em] text-center">Asignado</p>
                        </div>

                        {/* Items */}
                        <div className="px-4 pb-2 space-y-1">
                            {/* Todos */}
                            <button
                                onClick={() => { setSelectedAssigneeId(null); setShowAssigneeFilter(false); }}
                                className="w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98]"
                                style={!selectedAssigneeId ? { background: 'rgb(239 246 255)' } : {}}
                            >
                                <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center shrink-0 shadow-sm">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="9" cy="7" r="3" /><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
                                        <circle cx="17" cy="7" r="3" opacity=".5" /><path d="M21 21v-2a4 4 0 0 0-3-3.87" opacity=".5" />
                                    </svg>
                                </div>
                                <div className="flex-1 text-left">
                                    <p className="text-[15px] font-semibold text-gray-900 leading-tight">Todos</p>
                                    <p className="text-[12px] text-gray-400 mt-0.5">{dayEventsTotal} seguimiento{dayEventsTotal !== 1 ? 's' : ''}</p>
                                </div>
                                {!selectedAssigneeId && (
                                    <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-blue-500 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                                        <path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z" clipRule="evenodd" />
                                    </svg>
                                )}
                            </button>

                            {/* Thin separator */}
                            <div className="mx-4 h-px bg-gray-100" />

                            {dayAssignees.map((a, idx) => (
                                <div key={a.id}>
                                    <button
                                        onClick={() => { setSelectedAssigneeId(a.id); setShowAssigneeFilter(false); }}
                                        className="w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl transition-all active:scale-[0.98]"
                                        style={selectedAssigneeId === a.id ? { background: 'rgb(239 246 255)' } : {}}
                                    >
                                        {a.avatar_url ? (
                                            <img
                                                src={a.avatar_url}
                                                alt={a.full_name ?? ''}
                                                className="w-12 h-12 rounded-full object-cover shrink-0 shadow-sm ring-2 ring-gray-100"
                                            />
                                        ) : (
                                            <div
                                                className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 shadow-sm text-lg font-bold text-white"
                                                style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}
                                            >
                                                {(a.full_name ?? '?').charAt(0).toUpperCase()}
                                            </div>
                                        )}
                                        <div className="flex-1 text-left">
                                            <p className="text-[15px] font-semibold text-gray-900 leading-tight">{a.full_name ?? 'Sin nombre'}</p>
                                            <p className="text-[12px] text-gray-400 mt-0.5">{a.count} seguimiento{a.count !== 1 ? 's' : ''}</p>
                                        </div>
                                        {selectedAssigneeId === a.id ? (
                                            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-blue-500 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                                                <path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z" clipRule="evenodd" />
                                            </svg>
                                        ) : (
                                            <div className="w-5 h-5 rounded-full border-2 border-gray-300 shrink-0" />
                                        )}
                                    </button>
                                    {idx < dayAssignees.length - 1 && <div className="mx-4 h-px bg-gray-100" />}
                                </div>
                            ))}
                        </div>

                        {/* Safe area bottom + cancel */}
                        <div className="px-4 pt-2 pb-8">
                            <button
                                onClick={() => setShowAssigneeFilter(false)}
                                className="w-full py-3.5 rounded-2xl bg-gray-100 text-gray-700 font-semibold text-[15px] active:scale-[0.98] transition-all"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </div>
            )}


            {/* Desktop header */}
            {renderHeader()}


            {loading ? (
                <div className="flex justify-center p-20">
                    <div className="relative">
                        <div className="w-10 h-10 rounded-full border-2 border-indigo-100" />
                        <div className="w-10 h-10 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin absolute inset-0" />
                    </div>
                </div>
            ) : (
                <>
                    {/* Mobile summary badges */}
                    {renderMobileSummary()}

                    {/* Desktop layout: sidebar + grid */}
                    <div className="hidden md:flex gap-5 items-start">
                        {renderSidebar()}
                        {viewMode === 'month' && renderMonthView()}
                        {viewMode === 'week' && renderWeekView()}
                        {viewMode === 'day' && renderDayView()}
                    </div>

                    {/* Mobile: timeline */}
                    {renderTimelineView()}
                </>
            )}

            {/* Day Detail Modal */}
            {dayDetailDate && (() => {
                const dayEvts = getDailyEvents(dayDetailDate);
                const dayActs = getDailyCallActivities(dayDetailDate);
                const doneCount = dayEvts.filter(e => isEventDoneOnTime(e)).length;
                const totalCount = dayEvts.length;
                const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
                const isDetailPast = isCalendarDayPast(dayDetailDate, companyTimezone);
                const pctColor = pct === 100 ? 'text-emerald-600' : !isDetailPast ? 'text-indigo-600' : pct > 50 ? 'text-amber-600' : 'text-red-600';
                const barColor = pct === 100 ? 'bg-emerald-500' : !isDetailPast ? 'bg-indigo-500' : pct > 50 ? 'bg-amber-500' : 'bg-red-500';
                const profileLookup = new Map<string, { full_name: string; avatar_url: string | null }>();
                calendarCollabProfiles.forEach(p => {
                    profileLookup.set(p.id, { full_name: p.full_name || 'Asesor', avatar_url: p.avatar_url || null });
                });
                if (profile?.id && !profileLookup.has(profile.id)) {
                    profileLookup.set(profile.id, { full_name: profile.full_name || 'Mi Perfil', avatar_url: (profile as any).avatar_url || null });
                }

                return (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => setDayDetailDate(null)}>
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[82vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                            {/* Header */}
                            <div className="p-5 border-b border-gray-100">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-lg font-black text-gray-900 capitalize">
                                            {format(dayDetailDate, "EEEE d 'de' MMMM", { locale: es })}
                                        </h2>
                                        <p className="text-xs text-gray-400 mt-0.5">
                                            Agenda del día ({doneCount}/{totalCount}) · Gestiones realizadas ({dayActs.length})
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <span className={`text-lg font-black ${pctColor}`}>{doneCount}/{totalCount}</span>
                                        <button onClick={() => setDayDetailDate(null)} className="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors">
                                            <X className="w-4 h-4 text-gray-500" />
                                        </button>
                                    </div>
                                </div>
                                {/* Progress bar */}
                                <div className="mt-3 w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                                    <div className={`h-full rounded-full ${barColor} transition-all duration-500`} style={{ width: `${pct}%` }} />
                                </div>
                                {/* Tabs: Agenda vs Gestiones Hechas */}
                                <div className="mt-3 flex items-center gap-2 bg-gray-100/80 p-1 rounded-xl">
                                    <button
                                        type="button"
                                        onClick={() => setDayDetailTab('scheduled')}
                                        className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                            dayDetailTab === 'scheduled'
                                                ? 'bg-white text-indigo-700 shadow-xs'
                                                : 'text-gray-500 hover:text-gray-800'
                                        }`}
                                    >
                                        Agenda ({dayEvts.length})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDayDetailTab('executed')}
                                        className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                            dayDetailTab === 'executed'
                                                ? 'bg-white text-emerald-700 shadow-xs'
                                                : 'text-gray-500 hover:text-gray-800'
                                        }`}
                                    >
                                        Gestiones Hechas ({dayActs.length})
                                    </button>
                                </div>
                            </div>

                            {/* List */}
                            <div className="flex-1 overflow-y-auto p-4 space-y-2">
                                {dayDetailTab === 'scheduled' ? (
                                    dayEvts.length === 0 ? (
                                        <p className="text-center text-xs text-gray-400 py-8">Sin compromisos agendados para este día.</p>
                                    ) : dayEvts.map(ev => {
                                        const cfg = getActionCfg(ev.action_type);
                                        const Icon = cfg.Icon;
                                        const timeStr = formatTimeInZone(ev.date, companyTimezone);
                                        const fuStatus = evalEventStatus(ev);
                                        const isDone = fuStatus.isCompletedOnTime;
                                        const isOverdue = fuStatus.isOverdue;

                                        return (
                                            <div key={ev.id} className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${
                                                isDone
                                                    ? 'bg-emerald-50/50 border-emerald-200'
                                                    : isOverdue
                                                        ? 'bg-red-50/30 border-red-200'
                                                        : 'bg-white border-gray-100'
                                            }`}>
                                                {/* Status icon */}
                                                <button
                                                    onClick={() => handleToggleComplete(ev.id, isDone, ev.date)}
                                                    className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                                                        isDone
                                                            ? 'bg-emerald-500 text-white'
                                                            : isOverdue
                                                                ? 'bg-red-100 text-red-500 hover:bg-red-200'
                                                                : 'bg-gray-100 text-gray-400 hover:bg-emerald-100 hover:text-emerald-500'
                                                    }`}
                                                    title={isDone ? 'Desmarcar' : isOverdue ? 'Venció a las 11:59 p.m. de su día (no realizado)' : 'Marcar como completado'}
                                                >
                                                    {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                                                </button>

                                                {/* Info */}
                                                <div className="flex-1 min-w-0">
                                                    <button
                                                        onClick={() => { 
                                                            if (ev.action_type === 'google_calendar') {
                                                                setDayDetailDate(null);
                                                                setSelectedGoogleEvent(ev);
                                                                return;
                                                            }
                                                            setDayDetailDate(null); 
                                                            ev.lead && navigate('/leads', { state: { leadId: ev.lead.id } }); 
                                                        }}
                                                        className={`text-sm font-bold text-left hover:text-indigo-600 transition-colors ${
                                                            isDone ? 'text-emerald-700 line-through opacity-70' : 'text-gray-900'
                                                        }`}
                                                    >
                                                        {ev.lead?.name ?? '—'}
                                                    </button>
                                                    <div className="flex items-center gap-2 mt-0.5">
                                                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold ${isDone ? 'text-emerald-600' : isOverdue ? 'text-red-600' : cfg.badgeText}`}>
                                                            <Icon className="w-2.5 h-2.5" />
                                                            {isDone ? 'Hecho' : fuStatus.status === 'completed_late' ? '⚠ Fuera de fecha' : isOverdue ? '⚠ Vencido' : cfg.label}
                                                        </span>
                                                        <span className="text-[10px] text-gray-400">{timeStr}</span>
                                                        {ev.lead?.company_name && <span className="text-[10px] text-gray-300">• {ev.lead.company_name}</span>}
                                                    </div>
                                                </div>
                                                {/* Assignee */}
                                                {ev.assigned_profile && (
                                                    ev.assigned_profile.avatar_url ? (
                                                        <img src={ev.assigned_profile.avatar_url} alt={ev.assigned_profile.full_name ?? ''} title={ev.assigned_profile.full_name ?? ''} className="w-7 h-7 rounded-full object-cover ring-2 ring-white shadow-sm shrink-0" />
                                                    ) : (
                                                        <div title={ev.assigned_profile.full_name ?? ''} className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-black ring-2 ring-white shadow-sm shrink-0">
                                                            {(ev.assigned_profile.full_name ?? '?').charAt(0).toUpperCase()}
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        );
                                    })
                                ) : (
                                    dayActs.length === 0 ? (
                                        <p className="text-center text-xs text-gray-400 py-8">Sin gestiones registradas en este día.</p>
                                    ) : dayActs.map(act => {
                                        const cfg = getActionCfg(act.action_type === 'quote_sent' ? 'quote' : act.action_type || 'call');
                                        const Icon = cfg.Icon;
                                        const timeStr = formatTimeInZone(act.call_date, companyTimezone);
                                        const pInfo = profileLookup.get(act.user_id);
                                        return (
                                            <div key={act.id} className="flex items-center gap-3 p-3 rounded-xl border bg-emerald-50/30 border-emerald-200/80 transition-all">
                                                <div className="shrink-0 w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                                                    <CheckCircle2 className="w-4 h-4" />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setDayDetailDate(null);
                                                            if (act.lead_id) navigate('/leads', { state: { leadId: act.lead_id } });
                                                        }}
                                                        className="text-sm font-bold text-left text-gray-900 hover:text-indigo-600 transition-colors"
                                                    >
                                                        {act.lead?.name ?? 'Prospecto'}
                                                    </button>
                                                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                                                            <Icon className="w-2.5 h-2.5" />
                                                            {cfg.label} · {act.outcome === 'connected' ? 'Conectado' : 'Registrado'}
                                                        </span>
                                                        <span className="text-[10px] text-gray-400">{timeStr}</span>
                                                        {pInfo && <span className="text-[10px] font-bold text-indigo-600">• {pInfo.full_name}</span>}
                                                    </div>
                                                    {act.notes && (
                                                        <p className="text-[11px] text-gray-600 mt-1 line-clamp-1">{act.notes}</p>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}

            
            {/* CRM EVENT DETAIL MODAL */}
            {selectedCrmEvent && (() => {
                const crmStatus = evalEventStatus(selectedCrmEvent);
                const isCrmDone = crmStatus.isCompletedOnTime;
                const isCrmOverdue = crmStatus.isOverdue;
                return (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => setSelectedCrmEvent(null)}>
                    <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-[520px] flex flex-col relative overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        
                        {/* Premium Header */}
                        <div className="bg-gradient-to-br from-indigo-900 to-indigo-800 p-6 text-white shrink-0 relative">
                            <div className="flex items-center gap-2 mb-2">
                                <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-white" style={{ backgroundColor: getActionCfg(selectedCrmEvent.action_type).dotColor.replace('bg-', '') || '#6366f1' }}>
                                    {getActionCfg(selectedCrmEvent.action_type).label}
                                </span>
                                {isCrmDone ? (
                                    <span className="bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider">
                                        {crmStatus.creditedRetroactively ? 'Completado · Gestión del día' : 'Completado'}
                                    </span>
                                ) : isCrmOverdue ? (
                                    <span className="bg-rose-500/25 border border-rose-400/40 text-rose-200 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider">
                                        {crmStatus.status === 'completed_late' ? 'Vencido · Fuera de fecha' : 'Vencido sin hacer'}
                                    </span>
                                ) : (
                                    <span className="bg-amber-500/20 border border-amber-500/30 text-amber-300 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider">
                                        {crmStatus.isPendingToday ? 'Vigente hoy hasta 11:59 p.m.' : 'Pendiente'}
                                    </span>
                                )}
                            </div>
                            <h2 className="text-lg font-black text-white leading-snug tracking-tight pr-8">
                                {selectedCrmEvent.notes || `Seguimiento: ${getActionCfg(selectedCrmEvent.action_type).label}`}
                            </h2>
                            <button 
                                onClick={() => setSelectedCrmEvent(null)} 
                                className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Scrollable details body */}
                        <div className="p-6 space-y-5 overflow-y-auto max-h-[55vh]">
                            {/* Date & Time Row */}
                            <div className="flex items-center gap-3 bg-slate-50 border border-slate-100 rounded-2xl p-4">
                                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                                    <Clock className="w-5 h-5" />
                                </div>
                                <div>
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Fecha & Hora</p>
                                    <p className="text-sm font-bold text-slate-800 leading-snug mt-0.5">
                                        {selectedCrmEvent.date
                                            ? `${format(utcToLocalDate(selectedCrmEvent.date, companyTimezone), "EEEE, d 'de' MMMM", { locale: es })} · ${formatTimeInZone(selectedCrmEvent.date, companyTimezone)}`
                                            : ''}
                                    </p>
                                </div>
                            </div>

                            {/* Lead Information */}
                            {selectedCrmEvent.lead && (
                                <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl space-y-2">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5 pl-0.5">
                                        <Users className="w-4 h-4 text-slate-500" />
                                        Prospecto / Cliente
                                    </p>
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <p className="text-sm font-bold text-slate-800">{selectedCrmEvent.lead.name}</p>
                                            {selectedCrmEvent.lead.company_name && (
                                                <p className="text-xs text-slate-400 mt-0.5">{selectedCrmEvent.lead.company_name}</p>
                                            )}
                                        </div>
                                        <button
                                            onClick={() => {
                                                setSelectedCrmEvent(null);
                                                navigate('/leads', { state: { leadId: selectedCrmEvent.lead?.id } });
                                            }}
                                            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 rounded-xl font-bold text-xs transition-all"
                                        >
                                            Ver Detalles
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Responsible Profile */}
                            {selectedCrmEvent.assigned_profile && (
                                <div className="flex items-center gap-3 bg-slate-50 border border-slate-100 rounded-2xl p-4">
                                    <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-md font-black ring-2 ring-white shadow-sm shrink-0">
                                        {(selectedCrmEvent.assigned_profile.full_name || '?').charAt(0).toUpperCase()}
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Asignado a</p>
                                        <p className="text-sm font-bold text-slate-800 leading-snug mt-0.5">
                                            {selectedCrmEvent.assigned_profile.full_name || 'Asignado'}
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Actions Footer */}
                        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex gap-3 shrink-0">
                            {isCrmOverdue ? (
                                <button
                                    onClick={() => {
                                        const leadInfo = selectedCrmEvent.lead?.id
                                            ? { id: selectedCrmEvent.lead.id, name: selectedCrmEvent.lead.name }
                                            : null;
                                        setSelectedCrmEvent(null);
                                        setNewFollowUpDate(new Date());
                                        setNewFollowUpLead(leadInfo);
                                        setShowNewFollowUpModal(true);
                                    }}
                                    className="flex-1 py-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 shadow-sm border bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700"
                                >
                                    📅 Reagendar para hoy
                                </button>
                            ) : crmStatus.creditedRetroactively && crmStatus.isPastDay ? (
                                <div className="flex-1 py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border bg-emerald-50 border-emerald-200 text-emerald-700">
                                    ✅ Cumplido en fecha (gestión del día)
                                </div>
                            ) : (
                                <button
                                    onClick={() => {
                                        handleToggleComplete(selectedCrmEvent.id, isCrmDone, selectedCrmEvent.date);
                                        setSelectedCrmEvent(null);
                                    }}
                                    className={`flex-1 py-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 shadow-sm border ${
                                        isCrmDone
                                            ? 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                                            : 'bg-emerald-500 border-emerald-500 text-white hover:bg-emerald-600 shadow-emerald-200/50 shadow-md'
                                    }`}
                                >
                                    {isCrmDone ? '↩️ Marcar Pendiente' : '✅ Completar'}
                                </button>
                            )}
                            {canDeleteFollowUp && (
                                <button
                                    onClick={() => handleDeleteFollowUp(selectedCrmEvent.id)}
                                    className="flex-1 py-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-rose-200/50"
                                >
                                    🗑️ Eliminar
                                </button>
                            )}
                        </div>

                    </div>
                </div>
                );
            })()}

            {/* GOOGLE EVENT MODAL */}
            {selectedGoogleEvent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => setSelectedGoogleEvent(null)}>
                    <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-[520px] flex flex-col relative overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        
                        {/* Premium Header */}
                        <div className="bg-gradient-to-br from-slate-900 to-slate-800 p-6 text-white shrink-0 relative">
                            <div className="absolute right-4 top-4 opacity-[0.03]">
                                <CalendarIcon className="w-24 h-24 text-white" />
                            </div>
                            <div className="flex items-center flex-wrap gap-2 mb-2">
                                <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-white" style={{ backgroundColor: selectedGoogleEvent._groupColor || '#4285F4' }}>
                                    Google Calendar Event
                                </span>
                                {(selectedGoogleEvent._rawEvent?._integrationEmail || selectedGoogleEvent._rawEvent?.organizer?.email) && (
                                    <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold bg-white/10 text-slate-200 truncate max-w-[260px]">
                                        Agenda: {selectedGoogleEvent._rawEvent?._integrationEmail || selectedGoogleEvent._rawEvent?.organizer?.email}
                                    </span>
                                )}
                            </div>
                            <h2 className="text-lg font-black text-white leading-snug tracking-tight pr-8">
                                {selectedGoogleEvent._rawEvent?.summary || selectedGoogleEvent.lead?.name || 'Evento sin título'}
                            </h2>
                            <button 
                                onClick={() => setSelectedGoogleEvent(null)} 
                                className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Scrollable details body */}
                        <div className="p-6 space-y-5 overflow-y-auto max-h-[55vh]">
                            
                            {/* Date & Time Row */}
                            <div className="flex items-center gap-3 bg-slate-50 border border-slate-100 rounded-2xl p-4">
                                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                                    <Clock className="w-5 h-5" />
                                </div>
                                <div>
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Fecha & Hora</p>
                                    {(() => {
                                        const eventTz = selectedGoogleEvent._rawEvent?.start?.timeZone || companyTimezone;
                                        const startIso = selectedGoogleEvent.date;
                                        const endIso = selectedGoogleEvent._rawEvent?.end?.dateTime;
                                        const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
                                        const primaryStart = startIso ? formatTimeInZone(startIso, eventTz) : '';
                                        const primaryEnd = endIso ? formatTimeInZone(endIso, eventTz) : '';
                                        const localStart = startIso && browserTz ? formatTimeInZone(startIso, browserTz) : '';
                                        const localEnd = endIso && browserTz ? formatTimeInZone(endIso, browserTz) : '';
                                        const showLocalDiff = Boolean(browserTz && browserTz !== eventTz && localStart && localStart !== primaryStart);

                                        return (
                                            <>
                                                <p className="text-sm font-bold text-slate-800 leading-snug mt-0.5 capitalize">
                                                    {startIso ? `${format(utcToLocalDate(startIso, eventTz), "EEEE, d 'de' MMMM", { locale: es })} · ${primaryStart}` : ''}
                                                    {primaryEnd ? ` - ${primaryEnd}` : ''}
                                                </p>
                                                <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                                                    Zona: {eventTz}
                                                    {showLocalDiff && (
                                                        <span className="text-indigo-600 font-semibold">
                                                            {` · Tu hora (${browserTz}): ${localStart}${localEnd ? ` - ${localEnd}` : ''}`}
                                                        </span>
                                                    )}
                                                </p>
                                            </>
                                        );
                                    })()}
                                </div>
                            </div>

                            {/* Google Meet Button */}
                            {selectedGoogleEvent._rawEvent?.hangoutLink && (
                                <div className="p-4 bg-blue-50/40 border border-blue-100 rounded-2xl flex items-center justify-between gap-4">
                                    <div className="flex items-center gap-3 text-slate-700">
                                        <div className="w-10 h-10 rounded-xl bg-[#4285F4]/10 flex items-center justify-center text-[#4285F4] shrink-0">
                                            <Video className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-black text-slate-800">Videollamada</p>
                                            <p className="text-xs text-slate-500 font-medium mt-0.5">Google Meet</p>
                                        </div>
                                    </div>
                                    <a 
                                        href={selectedGoogleEvent._rawEvent.hangoutLink} 
                                        target="_blank" 
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#4285F4] hover:bg-[#3367d6] text-white rounded-xl font-bold text-xs transition-all shadow-md shadow-[#4285F4]/20"
                                    >
                                        Unirse ahora
                                        <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                </div>
                            )}

                            {/* Attendees */}
                            {selectedGoogleEvent._rawEvent?.attendees && selectedGoogleEvent._rawEvent.attendees.length > 0 && (
                                <div className="space-y-3">
                                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5 pl-0.5">
                                        <Users className="w-4 h-4 text-slate-500" />
                                        Asistentes ({selectedGoogleEvent._rawEvent.attendees.length})
                                    </h3>
                                    <div className="flex flex-col gap-2 max-h-[180px] overflow-y-auto pr-1">
                                        {selectedGoogleEvent._rawEvent.attendees.map((att: any, i: number) => (
                                            <div key={i} className="flex items-center gap-3 bg-slate-50/50 hover:bg-slate-50 rounded-xl p-2.5 border border-slate-100/50 transition-colors">
                                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-50 to-indigo-100 flex items-center justify-center text-xs font-black text-indigo-700 border border-indigo-200/40 shrink-0">
                                                    {(att.displayName || att.email || '?').charAt(0).toUpperCase()}
                                                </div>
                                                <div className="flex flex-col min-w-0">
                                                    <span className="text-xs font-bold text-slate-800 truncate">
                                                        {att.displayName || (typeof att.email === 'string' ? att.email.split('@')[0] : 'Invitado')}
                                                    </span>
                                                    <span className="text-[10px] font-medium text-slate-400 truncate">
                                                        {att.email}
                                                    </span>
                                                </div>
                                                {att.organizer && (
                                                    <span className="ml-auto text-[9px] font-black uppercase tracking-wider text-indigo-600 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-full shrink-0">
                                                        Organizador
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Description */}
                            {selectedGoogleEvent._rawEvent?.description && (
                                <div className="space-y-2">
                                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5 pl-0.5">
                                        <AlignLeft className="w-4 h-4 text-slate-500" />
                                        Agenda / Detalles
                                    </h3>
                                    <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 max-h-[140px] overflow-y-auto">
                                        <div 
                                            className="text-xs leading-relaxed text-slate-600 prose prose-sm max-w-none break-words" 
                                            dangerouslySetInnerHTML={{ __html: selectedGoogleEvent._rawEvent.description }} 
                                        />
                                    </div>
                                </div>
                            )}

                        </div>

                        {/* Actions Footer */}
                        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex gap-3 shrink-0">
                            <button
                                onClick={() => setSelectedGoogleEvent(null)}
                                className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-100 transition-all"
                            >
                                Cerrar
                            </button>
                    <button
                        onClick={() => {
                                    setEditGoogleEvent(selectedGoogleEvent);
                                    setSelectedGoogleEvent(null);
                                }}
                                className="flex-1 py-3 rounded-xl bg-[#4285F4] hover:bg-[#3367d6] text-white font-bold text-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-[#4285F4]/20"
                            >
                                ✏️ Editar Reunión
                            </button>
                        </div>

                    </div>
                </div>
            )}
            {/* Google Meet Scheduler Modal (Create Mode) */}
            {showMeetScheduler && (
                <GoogleMeetScheduler
                    initialDate={meetSchedulerDate}
                    onClose={() => { setShowMeetScheduler(false); setMeetSchedulerDate(undefined); }}
                />
            )}

            {editGoogleEvent && (
                <GoogleMeetScheduler
                    initialEvent={editGoogleEvent}
                    onClose={() => setEditGoogleEvent(null)}
                />
            )}

            {/* Reporte Ejecutivo de Agenda, Gestiones, Demos, Cierres y Uso del Tiempo */}
            <CalendarPerformanceReportModal
                isOpen={showPerformanceReport}
                onClose={() => setShowPerformanceReport(false)}
                initialDate={selectedDate || new Date()}
                companyId={localStorage.getItem('simulated_company_id') || profile?.company_id || ''}
                companyTimezone={companyTimezone}
                googleEvents={googleEventsData || []}
                onNavigateLead={(leadId) => {
                    setShowPerformanceReport(false);
                    navigate('/leads', { state: { leadId } });
                }}
            />

            {/* New FollowUp Modal */}
            <NewFollowUpModal
                isOpen={showNewFollowUpModal}
                onClose={() => {
                    setShowNewFollowUpModal(false);
                    setNewFollowUpLead(null);
                }}
                onSuccess={() => {
                    queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
                    queryClient.invalidateQueries({ queryKey: ['leads'], exact: false });
                }}
                initialDate={newFollowUpDate || selectedDate || new Date()}
                initialLeadId={newFollowUpLead?.id}
                initialLeadName={newFollowUpLead?.name}
                companyTimezone={companyTimezone}
                teamMembers={calendarCollabProfiles}
                canAssignOthers={canAssignOthers}
                currentUserId={profile?.id}
            />
        </div>
    );
}
