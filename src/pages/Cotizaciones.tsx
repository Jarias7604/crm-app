import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, FileText, CheckCircle, XCircle, Clock, Edit, Trash2, Eye, ArrowUpDown, GripVertical, Search, BadgeDollarSign, TrendingUp, Calendar, ChevronDown, X, Building2 } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useAuth } from '../auth/AuthProvider';
import { cotizacionesService } from '../services/cotizaciones';
import { CotizacionesMobileView } from './CotizacionesMobileView';
import { Button } from '../components/ui/Button';
import { CustomDatePicker } from '../components/ui/CustomDatePicker';
import toast from 'react-hot-toast';
import { useAriasTables } from '../hooks/useAriasTables';
import { useWorkspaceHierarchy } from '../hooks/useWorkspaceHierarchy';

export default function Cotizaciones() {
    const { profile } = useAuth();
    const isEffectiveAdmin = profile?.role === 'super_admin' || (!profile?.custom_role_id && profile?.role === 'company_admin');
    const isAdmin = isEffectiveAdmin;
    const canViewAllQuotes = useMemo(() => {
        if (isEffectiveAdmin) return true;
        const p = profile?.permissions as Record<string, any> | undefined;
        if (!p) return false;
        return (
            p['quotes_view_all'] === true ||
            p['QUOTES_VIEW_ALL'] === true ||
            p['quotes_view_team'] === true ||
            p['QUOTES_VIEW_TEAM'] === true ||
            p['cotizaciones_view_all'] === true ||
            p['COTIZACIONES_VIEW_ALL'] === true
        );
    }, [isEffectiveAdmin, profile?.permissions]);
    const navigate = useNavigate();

    // 🏢 Hierarchical Data Roll-up (HubSpot / Salesforce style)
    const { 
        workspaces, 
        canRollup, 
        selectedWorkspace, 
        setSelectedWorkspace, 
        targetCompanyIds 
    } = useWorkspaceHierarchy();

    const [cotizaciones, setCotizaciones] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
    const [startDateFilter, setStartDateFilter] = useState<string | null>(null);
    const [endDateFilter, setEndDateFilter] = useState<string | null>(null);
    const [isDateRangeOpen, setIsDateRangeOpen] = useState(false);
    const dateRangeRef = useRef<HTMLDivElement>(null);
    const { tableRef: quotesTableRef, wrapperRef: quotesWrapperRef } = useAriasTables();

    // Column order persistence
    const [columnOrder, setColumnOrder] = useState<string[]>(() => {
        const saved = localStorage.getItem('quote_column_order');
        return saved ? JSON.parse(saved) : ['nombre_cliente', 'plan_nombre', 'volumen_dtes', 'total_anual', 'estado', 'created_at'];
    });

    const handleOnDragEnd = (result: any) => {
        if (!result.destination) return;
        const items = Array.from(columnOrder);
        const [reorderedItem] = items.splice(result.source.index, 1);
        items.splice(result.destination.index, 0, reorderedItem);
        setColumnOrder(items);
        localStorage.setItem('quote_column_order', JSON.stringify(items));
    };

    // Column width persistence
    const DEFAULT_COL_WIDTHS: Record<string, number> = {
        nombre_cliente: 190, plan_nombre: 160, volumen_dtes: 120,
        total_anual: 130, estado: 130, created_at: 120,
    };
    const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => {
        try {
            const saved = localStorage.getItem('quote_column_widths');
            return saved ? { ...DEFAULT_COL_WIDTHS, ...JSON.parse(saved) } : { ...DEFAULT_COL_WIDTHS };
        } catch { return { ...DEFAULT_COL_WIDTHS }; }
    });
    const resizingCol = useRef<string | null>(null);
    const resizeStartX = useRef<number>(0);
    const resizeStartWidth = useRef<number>(0);

    const handleColResizeStart = (e: React.MouseEvent, colId: string) => {
        e.preventDefault();
        e.stopPropagation();
        const th = (e.currentTarget as HTMLElement).closest('th');
        const actualWidth = th ? th.getBoundingClientRect().width : (columnWidths[colId] ?? DEFAULT_COL_WIDTHS[colId] ?? 140);
        resizingCol.current = colId;
        resizeStartX.current = e.clientX;
        resizeStartWidth.current = actualWidth;
        document.body.classList.add('arias-table-resizing');
        const onMouseMove = (ev: MouseEvent) => {
            if (!resizingCol.current) return;
            const delta = ev.clientX - resizeStartX.current;
            setColumnWidths(prev => ({ ...prev, [resizingCol.current!]: Math.max(80, resizeStartWidth.current + delta) }));
        };
        const onMouseUp = () => {
            document.body.classList.remove('arias-table-resizing');
            if (resizingCol.current) {
                setColumnWidths(prev => { localStorage.setItem('quote_column_widths', JSON.stringify(prev)); return prev; });
                resizingCol.current = null;
            }
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
        };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    };
    const [stats, setStats] = useState({
        total: 0,
        borrador: 0,
        enviadas: 0,
        aceptadas: 0,
        rechazadas: 0,
        valor_total: 0,
        valor_aceptadas: 0
    });

    // Close date range picker when clicking outside
    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (dateRangeRef.current && !dateRangeRef.current.contains(e.target as Node)) {
                setIsDateRangeOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    useEffect(() => {
        if (profile?.company_id) {
            loadCotizaciones();
            if (canViewAllQuotes) loadStats();
        }
    }, [profile?.company_id, profile?.role, JSON.stringify(targetCompanyIds)]); // Re-fire on simulation or workspace filter switches

    // Recompute stats from filtered cotizaciones for collaborators
    useEffect(() => {
        if (!canViewAllQuotes && cotizaciones.length >= 0 && !loading) {
            setStats({
                total: cotizaciones.length,
                borrador: cotizaciones.filter((c: any) => c.estado === 'borrador').length,
                enviadas: cotizaciones.filter((c: any) => c.estado === 'enviada').length,
                aceptadas: cotizaciones.filter((c: any) => c.estado === 'aceptada').length,
                rechazadas: cotizaciones.filter((c: any) => c.estado === 'rechazada').length,
                valor_total: cotizaciones.reduce((sum: number, c: any) => sum + (Number(c.total_anual) || 0), 0),
                valor_aceptadas: cotizaciones.filter((c: any) => c.estado === 'aceptada').reduce((sum: number, c: any) => sum + (Number(c.total_anual) || 0), 0)
            });
        }
    }, [cotizaciones, canViewAllQuotes, loading]);

    const loadCotizaciones = async () => {
        try {
            setLoading(true);
            const queryCompanyIds = targetCompanyIds.length > 0 ? targetCompanyIds : profile!.company_id;
            let data = await cotizacionesService.getCotizaciones(queryCompanyIds);
            // 🔒 Role-based visibility: collaborators only see their own quotes or quotes belonging to their assigned leads
            if (!canViewAllQuotes && profile?.id) {
                data = data.filter((cot: any) => 
                    cot.created_by === profile.id || 
                    (cot.lead && cot.lead.assigned_to === profile.id)
                );
            }
            setCotizaciones(data);
        } catch (error: any) {
            console.error('Error loading cotizaciones:', error);
            toast.error('Error al cargar cotizaciones');
        } finally {
            setLoading(false);
        }
    };

    const loadStats = async () => {
        try {
            // Stats are computed from filtered cotizaciones for role-based consistency
            const queryCompanyIds = targetCompanyIds.length > 0 ? targetCompanyIds : profile!.company_id;
            const data = await cotizacionesService.getStats(queryCompanyIds);
            if (!canViewAllQuotes && profile?.id) {
                // Recompute stats from already-loaded (filtered) cotizaciones
                const filtered = cotizaciones.length > 0 ? cotizaciones : [];
                const recomputed = {
                    total: filtered.length,
                    borrador: filtered.filter((c: any) => c.estado === 'borrador').length,
                    enviadas: filtered.filter((c: any) => c.estado === 'enviada').length,
                    aceptadas: filtered.filter((c: any) => c.estado === 'aceptada').length,
                    rechazadas: filtered.filter((c: any) => c.estado === 'rechazada').length,
                    valor_total: filtered.reduce((sum: number, c: any) => sum + (Number(c.total_anual) || 0), 0),
                    valor_aceptadas: filtered.filter((c: any) => c.estado === 'aceptada').reduce((sum: number, c: any) => sum + (Number(c.total_anual) || 0), 0)
                };
                setStats(recomputed);
            } else {
                setStats(data);
            }
        } catch (error) {
            console.error('Error loading stats:', error);
        }
    };

    const handleDelete = async (id: string, nombre?: string) => {
        if (!confirm(`¿Estás seguro de eliminar la cotización de "${nombre || 'este cliente'}"?`)) return;

        try {
            await cotizacionesService.deleteCotizacion(id);
            toast.success('Cotización eliminada');
            loadCotizaciones();
            loadStats();
        } catch (error: any) {
            toast.error('Error al eliminar cotización');
        }
    };

    const toggleSelection = (id: string) => {
        setSelectedIds(prev =>
            prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
        );
    };

    const toggleSelectAll = () => {
        if (selectedIds.length === filteredCotizaciones.length) {
            setSelectedIds([]);
        } else {
            setSelectedIds(filteredCotizaciones.map(c => c.id));
        }
    };

    const handleBulkDelete = async () => {
        if (!confirm(`¿Estás seguro de eliminar ${selectedIds.length} cotizaciones?`)) return;

        try {
            await Promise.all(selectedIds.map(id => cotizacionesService.deleteCotizacion(id)));
            toast.success(`${selectedIds.length} cotizaciones eliminadas`);
            setSelectedIds([]);
            loadCotizaciones();
            loadStats();
        } catch (error) {
            toast.error('Error al eliminar algunas cotizaciones');
        }
    };

    const filteredCotizaciones = cotizaciones.filter(cot => {
        const matchesSearch = !searchTerm ? true : (() => {
            const search = searchTerm.toLowerCase();
            return (
                cot.nombre_cliente?.toLowerCase().includes(search) ||
                cot.empresa_cliente?.toLowerCase().includes(search) ||
                cot.plan_nombre?.toLowerCase().includes(search) ||
                cot.estado?.toLowerCase().includes(search) ||
                String(cot.total_anual).includes(search) ||
                String(cot.volumen_dtes).includes(search)
            );
        })();

        const matchesStatus = !statusFilter ? true : cot.estado === statusFilter;

        let matchesDate = true;
        if (startDateFilter || endDateFilter) {
            const cotDate = cot.created_at ? new Date(cot.created_at) : null;
            if (cotDate) {
                const startBound = startDateFilter ? new Date(startDateFilter + 'T00:00:00') : null;
                const endBound = endDateFilter ? new Date(endDateFilter + 'T23:59:59') : null;
                if (startBound && cotDate < startBound) matchesDate = false;
                if (endBound && cotDate > endBound) matchesDate = false;
            } else {
                matchesDate = false;
            }
        }

        return matchesSearch && matchesStatus && matchesDate;
    });

    const sortedCotizaciones = [...filteredCotizaciones].sort((a, b) => {
        if (!sortConfig) return 0;
        const { key, direction } = sortConfig;
        const valA = a[key] ?? '';
        const valB = b[key] ?? '';

        if (valA < valB) return direction === 'asc' ? -1 : 1;
        if (valA > valB) return direction === 'asc' ? 1 : -1;
        return 0;
    });

    const getEstadoBadge = (estado: string) => {
        const badges = {
            borrador: { icon: Clock, color: 'bg-gray-100 text-gray-700', label: 'Borrador' },
            enviada: { icon: FileText, color: 'bg-blue-100 text-blue-700', label: 'Enviada' },
            aceptada: { icon: CheckCircle, color: 'bg-green-100 text-green-700', label: 'Aceptada' },
            rechazada: { icon: XCircle, color: 'bg-red-100 text-red-700', label: 'Rechazada' },
            expirada: { icon: Clock, color: 'bg-orange-100 text-orange-700', label: 'Expirada' }
        };

        const badge = badges[estado as keyof typeof badges] || badges.borrador;
        const Icon = badge.icon;

        return (
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${badge.color}`}>
                <Icon className="w-3.5 h-3.5" />
                {badge.label}
            </span>
        );
    };

    if (loading) {
        return (
            <>
                {/* Mobile loading → skeleton cards inside the mobile view */}
                <div className="sm:hidden">
                    <CotizacionesMobileView
                        cotizaciones={[]}
                        stats={{ total: 0, enviadas: 0, aceptadas: 0, valor_total: 0, valor_aceptadas: 0 }}
                        loading={true}
                        onDelete={handleDelete}
                    />
                </div>
                {/* Desktop loading spinner */}
                <div className="hidden sm:flex items-center justify-center h-96">
                    <div className="text-gray-400">Cargando cotizaciones...</div>
                </div>
            </>
        );
    }

    return (
        <>
            {/* ── Mobile View (below sm) ──────────────────────── */}
            <div className="sm:hidden">
                <CotizacionesMobileView
                    cotizaciones={sortedCotizaciones}
                    stats={stats}
                    loading={loading}
                    onDelete={handleDelete}
                />
            </div>

            {/* ── Desktop View (sm and above) ─────────────────── */}
            <div className="hidden sm:block">
                <div className="w-full max-w-[1500px] mx-auto pb-6 space-y-8">
                    {/* Header - Global Standard */}
                    <div className="relative z-40 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div>
                            <h1 className="text-2xl font-extrabold text-[#4449AA] tracking-tight">💰 Cotizaciones</h1>
                            <p className="text-[13px] text-gray-400 font-medium">Gestión de cotizaciones de facturación electrónica</p>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                            {/* 🏢 Workstation / Workspace Filter (HubSpot style) */}
                            {canRollup && (
                                <div className="flex items-center gap-1.5 bg-white border border-gray-100 rounded-xl px-2.5 py-1.5 shadow-sm h-9">
                                    <Building2 className="w-3.5 h-3.5 text-[#4449AA] shrink-0" />
                                    <select
                                        value={selectedWorkspace}
                                        onChange={(e) => setSelectedWorkspace(e.target.value)}
                                        className="bg-transparent text-xs font-bold text-gray-700 outline-none cursor-pointer pr-1"
                                    >
                                        <option value="all">
                                            🌐 Todas las Estaciones ({workspaces.length})
                                        </option>
                                        {workspaces.map(w => (
                                            <option key={w.id} value={w.id}>
                                                {w.isParent ? `👑 ${w.name} (Matriz)` : `🏢 ${w.name}`}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {/* Search Bar */}
                            <div className="relative flex-1 min-w-[180px] sm:w-56">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                    <Search className="h-4 w-4 text-gray-400" />
                                </div>
                                <input
                                    type="text"
                                    placeholder="Buscar cotización..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="block w-full pl-10 pr-3 py-2 border border-gray-100 rounded-xl bg-white text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#4449AA]/10 focus:border-[#4449AA] transition-all duration-200 shadow-sm"
                                />
                            </div>

                            {/* Date Range Picker — Período */}
                            <div className="relative" ref={dateRangeRef}>
                                <button
                                    onClick={() => setIsDateRangeOpen(!isDateRangeOpen)}
                                    className={`flex items-center gap-2 border px-3 py-2 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-all shadow-sm h-9 ${
                                        (startDateFilter || endDateFilter)
                                            ? 'border-teal-300 text-teal-700 bg-teal-50/40'
                                            : 'border-gray-100 text-gray-600 bg-white'
                                    }`}
                                >
                                    <Calendar className="h-3.5 w-3.5 opacity-60 flex-shrink-0" />
                                    <span>
                                        {startDateFilter || endDateFilter
                                            ? `${startDateFilter ? format(new Date(startDateFilter + 'T12:00:00'), 'dd MMM', { locale: es }) : '…'} – ${endDateFilter ? format(new Date(endDateFilter + 'T12:00:00'), 'dd MMM', { locale: es }) : '…'}`
                                            : 'Período'}
                                    </span>
                                    {(startDateFilter || endDateFilter) ? (
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setStartDateFilter(null); setEndDateFilter(null); }}
                                            className="ml-0.5 text-teal-400 hover:text-teal-700 transition-colors"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    ) : (
                                        <ChevronDown className={`h-3.5 w-3.5 opacity-40 transition-transform duration-300 ${isDateRangeOpen ? 'rotate-180' : ''}`} />
                                    )}
                                </button>

                                {isDateRangeOpen && (
                                    <div
                                        data-testid="cotizaciones-date-range-popover"
                                        className="absolute right-0 mt-2 bg-white rounded-2xl shadow-2xl border border-gray-100 z-[80] p-4 animate-in fade-in slide-in-from-top-2 duration-150"
                                        style={{ minWidth: '320px' }}
                                    >
                                        {/* Header */}
                                        <div className="flex items-center justify-between mb-3">
                                            <span className="text-[11px] font-black text-gray-400 uppercase tracking-[0.15em]">Rango de fechas</span>
                                            <button onClick={() => setIsDateRangeOpen(false)} className="text-gray-300 hover:text-gray-500 transition-colors p-1 rounded-lg hover:bg-gray-50">
                                                <X className="w-3.5 h-3.5" />
                                            </button>
                                        </div>

                                        {/* Presets */}
                                        <div className="flex flex-wrap gap-1.5 mb-3">
                                            {[
                                                { label: 'Hoy', days: 0 },
                                                { label: 'Últ. 7 días', days: 7 },
                                                { label: 'Últ. 30 días', days: 30 },
                                                { label: 'Este mes', days: -1 },
                                            ].map(({ label, days }) => (
                                                <button
                                                    key={label}
                                                    onClick={() => {
                                                        const today = new Date();
                                                        const fmt = (d: Date) => format(d, 'yyyy-MM-dd');
                                                        if (days === 0) {
                                                            setStartDateFilter(fmt(today));
                                                            setEndDateFilter(fmt(today));
                                                        } else if (days === -1) {
                                                            setStartDateFilter(fmt(new Date(today.getFullYear(), today.getMonth(), 1)));
                                                            setEndDateFilter(fmt(today));
                                                        } else {
                                                            const start = new Date(today);
                                                            start.setDate(today.getDate() - days);
                                                            setStartDateFilter(fmt(start));
                                                            setEndDateFilter(fmt(today));
                                                        }
                                                        setIsDateRangeOpen(false);
                                                    }}
                                                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-gray-500 bg-gray-50 border border-gray-100 hover:bg-teal-50 hover:text-teal-700 hover:border-teal-200 transition-all"
                                                >
                                                    {label}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="border-t border-gray-50 my-3" />

                                        {/* Date inputs */}
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.15em] mb-1.5 block">Desde</label>
                                                <CustomDatePicker
                                                    value={startDateFilter || ''}
                                                    onChange={(d) => setStartDateFilter(d || null)}
                                                    placeholder="Inicio"
                                                    variant="light"
                                                    forceOpenDown
                                                    alignRight
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.15em] mb-1.5 block">Hasta</label>
                                                <CustomDatePicker
                                                    value={endDateFilter || ''}
                                                    onChange={(d) => setEndDateFilter(d || null)}
                                                    placeholder="Fin"
                                                    variant="light"
                                                    minDate={startDateFilter || undefined}
                                                    forceOpenDown
                                                    alignRight
                                                />
                                            </div>
                                        </div>

                                        {/* Apply */}
                                        <button
                                            onClick={() => setIsDateRangeOpen(false)}
                                            className="mt-3 w-full py-2 rounded-xl text-xs font-bold bg-teal-600 text-white hover:bg-teal-700 transition-colors shadow-sm shadow-teal-100"
                                        >
                                            Aplicar
                                        </button>
                                    </div>
                                )}
                            </div>

                            <Button
                                onClick={() => navigate('/cotizaciones/nueva-pro')}
                                className="h-9 px-5 bg-[#4449AA] hover:bg-[#383d8f] text-white text-[10px] font-black uppercase tracking-widest border-0 shadow-lg"
                            >
                                <Plus className="w-4 h-4 mr-2" />
                                Nueva Cotización
                            </Button>
                        </div>
                    </div>

                    {/* Stats Cards - Compact Premium Redesign */}
                    <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3 group/cards">
                        {/* Total Quotes Card */}
                        <div
                            onClick={() => setStatusFilter(null)}
                            className={`group relative rounded-[16px] p-3 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] hover:z-20 cursor-pointer overflow-hidden flex items-center gap-3 ${!statusFilter ? 'bg-white border-blue-400/50 ring-1 ring-blue-500/20 z-20' : 'bg-white border-slate-200/70 z-10'}`}
                        >
                            <div className="absolute inset-0 pointer-events-none">
                                <div className="absolute right-0 top-0 w-24 h-24 rounded-full blur-2xl opacity-0 group-hover:opacity-40 transition-opacity duration-500 bg-blue-100 -mr-8 -mt-8"></div>
                            </div>
                            <div className="p-2 rounded-xl bg-blue-50/80 border border-white/50 shadow-sm shadow-slate-200/50 transition-transform group-hover:scale-105 shrink-0 z-10">
                                <FileText className="h-4 w-4 text-blue-600" />
                            </div>
                            <div className="flex flex-col min-w-0 z-10">
                                <span className="text-[9px] font-black uppercase tracking-[0.15em] text-slate-400 truncate">Total Cotiz.</span>
                                <div className="flex items-baseline gap-1.5">
                                    <span className="text-xl font-black tracking-tight text-slate-900 leading-none">{stats.total}</span>
                                </div>
                            </div>
                        </div>

                        {/* Accepted Quotes Card */}
                        <div
                            onClick={() => setStatusFilter(statusFilter === 'aceptada' ? null : 'aceptada')}
                            className={`group relative rounded-[16px] p-3 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] hover:z-20 cursor-pointer overflow-hidden flex items-center gap-3 ${statusFilter === 'aceptada' ? 'bg-white border-emerald-400/50 ring-1 ring-emerald-500/20 z-20' : 'bg-white border-slate-200/70 z-10'}`}
                        >
                            <div className="absolute inset-0 pointer-events-none">
                                <div className="absolute right-0 top-0 w-24 h-24 rounded-full blur-2xl opacity-0 group-hover:opacity-40 transition-opacity duration-500 bg-emerald-100 -mr-8 -mt-8"></div>
                            </div>
                            <div className="p-2 rounded-xl bg-emerald-50/80 border border-white/50 shadow-sm shadow-slate-200/50 transition-transform group-hover:scale-105 shrink-0 z-10">
                                <CheckCircle className="h-4 w-4 text-emerald-600" />
                            </div>
                            <div className="flex flex-col min-w-0 z-10">
                                <span className="text-[9px] font-black uppercase tracking-[0.15em] text-slate-400 truncate">Aceptadas</span>
                                <div className="flex items-baseline gap-1.5">
                                    <span className="text-xl font-black tracking-tight text-slate-900 leading-none">{stats.aceptadas}</span>
                                    <span className="text-[9px] font-extrabold text-emerald-600 bg-emerald-50 px-1 rounded-sm">
                                        {stats.total > 0 ? `${Math.round((stats.aceptadas / stats.total) * 100)}%` : '0%'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Total Value Card */}
                        <div className="group relative rounded-[16px] p-3 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgb(243,214,210,0.8)] hover:border-[#e3b5af] hover:z-20 cursor-default overflow-hidden flex items-center gap-3 bg-white border-slate-200/70 z-10">
                            <div className="absolute inset-0 pointer-events-none">
                                <div className="absolute right-0 top-0 w-24 h-24 rounded-full blur-2xl opacity-0 group-hover:opacity-60 transition-opacity duration-500 bg-[#f3d6d2] -mr-8 -mt-8"></div>
                            </div>
                            <div className="p-2 rounded-xl bg-[#f3d6d2]/60 border border-[#f3d6d2] shadow-sm shadow-[#f3d6d2]/50 transition-transform group-hover:scale-105 shrink-0 z-10">
                                <BadgeDollarSign className="h-4 w-4 text-[#c25e5e]" />
                            </div>
                            <div className="flex flex-col min-w-0 z-10">
                                <span className="text-[9px] font-black uppercase tracking-[0.15em] text-slate-400 truncate">Valor Pipeline</span>
                                <div className="flex items-baseline gap-1.5">
                                    <span className="text-xl font-black tracking-tight text-slate-900 leading-none">${(stats.valor_total / 1000).toFixed(1)}k</span>
                                </div>
                            </div>
                        </div>

                        {/* Closed Value Card */}
                        <div
                            onClick={() => setStatusFilter(statusFilter === 'aceptada' ? null : 'aceptada')}
                            className={`group relative rounded-[16px] p-3 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgb(233,247,207,0.8)] hover:z-20 cursor-pointer overflow-hidden flex items-center gap-3 ${statusFilter === 'aceptada' ? 'bg-white border-[#c6db9c] ring-1 ring-[#e9f7cf] z-20' : 'bg-white border-slate-200/70 hover:border-[#c6db9c] z-10'}`}
                        >
                            <div className="absolute inset-0 pointer-events-none">
                                <div className="absolute right-0 top-0 w-24 h-24 rounded-full blur-2xl opacity-0 group-hover:opacity-60 transition-opacity duration-500 bg-[#e9f7cf] -mr-8 -mt-8"></div>
                            </div>
                            <div className="p-2 rounded-xl bg-[#e9f7cf]/80 border border-[#e9f7cf] shadow-sm shadow-[#e9f7cf]/50 transition-transform group-hover:scale-105 shrink-0 z-10">
                                <TrendingUp className="h-4 w-4 text-[#709c34]" />
                            </div>
                            <div className="flex flex-col min-w-0 z-10">
                                <span className="text-[9px] font-black uppercase tracking-[0.15em] text-slate-400 truncate">Valor Cerrado</span>
                                <div className="flex items-baseline gap-1.5">
                                    <span className="text-xl font-black tracking-tight text-slate-900 leading-none">${(stats.valor_aceptadas / 1000).toFixed(1)}k</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Tabla de Cotizaciones - Modern Premium Redesign */}
                    <div className="relative">
                        <DragDropContext onDragEnd={handleOnDragEnd}>
                            <Droppable droppableId="quote-columns" direction="horizontal">
                                {(provided) => (
                                    <div className="bg-white rounded-[24px] shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-200/70 overflow-hidden transition-all duration-300">
                                        <div ref={quotesWrapperRef} className="arias-table-wrapper">
                                            <div ref={quotesTableRef} className="arias-table">
                                                <table
                                                    className="divide-y divide-gray-50"
                                                    style={{
                                                        tableLayout: 'fixed',
                                                        width: columnOrder.reduce((sum, id) => sum + (columnWidths[id] ?? DEFAULT_COL_WIDTHS[id] ?? 140), 48 + 110),
                                                    }}
                                                >
                                                    <thead className="bg-[#FAFAFB]">
                                                        <tr ref={provided.innerRef} {...provided.droppableProps}>
                                                            <th scope="col" className="px-6 py-4 text-left bg-[#FAFAFB]">
                                                                <div className="flex items-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={selectedIds.length === filteredCotizaciones.length && filteredCotizaciones.length > 0}
                                                                        onChange={toggleSelectAll}
                                                                        className="w-4 h-4 rounded border-gray-300 text-[#4449AA] focus:ring-[#4449AA] cursor-pointer"
                                                                    />
                                                                </div>
                                                            </th>

                                                            {columnOrder.map((colId, index) => (
                                                                <Draggable key={colId} draggableId={colId} index={index}>
                                                                    {(provided, snapshot) => (
                                                                        <th
                                                                            ref={provided.innerRef}
                                                                            {...provided.draggableProps}
                                                                            scope="col"
                                                                            style={{
                                                                                ...provided.draggableProps.style,
                                                                                width: columnWidths[colId] ?? DEFAULT_COL_WIDTHS[colId] ?? 140,
                                                                                minWidth: 80,
                                                                            }}
                                                                            className={`px-4 py-4 text-left text-[10px] font-black text-gray-400 uppercase tracking-widest transition-colors ${snapshot.isDragging ? 'bg-indigo-50/80 shadow-sm z-50' : 'bg-[#FAFAFB]'}`}
                                                                        >
                                                                            <div className="flex items-center gap-2">
                                                                                <div {...provided.dragHandleProps} className="cursor-move text-gray-300 hover:text-[#4449AA]">
                                                                                    <GripVertical className="w-3 h-3" />
                                                                                </div>

                                                                                {colId === 'nombre_cliente' && (
                                                                                    <div
                                                                                        className="cursor-pointer hover:text-[#4449AA] transition-colors group flex items-center gap-1"
                                                                                        onClick={() => setSortConfig({
                                                                                            key: 'nombre_cliente',
                                                                                            direction: sortConfig?.key === 'nombre_cliente' && sortConfig.direction === 'asc' ? 'desc' : 'asc'
                                                                                        })}
                                                                                    >
                                                                                        Cliente
                                                                                        <ArrowUpDown className={`w-3 h-3 ${sortConfig?.key === 'nombre_cliente' ? 'text-[#4449AA]' : 'text-gray-300 group-hover:text-[#4449AA]'} transition-all`} />
                                                                                    </div>
                                                                                )}

                                                                                {colId === 'plan_nombre' && (
                                                                                    <div
                                                                                        className="cursor-pointer hover:text-[#4449AA] transition-colors group flex items-center gap-1"
                                                                                        onClick={() => setSortConfig({
                                                                                            key: 'plan_nombre',
                                                                                            direction: sortConfig?.key === 'plan_nombre' && sortConfig.direction === 'asc' ? 'desc' : 'asc'
                                                                                        })}
                                                                                    >
                                                                                        Plan / Producto
                                                                                        <ArrowUpDown className={`w-3 h-3 ${sortConfig?.key === 'plan_nombre' ? 'text-[#4449AA]' : 'text-gray-300 group-hover:text-[#4449AA]'} transition-all`} />
                                                                                    </div>
                                                                                )}

                                                                                {colId === 'volumen_dtes' && (
                                                                                    <div
                                                                                        className="cursor-pointer hover:text-[#4449AA] transition-colors group flex items-center gap-1"
                                                                                        onClick={() => setSortConfig({
                                                                                            key: 'volumen_dtes',
                                                                                            direction: sortConfig?.key === 'volumen_dtes' && sortConfig.direction === 'asc' ? 'desc' : 'asc'
                                                                                        })}
                                                                                    >
                                                                                        Volumen
                                                                                        <ArrowUpDown className={`w-3 h-3 ${sortConfig?.key === 'volumen_dtes' ? 'text-[#4449AA]' : 'text-gray-300 group-hover:text-[#4449AA]'} transition-all`} />
                                                                                    </div>
                                                                                )}

                                                                                {colId === 'total_anual' && (
                                                                                    <div
                                                                                        className="cursor-pointer hover:text-[#4449AA] transition-colors group flex items-center gap-1"
                                                                                        onClick={() => setSortConfig({
                                                                                            key: 'total_anual',
                                                                                            direction: sortConfig?.key === 'total_anual' && sortConfig.direction === 'asc' ? 'desc' : 'asc'
                                                                                        })}
                                                                                    >
                                                                                        Total Anual
                                                                                        <ArrowUpDown className={`w-3 h-3 ${sortConfig?.key === 'total_anual' ? 'text-[#4449AA]' : 'text-gray-300 group-hover:text-[#4449AA]'} transition-all`} />
                                                                                    </div>
                                                                                )}

                                                                                {colId === 'estado' && (
                                                                                    <div
                                                                                        className="cursor-pointer hover:text-[#4449AA] transition-colors group flex items-center gap-1"
                                                                                        onClick={() => setSortConfig({
                                                                                            key: 'estado',
                                                                                            direction: sortConfig?.key === 'estado' && sortConfig.direction === 'asc' ? 'desc' : 'asc'
                                                                                        })}
                                                                                    >
                                                                                        Estado
                                                                                        <ArrowUpDown className={`w-3 h-3 ${sortConfig?.key === 'estado' ? 'text-[#4449AA]' : 'text-gray-300 group-hover:text-[#4449AA]'} transition-all`} />
                                                                                    </div>
                                                                                )}

                                                                                {colId === 'created_at' && (
                                                                                    <div
                                                                                        className="cursor-pointer hover:text-[#4449AA] transition-colors group flex items-center gap-1"
                                                                                        onClick={() => setSortConfig({
                                                                                            key: 'created_at',
                                                                                            direction: sortConfig?.key === 'created_at' && sortConfig.direction === 'asc' ? 'desc' : 'asc'
                                                                                        })}
                                                                                    >
                                                                                        Fecha
                                                                                        <ArrowUpDown className={`w-3 h-3 ${sortConfig?.key === 'created_at' ? 'text-[#4449AA]' : 'text-gray-300 group-hover:text-[#4449AA]'} transition-all`} />
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                            {/* Resize handle */}
                                                                            <div
                                                                                onMouseDown={(e) => handleColResizeStart(e, colId)}
                                                                                onMouseEnter={(e) => { const b = e.currentTarget.querySelector('div') as HTMLElement | null; if (b) b.style.background = '#6366f1'; }}
                                                                                onMouseLeave={(e) => { const b = e.currentTarget.querySelector('div') as HTMLElement | null; if (b) b.style.background = 'rgba(203,213,225,0.7)'; }}
                                                                                style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 10, cursor: 'col-resize', zIndex: 10, userSelect: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                                                            >
                                                                                <div style={{ width: 1, height: '50%', borderRadius: 2, background: 'rgba(203,213,225,0.2)', transition: 'background 0.15s' }} />
                                                                            </div>
                                                                        </th>
                                                                    )}
                                                                </Draggable>
                                                            ))}

                                                            {provided.placeholder}
                                                            <th scope="col" style={{ width: 110, minWidth: 110 }} className="px-4 py-4 text-center text-[10px] font-black text-gray-400 uppercase tracking-widest bg-[#FAFAFB]">Acciones</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="bg-white divide-y divide-gray-50/50">
                                                        {sortedCotizaciones.length === 0 ? (
                                                            <tr>
                                                                <td colSpan={columnOrder.length + 2} className="px-6 py-16 text-center">
                                                                    <div className="flex flex-col items-center justify-center text-gray-300">
                                                                        <FileText className="w-12 h-12 mb-3 opacity-20" />
                                                                        <p className="text-sm font-bold uppercase tracking-widest text-gray-400">Sin cotizaciones</p>
                                                                        <Button
                                                                            onClick={() => navigate('/cotizaciones/nueva-pro')}
                                                                            variant="outline"
                                                                            className="mt-4 text-[10px] font-black border-gray-100"
                                                                        >
                                                                            Crear Primera
                                                                        </Button>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        ) : (
                                                            sortedCotizaciones.map((cot) => {
                                                                const isSelected = selectedIds.includes(cot.id);
                                                                return (
                                                                    <tr key={cot.id} className={`group transition-all duration-200 ${isSelected ? 'bg-indigo-50/30' : 'hover:bg-[#FDFDFE]'}`}>
                                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                                            <input
                                                                                type="checkbox"
                                                                                checked={isSelected}
                                                                                onChange={() => toggleSelection(cot.id)}
                                                                                className="w-4 h-4 rounded border-gray-300 text-[#4449AA] focus:ring-[#4449AA] cursor-pointer"
                                                                            />
                                                                        </td>

                                                                        {columnOrder.map((colId) => (
                                                                            <td key={colId} className="px-4 py-4 whitespace-nowrap">
                                                                                {colId === 'nombre_cliente' && (
                                                                                    <div className="flex flex-col cursor-pointer" onClick={() => navigate(`/cotizaciones/${cot.id}`)}>
                                                                                        <span className="text-sm font-bold text-gray-900 group-hover:text-[#4449AA] transition-colors">{cot.nombre_cliente}</span>
                                                                                        <span className="text-[11px] text-blue-600 font-bold">{cot.empresa_cliente || 'Individual'}</span>
                                                                                    </div>
                                                                                )}

                                                                                {colId === 'plan_nombre' && (
                                                                                    <div className="flex items-center gap-2">
                                                                                        <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center">
                                                                                            <FileText className="w-4 h-4 text-[#4449AA]" />
                                                                                        </div>
                                                                                        <span className="text-sm font-bold text-gray-700">{cot.plan_nombre}</span>
                                                                                    </div>
                                                                                )}

                                                                                {colId === 'volumen_dtes' && (
                                                                                    <span className="text-xs font-black text-slate-500 bg-slate-50 px-2 py-1 rounded-md border border-slate-100 uppercase tracking-tighter">
                                                                                        {(cot.volumen_dtes ?? 0).toLocaleString()} DTEs
                                                                                    </span>
                                                                                )}

                                                                                {colId === 'total_anual' && (
                                                                                    <span className="text-sm font-black text-slate-900">
                                                                                        ${Number(cot.total_anual ?? 0).toLocaleString()}
                                                                                    </span>
                                                                                )}

                                                                                {colId === 'estado' && getEstadoBadge(cot.estado)}

                                                                                {colId === 'created_at' && (
                                                                                    <span className="text-[11px] font-bold text-gray-500 uppercase tracking-tight">
                                                                                        {new Date(cot.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })}
                                                                                    </span>
                                                                                )}
                                                                            </td>
                                                                        ))}

                                                                        <td className="px-4 py-4 whitespace-nowrap">
                                                                            <div className="flex justify-center items-center gap-1.5 transition-all">
                                                                                <button
                                                                                    onClick={() => navigate(`/cotizaciones/${cot.id}`)}
                                                                                    className="p-1.5 text-indigo-400 hover:text-white hover:bg-[#4449AA] rounded-lg transition-all shadow-sm bg-indigo-50/50"
                                                                                >
                                                                                    <Eye className="w-4 h-4" />
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => navigate(`/cotizaciones/${cot.id}/editar`)}
                                                                                    className="p-1.5 text-indigo-400 hover:text-white hover:bg-[#4449AA] rounded-lg transition-all shadow-sm bg-indigo-50/50"
                                                                                >
                                                                                    <Edit className="w-4 h-4" />
                                                                                </button>
                                                                                {profile?.role === 'company_admin' && (
                                                                                    <button
                                                                                        onClick={() => handleDelete(cot.id, cot.nombre_cliente)}
                                                                                        className="p-1.5 text-rose-400 hover:text-white hover:bg-rose-600 rounded-lg transition-all shadow-sm bg-rose-50/50"
                                                                                    >
                                                                                        <Trash2 className="w-4 h-4" />
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        </td>
                                                                    </tr>
                                                                );
                                                            })
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </Droppable>
                        </DragDropContext>


                    </div>
                </div>

                {/* Floating Bulk Actions Bar */}
                {selectedIds.length > 0 && (
                    <div className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-8 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-5 duration-300">
                        <div className="bg-white px-6 py-4 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] border border-gray-100 flex items-center gap-6">
                            <div className="flex items-center gap-2 pr-6 border-r border-gray-100">
                                <div className="w-6 h-6 bg-[#4449AA] rounded-full flex items-center justify-center text-[10px] font-black text-white">
                                    {selectedIds.length}
                                </div>
                                <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">Seleccionados</span>
                            </div>
                            <div className="flex items-center gap-4">
                                <button
                                    onClick={() => setSelectedIds([])}
                                    className="text-xs font-black text-gray-400 hover:text-gray-600 uppercase tracking-widest transition-colors"
                                >
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleBulkDelete}
                                    className="flex items-center gap-2 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-sm"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Eliminar Lote
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div> {/* end desktop sm:block */}
        </>
    );
}

