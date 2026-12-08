import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Search, LayoutGrid, List, Layout, Download, Upload, Loader2, Plus, SlidersHorizontal, ChevronDown, CheckCircle, Filter, Calendar, X, User, ArrowLeft, Building2, Check, Target, Flame, Bot, GitMerge, MoreHorizontal, FileSpreadsheet } from 'lucide-react';
import { Button } from '../ui/Button';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { PRIORITY_CONFIG, STATUS_CONFIG } from '../../types';
import { useLeadSources } from '../../hooks/useLeadSources';
import type { Lead, LeadStatus, LeadPriority, LossReason, LeadProduct, Industry } from '../../types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';

interface LeadToolbarProps {
    filteredLeads: Lead[];
    leads: Lead[];
    filteredPipelineTotal: number;
    teamMembers: any[];
    lossReasons: LossReason[];
    
    // States & Setters
    searchTerm: string;
    setSearchTerm: (v: string) => void;
    viewMode: 'grid' | 'list' | 'kanban';
    setViewMode: (v: 'grid' | 'list' | 'kanban') => void;
    
    statusFilter: LeadStatus | 'all' | LeadStatus[];
    setStatusFilter: (v: any) => void;
    priorityFilter: LeadPriority | 'all' | LeadPriority[];
    setPriorityFilter: (v: any) => void;
    assignedFilter: string | 'all' | string[];
    setAssignedFilter: (v: any) => void;
    sourceFilter: string | 'all' | string[];
    setSourceFilter: (v: any) => void;
    lossReasonFilter: string | 'all' | string[];
    setLossReasonFilter: (v: any) => void;
    lostAtStageFilter: string | 'all' | string[];
    setLostAtStageFilter: (v: any) => void;
    
    startDateFilter: string | null;
    setStartDateFilter: (v: string | null) => void;
    endDateFilter: string | null;
    setEndDateFilter: (v: string | null) => void;
    
    filteredLeadId: string | null;
    setFilteredLeadId: (v: string | null) => void;
    filteredLeadIds: string[] | null;
    setFilteredLeadIds: (v: string[] | null) => void;
    completedLeadIds: string[] | null;
    setCompletedLeadIds: (v: string[] | null) => void;
    calendarDateLabel: string | null;
    setCalendarDateLabel: (v: string | null) => void;
    productFilter: string | 'all' | string[];
    setProductFilter: (v: string | 'all' | string[]) => void;
    products: LeadProduct[];
    industryFilter: string | 'all';
    setIndustryFilter: (v: string | 'all') => void;
    industries: Industry[];
    painFilter?: string | 'all';
    setPainFilter?: (v: string | 'all') => void;
    painOptions?: string[];
    urgencyFilter?: 'all' | 'high' | 'medium' | 'low';
    setUrgencyFilter?: (v: 'all' | 'high' | 'medium' | 'low') => void;
    onOpenIntakeSettings?: () => void;
    onOpenDuplicates?: () => void;
    duplicateGroupsCount?: number;
    isAdmin?: boolean;

    // 🏢 Hierarchical Workspaces (HubSpot / Salesforce style)
    workspaceProps?: {
        workspaces: Array<{ id: string; name: string; isParent: boolean }>;
        canRollup: boolean;
        selectedWorkspace: string;
        setSelectedWorkspace: (id: string) => void;
    };
    
    // Actions
    handleDownloadTemplate: () => void;
    handleImportCSV: (e: any) => void;
    isImporting: boolean;
    setIsModalOpen: (v: boolean) => void;
    navigate: any;
    cameFromRef: any;
    setMinContactCountFilter: (v: any) => void;
    csvHelper: any;
}

