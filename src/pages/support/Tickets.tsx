import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TicketIcon, AlertCircle, CheckCircle2, Filter, Plus, Search, ChevronDown, ChevronRight, Timer, ShieldCheck, X, TrendingUp, RefreshCw, AlertTriangle, UserCheck, Edit2, MoreHorizontal, CalendarDays, Tag, Send, ArrowUpDown, CalendarRange, Trophy, CalendarClock, Settings, Users, Paperclip, Image, FileVideo, Trash2, Bell, Check, Globe } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../services/supabase';
import { ticketService, type Ticket, type TicketCategory, type TicketStatus, type TicketPriority, type TicketStats, type CompanyAgent, type TicketLead } from '../../services/tickets';
import { Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from 'recharts';
import { formatDistanceToNow, format } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { CategoryManager } from './components/CategoryManager';
import { TicketPanel } from './components/TicketPanel';
import { storageService } from '../../services/storage';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { TICKET_STATUS_META, TICKET_MODULES, buildStructuredTicketTitle, matchesTicketSearchQuery } from '../../lib/ticketWorkflow';

const SC: Record<TicketStatus, { label: string; color: string; bg: string }> = TICKET_STATUS_META as Record<
    TicketStatus,
    { label: string; color: string; bg: string }
>;
const PC: Record<TicketPriority, { label: string; color: string; bg: string; icon: string }> = {
    low: { label: 'Baja', color: 'text-gray-500', bg: 'bg-gray-100', icon: '↓' },
    medium: { label: 'Media', color: 'text-blue-500', bg: 'bg-blue-50', icon: '→' },
    high: { label: 'Alta', color: 'text-amber-500', bg: 'bg-amber-50', icon: '↑' },
    urgent: { label: 'Urgente', color: 'text-red-500', bg: 'bg-red-50', icon: '⚡' },
};
const PCOLS = ['#6B7280', '#3B82F6', '#F59E0B', '#EF4444'];
const STATUS_ORDER: TicketStatus[] = ['new', 'open', 'pending', 'resolved', 'closed'];

function AgentAvatar({ agent }: { agent: CompanyAgent }) {
    return (
        <div className="w-7 h-7 rounded-lg bg-indigo-100 flex items-center justify-center text-[10px] font-black text-indigo-600 shrink-0 overflow-hidden">
            {agent.avatar_url ? <img src={agent.avatar_url} className="w-full h-full object-cover" alt="" /> : agent.full_name?.charAt(0)?.toUpperCase() || '?'}
        </div>
    );
}

const Tip = ({ active, payload, label }: { active?: boolean; payload?: { value: number; name?: string }[]; label?: string }) => {
    if (!active || !payload?.length) return null;
    return <div className="bg-white border border-gray-100 rounded-xl shadow-xl px-4 py-3 text-xs">{label && <p className="font-bold text-gray-400 mb-1">{label}</p>}{payload.map((p, i) => <p key={i} className="font-black text-gray-800">{p.name ? `${p.name}: ` : ''}{p.value}</p>)}</div>;
};

type ComplianceRow = { agent: { id: string; full_name: string | null; avatar_url: string | null }; total: number; done: number; pct: number };

function Charts({ stats, agentCompliance, onOpenConfig }: {
    stats: TicketStats;
    onStatusClick?: (s: TicketStatus) => void;
    agentCompliance: ComplianceRow[];
    onOpenConfig: () => void;
}) {
    const dData = stats.byDay.map(d => ({ name: format(new Date(d.date + 'T12:00:00'), 'dd/MM', { locale: es }), T: d.count }));
    const pData = stats.byPriority.map(p => ({ name: PC[p.priority as TicketPriority]?.label || p.priority, value: p.count }));
    const maxP = Math.max(...pData.map(p => p.value), 1);
    const globalPct = agentCompliance.length
        ? Math.round(agentCompliance.reduce((s, r) => s + r.done, 0) / Math.max(agentCompliance.reduce((s, r) => s + r.total, 0), 1) * 100)
        : null;
    return (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Compact Compliance card — replaces 'Por Estado' donut */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Compliance</p>
                    <div className="flex items-center gap-2">
                        {globalPct !== null && (
                            <span className={`text-sm font-black ${globalPct >= 80 ? 'text-emerald-600' : globalPct >= 50 ? 'text-amber-500' : 'text-red-500'
                                }`}>{globalPct}%</span>
                        )}
                        <button onClick={onOpenConfig} className="w-6 h-6 flex items-center justify-center rounded-lg bg-gray-50 hover:bg-indigo-50 text-gray-300 hover:text-indigo-500 transition-all">
                            <Settings className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>
                {agentCompliance.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-200 py-4">
                        <Trophy className="w-8 h-8 mb-1" />
                        <p className="text-[10px] font-bold text-gray-300">Sin datos en rango</p>
                    </div>
                ) : (
                    <div className="space-y-2 overflow-y-auto flex-1 max-h-[140px] pr-0.5">
                        {agentCompliance.map((row, idx) => {
                            const col = row.pct >= 80 ? '#10B981' : row.pct >= 50 ? '#F59E0B' : '#EF4444';
                            const textCol = row.pct >= 80 ? 'text-emerald-600' : row.pct >= 50 ? 'text-amber-500' : 'text-red-500';
                            return (
                                <div key={row.agent.id}>
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="text-[9px] text-gray-300 w-3 shrink-0">{idx + 1}</span>
                                        <div className="w-5 h-5 rounded-md bg-gray-100 flex items-center justify-center text-[8px] font-black text-gray-500 shrink-0 overflow-hidden">
                                            {row.agent.avatar_url ? <img src={row.agent.avatar_url} className="w-full h-full object-cover" alt="" /> : row.agent.full_name?.charAt(0)?.toUpperCase() || '?'}
                                        </div>
                                        <span className="text-[10px] font-bold text-gray-600 flex-1 truncate">{row.agent.full_name || 'Sin asignar'}</span>
                                        <span className={`text-[10px] font-black ${textCol}`}>{row.pct}%</span>
                                    </div>
                                    <div className="ml-8 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${row.pct}%`, backgroundColor: col }} />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
            {/* Bar chart */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Últimos 7 Días</p>
                <ResponsiveContainer width="100%" height={130}>
                    <BarChart data={dData} barSize={8}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 9, fontWeight: 700, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 9, fill: '#9CA3AF' }} axisLine={false} tickLine={false} width={16} />
                        <Tooltip content={<Tip />} />
                        <Bar dataKey="T" name="Tickets" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                </ResponsiveContainer>
            </div>
            {/* Priority bars */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Por Prioridad</p>
                <div className="space-y-3">
                    {pData.map((p, i) => (
                        <div key={i}>
                            <div className="flex justify-between mb-0.5"><span className="text-[10px] font-bold text-gray-600">{p.name}</span><span className="text-[10px] font-black text-gray-800">{p.value}</span></div>
                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(p.value / maxP) * 100}%`, backgroundColor: PCOLS[i % PCOLS.length] }} /></div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default function Tickets() {
    const { profile } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [expandedTicketIds, setExpandedTicketIds] = useState<Set<string>>(new Set());

    const toggleExpand = useCallback((id: string) => {
        setExpandedTicketIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }, []);
    const [allTickets, setAllTickets] = useState<Ticket[]>([]);  // all statuses, used for compliance
    const [categories, setCategories] = useState<TicketCategory[]>([]);
    const [agents, setAgents] = useState<CompanyAgent[]>([]);
    const [leads, setLeads] = useState<TicketLead[]>([]);
    const [leadSearch, setLeadSearch] = useState('');
    const [stats, setStats] = useState<TicketStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [selected, setSelected] = useState<Ticket | null>(null);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [isCategoryOpen, setIsCategoryOpen] = useState(false);
    const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
    const [cleanupLoading, setCleanupLoading] = useState(false);
    const [cleanupApplying, setCleanupApplying] = useState(false);
    const [cleanupCandidates, setCleanupCandidates] = useState<Array<{ id: string; title: string; lead_name: string | null; status: string; created_at: string }>>([]);
    const isAdmin = ['super_admin', 'company_admin', 'admin'].includes(profile?.role || '');
    const [catFilter, setCatFilter] = useState('');
    const [agentFilter, setAgentFilter] = useState('');
    const [portalOnly, setPortalOnly] = useState(false);
    const [portalCompanyFilter, setPortalCompanyFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState<TicketStatus[]>(['new', 'open', 'pending']);
    const [search, setSearch] = useState('');
    const [newT, setNewT] = useState({ title: '', moduleName: '', watchers: [] as string[], description: '', category_id: '', priority: 'medium' as TicketPriority, due_date: '', lead_id: '', created_by: '', parent_ticket_id: '' });
    const [attachFiles, setAttachFiles] = useState<File[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [parentSearch, setParentSearch] = useState('');
    const [isParentDropdownOpen, setIsParentDropdownOpen] = useState(false);
    const parentDropdownRef = useRef<HTMLDivElement>(null);
    const [dropdownCoords, setDropdownCoords] = useState({ top: 0, left: 0, width: 0 });
    // Advanced filters
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [closedFrom, setClosedFrom] = useState('');
    const [closedTo, setClosedTo] = useState('');
    const [priorityFilter, setPriorityFilter] = useState<TicketPriority[]>([]);
    const [showFilters, setShowFilters] = useState(false);
    // Sorting
    type SortKey = 'created_at' | 'due_date' | 'priority';
    const [sortKey, setSortKey] = useState<SortKey>('created_at');
    const [sortAsc, setSortAsc] = useState(false);
    function toggleSort(k: SortKey) { if (sortKey === k) setSortAsc(p => !p); else { setSortKey(k); setSortAsc(false); } }

    const isFilterOrSearchActive = useMemo(() => {
        return !!search || !!catFilter || !!agentFilter || portalOnly || !!portalCompanyFilter || priorityFilter.length > 0 || !!dateFrom || !!dateTo || !!closedFrom || !!closedTo;
    }, [search, catFilter, agentFilter, portalOnly, portalCompanyFilter, priorityFilter, dateFrom, dateTo, closedFrom, closedTo]);

    const portalCompanies = useMemo(() => {
        const set = new Set<string>();
        allTickets.forEach(t => {
            const name = String(t.metadata?.portal_account_name || '').trim();
            if (name) set.add(name);
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [allTickets]);

    const portalTicketsCount = useMemo(
        () => allTickets.filter(t => t.metadata?.source === 'client_portal' && ['new', 'open', 'pending'].includes(t.status)).length,
        [allTickets]
    );
    // Compliance filter — default current month
    const todayStr = new Date().toISOString().slice(0, 10);
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
    const [compFrom, setCompFrom] = useState(monthStart);
    const [compTo, setCompTo] = useState(todayStr);
    // Compliance settings modal
    const [compConfigOpen, setCompConfigOpen] = useState(false);
    const [selectedAgents, setSelectedAgents] = useState<Set<string>>(new Set()); // empty = all
    const [compFromDraft, setCompFromDraft] = useState(monthStart);
    const [compToDraft, setCompToDraft] = useState(todayStr);
    const [agentSearch, setAgentSearch] = useState('');
    function openCompConfig() { setCompFromDraft(compFrom); setCompToDraft(compTo); setCompConfigOpen(true); }
    function applyCompConfig() { setCompFrom(compFromDraft); setCompTo(compToDraft); setCompConfigOpen(false); }
    function toggleAgent(id: string) { setSelectedAgents(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; }); }

    const load = useCallback(async () => {
        if (!profile?.company_id) return;
        setLoading(true);
        try {
            const [t, c, s, a, all, l] = await Promise.all([
                ticketService.getTickets(profile.company_id, { status: statusFilter, categoryId: catFilter || undefined, assignedTo: agentFilter || undefined }),
                ticketService.getCategories(profile.company_id),
                ticketService.getStats(profile.company_id),
                ticketService.getAgents(profile.company_id),
                ticketService.getTickets(profile.company_id),  // no filter — for compliance
                ticketService.getLeads(profile.company_id),
            ]);
            setTickets(t); setCategories(c); setStats(s); setAgents(a); setAllTickets(all); setLeads(l);
        } catch { toast.error('Error al cargar tickets'); }
        finally { setLoading(false); }
    }, [profile?.company_id, statusFilter, catFilter, agentFilter]);

    useEffect(() => { load(); }, [load]);

    useEffect(() => {
        const state = location.state as { parentTicketId?: string; openTicketId?: string } | null;
        const queryTicketId = new URLSearchParams(location.search).get('ticket');
        const targetTicketId = (state?.openTicketId || queryTicketId || '').trim();
        if (state?.parentTicketId) {
            openCreateModalWithParent(state.parentTicketId);
            window.history.replaceState({}, document.title);
        }
        if (!targetTicketId) return;

        const cleanId = targetTicketId.replace(/^#+/, '').toLowerCase();
        const target = allTickets.find(
            t => t.id.toLowerCase() === cleanId || t.id.toLowerCase().startsWith(cleanId)
        );
        if (target) {
            if (!statusFilter.includes(target.status)) {
                setStatusFilter(prev => [...prev, target.status]);
            }
            setSelected(target);
            navigate(location.pathname, { replace: true });
            return;
        }

        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);
        if (!loading && profile?.company_id && isUuid) {
            supabase
                .from('tickets')
                .select('*')
                .eq('company_id', profile.company_id)
                .eq('id', cleanId)
                .maybeSingle()
                .then(
                    ({ data }) => {
                        if (data) {
                            const fetched = {
                                ...data,
                                lead: data.lead_name ? { name: data.lead_name, email: null } : undefined,
                            } as Ticket;
                            setSelected(fetched);
                            navigate(location.pathname, { replace: true });
                        }
                    },
                    () => { }
                );
        }
    }, [location.pathname, location.state, location.search, navigate, allTickets, statusFilter, loading, profile?.company_id]);

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (parentDropdownRef.current && !parentDropdownRef.current.contains(e.target as Node)) {
                setIsParentDropdownOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        function handleScroll(e: Event) {
            if (parentDropdownRef.current && parentDropdownRef.current.contains(e.target as Node)) {
                return;
            }
            setIsParentDropdownOpen(false);
        }
        if (isParentDropdownOpen) {
            window.addEventListener('scroll', handleScroll, true);
        }
        return () => window.removeEventListener('scroll', handleScroll, true);
    }, [isParentDropdownOpen]);

    function openCreateModalWithParent(parentId: string) {
        setNewT({ title: '', moduleName: '', watchers: [], description: '', category_id: '', priority: 'medium', due_date: '', lead_id: '', created_by: '', parent_ticket_id: parentId });
        setIsCreateOpen(true);
    }

    async function handleCreate(e: React.FormEvent) {
        e.preventDefault();
        if (!profile) return;
        const tid = toast.loading('Creando...');
        try {
            // Upload attachments first
            let attachments: { url: string; name: string; type: string; size: number }[] = [];
            if (attachFiles.length > 0) {
                toast.loading('Subiendo archivos...', { id: tid });
                attachments = await Promise.all(
                    attachFiles.map(f => storageService.uploadTicketAttachment(profile.company_id!, f))
                );
            }
            const structuredTitle = newT.moduleName
                ? buildStructuredTicketTitle(newT.moduleName, newT.title)
                : newT.title.trim();
            const created = await ticketService.createTicket({
                company_id: profile.company_id!, title: structuredTitle, description: newT.description,
                category_id: newT.category_id || null, priority: newT.priority, status: 'new',
                lead_id: newT.lead_id || null, assigned_to: null,
                metadata: {
                    ...(attachments.length > 0 ? { attachments } : {}),
                    ...(newT.moduleName ? { module_name: newT.moduleName } : {}),
                    ...(newT.watchers.length > 0 ? { watchers: newT.watchers } : {}),
                },
                created_by: newT.created_by || profile.id,
                due_date: newT.due_date ? new Date(newT.due_date).toISOString() : null,
                parent_ticket_id: newT.parent_ticket_id || null,
            });
            ticketService.notifyTicketLifecycleChange({
                companyId: profile.company_id!,
                ticket: created,
                previousStatus: null,
                newStatus: 'new',
                actorId: profile.id,
                actorName: profile.full_name || profile.email,
                agents,
                extraWatcherIds: newT.watchers,
                forceNotify: true,
            });
            toast.success('Ticket Generado y equipo notificado', { id: tid });
            setIsCreateOpen(false);
            setNewT({ title: '', moduleName: '', watchers: [], description: '', category_id: '', priority: 'medium', due_date: '', lead_id: '', created_by: '', parent_ticket_id: '' });
            setAttachFiles([]);
            setLeadSearch('');
            load();
        } catch (err: any) {
            console.error('Error al crear ticket:', err);
            toast.error(err?.message || 'Error al crear el ticket', { id: tid });
        }
    }

    function handleUpdated(u: Ticket) {
        setTickets(p => p.map(t => t.id === u.id ? u : t));
        setAllTickets(p => p.map(t => t.id === u.id ? u : t));
        setSelected(u);
        if (profile?.company_id) ticketService.getStats(profile.company_id).then(setStats).catch(() => { });
    }

    function handleDeleted(id: string) {
        setTickets(p => p.filter(t => t.id !== id));
        setAllTickets(p => p.filter(t => t.id !== id));
        setSelected(null);
        if (profile?.company_id) ticketService.getStats(profile.company_id).then(setStats).catch(() => { });
    }

    async function openAutoWaCleanupPreview() {
        if (!profile?.company_id) return;
        setCleanupModalOpen(true);
        setCleanupLoading(true);
        setCleanupCandidates([]);
        try {
            const { data: sessionRes } = await supabase.auth.getSession();
            if (!sessionRes?.session?.access_token) {
                await supabase.auth.refreshSession().catch(() => { });
            }
            const { data, error } = await supabase.functions.invoke('evolution-whatsapp-webhook', {
                body: { action: 'cleanup_auto_junk_tickets', company_id: profile.company_id, dry_run: true },
            });
            if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Error al analizar auto-tickets');
            setCleanupCandidates(Array.isArray(data.tickets) ? data.tickets : []);
        } catch (err: any) {
            toast.error(err?.message || 'Error al consultar limpieza');
            setCleanupModalOpen(false);
        } finally {
            setCleanupLoading(false);
        }
    }

    async function confirmAutoWaCleanup() {
        if (!profile?.company_id || cleanupApplying) return;
        setCleanupApplying(true);
        const tid = toast.loading('Limpiando auto-tickets sin eliminar historial...');
        try {
            const { data, error } = await supabase.functions.invoke('evolution-whatsapp-webhook', {
                body: { action: 'cleanup_auto_junk_tickets', company_id: profile.company_id, dry_run: false },
            });
            if (error || !data?.ok) throw new Error(data?.error || error?.message || 'Error en la limpieza');
            toast.success(`Se limpiaron ${data.cleaned ?? 0} auto-tickets de WhatsApp (historial preservado)`, { id: tid });
            setCleanupModalOpen(false);
            load();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo completar la limpieza', { id: tid });
        } finally {
            setCleanupApplying(false);
        }
    }

    function handleDonutClick(status: TicketStatus) {
        setStatusFilter(p => p.includes(status) ? p.filter(s => s !== status) : [status]);
    }

    const filtered = useMemo(() => {
        const pOrder: Record<TicketPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
        const agentNameMap = new Map<string, string>();
        agents.forEach(a => {
            if (a.id && a.full_name) agentNameMap.set(a.id, a.full_name);
        });
        const hasSearch = search.trim().length > 0;
        const pool = hasSearch && allTickets.length > 0 ? allTickets : tickets;
        let list = pool.filter(t => {
            if (hasSearch && !matchesTicketSearchQuery(t, search, agentNameMap)) return false;
            if (catFilter && t.category_id !== catFilter) return false;
            if (agentFilter && t.assigned_to !== agentFilter) return false;
            if (portalOnly && t.metadata?.source !== 'client_portal') return false;
            if (portalCompanyFilter && String(t.metadata?.portal_account_name || '') !== portalCompanyFilter) return false;
            if (priorityFilter.length && !priorityFilter.includes(t.priority)) return false;
            if (dateFrom && new Date(t.created_at) < new Date(dateFrom)) return false;
            if (dateTo && new Date(t.created_at) > new Date(dateTo + 'T23:59:59')) return false;
            // Closed date range filter
            if (closedFrom || closedTo) {
                if (!t.resolved_at) return false;
                if (closedFrom && new Date(t.resolved_at) < new Date(closedFrom)) return false;
                if (closedTo && new Date(t.resolved_at) > new Date(closedTo + 'T23:59:59')) return false;
            }
            return true;
        });
        list.sort((a, b) => {
            let d = 0;
            if (sortKey === 'created_at') d = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
            else if (sortKey === 'due_date') d = (a.due_date ? new Date(a.due_date).getTime() : Infinity) - (b.due_date ? new Date(b.due_date).getTime() : Infinity);
            else if (sortKey === 'priority') d = pOrder[a.priority] - pOrder[b.priority];
            return sortAsc ? d : -d;
        });
        return list;
    }, [tickets, allTickets, agents, search, catFilter, agentFilter, portalOnly, portalCompanyFilter, priorityFilter, dateFrom, dateTo, closedFrom, closedTo, sortKey, sortAsc]);

    // Agent compliance: uses ALL tickets (incl. resolved/closed) — not the table's filtered state
    const agentCompliance = useMemo(() => {
        const from = compFrom ? new Date(compFrom) : null;
        const to = compTo ? new Date(compTo + 'T23:59:59') : null;
        const pool = allTickets.filter(t => {
            if (!t.due_date) return false;
            const d = new Date(t.due_date);
            if (from && d < from) return false;
            if (to && d > to) return false;
            if (selectedAgents.size > 0 && !selectedAgents.has(t.assigned_to || '__unassigned__')) return false;
            return true;
        });
        const map: Record<string, { agent: typeof agents[0]; total: number; done: number }> = {};
        pool.forEach(t => {
            const key = t.assigned_to || '__unassigned__';
            if (!map[key]) {
                const agent = agents.find(a => a.id === t.assigned_to);
                map[key] = { agent: agent ?? { id: '__unassigned__', full_name: 'Sin asignar', avatar_url: null, email: '' } as any, total: 0, done: 0 };
            }
            map[key].total++;
            if (['resolved', 'closed'].includes(t.status)) map[key].done++;
        });
        return Object.values(map)
            .map(r => ({ ...r, pct: r.total === 0 ? 0 : Math.round((r.done / r.total) * 100) }))
            .sort((a, b) => b.pct - a.pct);
    }, [allTickets, agents, compFrom, compTo, selectedAgents]);

    const kpis = stats ? [
        { label: 'Abiertos', val: stats.open, icon: <TicketIcon className="w-4 h-4 text-blue-600" />, bg: 'bg-blue-50', vc: 'text-blue-700' },
        { label: 'Urgentes', val: stats.urgent, icon: <AlertCircle className="w-4 h-4 text-red-500" />, bg: 'bg-red-50', vc: 'text-red-700' },
        { label: 'Pendientes', val: stats.pending, icon: <Timer className="w-4 h-4 text-amber-500" />, bg: 'bg-amber-50', vc: 'text-amber-700' },
        { label: 'Resueltos', val: stats.resolved, icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />, bg: 'bg-emerald-50', vc: 'text-emerald-700' },
        { label: 'Creados Hoy', val: stats.createdToday, icon: <CalendarDays className="w-4 h-4 text-indigo-500" />, bg: 'bg-indigo-50', vc: 'text-indigo-700' },
        { label: 'Resueltos Hoy', val: stats.resolvedToday, icon: <TrendingUp className="w-4 h-4 text-purple-500" />, bg: 'bg-purple-50', vc: 'text-purple-700' },
        { label: 'Total', val: stats.total, icon: <MoreHorizontal className="w-4 h-4 text-gray-500" />, bg: 'bg-gray-100', vc: 'text-gray-700' },
        { label: 'SLA Prom.', val: `${stats.avgResolutionTimeHours}h`, icon: <ShieldCheck className="w-4 h-4 text-teal-500" />, bg: 'bg-teal-50', vc: 'text-teal-700' },
    ] : [];

    return (
        <div className="h-full flex min-h-0">
            <div className="flex-1 min-w-0 overflow-y-auto p-5 space-y-5">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-black text-gray-900 flex items-center gap-2">
                            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-200"><TicketIcon className="w-5 h-5 text-white" /></div>
                            Service Hub
                        </h1>
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-0.5 ml-11">Gestión Inteligente de Soporte</p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <button onClick={load} className="p-2 hover:bg-gray-100 rounded-xl text-gray-400"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
                        {isAdmin && (
                            <button
                                onClick={openAutoWaCleanupPreview}
                                className="bg-amber-50 border border-amber-200 text-amber-800 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm hover:bg-amber-100 transition"
                                title="Revisar y pasar a Solo Chat auto-tickets sin asignar ni categoría"
                            >
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />Limpiar Auto-WA
                            </button>
                        )}
                        <button onClick={() => setIsCategoryOpen(true)} className="bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-1.5 shadow-sm hover:bg-gray-50"><Tag className="w-4 h-4 text-indigo-500" />Categorías</button>
                        <button onClick={() => setIsCreateOpen(true)} className="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold flex items-center gap-1.5 shadow-lg shadow-indigo-200 hover:bg-indigo-700"><Plus className="w-4 h-4" />Nuevo Ticket</button>
                    </div>
                </div>

                {/* KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                    {kpis.map((k, i) => (
                        <div key={i} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 hover:shadow-md transition-shadow">
                            <div className={`w-7 h-7 rounded-lg ${k.bg} flex items-center justify-center mb-2`}>{k.icon}</div>
                            <p className={`text-xl font-black ${k.vc}`}>{k.val}</p>
                            <p className="text-[9px] font-black text-gray-400 uppercase tracking-wider mt-0.5">{k.label}</p>
                        </div>
                    ))}
                </div>

                {/* Charts */}
                {stats && stats.total > 0 && <Charts stats={stats} onStatusClick={handleDonutClick} agentCompliance={agentCompliance} onOpenConfig={openCompConfig} />}

                {/* Settings Modal for Compliance */}
                {compConfigOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setCompConfigOpen(false)}>
                        <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
                        <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
                            <div className="px-6 pt-6 pb-4 border-b border-gray-100">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center"><Settings className="w-4 h-4 text-white" /></div>
                                        <div><p className="text-sm font-black text-gray-900">Configurar Compliance</p><p className="text-[10px] text-gray-400">Rango y agentes</p></div>
                                    </div>
                                    <button onClick={() => setCompConfigOpen(false)} className="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center text-gray-400 hover:bg-gray-200"><X className="w-4 h-4" /></button>
                                </div>
                            </div>
                            <div className="px-6 py-5 space-y-5">
                                <div>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1.5 mb-3"><CalendarClock className="w-3.5 h-3.5" /> Rango (due_date)</label>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div><p className="text-[9px] font-bold text-gray-400 mb-1">Desde</p><input type="date" value={compFromDraft} onChange={e => setCompFromDraft(e.target.value)} className="w-full px-3 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm font-bold text-gray-700 focus:ring-2 focus:ring-indigo-500/30" /></div>
                                        <div><p className="text-[9px] font-bold text-gray-400 mb-1">Hasta</p><input type="date" value={compToDraft} onChange={e => setCompToDraft(e.target.value)} className="w-full px-3 py-2.5 bg-gray-50 border border-gray-100 rounded-xl text-sm font-bold text-gray-700 focus:ring-2 focus:ring-indigo-500/30" /></div>
                                    </div>
                                    <div className="flex gap-2 mt-2 flex-wrap">
                                        {[['Este mes', monthStart, todayStr] as const, ['Últ. 7 días', new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10), todayStr] as const, ['Últ. 30 días', new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10), todayStr] as const].map(([label, from, to]) => (
                                            <button key={label} onClick={() => { setCompFromDraft(from); setCompToDraft(to); }} className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${compFromDraft === from && compToDraft === to ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>{label}</button>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center justify-between mb-3">
                                        <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Agentes</span>
                                        <button onClick={() => setSelectedAgents(new Set())} className="text-[9px] font-bold text-indigo-500 hover:text-indigo-700 normal-case">Todos</button>
                                    </label>
                                    <div className="relative mb-2"><Search className="w-3.5 h-3.5 text-gray-300 absolute left-3 top-1/2 -translate-y-1/2" /><input type="text" placeholder="Buscar agente..." value={agentSearch} onChange={e => setAgentSearch(e.target.value)} className="w-full pl-8 pr-3 py-2 bg-gray-50 border border-gray-100 rounded-xl text-xs font-medium focus:ring-2 focus:ring-indigo-500/20" /></div>
                                    <div className="space-y-1 max-h-48 overflow-y-auto">
                                        {agents.filter(a => a.full_name?.toLowerCase().includes(agentSearch.toLowerCase())).map(a => (
                                            <button key={a.id} onClick={() => toggleAgent(a.id)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all ${selectedAgents.has(a.id) ? 'bg-indigo-50 border border-indigo-100' : 'hover:bg-gray-50 border border-transparent'}`}>
                                                <div className={`w-4 h-4 rounded shrink-0 border-2 flex items-center justify-center transition-all ${selectedAgents.has(a.id) ? 'bg-indigo-600 border-indigo-600' : 'border-gray-300'}`}>{selectedAgents.has(a.id) && <CheckCircle2 className="w-3 h-3 text-white" />}</div>
                                                <div className="w-6 h-6 rounded-lg bg-indigo-100 flex items-center justify-center text-[10px] font-black text-indigo-600 shrink-0 overflow-hidden">{a.avatar_url ? <img src={a.avatar_url} className="w-full h-full object-cover" alt="" /> : a.full_name?.charAt(0)?.toUpperCase() || '?'}</div>
                                                <span className={`text-xs font-bold flex-1 text-left ${selectedAgents.has(a.id) ? 'text-indigo-800' : 'text-gray-600'}`}>{a.full_name}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                            <div className="px-6 pb-6 flex gap-3">
                                <button onClick={() => setCompConfigOpen(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-500 hover:bg-gray-50">Cancelar</button>
                                <button onClick={applyCompConfig} className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold shadow-lg shadow-indigo-200 hover:bg-indigo-700">Aplicar filtros</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Ticket Table */}
                <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
                    {/* ── Filters panel ── */}
                    <div className="border-b border-gray-100 px-5 py-3.5 space-y-3">
                        {/* Top row */}
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div className="flex items-center gap-2 flex-wrap">
                                {/* Category dropdown */}
                                <div className="relative group">
                                    <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 text-xs font-black text-gray-700 uppercase hover:bg-gray-100">
                                        <Tag className="w-3.5 h-3.5 text-indigo-500" />{categories.find(c => c.id === catFilter)?.name || 'Categorías'}<ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                                    </button>
                                    <div className="hidden group-hover:block absolute top-full left-0 mt-1 bg-white border border-gray-100 rounded-xl shadow-xl z-50 py-1 min-w-[180px]">
                                        <button onClick={() => setCatFilter('')} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-bold text-gray-500">Todas</button>
                                        {categories.map(c => (
                                            <button key={c.id} onClick={() => setCatFilter(c.id)} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-bold text-gray-500 flex items-center gap-2">
                                                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />{c.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                {/* Agent dropdown */}
                                <div className="relative group">
                                    <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 text-xs font-black text-gray-700 uppercase hover:bg-gray-100">
                                        <UserCheck className="w-3.5 h-3.5 text-indigo-500" />{agents.find(a => a.id === agentFilter)?.full_name || 'Agentes'}<ChevronDown className="w-3.5 h-3.5 text-gray-400" />
                                    </button>
                                    <div className="hidden group-hover:block absolute top-full left-0 mt-1 bg-white border border-gray-100 rounded-xl shadow-xl z-50 py-1 min-w-[180px]">
                                        <button onClick={() => setAgentFilter('')} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-bold text-gray-500">Todos</button>
                                        {agents.map(a => <button key={a.id} onClick={() => setAgentFilter(a.id)} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-bold text-gray-500">{a.full_name}</button>)}
                                    </div>
                                </div>
                                <div className="h-4 w-px bg-gray-200" />
                                {/* Quick-view presets for Commercial Team & Support */}
                                <div className="flex bg-indigo-50/70 p-1 rounded-xl gap-0.5 border border-indigo-100">
                                    {[
                                        {
                                            label: `Activos (${allTickets.filter(t => ['new', 'open', 'pending'].includes(t.status)).length})`,
                                            statuses: ['new', 'open', 'pending'] as TicketStatus[],
                                        },
                                        {
                                            label: `Completados (${allTickets.filter(t => ['resolved', 'closed'].includes(t.status)).length})`,
                                            statuses: ['resolved', 'closed'] as TicketStatus[],
                                        },
                                        {
                                            label: `Todos (${allTickets.length})`,
                                            statuses: ['new', 'open', 'pending', 'resolved', 'closed'] as TicketStatus[],
                                        },
                                    ].map(preset => {
                                        const isActivePreset =
                                            preset.statuses.length === statusFilter.length &&
                                            preset.statuses.every(s => statusFilter.includes(s));
                                        return (
                                            <button
                                                key={preset.label}
                                                onClick={() => setStatusFilter(preset.statuses)}
                                                className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${isActivePreset
                                                    ? 'bg-indigo-600 text-white shadow-sm'
                                                    : 'text-indigo-700/70 hover:text-indigo-900'
                                                    }`}
                                            >
                                                {preset.label}
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="h-4 w-px bg-gray-200" />
                                {/* Status pills */}
                                <div className="flex bg-gray-50 p-1 rounded-xl gap-0.5 flex-wrap">
                                    {(Object.keys(SC) as TicketStatus[]).map(s => (
                                        <button key={s} onClick={() => setStatusFilter(p => p.includes(s) ? p.filter(x => x !== s) : [...p, s])} className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${statusFilter.includes(s) ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}>{SC[s].label}</button>
                                    ))}
                                </div>
                                <div className="h-4 w-px bg-gray-200" />
                                {/* Expand/collapse advanced filters */}
                                <button onClick={() => setShowFilters(p => !p)} className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black uppercase transition-all ${showFilters ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                                    }`}>
                                    <Filter className="w-3.5 h-3.5" />
                                    Filtros
                                    {(priorityFilter.length > 0 || dateFrom || dateTo || closedFrom || closedTo) && (
                                        <span className="w-4 h-4 bg-indigo-600 text-white rounded-full text-[8px] font-black flex items-center justify-center">
                                            {priorityFilter.length + (dateFrom ? 1 : 0) + (dateTo ? 1 : 0) + (closedFrom ? 1 : 0) + (closedTo ? 1 : 0)}
                                        </span>
                                    )}
                                </button>
                                {/* Quick 1-click External Client Portal filter */}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPortalOnly(prev => {
                                            const next = !prev;
                                            if (!next) setPortalCompanyFilter('');
                                            return next;
                                        });
                                    }}
                                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black uppercase transition-all ${
                                        portalOnly || portalCompanyFilter
                                            ? 'bg-slate-900 text-white shadow-sm'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                    title="Filtrar solo tickets enviados desde el Portal Externo de Clientes"
                                >
                                    <Globe className="w-3.5 h-3.5" />
                                    Portal Clientes ({portalTicketsCount})
                                </button>
                                {(portalOnly || portalCompanyFilter) && portalCompanies.length > 0 && (
                                    <CustomSelect
                                        value={portalCompanyFilter}
                                        onChange={setPortalCompanyFilter}
                                        searchable={portalCompanies.length >= 6}
                                        className="min-w-[165px]"
                                        buttonClassName="w-full h-8 flex items-center justify-between gap-2 bg-white border border-slate-300 hover:border-indigo-500 rounded-xl px-2.5 text-left transition-all cursor-pointer"
                                        options={[
                                            { value: '', label: `Todas las empresas (${portalCompanies.length})` },
                                            ...portalCompanies.map(name => ({ value: name, label: name })),
                                        ]}
                                    />
                                )}
                                {/* Clear all */}
                                {(catFilter || agentFilter || portalOnly || portalCompanyFilter || priorityFilter.length || dateFrom || dateTo || closedFrom || closedTo) && (
                                    <button onClick={() => { setCatFilter(''); setAgentFilter(''); setPortalOnly(false); setPortalCompanyFilter(''); setPriorityFilter([]); setDateFrom(''); setDateTo(''); setClosedFrom(''); setClosedTo(''); }}
                                        className="flex items-center gap-1 text-[9px] font-black text-red-400 hover:text-red-600 uppercase px-2 py-1.5 rounded-lg hover:bg-red-50">
                                        <X className="w-3 h-3" /> Limpiar
                                    </button>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                {/* Sort buttons */}
                                <div className="flex items-center gap-1 bg-gray-50 rounded-xl p-1">
                                    <ArrowUpDown className="w-3 h-3 text-gray-400 ml-1" />
                                    {([['created_at', 'Fecha'], ['priority', 'Prioridad'], ['due_date', 'Fecha límite']] as [string, string][]).map(([k, label]) => (
                                        <button key={k} onClick={() => toggleSort(k as any)}
                                            className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${sortKey === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'
                                                }`}>
                                            {label}{sortKey === k && (sortAsc ? ' ↑' : ' ↓')}
                                        </button>
                                    ))}
                                </div>
                                {/* Search */}
                                <div className="relative flex items-center gap-2">
                                    {search.trim().length > 0 && (
                                        <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-indigo-50 text-indigo-600 border border-indigo-100">
                                            Buscando en todos los estados
                                        </span>
                                    )}
                                    <div className="relative">
                                        <Search className="w-4 h-4 text-gray-300 absolute left-3 top-1/2 -translate-y-1/2" />
                                        <input
                                            type="text"
                                            placeholder="Buscar #ID, cliente, módulo..."
                                            className="pl-9 pr-7 py-2 bg-gray-50 border-none rounded-xl text-sm w-52 focus:ring-2 focus:ring-indigo-500/20"
                                            value={search}
                                            onChange={e => setSearch(e.target.value)}
                                        />
                                        {search && (
                                            <button
                                                type="button"
                                                onClick={() => setSearch('')}
                                                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                                title="Limpiar búsqueda"
                                            >
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Advanced filters row (collapsible) */}
                        {showFilters && (
                            <div className="pt-2 border-t border-gray-50 space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
                                {/* Row 1: Creation date range */}
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                    <div>
                                        <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1 mb-1">
                                            <CalendarRange className="w-3 h-3" /> Creado desde
                                        </label>
                                        <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                                            className="w-full px-3 py-2 bg-gray-50 border-none rounded-xl text-xs font-bold focus:ring-2 focus:ring-indigo-500/20" />
                                    </div>
                                    <div>
                                        <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1 mb-1">
                                            <CalendarRange className="w-3 h-3" /> Creado hasta
                                        </label>
                                        <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
                                            className="w-full px-3 py-2 bg-gray-50 border-none rounded-xl text-xs font-bold focus:ring-2 focus:ring-indigo-500/20" />
                                    </div>
                                    {/* Row 1 col 3-4: Closed date range */}
                                    <div>
                                        <label className="text-[9px] font-black text-emerald-500 uppercase tracking-widest flex items-center gap-1 mb-1">
                                            <CheckCircle2 className="w-3 h-3" /> Cerrado desde
                                        </label>
                                        <input type="date" value={closedFrom} onChange={e => setClosedFrom(e.target.value)}
                                            className="w-full px-3 py-2 bg-emerald-50 border border-emerald-100 rounded-xl text-xs font-bold focus:ring-2 focus:ring-emerald-400/30" />
                                    </div>
                                    <div>
                                        <label className="text-[9px] font-black text-emerald-500 uppercase tracking-widest flex items-center gap-1 mb-1">
                                            <CheckCircle2 className="w-3 h-3" /> Cerrado hasta
                                        </label>
                                        <input type="date" value={closedTo} onChange={e => setClosedTo(e.target.value)}
                                            className="w-full px-3 py-2 bg-emerald-50 border border-emerald-100 rounded-xl text-xs font-bold focus:ring-2 focus:ring-emerald-400/30" />
                                    </div>
                                </div>
                                {/* Row 2: Priority pills */}
                                <div>
                                    <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1 mb-1">
                                        <AlertTriangle className="w-3 h-3" /> Prioridad
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(Object.keys(PC) as TicketPriority[]).map(p => (
                                            <button key={p} onClick={() => setPriorityFilter(prev => prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p])}
                                                className={`px-3 py-1.5 rounded-full text-[9px] font-black uppercase border transition-all ${priorityFilter.includes(p)
                                                    ? `${PC[p].bg} ${PC[p].color} border-current shadow-sm`
                                                    : 'bg-gray-50 text-gray-400 border-transparent hover:bg-gray-100'
                                                    }`}>
                                                {PC[p].icon} {PC[p].label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead><tr className="border-b border-gray-50 bg-gray-50/40">
                                <th className="px-5 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest">Ticket</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest">Solicitante</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest">Categoría</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest">SLA</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest text-center">Estado</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest">Prioridad</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest">Asignado</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest">Fecha límite</th>
                                <th className="px-4 py-3 text-[9px] font-black text-emerald-500 uppercase tracking-widest">✓ Cerrado</th>
                                <th className="px-4 py-3 text-[9px] font-black text-gray-400 uppercase tracking-widest text-right">Acción</th>
                            </tr></thead>
                            <tbody className="divide-y divide-gray-50">
                                {loading ? Array.from({ length: 4 }).map((_, i) => (
                                    <tr key={i} className="animate-pulse">{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(j => <td key={j} className="px-4 py-4"><div className="h-3 bg-gray-100 rounded-full" /></td>)}</tr>
                                )) : filtered.length === 0 ? (
                                    <tr><td colSpan={10} className="py-16 text-center"><TicketIcon className="w-10 h-10 text-gray-100 mx-auto mb-3" /><p className="text-sm font-bold text-gray-300">No hay tickets</p></td></tr>
                                ) : (() => {
                                    const renderTicketRow = (ticket: Ticket, isSubticket = false) => {
                                        const isSelected = selected?.id === ticket.id;
                                        const cat = categories.find(c => c.id === ticket.category_id);
                                        const sla = cat?.sla_hours ?? 24;
                                        const pct = Math.min(100, (Date.now() - new Date(ticket.created_at).getTime()) / (sla * 3600000) * 100);
                                        const barColor = pct < 50 ? '#10B981' : pct < 80 ? '#F59E0B' : '#EF4444';
                                        const resolved = ['resolved', 'closed'].includes(ticket.status);
                                        const agent = agents.find(a => a.id === ticket.assigned_to);
                                        const stepIdx = STATUS_ORDER.indexOf(ticket.status);
                                        const overdue = ticket.due_date && new Date(ticket.due_date) < new Date();
                                        const parentTicket = ticket.parent_ticket_id ? allTickets.find(t => t.id === ticket.parent_ticket_id) : null;

                                        const hasChildren = allTickets.some(t => t.parent_ticket_id === ticket.id);
                                        const isExpanded = expandedTicketIds.has(ticket.id);

                                        return (
                                            <tr key={ticket.id} onClick={() => setSelected(isSelected ? null : ticket)} className={`cursor-pointer transition-colors group ${isSelected ? 'bg-indigo-50/60' : isSubticket ? 'bg-gray-50/25 hover:bg-gray-50/50' : 'hover:bg-gray-50/50'}`}>
                                                <td className={`px-5 py-3.5 ${isSubticket ? 'pl-9' : ''}`}>
                                                    <div className="flex items-center gap-1.5 mb-0.5">
                                                        {!isSubticket && hasChildren && (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    e.preventDefault();
                                                                    toggleExpand(ticket.id);
                                                                }}
                                                                className="text-indigo-400 hover:text-indigo-600 shrink-0 transition-colors p-0.5 rounded hover:bg-indigo-50 flex items-center justify-center mr-0.5"
                                                                title={isExpanded ? 'Colapsar subtickets' : 'Expandir subtickets'}
                                                            >
                                                                <ChevronRight size={13} className={`transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`} />
                                                            </button>
                                                        )}
                                                        {!isSubticket && !hasChildren && <span className="w-5 shrink-0" />}

                                                        {isSubticket && <span className="text-gray-300 font-bold select-none mr-0.5 text-xs">↳</span>}

                                                        <span className="text-[9px] font-black text-indigo-400 bg-indigo-50 px-1.5 py-0.5 rounded-md tracking-widest">#{ticket.id.slice(0, 8).toUpperCase()}</span>
                                                        {ticket.metadata?.source === 'client_portal' ? (
                                                            <>
                                                                <span className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-[9px] font-black text-white bg-slate-900 px-2 py-0.5 rounded-md">
                                                                    <Globe className="w-2.5 h-2.5 shrink-0" />
                                                                    {String(ticket.metadata?.portal_account_name || 'Cliente')}
                                                                    {ticket.metadata?.client_request_code ? ` · ${String(ticket.metadata.client_request_code)}` : ''}
                                                                </span>
                                                                {ticket.status === 'new' && ticket.metadata?.client_priority_rank ? (
                                                                    <span className="whitespace-nowrap shrink-0 text-[9px] font-black text-slate-700 bg-slate-200 px-1.5 py-0.5 rounded-md" title="Orden de prioridad elegido por el cliente">
                                                                        #{String(ticket.metadata.client_priority_rank)}
                                                                    </span>
                                                                ) : null}
                                                            </>
                                                        ) : ticket.lead?.name ? (
                                                            <span className="text-[9px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-md truncate max-w-[120px]">{ticket.lead.name}</span>
                                                        ) : null}
                                                    </div>
                                                    <p className={`text-sm font-black ${isSelected ? 'text-indigo-700' : 'text-gray-900 group-hover:text-indigo-600'} transition-colors`}>{ticket.title}</p>
                                                    {resolved && ticket.solution && (
                                                        <p className="mt-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-lg px-2.5 py-1 line-clamp-2">
                                                            <span className="font-black text-emerald-700">✓ Solución:</span> {ticket.solution}
                                                        </p>
                                                    )}
                                                    {Array.isArray(ticket.checklist) && ticket.checklist.length > 0 && (
                                                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-gray-500 mt-1 select-none">
                                                            <CheckCircle2 size={11} className={ticket.checklist.every(c => c.status === 'passed') ? "text-emerald-500 shrink-0" : "text-indigo-400 shrink-0"} />
                                                            <span>{ticket.checklist.filter(c => c.status === 'passed').length}/{ticket.checklist.length} pruebas</span>
                                                        </div>
                                                    )}
                                                    {parentTicket && isFilterOrSearchActive && (
                                                        <div className="flex items-center gap-1 mt-0.5 text-[10px] text-indigo-500 font-bold hover:underline" onClick={(e) => { e.stopPropagation(); setSelected(parentTicket); }}>
                                                            <span>↳ Subticket de: #{parentTicket.id.slice(0, 8).toUpperCase()} - {parentTicket.title}</span>
                                                        </div>
                                                    )}
                                                    <p className="text-[9px] text-gray-300 mt-0.5">{formatDistanceToNow(new Date(ticket.created_at), { addSuffix: true, locale: es })}</p>
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    {(() => {
                                                        const creator = agents.find(a => a.id === ticket.created_by);
                                                        if (creator) return (
                                                            <div className="flex items-center gap-1.5">
                                                                <AgentAvatar agent={creator} />
                                                                <span className="text-[10px] font-bold text-gray-600 truncate max-w-[80px]">{creator.full_name}</span>
                                                            </div>
                                                        );
                                                        const fallbackName = ticket.lead?.name || ticket.lead_name;
                                                        if (fallbackName) return (
                                                            <div className="flex items-center gap-1.5">
                                                                <div className="w-7 h-7 rounded-lg bg-indigo-100 flex items-center justify-center text-[10px] font-black text-indigo-600 shrink-0">
                                                                    {fallbackName.charAt(0).toUpperCase()}
                                                                </div>
                                                                <span className="text-[10px] font-bold text-gray-600 truncate max-w-[80px]">{fallbackName}</span>
                                                            </div>
                                                        );
                                                        return <span className="text-[10px] text-gray-300 italic">—</span>;
                                                    })()}
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    {cat ? <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} /><span className="text-[10px] font-bold text-gray-600">{cat.name}</span></div> : <span className="text-[10px] text-gray-300">—</span>}
                                                </td>
                                                <td className="px-4 py-3.5 min-w-[160px]">
                                                    {resolved ? (
                                                        <div>
                                                            <div className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-500" /><span className="text-xs font-bold text-emerald-600">Completado</span></div>
                                                            {ticket.resolved_at && (
                                                                <p className="text-[9px] text-emerald-500 font-bold mt-0.5 ml-5">
                                                                    {format(new Date(ticket.resolved_at), "dd MMM · HH:mm", { locale: es })}
                                                                </p>
                                                            )}
                                                            {(!ticket.findings?.trim() || !ticket.root_cause?.trim() || !ticket.solution?.trim()) ? (
                                                                <p className="text-[9px] font-black text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded mt-1 inline-flex items-center gap-1">
                                                                    <AlertTriangle className="w-2.5 h-2.5" /> Sin Causa Raíz / Solución
                                                                </p>
                                                            ) : (
                                                                <p className="text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded mt-1 inline-flex items-center gap-1">
                                                                    ✓ Resolución documentada
                                                                </p>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center justify-between">
                                                                <span className="text-[10px] font-black uppercase tracking-wider" style={{ color: barColor }}>
                                                                    {Math.round(pct)}%
                                                                </span>
                                                                <span className="text-[9px] text-gray-300">{sla}h SLA</span>
                                                            </div>
                                                            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                                                <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: barColor }} />
                                                            </div>
                                                            <div className="flex gap-0.5">{STATUS_ORDER.slice(0, 4).map((_, i) => <div key={i} className={`flex-1 h-0.5 rounded-full ${i <= stepIdx ? 'bg-indigo-400' : 'bg-gray-100'}`} />)}</div>
                                                            {pct >= 80 && <div className="flex items-center gap-1"><AlertTriangle className="w-3 h-3 text-amber-500" /><span className="text-[10px] font-black text-amber-600">En riesgo</span></div>}
                                                            {pct >= 100 && <div className="flex items-center gap-1"><AlertTriangle className="w-3 h-3 text-red-500" /><span className="text-[10px] font-black text-red-600">SLA vencido</span></div>}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3.5 text-center"><span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase ${SC[ticket.status].bg} ${SC[ticket.status].color}`}>{SC[ticket.status].label}</span></td>
                                                <td className="px-4 py-3.5"><span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase ${PC[ticket.priority].bg} ${PC[ticket.priority].color}`}>{PC[ticket.priority].icon} {PC[ticket.priority].label}</span></td>
                                                <td className="px-4 py-3.5">
                                                    {agent ? <div className="flex items-center gap-1.5"><AgentAvatar agent={agent} /><span className="text-[10px] font-bold text-gray-600 truncate max-w-[80px]">{agent.full_name}</span></div> : <span className="text-[10px] text-gray-300 italic">Sin asignar</span>}
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    {ticket.due_date ? <span className={`text-[10px] font-bold ${overdue ? 'text-red-500' : 'text-gray-500'}`}>{format(new Date(ticket.due_date), 'dd MMM', { locale: es })}{overdue && ' ⚠️'}</span> : <span className="text-[10px] text-gray-200">—</span>}
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    {ticket.resolved_at ? (
                                                        <div className="flex flex-col">
                                                            <span className="text-[10px] font-black text-emerald-600">
                                                                {format(new Date(ticket.resolved_at), 'dd MMM', { locale: es })}
                                                            </span>
                                                            <span className="text-[9px] text-emerald-400 font-bold">
                                                                {format(new Date(ticket.resolved_at), 'HH:mm', { locale: es })}
                                                            </span>
                                                        </div>
                                                    ) : <span className="text-[10px] text-gray-200">—</span>}
                                                </td>
                                                <td className="px-4 py-3.5 text-right">
                                                    <button onClick={e => { e.stopPropagation(); setSelected(isSelected ? null : ticket); }} className={`p-1.5 rounded-lg transition-all ${isSelected ? 'bg-indigo-100 text-indigo-600' : 'hover:bg-gray-100 text-gray-400'}`}><Edit2 className="w-3.5 h-3.5" /></button>
                                                </td>
                                            </tr>
                                        );
                                    };

                                    if (isFilterOrSearchActive) {
                                        return filtered.map(ticket => renderTicketRow(ticket, !!ticket.parent_ticket_id));
                                    }

                                    return filtered.filter(t => !t.parent_ticket_id).map(parent => {
                                        const children = filtered.filter(t => t.parent_ticket_id === parent.id);
                                        const isExpanded = expandedTicketIds.has(parent.id);
                                        return (
                                            <React.Fragment key={parent.id}>
                                                {renderTicketRow(parent, false)}
                                                {isExpanded && children.map(child => renderTicketRow(child, true))}
                                            </React.Fragment>
                                        );
                                    });
                                })()}
                            </tbody>
                        </table>
                    </div>
                    {filtered.length > 0 && (
                        <div className="px-5 py-2.5 border-t border-gray-50 flex items-center justify-between">
                            <p className="text-[10px] font-bold text-gray-400">{filtered.length} ticket{filtered.length !== 1 ? 's' : ''} mostrados</p>
                            <div className="flex items-center gap-1 text-[10px] font-black text-indigo-500"><TrendingUp className="w-3 h-3" />{stats?.total ?? 0} total</div>
                        </div>
                    )}
                </div>
            </div>

            {/* Detail Panel — fixed overlay like Leads panel */}
            {selected && (
                <>
                    {/* Backdrop */}
                    <div className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40" onClick={() => setSelected(null)} />
                    {/* Panel */}
                    <div className="fixed top-0 right-0 bottom-0 w-[580px] z-50 shadow-2xl animate-in slide-in-from-right duration-300">
                        <TicketPanel ticket={selected} allTickets={allTickets} categories={categories} agents={agents} leads={leads} companyId={profile?.company_id || ''} authorId={profile?.id || ''} onClose={() => setSelected(null)} onUpdate={handleUpdated} onDelete={handleDeleted} onSelectTicket={setSelected} onCreateSubticket={openCreateModalWithParent} />
                    </div>
                </>
            )}

            {/* Category Manager */}
            {isCategoryOpen && (
                <CategoryManager categories={categories} companyId={profile?.company_id || ''} onClose={() => setIsCategoryOpen(false)} onChanged={setCategories} />
            )}

            {/* Admin Auto-WA Junk Cleanup Preview Modal */}
            {cleanupModalOpen && (
                <div className="fixed inset-0 z-[105] flex items-center justify-center p-4" onClick={() => !cleanupApplying && setCleanupModalOpen(false)}>
                    <div className="absolute inset-0 bg-gray-900/50 backdrop-blur-sm" />
                    <div className="relative bg-white w-full max-w-2xl max-h-[85vh] rounded-3xl shadow-2xl border border-gray-100 overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
                        <div className="px-6 py-4 bg-gradient-to-r from-amber-500 to-orange-500 text-white flex items-center justify-between">
                            <div>
                                <h3 className="text-base font-black">Limpieza Segura de Auto-Tickets WhatsApp</h3>
                                <p className="text-[11px] text-amber-50 font-semibold">Vista previa antes de pasar a Solo Chat (sin borrar historial)</p>
                            </div>
                            <button type="button" onClick={() => !cleanupApplying && setCleanupModalOpen(false)} className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center"><X className="w-4 h-4" /></button>
                        </div>
                        <div className="p-6 space-y-4 overflow-y-auto flex-1">
                            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-xs text-emerald-900 font-medium">
                                <strong>Garantía de integridad:</strong> Esta acción únicamente marca como <code className="font-bold">Solo Chat</code> los tickets creados automáticamente desde WhatsApp que no tienen agente asignado ni categoría SLA. <strong>No se elimina ningún mensaje ni historial.</strong>
                            </div>
                            {cleanupLoading ? (
                                <div className="py-10 text-center text-xs font-bold text-gray-400">Analizando tickets activos de WhatsApp...</div>
                            ) : cleanupCandidates.length === 0 ? (
                                <div className="py-10 text-center text-sm font-bold text-emerald-700">No hay auto-tickets basura pendientes. ¡Tu bandeja está limpia!</div>
                            ) : (
                                <>
                                    <p className="text-xs font-black text-gray-700 uppercase tracking-wider">
                                        {cleanupCandidates.length} auto-tickets detectados (sin asignar ni categoría):
                                    </p>
                                    <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 border border-gray-200 rounded-2xl bg-gray-50/50">
                                        {cleanupCandidates.map(c => (
                                            <div key={c.id} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                                                <div className="min-w-0">
                                                    <p className="font-bold text-gray-900 truncate">{c.title}</p>
                                                    <p className="text-[11px] text-gray-500 truncate">{c.lead_name || 'Cliente WhatsApp'} · #{c.id.slice(0, 8).toUpperCase()}</p>
                                                </div>
                                                <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 uppercase">{c.status}</span>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                        <div className="px-6 py-4 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-2.5">
                            <button type="button" disabled={cleanupApplying} onClick={() => setCleanupModalOpen(false)} className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-white">Cancelar</button>
                            {cleanupCandidates.length > 0 && (
                                <button
                                    type="button"
                                    disabled={cleanupLoading || cleanupApplying}
                                    onClick={confirmAutoWaCleanup}
                                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-md disabled:opacity-60"
                                >
                                    {cleanupApplying ? 'Limpiando...' : `Confirmar Limpieza (${cleanupCandidates.length})`}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Create Modal — Wide Premium Design */}
            {isCreateOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-gray-900/60 backdrop-blur-sm" onClick={() => setIsCreateOpen(false)} />
                    <div className="relative bg-white w-full max-w-2xl max-h-[90vh] rounded-3xl shadow-2xl border border-gray-100 overflow-hidden flex flex-col">
                        <form onSubmit={handleCreate} className="flex flex-col max-h-[90vh]">
                            {/* Header */}
                            <div className="px-7 py-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-indigo-600 to-purple-600 shrink-0">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center"><Plus className="w-5 h-5 text-white" /></div>
                                    <div><h3 className="text-lg font-black text-white">Nuevo Ticket</h3><p className="text-[10px] font-bold text-white/60 uppercase tracking-widest">Caso de soporte</p></div>
                                </div>
                                <button type="button" onClick={() => setIsCreateOpen(false)} className="p-2 hover:bg-white/10 rounded-xl text-white/70 hover:text-white transition"><X className="w-5 h-5" /></button>
                            </div>

                            {/* Body */}
                            <div className="p-7 space-y-6 overflow-y-auto flex-1">
                                {/* Section 1: Info del ticket */}
                                <div>
                                    <div className="flex items-center gap-2 mb-4">
                                        <span className="w-6 h-6 rounded-lg bg-indigo-100 flex items-center justify-center text-xs font-black text-indigo-600">1</span>
                                        <span className="text-sm font-black text-gray-900 uppercase tracking-wide">Información del Ticket</span>
                                    </div>

                                    {/* Module + Title */}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                                        <div>
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Módulo</label>
                                            <select
                                                value={newT.moduleName}
                                                onChange={e => setNewT(p => ({ ...p, moduleName: e.target.value }))}
                                                className="mt-1.5 w-full px-3.5 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-xs font-bold text-gray-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-300 transition"
                                            >
                                                <option value="">Sin prefijo de módulo</option>
                                                {TICKET_MODULES.map(m => (
                                                    <option key={m} value={m}>{m}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="md:col-span-2">
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Problema concreto / Título *</label>
                                            <input required type="text" placeholder="Ej: No reduce las cantidades del inventario al facturar"
                                                className="mt-1.5 w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-300 transition"
                                                value={newT.title} onChange={e => setNewT(p => ({ ...p, title: e.target.value }))} />
                                        </div>
                                    </div>

                                    {/* 3 columns: Category, Priority, Due Date */}
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                                        <div>
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Solicitante</label>
                                            <CustomSelect
                                                value={newT.created_by || profile?.id || ''}
                                                onChange={val => setNewT(p => ({ ...p, created_by: val }))}
                                                options={agents.map(a => ({ value: a.id, label: a.full_name }))}
                                                buttonClassName="mt-1.5 w-full flex items-center justify-between px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold text-gray-700 outline-none hover:bg-gray-100/50 transition"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Categoría</label>
                                            <CustomSelect
                                                value={newT.category_id}
                                                onChange={val => setNewT(p => ({ ...p, category_id: val }))}
                                                options={[
                                                    { value: '', label: 'Sin categoría' },
                                                    ...categories.map(c => ({ value: c.id, label: c.name }))
                                                ]}
                                                buttonClassName="mt-1.5 w-full flex items-center justify-between px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold text-gray-700 outline-none hover:bg-gray-100/50 transition"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Prioridad</label>
                                            <CustomSelect
                                                value={newT.priority}
                                                onChange={val => setNewT(p => ({ ...p, priority: val as TicketPriority }))}
                                                options={[
                                                    { value: 'low', label: 'Baja', icon: '↓' },
                                                    { value: 'medium', label: 'Media', icon: '→' },
                                                    { value: 'high', label: 'Alta', icon: '↑' },
                                                    { value: 'urgent', label: 'Urgente', icon: '⚡' },
                                                ]}
                                                buttonClassName="mt-1.5 w-full flex items-center justify-between px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold text-gray-700 outline-none hover:bg-gray-100/50 transition"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1"><CalendarDays className="w-3 h-3" />Fecha límite</label>
                                            <input type="datetime-local" className="mt-1.5 w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-300 transition"
                                                value={newT.due_date} onChange={e => setNewT(p => ({ ...p, due_date: e.target.value }))} />
                                        </div>
                                    </div>

                                    {/* Parent Ticket Selection */}
                                    <div className="mb-4 relative" ref={parentDropdownRef}>
                                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Ticket Padre (Opcional)</label>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                const rect = e.currentTarget.getBoundingClientRect();
                                                setDropdownCoords({
                                                    top: rect.bottom,
                                                    left: rect.left,
                                                    width: rect.width
                                                });
                                                setIsParentDropdownOpen(!isParentDropdownOpen);
                                            }}
                                            className="mt-1.5 w-full flex items-center justify-between px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-300 transition text-left"
                                        >
                                            {newT.parent_ticket_id ? (
                                                (() => {
                                                    const parent = allTickets.find(t => t.id === newT.parent_ticket_id);
                                                    return parent ? (
                                                        <span className="text-gray-900">
                                                            <span className="text-[10px] font-black text-indigo-400 bg-indigo-50 px-1.5 py-0.5 rounded-md mr-1.5">
                                                                #{parent.id.slice(0, 8).toUpperCase()}
                                                            </span>
                                                            {parent.title}
                                                        </span>
                                                    ) : 'Ninguno (Es un ticket principal)';
                                                })()
                                            ) : (
                                                <span className="text-gray-400">Ninguno (Es un ticket principal)</span>
                                            )}
                                            <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${isParentDropdownOpen ? 'rotate-180' : ''}`} />
                                        </button>

                                        {isParentDropdownOpen && (
                                            <div
                                                className="fixed bg-white border border-gray-100 rounded-2xl shadow-2xl z-[999] overflow-hidden animate-in fade-in slide-in-from-top-1 duration-200"
                                                style={{
                                                    top: `${dropdownCoords.top + 8}px`,
                                                    left: `${dropdownCoords.left}px`,
                                                    width: `${dropdownCoords.width}px`
                                                }}
                                            >
                                                {/* Search Input */}
                                                <div className="p-2 border-b border-gray-50 bg-gray-50/50 flex items-center gap-2">
                                                    <Search className="w-4 h-4 text-gray-400 shrink-0 ml-1" />
                                                    <input
                                                        type="text"
                                                        placeholder="Buscar ticket..."
                                                        value={parentSearch}
                                                        onChange={e => setParentSearch(e.target.value)}
                                                        className="w-full bg-transparent border-none text-xs font-bold focus:ring-0 focus:border-none p-1"
                                                    />
                                                    {parentSearch && (
                                                        <button type="button" onClick={() => setParentSearch('')} className="text-gray-400 hover:text-gray-600">
                                                            <X className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                </div>

                                                {/* List */}
                                                <div className="max-h-[380px] overflow-y-auto divide-y divide-gray-50 custom-scrollbar">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setNewT(p => ({ ...p, parent_ticket_id: '' }));
                                                            setIsParentDropdownOpen(false);
                                                            setParentSearch('');
                                                        }}
                                                        className="w-full text-left px-4 py-2.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50/50 transition-colors"
                                                    >
                                                        Ninguno (Es un ticket principal)
                                                    </button>
                                                    {allTickets
                                                        .filter(t => !t.parent_ticket_id)
                                                        .filter(t =>
                                                            t.title.toLowerCase().includes(parentSearch.toLowerCase()) ||
                                                            t.id.toLowerCase().includes(parentSearch.toLowerCase())
                                                        )
                                                        .map(t => (
                                                            <button
                                                                key={t.id}
                                                                type="button"
                                                                onClick={() => {
                                                                    setNewT(p => ({ ...p, parent_ticket_id: t.id }));
                                                                    setIsParentDropdownOpen(false);
                                                                    setParentSearch('');
                                                                }}
                                                                className={`w-full text-left px-4 py-2.5 text-xs font-bold transition-colors hover:bg-gray-50 flex items-center justify-between ${newT.parent_ticket_id === t.id ? 'bg-indigo-50/40 text-indigo-700' : 'text-gray-700'
                                                                    }`}
                                                            >
                                                                <span className="truncate flex items-center gap-1.5">
                                                                    <span className="text-[9px] font-black text-indigo-400 bg-indigo-50 px-1 py-0.5 rounded">
                                                                        #{t.id.slice(0, 8).toUpperCase()}
                                                                    </span>
                                                                    {t.title}
                                                                </span>
                                                                {newT.parent_ticket_id === t.id && (
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 shrink-0 ml-2" />
                                                                )}
                                                            </button>
                                                        ))}
                                                    {allTickets.filter(t => !t.parent_ticket_id).filter(t => t.title.toLowerCase().includes(parentSearch.toLowerCase()) || t.id.toLowerCase().includes(parentSearch.toLowerCase())).length === 0 && (
                                                        <div className="px-4 py-3 text-center text-xs font-bold text-gray-300">
                                                            No se encontraron tickets principales
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Client / Lead */}
                                    <div>
                                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1"><UserCheck className="w-3 h-3" />Cliente / Lead</label>
                                        <div className="mt-1.5 bg-gray-50 border border-gray-100 rounded-2xl overflow-hidden">
                                            <div className="relative">
                                                <Search className="w-3.5 h-3.5 text-gray-300 absolute left-3 top-1/2 -translate-y-1/2" />
                                                <input type="text" placeholder="Buscar cliente..." value={leadSearch} onChange={e => setLeadSearch(e.target.value)}
                                                    className="w-full pl-8 pr-3 py-2.5 bg-transparent border-none text-sm focus:ring-0 font-medium" />
                                            </div>
                                            {newT.lead_id && (
                                                <div className="flex items-center gap-2 px-3 pb-2">
                                                    <span className="flex items-center gap-1.5 bg-indigo-100 text-indigo-700 px-2.5 py-1 rounded-lg text-xs font-bold">
                                                        {leads.find(l => l.id === newT.lead_id)?.name}
                                                        <button type="button" onClick={() => { setNewT(p => ({ ...p, lead_id: '' })); setLeadSearch(''); }} className="ml-1 hover:text-red-500"><X className="w-3 h-3" /></button>
                                                    </span>
                                                </div>
                                            )}
                                            {!newT.lead_id && (
                                                <div className="max-h-32 overflow-y-auto border-t border-gray-100">
                                                    {leads.filter(l => l.name.toLowerCase().includes(leadSearch.toLowerCase()) || l.email?.toLowerCase().includes(leadSearch.toLowerCase())).slice(0, 6).map(l => (
                                                        <button key={l.id} type="button" onClick={() => { setNewT(p => ({ ...p, lead_id: l.id })); setLeadSearch(''); }}
                                                            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-indigo-50 transition-colors text-left">
                                                            <div className="w-7 h-7 rounded-lg bg-indigo-100 flex items-center justify-center text-[10px] font-black text-indigo-600 shrink-0">{l.name.charAt(0).toUpperCase()}</div>
                                                            <div><p className="text-xs font-bold text-gray-800">{l.name}</p><p className="text-[9px] text-gray-400">{l.email || l.phone || ''}</p></div>
                                                        </button>
                                                    ))}
                                                    {leads.filter(l => l.name.toLowerCase().includes(leadSearch.toLowerCase())).length === 0 && (
                                                        <p className="text-[10px] text-gray-300 text-center py-3 font-bold">Sin resultados</p>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Section 2: Descripción + Archivos */}
                                <div>
                                    <div className="flex items-center gap-2 mb-4">
                                        <span className="w-6 h-6 rounded-lg bg-purple-100 flex items-center justify-center text-xs font-black text-purple-600">2</span>
                                        <span className="text-sm font-black text-gray-900 uppercase tracking-wide">Descripción y Archivos</span>
                                    </div>

                                    {/* Notify Team (Bell + Email) */}
                                    <div className="mb-4">
                                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1.5 mb-2">
                                            <Bell className="w-3.5 h-3.5 text-indigo-500" />
                                            <span>Notificar estados al equipo (Campana + Email)</span>
                                        </label>
                                        <div className="flex flex-wrap gap-1.5 p-2.5 bg-gray-50 border border-gray-100 rounded-2xl max-h-28 overflow-y-auto">
                                            {agents.map(a => {
                                                const active = newT.watchers.includes(a.id);
                                                return (
                                                    <button
                                                        key={a.id}
                                                        type="button"
                                                        onClick={() => setNewT(p => ({
                                                            ...p,
                                                            watchers: p.watchers.includes(a.id)
                                                                ? p.watchers.filter(id => id !== a.id)
                                                                : [...p.watchers, a.id],
                                                        }))}
                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-bold border transition ${active
                                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                                            : 'bg-white text-gray-600 border-gray-200 hover:border-indigo-300'
                                                            }`}
                                                    >
                                                        {active && <Check className="w-3 h-3" />}
                                                        <span>{a.full_name}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Description */}
                                    <div className="mb-4">
                                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Descripción</label>
                                        <textarea rows={4} placeholder="Detalla el problema, incluye pasos para reproducir..."
                                            className="mt-1.5 w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-2xl text-sm font-bold focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-300 resize-none transition"
                                            value={newT.description} onChange={e => setNewT(p => ({ ...p, description: e.target.value }))} />
                                    </div>

                                    {/* File upload zone */}
                                    <div>
                                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-1 mb-1.5"><Paperclip className="w-3 h-3" />Adjuntar Archivos</label>
                                        <input ref={fileInputRef} type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xlsx" className="hidden"
                                            onChange={e => { if (e.target.files) { setAttachFiles(prev => [...prev, ...Array.from(e.target.files!)]); e.target.value = ''; } }} />
                                        <div
                                            onClick={() => fileInputRef.current?.click()}
                                            onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('border-indigo-400', 'bg-indigo-50/50'); }}
                                            onDragLeave={e => { e.currentTarget.classList.remove('border-indigo-400', 'bg-indigo-50/50'); }}
                                            onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove('border-indigo-400', 'bg-indigo-50/50'); if (e.dataTransfer.files) setAttachFiles(prev => [...prev, ...Array.from(e.dataTransfer.files)]); }}
                                            className="border-2 border-dashed border-gray-200 rounded-2xl p-5 text-center cursor-pointer hover:border-indigo-300 hover:bg-indigo-50/30 transition-all group"
                                        >
                                            <div className="flex flex-col items-center gap-1.5">
                                                <div className="w-10 h-10 rounded-xl bg-gray-100 group-hover:bg-indigo-100 flex items-center justify-center transition-colors">
                                                    <Image className="w-5 h-5 text-gray-300 group-hover:text-indigo-500 transition-colors" />
                                                </div>
                                                <p className="text-xs font-bold text-gray-400">Arrastra archivos aquí o <span className="text-indigo-500">selecciona</span></p>
                                                <p className="text-[9px] text-gray-300">Fotos, videos, PDF, documentos</p>
                                            </div>
                                        </div>

                                        {/* Attached files preview */}
                                        {attachFiles.length > 0 && (
                                            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                                                {attachFiles.map((file, idx) => {
                                                    const isImage = file.type.startsWith('image/');
                                                    const isVideo = file.type.startsWith('video/');
                                                    const sizeKB = Math.round(file.size / 1024);
                                                    const sizeLabel = sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;
                                                    return (
                                                        <div key={idx} className="relative group/file bg-gray-50 border border-gray-100 rounded-xl overflow-hidden">
                                                            {isImage ? (
                                                                <img src={URL.createObjectURL(file)} alt="" className="w-full h-20 object-cover" />
                                                            ) : isVideo ? (
                                                                <div className="w-full h-20 bg-gray-100 flex items-center justify-center">
                                                                    <FileVideo className="w-6 h-6 text-gray-300" />
                                                                </div>
                                                            ) : (
                                                                <div className="w-full h-20 bg-gray-100 flex items-center justify-center">
                                                                    <Paperclip className="w-6 h-6 text-gray-300" />
                                                                </div>
                                                            )}
                                                            <div className="px-2 py-1.5">
                                                                <p className="text-[9px] font-bold text-gray-600 truncate">{file.name}</p>
                                                                <p className="text-[8px] text-gray-300">{sizeLabel}</p>
                                                            </div>
                                                            <button type="button" onClick={() => setAttachFiles(prev => prev.filter((_, i) => i !== idx))}
                                                                className="absolute top-1 right-1 w-5 h-5 bg-red-500/80 hover:bg-red-600 text-white rounded-full flex items-center justify-center opacity-0 group-hover/file:opacity-100 transition-opacity">
                                                                <Trash2 className="w-3 h-3" />
                                                            </button>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Footer */}
                            <div className="px-7 py-4 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between shrink-0">
                                <p className="text-[9px] text-gray-300 font-bold">{attachFiles.length > 0 ? `${attachFiles.length} archivo${attachFiles.length > 1 ? 's' : ''} adjunto${attachFiles.length > 1 ? 's' : ''}` : ''}</p>
                                <div className="flex items-center gap-3">
                                    <button type="button" onClick={() => { setIsCreateOpen(false); setAttachFiles([]); }} className="px-5 py-2.5 text-sm font-black text-gray-400 hover:text-gray-600 transition">Cancelar</button>
                                    <button type="submit" className="bg-indigo-600 text-white px-8 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 hover:bg-indigo-700 shadow-lg shadow-indigo-200 transition-all">
                                        <Send className="w-4 h-4" />Crear Ticket
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