export const LeadToolbar: React.FC<LeadToolbarProps> = ({
    filteredLeads, leads, filteredPipelineTotal, teamMembers, lossReasons,
    searchTerm, setSearchTerm, viewMode, setViewMode,
    statusFilter, setStatusFilter, priorityFilter, setPriorityFilter,
    assignedFilter, setAssignedFilter, sourceFilter, setSourceFilter,
    lossReasonFilter, setLossReasonFilter, lostAtStageFilter, setLostAtStageFilter,
    startDateFilter, setStartDateFilter, endDateFilter, setEndDateFilter,
    filteredLeadId, setFilteredLeadId, filteredLeadIds, setFilteredLeadIds,
    completedLeadIds, setCompletedLeadIds, calendarDateLabel, setCalendarDateLabel,
    productFilter, setProductFilter, products,
    industryFilter, setIndustryFilter, industries,
    painFilter = 'all', setPainFilter, painOptions = [],
    urgencyFilter = 'all', setUrgencyFilter,
    onOpenIntakeSettings,
    onOpenDuplicates,
    duplicateGroupsCount = 0,
    isAdmin = false,
    handleDownloadTemplate, handleImportCSV, isImporting, setIsModalOpen,
    navigate, cameFromRef, setMinContactCountFilter, csvHelper, workspaceProps
}) => {
    // Local UI states
    const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
    const [isStatusFilterOpen, setIsStatusFilterOpen] = useState(false);
    const [isPriorityFilterOpen, setIsPriorityFilterOpen] = useState(false);
    const [isAssignedFilterOpen, setIsAssignedFilterOpen] = useState(false);
    const [isDateRangeOpen, setIsDateRangeOpen] = useState(false);
    const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
    const [isMoreFiltersOpen, setIsMoreFiltersOpen] = useState(false);
    const [isProductFilterOpen, setIsProductFilterOpen] = useState(false);

    // Dynamic lead sources from DB
    const { options: dynamicSources, getBySlug } = useLeadSources();

    const statusFilterRef = useRef<HTMLDivElement>(null);
    const priorityFilterRef = useRef<HTMLDivElement>(null);
    const assignedFilterRef = useRef<HTMLDivElement>(null);
    const dateRangeRef = useRef<HTMLDivElement>(null);
    const productFilterRef = useRef<HTMLDivElement>(null);
    const toolsMenuRef = useRef<HTMLDivElement>(null);
    const moreFiltersRef = useRef<HTMLDivElement>(null);
    const importInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (priorityFilterRef.current && !priorityFilterRef.current.contains(event.target as Node)) setIsPriorityFilterOpen(false);
            if (assignedFilterRef.current && !assignedFilterRef.current.contains(event.target as Node)) setIsAssignedFilterOpen(false);
            if (statusFilterRef.current && !statusFilterRef.current.contains(event.target as Node)) setIsStatusFilterOpen(false);
            if (dateRangeRef.current && !dateRangeRef.current.contains(event.target as Node)) setIsDateRangeOpen(false);
            if (productFilterRef.current && !productFilterRef.current.contains(event.target as Node)) setIsProductFilterOpen(false);
            if (toolsMenuRef.current && !toolsMenuRef.current.contains(event.target as Node)) setIsToolsMenuOpen(false);
            if (moreFiltersRef.current && !moreFiltersRef.current.contains(event.target as Node)) setIsMoreFiltersOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Count of secondary (occasional) filters currently active inside "+ Más filtros"
    const advancedFiltersCount =
        (industryFilter !== 'all' ? 1 : 0) +
        (painFilter !== 'all' ? 1 : 0) +
        (urgencyFilter !== 'all' ? 1 : 0) +
        (sourceFilter !== 'all' ? 1 : 0) +
        (lossReasonFilter !== 'all' ? 1 : 0) +
        (lostAtStageFilter !== 'all' ? 1 : 0);

    const PriorityDropdown = () => (
        <div className="relative" ref={priorityFilterRef}>
            <button
                onClick={() => setIsPriorityFilterOpen(!isPriorityFilterOpen)}
                className={`flex items-center gap-2 bg-white border px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-all shadow-2xs h-8.5 min-w-[112px] justify-between cursor-pointer ${priorityFilter !== 'all' ? 'border-indigo-300 text-indigo-600 bg-indigo-50/30' : 'border-gray-200 text-gray-600'}`}
            >
                <div className="flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 opacity-60 shrink-0" />
                    <span className="truncate">{priorityFilter === 'all' ? 'Prioridad' : Array.isArray(priorityFilter) ? 'Varias' : (PRIORITY_CONFIG as any)[priorityFilter]?.label}</span>
                </div>
                <ChevronDown className={`h-3.5 w-3.5 opacity-40 shrink-0 transition-transform duration-300 ${isPriorityFilterOpen ? 'rotate-180' : ''}`} />
            </button>

            {isPriorityFilterOpen && (
                <div className="absolute left-0 mt-2 w-52 bg-white rounded-2xl shadow-xl border border-gray-100 z-[80] py-2 animate-in fade-in slide-in-from-top-2">
                    <button
                        onClick={() => {
                            setPriorityFilter('all');
                            setFilteredLeadId(null);
                            setIsPriorityFilterOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors flex items-center justify-between ${priorityFilter === 'all'
                            ? 'bg-indigo-50 text-indigo-600'
                            : 'text-gray-500 hover:bg-gray-50'
                            }`}
                    >
                        <span>Todas las prioridades</span>
                        {priorityFilter === 'all' && <CheckCircle className="w-3.5 h-3.5" />}
                    </button>
                    <div className="border-t border-gray-100 my-1" />
                    {(Object.entries(PRIORITY_CONFIG) as [LeadPriority, { label: string, icon: string, color: string, textColor: string }][]).map(([key, config]) => (
                        <button
                            key={key}
                            onClick={() => {
                                setPriorityFilter(key);
                                setFilteredLeadId(null);
                                setIsPriorityFilterOpen(false);
                            }}
                            className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors flex items-center justify-between ${priorityFilter === key
                                ? 'bg-indigo-50 text-indigo-600'
                                : 'text-gray-500 hover:bg-gray-50'
                                }`}
                        >
                            <span className="flex items-center gap-2">
                                <span>{config.icon}</span>
                                {config.label}
                            </span>
                            {priorityFilter === key && <CheckCircle className="w-3.5 h-3.5" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );


    const StatusDropdown = () => (
        <div className="relative" ref={statusFilterRef}>
            <button
                onClick={() => setIsStatusFilterOpen(!isStatusFilterOpen)}
                className={`flex items-center gap-2 bg-white border px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-all shadow-2xs h-8.5 min-w-[116px] justify-between cursor-pointer ${statusFilter !== 'all' ? 'border-blue-300 text-blue-600 bg-blue-50/30' : 'border-gray-200 text-gray-600'}`}
            >
                <div className="flex items-center gap-1.5">
                    <CheckCircle className="h-3.5 w-3.5 opacity-60 shrink-0" />
                    <span className="truncate">{statusFilter === 'all' ? 'Estado' : Array.isArray(statusFilter) ? 'Varios' : STATUS_CONFIG[statusFilter as LeadStatus]?.label || statusFilter}</span>
                </div>
                <ChevronDown className={`h-3.5 w-3.5 opacity-40 shrink-0 transition-transform duration-300 ${isStatusFilterOpen ? 'rotate-180' : ''}`} />
            </button>

            {isStatusFilterOpen && (
                <div className="absolute left-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-gray-100 z-[80] py-2 animate-in fade-in slide-in-from-top-2">
                    <button
                        onClick={() => { setStatusFilter('all'); setIsStatusFilterOpen(false); }}
                        className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors ${statusFilter === 'all' ? 'bg-blue-50 text-blue-600' : 'text-gray-500 hover:bg-gray-50'}`}
                    >
                        Todos los estados
                    </button>
                    <div className="border-t border-gray-100 my-1" />
                    {(Object.entries(STATUS_CONFIG) as [LeadStatus, any][]).map(([key, config]) => (
                        <button
                            key={key}
                            onClick={() => { setStatusFilter(key); setIsStatusFilterOpen(false); }}
                            className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors flex items-center gap-2 ${statusFilter === key ? 'bg-blue-50 text-blue-600' : 'text-gray-500 hover:bg-gray-50'}`}
                        >
                            <span>{config.icon}</span>
                            {config.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );

    const ProductDropdown = () => {
        const isAll = productFilter === 'all' || (Array.isArray(productFilter) && productFilter.length === 0);
        const selectedLabel = isAll
            ? 'Producto'
            : Array.isArray(productFilter)
                ? (productFilter.length === 1 ? (products.find(p => p.id === productFilter[0])?.name || '1 producto') : `${productFilter.length} productos`)
                : (products.find(p => p.id === productFilter)?.name || 'Producto');

        return (
            <div className="relative" ref={productFilterRef}>
                <button
                    onClick={() => setIsProductFilterOpen(!isProductFilterOpen)}
                    className={`flex items-center gap-2 bg-white border px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-all shadow-2xs h-8.5 min-w-[116px] justify-between cursor-pointer ${!isAll ? 'border-indigo-300 text-indigo-600 bg-indigo-50/30' : 'border-gray-200 text-gray-600'}`}
                >
                    <div className="flex items-center gap-1.5">
                        <Filter className="h-3.5 w-3.5 opacity-60 shrink-0" />
                        <span className="truncate max-w-[100px]">{selectedLabel}</span>
                    </div>
                    <ChevronDown className={`h-3.5 w-3.5 opacity-40 shrink-0 transition-transform duration-300 ${isProductFilterOpen ? 'rotate-180' : ''}`} />
                </button>

                {isProductFilterOpen && (
                    <div className="absolute left-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-gray-100 z-[80] py-2 animate-in fade-in slide-in-from-top-2">
                        <button
                            onClick={() => { setProductFilter('all'); setIsProductFilterOpen(false); }}
                            className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors flex items-center justify-between ${isAll ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-50'}`}
                        >
                            <div className="flex items-center gap-2">
                                <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${isAll ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 bg-white'}`}>
                                    {isAll && <Check className="w-3 h-3 stroke-[3]" />}
                                </div>
                                <span>Todos los productos</span>
                            </div>
                        </button>
                        <div className="border-t border-gray-100 my-1" />
                        {products.map(prod => {
                            const isChecked = Array.isArray(productFilter) ? productFilter.includes(prod.id) : productFilter === prod.id;
                            return (
                                <button
                                    key={prod.id}
                                    onClick={() => {
                                        if (productFilter === 'all') {
                                            setProductFilter([prod.id]);
                                        } else if (Array.isArray(productFilter)) {
                                            const next = productFilter.includes(prod.id)
                                                ? productFilter.filter(p => p !== prod.id)
                                                : [...productFilter, prod.id];
                                            setProductFilter(next.length === 0 ? 'all' : next);
                                        } else {
                                            setProductFilter(productFilter === prod.id ? 'all' : [productFilter, prod.id]);
                                        }
                                    }}
                                    className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors flex items-center justify-between ${isChecked ? 'bg-indigo-50/80 text-indigo-700 font-bold' : 'text-gray-600 hover:bg-gray-50'}`}
                                >
                                    <div className="flex items-center gap-2">
                                        <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${isChecked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 bg-white'}`}>
                                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                        </div>
                                        <span>{prod.name}</span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        );
    };


    const MobileFilterModal = () => {
        if (!isMobileFilterOpen) return null;

        const activeFiltersCount =
            (statusFilter === 'all' ? 0 : Array.isArray(statusFilter) ? statusFilter.length : 1) +
            (priorityFilter === 'all' ? 0 : Array.isArray(priorityFilter) ? priorityFilter.length : 1) +
            (assignedFilter === 'all' ? 0 : Array.isArray(assignedFilter) ? assignedFilter.length : 1) +
            (sourceFilter === 'all' ? 0 : Array.isArray(sourceFilter) ? sourceFilter.length : 1) +
            (lossReasonFilter === 'all' ? 0 : Array.isArray(lossReasonFilter) ? lossReasonFilter.length : 1) +
            (lostAtStageFilter === 'all' ? 0 : Array.isArray(lostAtStageFilter) ? lostAtStageFilter.length : 1) +
            (startDateFilter !== null ? 1 : 0) +
            (endDateFilter !== null ? 1 : 0);

        return (
            <div className="fixed inset-0 z-[100] md:hidden">
                <div
                    className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300"
                    onClick={() => setIsMobileFilterOpen(false)}
                />
                <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-[2.5rem] p-6 shadow-2xl animate-in slide-in-from-bottom duration-300 max-h-[85vh] overflow-y-auto">
                    <div className="w-12 h-1.5 bg-gray-200 rounded-full mx-auto mb-6" />

                    <div className="flex justify-between items-center mb-6">
                        <div>
                            <h3 className="text-xl font-black text-[#4449AA]">Filtros Avanzados</h3>
                            <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">{activeFiltersCount} filtros activos</p>
                        </div>
                        <button
                            onClick={() => setIsMobileFilterOpen(false)}
                            className="p-2 bg-gray-50 rounded-full text-gray-400"
                        >
                            <X className="w-6 h-6" />
                        </button>
                    </div>

                    <div className="space-y-6 pb-10">
                        {/* Estado del Prospecto - Multi-select */}
                        <section>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] mb-3 block">Estado del Prospecto</label>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => setStatusFilter('all')}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${statusFilter === 'all' ? 'bg-[#4449AA] text-white shadow-md' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                >
                                    Todos
                                </button>
                                {(Object.entries(STATUS_CONFIG) as [LeadStatus, any][]).map(([key, config]) => {
                                    const isActive = Array.isArray(statusFilter) ? statusFilter.includes(key) : statusFilter === key;
                                    return (
                                        <button
                                            key={key}
                                            onClick={() => {
                                                if (statusFilter === 'all') {
                                                    setStatusFilter([key]);
                                                } else if (Array.isArray(statusFilter)) {
                                                    const next = statusFilter.includes(key) ? statusFilter.filter(s => s !== key) : [...statusFilter, key];
                                                    setStatusFilter(next.length === 0 ? 'all' : next);
                                                } else {
                                                    setStatusFilter(statusFilter === key ? 'all' : [statusFilter, key]);
                                                }
                                            }}
                                            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${isActive ? `${config.bgColor} ${config.color} shadow-md ring-2 ring-current ring-opacity-30` : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                        >
                                            {isActive && <span>?</span>}
                                            <span>{config.icon}</span>
                                            {config.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* Prioridad - Multi-select */}
                        <section>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] mb-3 block">Prioridad</label>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => { setPriorityFilter('all'); setFilteredLeadId(null); }}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${priorityFilter === 'all' ? 'bg-[#4449AA] text-white shadow-md' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                >
                                    Todas
                                </button>
                                {(Object.entries(PRIORITY_CONFIG) as [LeadPriority, { label: string, icon: string, color: string, textColor: string }][]).map(([key, config]) => {
                                    const isActive = Array.isArray(priorityFilter) ? priorityFilter.includes(key) : priorityFilter === key;
                                    return (
                                        <button
                                            key={key}
                                            onClick={() => {
                                                setFilteredLeadId(null);
                                                if (priorityFilter === 'all') {
                                                    setPriorityFilter([key]);
                                                } else if (Array.isArray(priorityFilter)) {
                                                    const next = priorityFilter.includes(key) ? priorityFilter.filter(s => s !== key) : [...priorityFilter, key];
                                                    setPriorityFilter(next.length === 0 ? 'all' : next);
                                                } else {
                                                    setPriorityFilter(priorityFilter === key ? 'all' : [priorityFilter, key]);
                                                }
                                            }}
                                            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${isActive ? 'bg-indigo-50 text-indigo-600 shadow-md ring-2 ring-indigo-300' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                        >
                                            {isActive && <span>?</span>}
                                            <span>{config.icon}</span>
                                            {config.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* Fuente - Multi-select */}
                        <section>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] mb-3 block">Fuente</label>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => setSourceFilter('all')}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${sourceFilter === 'all' ? 'bg-[#4449AA] text-white shadow-md' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                >
                                    Todas
                                </button>
                                {dynamicSources.map((src) => {
                                    const isActive = Array.isArray(sourceFilter) ? sourceFilter.includes(src.value) : sourceFilter === src.value;
                                    return (
                                        <button
                                            key={src.value}
                                            onClick={() => {
                                                if (sourceFilter === 'all') {
                                                    setSourceFilter([src.value]);
                                                } else if (Array.isArray(sourceFilter)) {
                                                    const next = sourceFilter.includes(src.value) ? sourceFilter.filter(s => s !== src.value) : [...sourceFilter, src.value];
                                                    setSourceFilter(next.length === 0 ? 'all' : next);
                                                } else {
                                                    setSourceFilter(sourceFilter === src.value ? 'all' : [sourceFilter, src.value]);
                                                }
                                            }}
                                            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${isActive ? `${src.bgColor} ${src.color} shadow-md ring-2 ring-current ring-opacity-30` : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                        >
                                            {isActive && <span>✓</span>}
                                            {src.icon} {src.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* Responsable - Multi-select */}
                        <section>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] mb-3 block">Responsable</label>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => setAssignedFilter('all')}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${assignedFilter === 'all' ? 'bg-[#4449AA] text-white shadow-md' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                >
                                    Todos
                                </button>
                                {[{ id: 'unassigned', label: 'Sin Asignar', avatar: null }, ...teamMembers.map(m => ({ id: m.id, label: m.full_name?.split(' ')[0] || m.email, avatar: m.avatar_url }))].map(item => {
                                    const isActive = Array.isArray(assignedFilter) ? assignedFilter.includes(item.id) : assignedFilter === item.id;
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => {
                                                if (assignedFilter === 'all') {
                                                    setAssignedFilter([item.id]);
                                                } else if (Array.isArray(assignedFilter)) {
                                                    const next = assignedFilter.includes(item.id) ? assignedFilter.filter(s => s !== item.id) : [...assignedFilter, item.id];
                                                    setAssignedFilter(next.length === 0 ? 'all' : next);
                                                } else {
                                                    setAssignedFilter(assignedFilter === item.id ? 'all' : [assignedFilter, item.id]);
                                                }
                                            }}
                                            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${isActive ? (item.id === 'unassigned' ? 'bg-amber-50 text-amber-600 shadow-md ring-2 ring-amber-300' : 'bg-indigo-50 text-indigo-600 shadow-md ring-2 ring-indigo-300') : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                        >
                                            {isActive && <span>?</span>}
                                            {item.id !== 'unassigned' && (
                                                <div className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                                                    {item.avatar ? <img src={item.avatar} alt="" className="w-full h-full object-cover" /> : <User className="w-3 h-3 text-slate-400" />}
                                                </div>
                                            )}
                                            {item.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* Motivo de Pérdida - Multi-select */}
                        <section>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] mb-3 block">Motivo de Pérdida</label>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => setLossReasonFilter('all')}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${lossReasonFilter === 'all' ? 'bg-[#4449AA] text-white shadow-md' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                >
                                    Todos
                                </button>
                                {lossReasons.map(reason => {
                                    const isActive = Array.isArray(lossReasonFilter) ? lossReasonFilter.includes(reason.id) : lossReasonFilter === reason.id;
                                    return (
                                        <button
                                            key={reason.id}
                                            onClick={() => {
                                                if (lossReasonFilter === 'all') {
                                                    setLossReasonFilter([reason.id]);
                                                } else if (Array.isArray(lossReasonFilter)) {
                                                    const next = lossReasonFilter.includes(reason.id) ? lossReasonFilter.filter(s => s !== reason.id) : [...lossReasonFilter, reason.id];
                                                    setLossReasonFilter(next.length === 0 ? 'all' : next);
                                                } else {
                                                    setLossReasonFilter(lossReasonFilter === reason.id ? 'all' : [lossReasonFilter, reason.id]);
                                                }
                                            }}
                                            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${isActive ? 'bg-amber-50 text-amber-600 shadow-md ring-2 ring-amber-300' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                        >
                                            {isActive && <span>?</span>}
                                            {reason.reason}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* Etapa de Pérdida - Multi-select */}
                        <section>
                            <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] mb-3 block">Etapa de Pérdida</label>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    onClick={() => setLostAtStageFilter('all')}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${lostAtStageFilter === 'all' ? 'bg-[#4449AA] text-white shadow-md' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                >
                                    Todas
                                </button>
                                {(Object.entries(STATUS_CONFIG) as [LeadStatus, any][])
                                    .filter(([key]) => key !== 'Perdido')
                                    .map(([key, config]) => {
                                        const isActive = Array.isArray(lostAtStageFilter) ? lostAtStageFilter.includes(key) : lostAtStageFilter === key;
                                        return (
                                            <button
                                                key={key}
                                                onClick={() => {
                                                    if (lostAtStageFilter === 'all') {
                                                        setLostAtStageFilter([key]);
                                                    } else if (Array.isArray(lostAtStageFilter)) {
                                                        const next = lostAtStageFilter.includes(key) ? lostAtStageFilter.filter(s => s !== key) : [...lostAtStageFilter, key];
                                                        setLostAtStageFilter(next.length === 0 ? 'all' : next);
                                                    } else {
                                                        setLostAtStageFilter(lostAtStageFilter === key ? 'all' : [lostAtStageFilter, key]);
                                                    }
                                                }}
                                                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${isActive ? 'bg-rose-50 text-rose-600 shadow-md ring-2 ring-rose-300' : 'bg-gray-50 text-gray-500 border border-gray-100'}`}
                                            >
                                                {isActive && <span>?</span>}
                                                <span>{config.icon}</span>
                                                {config.label}
                                            </button>
                                        );
                                    })}
                            </div>
                        </section>

                        <button
                            onClick={() => {
                                setFilteredLeadId(null);
                                setFilteredLeadIds(null);
                                setCompletedLeadIds(null);
                                setCalendarDateLabel(null);
                                setStatusFilter('all');
                                setPriorityFilter('all');
                                setAssignedFilter('all');
                                setSourceFilter('all');
                                setLossReasonFilter('all');
                                setLostAtStageFilter('all');
                                setProductFilter('all');
                                setIndustryFilter('all');
                                setPainFilter?.('all');
                                setUrgencyFilter?.('all');
                                setStartDateFilter(null);
                                setEndDateFilter(null);
                                setIsMobileFilterOpen(false);
                            }}
                            className="w-full py-4 text-red-500 font-bold text-sm uppercase tracking-widest bg-red-50 rounded-2xl mt-4"
                        >
                            Limpiar Filtros
                        </button>

                        <button
                            onClick={() => setIsMobileFilterOpen(false)}
                            className="w-full py-5 bg-[#4449AA] text-white font-black text-sm uppercase tracking-[0.2em] rounded-2xl shadow-xl shadow-indigo-100"
                        >
                            Aplicar Filtros
                        </button>
                    </div>
                </div>
            </div>
        );
    };



    return (
        <>
            {MobileFilterModal()}
            {/* -- ROW 1: Lean Single-Line Command Header -- */}
                <div
                    data-testid="leads-lean-header"
                    className="relative z-[45] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5"
                >
                    {/* Left: Title + Live Stats + Station Selector */}
                    <div className="flex items-center justify-between lg:justify-start gap-3 w-full lg:w-auto shrink-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                            {cameFromRef.current && (
                                <button
                                    onClick={() => {
                                        const origin = cameFromRef.current;
                                        cameFromRef.current = null;
                                        if (typeof origin === 'string') {
                                            if (origin === 'calendar') {
                                                navigate('/calendar');
                                            }
                                        } else if (origin && typeof origin === 'object') {
                                            if (origin.destination === 'performance') {
                                                navigate('/company/performance', {
                                                    state: {
                                                        activeTab: origin.activeTab,
                                                        filters: origin.filters
                                                    }
                                                });
                                            }
                                        }
                                    }}
                                    className="p-2 bg-violet-50 hover:bg-violet-100 text-[#4449AA] rounded-xl transition-all cursor-pointer shadow-2xs flex items-center justify-center border border-violet-100/50 shrink-0"
                                    title="Regresar"
                                >
                                    <ArrowLeft className="w-4 h-4" />
                                </button>
                            )}
                            <div className="min-w-0">
                                <div className="flex items-center gap-2.5">
                                    <h1 className="text-xl xl:text-2xl font-black text-[#4449AA] tracking-tight whitespace-nowrap">
                                        Lead Discovery
                                    </h1>
                                    {workspaceProps?.canRollup && (
                                        <div className="hidden sm:flex items-center gap-1.5 bg-white border border-slate-200/90 rounded-xl px-2.5 h-8 shadow-2xs shrink-0">
                                            <Building2 className="w-3.5 h-3.5 text-[#4449AA] shrink-0" />
                                            <select
                                                value={workspaceProps.selectedWorkspace}
                                                onChange={(e) => workspaceProps.setSelectedWorkspace(e.target.value)}
                                                className="bg-transparent text-[11px] font-bold text-slate-700 outline-none cursor-pointer max-w-[165px] truncate"
                                            >
                                                <option value="all">
                                                    {`Todas las Estaciones (${workspaceProps.workspaces.length})`}
                                                </option>
                                                {workspaceProps.workspaces.map(w => (
                                                    <option key={w.id} value={w.id}>
                                                        {w.isParent ? `${w.name} (Matriz)` : w.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full inline-block shrink-0" />
                                    <p className="text-xs text-slate-500 font-semibold whitespace-nowrap">
                                        {`${filteredLeads.length.toLocaleString()} de ${leads.length.toLocaleString()} prospectos`}
                                        {filteredPipelineTotal > 0 && (
                                            <span className="text-emerald-600 font-bold ml-1">· ${filteredPipelineTotal.toLocaleString()}</span>
                                        )}
                                    </p>
                                    {/* Badge Legend Tooltip */}
                                    <div className="relative group/legend ml-0.5">
                                        <button className="w-4 h-4 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center transition-colors" type="button">
                                            <span className="text-[8px] font-black text-slate-400 leading-none">?</span>
                                        </button>
                                        <div className="absolute left-0 top-full mt-1.5 w-56 bg-white rounded-xl shadow-xl border border-gray-100 p-3 opacity-0 invisible group-hover/legend:opacity-100 group-hover/legend:visible transition-all duration-200 z-[80]">
                                            <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest mb-2">Indicadores</p>
                                            <div className="space-y-2">
                                                <div className="flex items-start gap-2">
                                                    <span className="text-[10px] shrink-0">📞</span>
                                                    <div>
                                                        <p className="text-[10px] font-bold text-gray-700">Intentos de contacto</p>
                                                        <p className="text-[9px] text-gray-400">Verde &lt;4 · Ámbar 4-5 · Rojo 6+</p>
                                                    </div>
                                                </div>
                                                <div className="flex items-start gap-2">
                                                    <span className="text-[10px] shrink-0">🔥</span>
                                                    <div>
                                                        <p className="text-[10px] font-bold text-gray-700">Engagement Score</p>
                                                        <p className="text-[9px] text-gray-400">Enviado=1pt · Abierto=5 · Click=10</p>
                                                        <div className="flex items-center gap-2 mt-1">
                                                            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span><span className="text-[8px] text-gray-400">1-4</span></span>
                                                            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-orange-500"></span><span className="text-[8px] text-gray-400">5-9</span></span>
                                                            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span><span className="text-[8px] text-gray-400">10+</span></span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Mobile filter trigger */}
                        <button
                            onClick={() => setIsMobileFilterOpen(true)}
                            className="md:hidden p-2.5 bg-white border border-gray-200 rounded-xl shadow-2xs text-[#4449AA] relative shrink-0"
                        >
                            <SlidersHorizontal className="w-5 h-5" />
                            {(() => {
                                const totalChips =
                                    (statusFilter === 'all' ? 0 : Array.isArray(statusFilter) ? statusFilter.length : 1) +
                                    (priorityFilter === 'all' ? 0 : Array.isArray(priorityFilter) ? priorityFilter.length : 1) +
                                    (assignedFilter === 'all' ? 0 : Array.isArray(assignedFilter) ? assignedFilter.length : 1) +
                                    (sourceFilter === 'all' ? 0 : Array.isArray(sourceFilter) ? sourceFilter.length : 1) +
                                    (lossReasonFilter === 'all' ? 0 : Array.isArray(lossReasonFilter) ? lossReasonFilter.length : 1) +
                                    (lostAtStageFilter === 'all' ? 0 : Array.isArray(lostAtStageFilter) ? lostAtStageFilter.length : 1);
                                return totalChips > 0 ? (
                                    <span className="absolute -top-1 -right-1 w-5 h-5 bg-indigo-600 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white">
                                        {totalChips}
                                    </span>
                                ) : null;
                            })()}
                        </button>
                    </div>

                    {/* Right: Spacious Search · View Switcher · Conditional Alert · Lean Tools Menu · Hero CTA */}
                    <div className="flex items-center gap-2 w-full lg:w-auto lg:flex-1 lg:justify-end min-w-0 flex-wrap sm:flex-nowrap">
                        {/* Hidden file input for Import inside Tools Menu */}
                        <input
                            ref={importInputRef}
                            type="file"
                            accept=".csv,.xlsx"
                            onChange={handleImportCSV}
                            className="hidden"
                            disabled={isImporting}
                        />

                        {/* Primary Search Input — wide & uncramped */}
                        <div className="flex-1 min-w-[180px] lg:max-w-[340px] xl:max-w-[400px]">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type="text"
                                    placeholder="Buscar prospecto..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="w-full h-9 pl-9 pr-8 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 shadow-2xs transition-all"
                                />
                                {searchTerm && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchTerm('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* View Switcher */}
                        <div className="flex bg-slate-100/80 rounded-xl p-0.5 border border-slate-200/70 h-9 items-center shrink-0">
                            <button
                                type="button"
                                onClick={() => setViewMode('list')}
                                className={`h-8 px-2.5 rounded-lg flex items-center justify-center transition-all cursor-pointer ${viewMode === 'list' ? 'bg-white shadow-2xs text-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
                                title="Vista Lista"
                            >
                                <List className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('grid')}
                                className={`h-8 px-2.5 rounded-lg flex items-center justify-center transition-all cursor-pointer ${viewMode === 'grid' ? 'bg-white shadow-2xs text-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
                                title="Vista Tarjetas"
                            >
                                <LayoutGrid className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('kanban')}
                                className={`h-8 px-2.5 rounded-lg flex items-center justify-center transition-all cursor-pointer ${viewMode === 'kanban' ? 'bg-white shadow-2xs text-indigo-600' : 'text-slate-400 hover:text-slate-600'}`}
                                title="Vista Kanban"
                            >
                                <Layout className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Actionable Alert Pill: ONLY surfaced inline when Admin has duplicates to clean */}
                        {isAdmin && onOpenDuplicates && duplicateGroupsCount > 0 && (
                            <button
                                type="button"
                                data-testid="open-duplicates-btn"
                                onClick={onOpenDuplicates}
                                title={`Se detectaron ${duplicateGroupsCount} grupo(s) de prospectos duplicados listos para fusionar`}
                                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100/90 text-rose-700 text-xs font-bold shadow-2xs transition cursor-pointer shrink-0 whitespace-nowrap"
                            >
                                <GitMerge className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                <span className="hidden xl:inline">Duplicados</span>
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white leading-none">
                                    {duplicateGroupsCount}
                                </span>
                            </button>
                        )}

                        {/* Lean Tools Popover: Houses infrequent / batch / config actions cleanly */}
                        <div className="relative shrink-0" ref={toolsMenuRef}>
                            <button
                                type="button"
                                data-testid="leads-tools-menu-btn"
                                onClick={() => setIsToolsMenuOpen(!isToolsMenuOpen)}
                                title="Exportar, Importar, Campos Excel, Duplicados y Calificador IA"
                                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition shadow-2xs cursor-pointer whitespace-nowrap ${
                                    isToolsMenuOpen
                                        ? 'border-indigo-300 bg-indigo-50/70 text-indigo-700'
                                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                                }`}
                            >
                                {isImporting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                                ) : (
                                    <MoreHorizontal className="w-4 h-4 text-slate-500" />
                                )}
                                <span className="hidden sm:inline">Herramientas</span>
                                <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform duration-200 ${isToolsMenuOpen ? 'rotate-180' : ''}`} />
                            </button>

                            {isToolsMenuOpen && (
                                <div
                                    data-testid="leads-tools-popover"
                                    className="absolute right-0 mt-2 w-72 bg-white border border-slate-200/90 rounded-2xl shadow-2xl z-[80] py-2 animate-in fade-in slide-in-from-top-2 duration-150"
                                >
                                    {/* Section 1: Data & Batch I/O */}
                                    <div className="px-3.5 py-1.5 flex items-center justify-between">
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Datos · Excel &amp; CSV</span>
                                        <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded-md">
                                            {(filteredLeads.length > 0 ? filteredLeads.length : leads.length).toLocaleString()} reg.
                                        </span>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={async () => {
                                            setIsToolsMenuOpen(false);
                                            const l = filteredLeads.length > 0 ? filteredLeads : leads;
                                            const toastId = toast.loading('Generando Excel...', { id: 'export-excel' });
                                            try {
                                                await csvHelper.exportLeadsExcel(l, teamMembers, `prospectos_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
                                                toast.success(`Exportación a Excel completada (${l.length} registros)`, { id: toastId });
                                            } catch {
                                                toast.error('Error al exportar a Excel', { id: toastId });
                                            }
                                        }}
                                        className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-3 transition-colors cursor-pointer"
                                    >
                                        <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-black text-[10px] shrink-0">XLS</div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-800">Exportar Excel (.xlsx)</p>
                                            <p className="text-[10px] text-slate-400 font-normal">Formato recomendado con columnas</p>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsToolsMenuOpen(false);
                                            const l = filteredLeads.length > 0 ? filteredLeads : leads;
                                            csvHelper.exportLeads(l, teamMembers, `prospectos_${format(new Date(), 'yyyy-MM-dd')}.csv`, products, lossReasons);
                                            toast.success(`Exportación a CSV completada (${l.length} registros)`);
                                        }}
                                        className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-3 transition-colors cursor-pointer"
                                    >
                                        <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-black text-[10px] shrink-0">CSV</div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-800">Exportar CSV (.csv)</p>
                                            <p className="text-[10px] text-slate-400 font-normal">UTF-8 compatible con Google Sheets</p>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={isImporting}
                                        onClick={() => {
                                            setIsToolsMenuOpen(false);
                                            importInputRef.current?.click();
                                        }}
                                        className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-3 transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                        <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                                            <Upload className="w-3.5 h-3.5" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-800">Importar Leads (.xlsx / .csv)</p>
                                            <p className="text-[10px] text-slate-400 font-normal">Carga masiva con detección de duplicados</p>
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsToolsMenuOpen(false);
                                            handleDownloadTemplate();
                                        }}
                                        className="w-full text-left px-3.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-700 flex items-center gap-3 transition-colors cursor-pointer"
                                    >
                                        <div className="w-7 h-7 rounded-lg bg-slate-50 text-slate-400 flex items-center justify-center shrink-0">
                                            <Download className="w-3.5 h-3.5" />
                                        </div>
                                        <span>Descargar Plantilla (.xlsx)</span>
                                    </button>

                                    {/* Section 2: Admin & Automation Tools */}
                                    {(isAdmin || onOpenIntakeSettings) && (
                                        <>
                                            <div className="border-t border-slate-100 my-1.5" />
                                            <div className="px-3.5 py-1">
                                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Configuración &amp; IA</span>
                                            </div>

                                            {isAdmin && onOpenDuplicates && (
                                                <button
                                                    type="button"
                                                    data-testid={duplicateGroupsCount === 0 ? 'open-duplicates-btn' : 'menu-duplicates-btn'}
                                                    onClick={() => {
                                                        setIsToolsMenuOpen(false);
                                                        onOpenDuplicates();
                                                    }}
                                                    className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50/60 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${duplicateGroupsCount > 0 ? 'bg-rose-100 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
                                                            <GitMerge className="w-3.5 h-3.5" />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p className="font-bold text-slate-800">Centro Anti-Duplicados</p>
                                                            <p className="text-[10px] text-slate-400 font-normal">Fusionar fichas y política SaaS</p>
                                                        </div>
                                                    </div>
                                                    {duplicateGroupsCount > 0 ? (
                                                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white shrink-0">
                                                            {duplicateGroupsCount}
                                                        </span>
                                                    ) : (
                                                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 shrink-0">
                                                            Limpio
                                                        </span>
                                                    )}
                                                </button>
                                            )}

                                            {onOpenIntakeSettings && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setIsToolsMenuOpen(false);
                                                        onOpenIntakeSettings();
                                                    }}
                                                    className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50/60 flex items-center gap-3 transition-colors cursor-pointer"
                                                >
                                                    <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                                                        <FileSpreadsheet className="w-3.5 h-3.5" />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="font-bold text-slate-800">Campos Excel / Formulario</p>
                                                        <p className="text-[10px] text-slate-400 font-normal">Columnas visibles de Ads y Sheets</p>
                                                    </div>
                                                </button>
                                            )}

                                            {isAdmin && (
                                                <Link
                                                    to="/leads/calificador-ia"
                                                    onClick={() => setIsToolsMenuOpen(false)}
                                                    className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-emerald-50/60 flex items-center gap-3 transition-colors"
                                                >
                                                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                                        <Bot className="w-3.5 h-3.5" />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="font-bold text-slate-800">Calificador IA</p>
                                                        <p className="text-[10px] text-slate-400 font-normal">WhatsApp, ruteo de demos y alertas</p>
                                                    </div>
                                                </Link>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Hero Primary CTA — Always top-right, never orphaned */}
                        <Button
                            onClick={() => setIsModalOpen(true)}
                            data-testid="new-lead-btn"
                            className="h-9 bg-[#4449AA] hover:bg-[#383d8f] px-4 text-xs font-bold text-white shadow-sm shadow-indigo-200/80 transition-all border-none rounded-xl whitespace-nowrap shrink-0"
                        >
                            <Plus className="w-4 h-4 mr-1.5" />
                            <span>Nuevo Prospecto</span>
                        </Button>
                    </div>
                </div>

                {/* -- ROW 2: Lean Single-Line Daily Filter Bar -- */}
                <div
                    data-testid="leads-lean-filters"
                    className="relative z-[40] hidden md:flex items-center gap-2 bg-white border border-slate-200/75 rounded-2xl px-3.5 py-2 shadow-2xs"
                >
                    <span className="text-[11px] font-bold text-slate-400 shrink-0">Filtros</span>
                    <div className="w-px h-4 bg-slate-200 mx-0.5 shrink-0" />

                    {/* 4 Core Daily Filters */}
                    <StatusDropdown />

                    <div className="relative" ref={assignedFilterRef}>
                        <button
                            onClick={() => setIsAssignedFilterOpen(!isAssignedFilterOpen)}
                            className={`flex items-center gap-2 bg-white border px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-all shadow-2xs h-8.5 min-w-[122px] justify-between cursor-pointer ${assignedFilter !== 'all' ? 'border-indigo-300 text-indigo-600 bg-indigo-50/30' : 'border-gray-200 text-gray-600'}`}
                        >
                            <div className="flex items-center gap-1.5 min-w-0">
                                <User className="h-3.5 w-3.5 opacity-60 shrink-0" />
                                <span className="truncate">{assignedFilter === 'all' ? 'Responsable' : assignedFilter === 'unassigned' ? 'Sin asignar' : teamMembers.find(m => m.id === assignedFilter)?.full_name?.split(' ')[0] || 'Agente'}</span>
                            </div>
                            <ChevronDown className={`h-3.5 w-3.5 opacity-40 shrink-0 transition-transform duration-300 ${isAssignedFilterOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {isAssignedFilterOpen && (
                            <div className="absolute left-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-gray-100 z-[80] py-2 animate-in fade-in slide-in-from-top-2">
                                <button onClick={() => { setAssignedFilter('all'); setIsAssignedFilterOpen(false); }} className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors ${assignedFilter === 'all' ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-50'}`}>Todos los responsables</button>
                                <button onClick={() => { setAssignedFilter('unassigned'); setIsAssignedFilterOpen(false); }} className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-colors flex items-center gap-2 ${assignedFilter === 'unassigned' ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-50'}`}>
                                    <div className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0"><User className="w-3 h-3 text-slate-400" /></div>
                                    Sin asignar
                                </button>
                                <div className="border-t border-gray-100 my-1" />
                                {teamMembers.map(member => (
                                    <button key={member.id} onClick={() => { setAssignedFilter(member.id); setIsAssignedFilterOpen(false); }} className={`w-full text-left px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${assignedFilter === member.id ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-50'}`}>
                                        <div className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">{member.avatar_url ? <img src={member.avatar_url} alt="" className="w-full h-full object-cover" /> : <User className="w-3 h-3 text-slate-400" />}</div>
                                        {member.full_name || member.email}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <PriorityDropdown />
                    <ProductDropdown />

                    <div className="w-px h-4 bg-slate-200 mx-0.5 shrink-0" />

                    {/* Secondary / Occasional Filters Popover ("Más filtros") */}
                    <div className="relative" ref={moreFiltersRef}>
                        <button
                            type="button"
                            data-testid="leads-more-filters-btn"
                            onClick={() => setIsMoreFiltersOpen(!isMoreFiltersOpen)}
                            className={`inline-flex items-center gap-1.5 h-8.5 px-3 rounded-xl border text-xs font-semibold transition-all shadow-2xs cursor-pointer whitespace-nowrap ${
                                advancedFiltersCount > 0 || isMoreFiltersOpen
                                    ? 'border-indigo-300 bg-indigo-50/70 text-indigo-700'
                                    : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:bg-slate-100/80'
                            }`}
                        >
                            <SlidersHorizontal className="w-3.5 h-3.5 opacity-80" />
                            <span>Más filtros</span>
                            {advancedFiltersCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-600 text-white leading-none">
                                    {advancedFiltersCount}
                                </span>
                            )}
                        </button>

                        {isMoreFiltersOpen && (
                            <div
                                data-testid="leads-more-filters-popover"
                                className="absolute left-0 mt-2 w-[450px] bg-white rounded-2xl shadow-2xl border border-slate-200/90 z-[80] p-4 animate-in fade-in slide-in-from-top-2 duration-150 space-y-4"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-black text-slate-500 uppercase tracking-wider">
                                        Filtros avanzados
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setIsMoreFiltersOpen(false)}
                                        className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                </div>

                                {/* Group A: Perfilamiento & Formulario */}
                                <div className="space-y-2.5">
                                    <p className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">
                                        Perfilamiento y Origen
                                    </p>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-500 mb-1">Rubro / Industria</label>
                                            <select
                                                value={industryFilter}
                                                onChange={(e) => setIndustryFilter(e.target.value)}
                                                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                                            >
                                                <option value="all">Todos los rubros</option>
                                                {industries.filter(i => i.is_active).map(ind => (
                                                    <option key={ind.id} value={ind.name}>{ind.name}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-500 mb-1">Fuente / Origen</label>
                                            <select
                                                value={Array.isArray(sourceFilter) ? 'all' : sourceFilter}
                                                onChange={(e) => setSourceFilter(e.target.value)}
                                                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                                            >
                                                <option value="all">Todas las fuentes</option>
                                                {dynamicSources.map(src => (
                                                    <option key={src.value} value={src.value}>{src.label}</option>
                                                ))}
                                            </select>
                                        </div>

                                        {setUrgencyFilter && (
                                            <div>
                                                <label className="flex items-center gap-1 text-[10px] font-bold text-slate-500 mb-1">
                                                    <Flame className="w-3 h-3 text-rose-500" />
                                                    Urgencia Form
                                                </label>
                                                <select
                                                    value={urgencyFilter}
                                                    onChange={(e) => setUrgencyFilter(e.target.value as any)}
                                                    className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                                                >
                                                    <option value="all">Todas las urgencias</option>
                                                    <option value="high">Alta (Lo antes posible)</option>
                                                    <option value="medium">Media (1 a 3 meses)</option>
                                                    <option value="low">Baja (Solo evaluando)</option>
                                                </select>
                                            </div>
                                        )}

                                        {setPainFilter && painOptions.length > 0 && (
                                            <div>
                                                <label className="flex items-center gap-1 text-[10px] font-bold text-slate-500 mb-1">
                                                    <Target className="w-3 h-3 text-indigo-500" />
                                                    Punto de Mejora
                                                </label>
                                                <select
                                                    value={painFilter}
                                                    onChange={(e) => setPainFilter(e.target.value)}
                                                    className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                                                >
                                                    <option value="all">Todos los puntos</option>
                                                    {painOptions.map(pain => (
                                                        <option key={pain} value={pain}>{pain}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="border-t border-slate-100" />

                                {/* Group B: Análisis de Pérdida */}
                                <div className="space-y-2.5">
                                    <p className="text-[10px] font-black text-rose-600 uppercase tracking-widest">
                                        Análisis de Pérdida
                                    </p>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-500 mb-1">Motivo de pérdida</label>
                                            <select
                                                value={Array.isArray(lossReasonFilter) ? 'all' : lossReasonFilter}
                                                onChange={(e) => setLossReasonFilter(e.target.value)}
                                                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                                            >
                                                <option value="all">Todos los motivos</option>
                                                {lossReasons.map(reason => (
                                                    <option key={reason.id} value={reason.id}>{reason.reason}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-[10px] font-bold text-slate-500 mb-1">Etapa de pérdida</label>
                                            <select
                                                value={Array.isArray(lostAtStageFilter) ? 'all' : lostAtStageFilter}
                                                onChange={(e) => setLostAtStageFilter(e.target.value)}
                                                className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                                            >
                                                <option value="all">Todas las etapas</option>
                                                {(Object.entries(STATUS_CONFIG) as [LeadStatus, any][])
                                                    .filter(([key]) => key !== 'Perdido')
                                                    .map(([key, cfg]) => (
                                                        <option key={key} value={key}>{cfg.label}</option>
                                                    ))}
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                                    {advancedFiltersCount > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setIndustryFilter('all');
                                                setSourceFilter('all');
                                                setPainFilter?.('all');
                                                setUrgencyFilter?.('all');
                                                setLossReasonFilter('all');
                                                setLostAtStageFilter('all');
                                            }}
                                            className="text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                                        >
                                            Limpiar avanzados
                                        </button>
                                    ) : (
                                        <span className="text-[11px] text-slate-400">Filtros ocasionales</span>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setIsMoreFiltersOpen(false)}
                                        className="px-3.5 py-1.5 rounded-xl bg-[#4449AA] hover:bg-[#383d8f] text-white text-xs font-bold cursor-pointer"
                                    >
                                        Listo
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* -- Spacer pushes date range to the right -- */}
                    <div className="flex-1" />

                    {/* -- Date Range Picker -- */}
                    <div className="relative shrink-0" ref={dateRangeRef}>
                        <button
                            onClick={() => setIsDateRangeOpen(!isDateRangeOpen)}
                            className={`flex items-center gap-2 border px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-gray-50 transition-all shadow-2xs h-8.5 cursor-pointer whitespace-nowrap ${(startDateFilter || endDateFilter) ? 'border-teal-300 text-teal-700 bg-teal-50/40' : 'border-gray-200 text-gray-600 bg-white'}`}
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
                                data-testid="leads-date-range-popover"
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
                                                    const start = new Date(today.getFullYear(), today.getMonth(), 1);
                                                    setStartDateFilter(fmt(start));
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

                                {/* Date pickers — forceOpenDown previene que el calendario se salga por arriba */}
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

                                {/* Apply button */}
                                <button
                                    onClick={() => setIsDateRangeOpen(false)}
                                    className="mt-3 w-full py-2 rounded-xl text-xs font-bold bg-teal-600 text-white hover:bg-teal-700 transition-colors shadow-sm shadow-teal-100"
                                >
                                    Aplicar
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* ROW 3: Active filter chips */}
                {(filteredLeadId || filteredLeadIds || calendarDateLabel || statusFilter !== 'all' || priorityFilter !== 'all' || assignedFilter !== 'all' || sourceFilter !== 'all' || lossReasonFilter !== 'all' || lostAtStageFilter !== 'all' || productFilter !== 'all' || industryFilter !== 'all' || painFilter !== 'all' || urgencyFilter !== 'all' || startDateFilter || endDateFilter) && (
                    <div className="hidden md:flex items-center gap-2 flex-wrap animate-in fade-in slide-in-from-top-1 duration-200">
                        <span className="text-[11px] text-gray-400 font-medium">Activos:</span>
                        {calendarDateLabel && (
                            <span className="inline-flex items-center gap-1.5 bg-teal-50 text-teal-700 border border-teal-200 px-2.5 py-1 rounded-lg text-xs font-semibold capitalize">
                                📅 {calendarDateLabel} · {completedLeadIds?.length ?? 0}/{filteredLeadIds?.length ?? 0} hechos
                                <button onClick={() => { setFilteredLeadIds(null); setCompletedLeadIds(null); setCalendarDateLabel(null); }} className="hover:text-teal-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {statusFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Estado: {Array.isArray(statusFilter) ? `${statusFilter.length} sel.` : STATUS_CONFIG[statusFilter as LeadStatus]?.label || statusFilter}
                                <button onClick={() => setStatusFilter('all')} className="hover:text-blue-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {priorityFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Prioridad: {Array.isArray(priorityFilter) ? `${priorityFilter.length} sel.` : (PRIORITY_CONFIG as any)[priorityFilter]?.label || priorityFilter}
                                <button onClick={() => { setPriorityFilter('all'); setFilteredLeadId(null); }} className="hover:text-indigo-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {productFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Producto: {products.find(p => p.id === productFilter)?.name || 'Producto'}
                                <button onClick={() => setProductFilter('all')} className="hover:text-indigo-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {industryFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Rubro: {industryFilter}
                                <button onClick={() => setIndustryFilter('all')} className="hover:text-indigo-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {painFilter !== 'all' && setPainFilter && (
                            <span className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Dolor: {painFilter}
                                <button onClick={() => setPainFilter('all')} className="hover:text-indigo-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {urgencyFilter !== 'all' && setUrgencyFilter && (
                            <span className="inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Urgencia: {urgencyFilter === 'high' ? 'Alta' : urgencyFilter === 'medium' ? 'Media' : 'Evaluando'}
                                <button onClick={() => setUrgencyFilter('all')} className="hover:text-rose-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {assignedFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-violet-50 text-violet-700 border border-violet-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Responsable: {assignedFilter === 'unassigned' ? 'Sin asignar' : Array.isArray(assignedFilter) ? `${assignedFilter.length} sel.` : teamMembers.find(m => m.id === assignedFilter)?.full_name?.split(' ')[0] || 'Agente'}
                                <button onClick={() => setAssignedFilter('all')} className="hover:text-violet-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {sourceFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Fuente: {Array.isArray(sourceFilter) ? `${sourceFilter.length} sel.` : getBySlug(sourceFilter as string)?.name || sourceFilter}
                                <button onClick={() => setSourceFilter('all')} className="hover:text-emerald-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {lossReasonFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Motivo: {Array.isArray(lossReasonFilter) ? `${lossReasonFilter.length} sel.` : lossReasons.find(r => r.id === lossReasonFilter)?.reason || 'Motivo'}
                                <button onClick={() => setLossReasonFilter('all')} className="hover:text-amber-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {lostAtStageFilter !== 'all' && (
                            <span className="inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Etapa: {Array.isArray(lostAtStageFilter) ? `${lostAtStageFilter.length} sel.` : STATUS_CONFIG[lostAtStageFilter as LeadStatus]?.label || lostAtStageFilter}
                                <button onClick={() => setLostAtStageFilter('all')} className="hover:text-rose-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {startDateFilter && (
                            <span className="inline-flex items-center gap-1.5 bg-slate-50 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Desde: {format(new Date(startDateFilter + 'T12:00:00'), 'dd/MM/yyyy')}
                                <button onClick={() => setStartDateFilter(null)} className="hover:text-slate-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        {endDateFilter && (
                            <span className="inline-flex items-center gap-1.5 bg-slate-50 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-lg text-xs font-semibold">
                                Hasta: {format(new Date(endDateFilter + 'T12:00:00'), 'dd/MM/yyyy')}
                                <button onClick={() => setEndDateFilter(null)} className="hover:text-slate-900 ml-0.5"><X className="w-3 h-3" /></button>
                            </span>
                        )}
                        <button
                            onClick={() => {
                                if (cameFromRef.current) {
                                    const origin = cameFromRef.current;
                                    cameFromRef.current = null;
                                    if (typeof origin === 'string') {
                                        if (origin === 'calendar') {
                                            navigate('/calendar');
                                            return;
                                        }
                                    } else if (origin && typeof origin === 'object') {
                                        if (origin.destination === 'performance') {
                                            navigate('/company/performance', {
                                                state: {
                                                    activeTab: origin.activeTab,
                                                    filters: origin.filters
                                                }
                                            });
                                            return;
                                        }
                                    }
                                }
                                setFilteredLeadId(null); setFilteredLeadIds(null);
                                setStatusFilter('all'); setPriorityFilter('all'); setAssignedFilter('all');
                                setSourceFilter('all'); setLossReasonFilter('all'); setLostAtStageFilter('all');
                                setStartDateFilter(null); setEndDateFilter(null); setMinContactCountFilter(null);
                                setProductFilter('all');
                                setIndustryFilter('all');
                                setPainFilter?.('all');
                                setUrgencyFilter?.('all');
                            }}
                            className="text-xs font-semibold text-gray-400 hover:text-red-500 transition-colors ml-1 flex items-center gap-1"
                        >
                            <X className="w-3 h-3" /> Limpiar todo
                        </button>
                    </div>
                )}

                
        </>
    );
};
