import { useEffect, useState, useRef, useMemo } from 'react';
import { useQuery, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { LeadTable } from '../components/leads/LeadTable';
import { LeadGrid } from '../components/leads/LeadGrid';
import { LeadToolbar } from '../components/leads/LeadToolbar';
import { LeadDetailPanel } from '../components/leads/LeadDetailPanel';
import { StatusBadge } from '../components/leads/StatusBadge';
import { PriorityBadge } from '../components/leads/PriorityBadge';
import { BulkAssignModal } from '../components/leads/BulkAssignModal';
import { WhatsAppReactivationModal } from '../components/leads/WhatsAppReactivationModal';
import { IntakeFieldSettingsModal } from '../components/leads/IntakeFieldSettingsModal';
import { DuplicateLeadsManagerModal } from '../components/leads/DuplicateLeadsManagerModal';
import { leadDedupeService } from '../services/leadDedupeService';
import {
    evaluateDuplicateGuard,
    groupDuplicateLeads,
    hasEnoughSignalForDuplicateCheck,
    type BlindGlobalSearchMatch,
} from '../utils/leadDedupe';
import { supabase } from '../services/supabase';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { leadsService } from '../services/leads';
import { leadIntakeSettingsService } from '../services/leadIntakeSettings';
import {
    DEFAULT_INTAKE_DISPLAY_SETTINGS,
    discoverAvailableIntakeFields,
    extractLeadIntakeProfile,
    getLeadIntakeFieldValue,
    type LeadIntakeDisplaySettings,
} from '../utils/leadIntakeProfile';
import { clientsService } from '../services/clients';
import { auditLogService } from '../services/auditLog';
import { notificationsService } from '../services/notifications';
import type { Lead, LeadStatus, LeadPriority, FollowUp, LossReason, Industry, LeadProduct } from '../types';
import { PRIORITY_CONFIG, STATUS_CONFIG, ACTION_TYPES, SOURCE_CONFIG, SOURCE_OPTIONS } from '../types';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Plus, User, Phone, Mail, DollarSign, Clock, ChevronRight, X, TrendingUp, LayoutGrid, List, Download, Upload, Loader2, FileText, UploadCloud, Trash2, Layout, MessageSquare, Send, Smartphone, Filter, ChevronDown, CheckCircle, Shield, ArrowUpDown, Search, Target, Calendar, Settings2, SlidersHorizontal, ArrowLeft, PhoneOff, CreditCard, RefreshCw, Zap, Receipt, Sparkles, Check, AlertCircle } from 'lucide-react';
import { planPagoService } from '../services/pagos';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { csvHelper } from '../utils/csvHelper';
import { storageService } from '../services/storage';
import { useAuth } from '../auth/AuthProvider';
import { usePermissions } from '../hooks/usePermissions';
import { CreateLeadFullscreen } from '../components/CreateLeadFullscreen';
import { QuickActionLogger } from '../components/QuickCallLogger';
import { LeadKanban } from '../components/LeadKanban';
import { logger } from '../utils/logger';
import { callTracker } from '../utils/callTracker';
import { callActivityService, ACTION_TYPE_CONFIG, CALL_OUTCOME_CONFIG } from '../services/callActivity';
import type { CallActivity, ActionType } from '../services/callActivity';
import {
    ERRONEOUS_DISCARD_REASONS,
    MIN_LOSS_NOTES_LENGTH,
    MIN_WON_NOTES_LENGTH,
    isTerminalLeadStatus,
    validateCycleClosure,
    type CycleClosureValidationResult,
} from '../utils/leadLifecycle';
import { lossReasonsService } from '../services/lossReasons';
import { industriesService } from '../services/industries';
import { leadProductsService } from '../services/leadProducts';
import { CustomDatePicker } from '../components/ui/CustomDatePicker';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { GripVertical } from 'lucide-react';
import { useAriasTables } from '../hooks/useAriasTables';
import { ResponseVelocityBadge } from '../components/ui/ResponseVelocityBadge';
import { useTimezone } from '../hooks/useTimezone';
import { localToUtcISO, DEFAULT_TIMEZONE } from '../utils/timezone';
import { compareLeadFollowUpDates, insertNextFollowUpColumnInOrder } from '../utils/leadFollowUpColumn';
import { PipelineIntelligenceBar, applyPipelineFilter } from '../components/leads/PipelineIntelligenceBar';
import type { PipelineFilter } from '../components/leads/PipelineIntelligenceBar';

import { useWorkspaceHierarchy } from '../hooks/useWorkspaceHierarchy';

export default function Leads() {
    const { profile, simulatedCompanyId } = useAuth();
    const activeCompanyId = simulatedCompanyId || profile?.company_id || '';
    const { hasPermission } = usePermissions();
    const isEffectiveAdmin = profile?.role === 'super_admin' || (!profile?.custom_role_id && profile?.role === 'company_admin');
    const isAdmin = isEffectiveAdmin;
    // Direct check — bypasses usePermissions inheritance (where 'leads' base would grant 'leads_view_all')
    const canViewAllLeads = useMemo(() => {
        if (isEffectiveAdmin) return true;
        const p = profile?.permissions as Record<string, any> | undefined;
        return p?.['leads_view_all'] === true || p?.['LEADS_VIEW_ALL'] === true;
    }, [isEffectiveAdmin, profile?.permissions]);
    const { timezone: rawTimezone } = useTimezone(profile?.company_id);
    const { tableRef: leadsTableRef, wrapperRef: leadsWrapperRef } = useAriasTables();
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();

    // 🏢 Hierarchical Data Roll-up (HubSpot / Salesforce style)
    const { 
        workspaces, 
        canRollup, 
        selectedWorkspace, 
        setSelectedWorkspace, 
        targetCompanyIds 
    } = useWorkspaceHierarchy();

    const queryCompanyIds = targetCompanyIds.length > 0 ? targetCompanyIds : activeCompanyId;

    const { 
        data: leadsData, 
        isLoading: loading,
        isFetching,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage
    } = useInfiniteQuery({
        queryKey: ['leads', activeCompanyId, queryCompanyIds, selectedWorkspace],
        queryFn: async ({ pageParam = 0 }) => {
            const result = await leadsService.getLeadsCursor(1000, pageParam, queryCompanyIds);
            return result;
        },
        initialPageParam: 0,
        getNextPageParam: (lastPage, allPages) => {
            if (!lastPage.data || lastPage.data.length < 1000) return undefined;
            if (allPages.length > 1) {
                const previousIds = new Set<string>();
                for (let i = 0; i < allPages.length - 1; i++) {
                    for (const lead of allPages[i].data || []) {
                        if (lead?.id) previousIds.add(lead.id);
                    }
                }
                const hasNewLead = lastPage.data.some((lead) => lead?.id && !previousIds.has(lead.id));
                if (!hasNewLead) return undefined;
            }
            return allPages.length * 1000;
        },
        staleTime: 5 * 1000, // 5 seconds — ensures newly imported leads appear immediately on navigation
        gcTime: 10 * 60 * 1000,
    });
    const leads = useMemo(() => {
        if (!leadsData?.pages) return [];
        const map = new Map<string, Lead>();
        for (const page of leadsData.pages) {
            for (const lead of page.data || []) {
                if (lead?.id) {
                    map.set(lead.id, lead);
                }
            }
        }
        return Array.from(map.values());
    }, [leadsData]);

    // Auto-fetch remaining pages if they exceed the 1000 row Supabase API limit
    useEffect(() => {
        if (hasNextPage && !isFetchingNextPage && !isFetching) {
            fetchNextPage({ cancelRefetch: false });
        }
    }, [hasNextPage, isFetchingNextPage, isFetching, fetchNextPage]);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
                const [teamMembers, setTeamMembers] = useState<any[]>([]);

    const [formData, setFormData] = useState({
        name: '',
        company_name: '' as string | undefined,
        email: '' as string | null,
        phone: '' as string | null,
        status: 'Prospecto' as LeadStatus,
        priority: 'medium' as LeadPriority,
        value: 0,
        closing_amount: 0,
        source: '' as string | null,
        next_followup_date: '' as string | null,
        next_followup_assignee: '' as string | null,
        next_action_notes: '' as string | null,
        assigned_to: '' as string | null, // Permanent owner
    });

    // Time for the scheduled follow-up (independent from formData - not stored in lead columns)
    const [followUpTime, setFollowUpTime] = useState('09:00');

    const [isPriorityFilterOpen, setIsPriorityFilterOpen] = useState(false);
    const priorityFilterRef = useRef<HTMLDivElement>(null);

    const [isLossReasonFilterOpen, setIsLossReasonFilterOpen] = useState(false);
    const lossReasonFilterRef = useRef<HTMLDivElement>(null);

    const [isLostAtStageFilterOpen, setIsLostAtStageFilterOpen] = useState(false);
    const lostAtStageFilterRef = useRef<HTMLDivElement>(null);

    const [isDateRangeOpen, setIsDateRangeOpen] = useState(false);
    const dateRangeRef = useRef<HTMLDivElement>(null);

    const [isStatusFilterOpen, setIsStatusFilterOpen] = useState(false);
    const statusFilterRef = useRef<HTMLDivElement>(null);


    const [viewMode, setViewMode] = useState<'grid' | 'list' | 'kanban'>('list');
    const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
    const [isBulkAssignOpen, setIsBulkAssignOpen] = useState(false);
    const [inactivityFilter, setInactivityFilter] = useState<'all' | 'never' | '15d' | '30d' | '60d' | '90d'>('all');
    const [waCampaignFilter, setWaCampaignFilter] = useState<'all' | 'not_sent' | 'sent'>('all');
    const [waCampaignTickets, setWaCampaignTickets] = useState<any[]>([]);
    const [isWaReactivationOpen, setIsWaReactivationOpen] = useState(false);

    const loadWaCampaignTickets = async () => {
        if (!activeCompanyId) return;
        try {
            const { data } = await supabase
                .from('tickets')
                .select('id, lead_id, metadata')
                .eq('company_id', activeCompanyId)
                .eq('metadata->>wa_reactivation', 'true')
                .limit(2500);
            setWaCampaignTickets(data || []);
        } catch {
            // non-blocking
        }
    };

    useEffect(() => {
        // Defer secondary WhatsApp badge enrichment slightly so primary Leads query renders immediately
        const timer = window.setTimeout(() => {
            loadWaCampaignTickets();
        }, 250);
        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeCompanyId]);

    const waCampaignByLeadId = useMemo(() => {
        const byLeadId: Record<string, { touch: number; campaign: string; sentAt?: string }> = {};
        const byPhone8: Record<string, { touch: number; campaign: string; sentAt?: string }> = {};
        for (const t of waCampaignTickets) {
            const m = (t.metadata || {}) as Record<string, any>;
            if (m.merged_into || m.is_group) continue;
            const info = {
                touch: Number(m.wa_reactivation_touch || 1),
                campaign: String(m.wa_reactivation_campaign || 'Campaña WhatsApp'),
                sentAt: String(m.wa_reactivation_sent_at || ''),
            };
            if (t.lead_id) {
                byLeadId[t.lead_id] = info;
            }
            const ph = String(m.whatsapp_phone || '').replace(/\D/g, '');
            if (ph.length >= 8) {
                byPhone8[ph.slice(-8)] = info;
            }
        }
        const result: Record<string, { touch: number; campaign: string; sentAt?: string }> = { ...byLeadId };
        for (const l of leads) {
            if (result[l.id]) continue;
            const ph = String(l.phone || '').replace(/\D/g, '');
            if (ph.length >= 8 && byPhone8[ph.slice(-8)]) {
                result[l.id] = byPhone8[ph.slice(-8)];
            }
        }
        return result;
    }, [waCampaignTickets, leads]);
    const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

    const [intakeSettings, setIntakeSettings] = useState<LeadIntakeDisplaySettings>(() => ({
        company_id: activeCompanyId,
        ...DEFAULT_INTAKE_DISPLAY_SETTINGS,
    }));
    const [isIntakeSettingsOpen, setIsIntakeSettingsOpen] = useState(false);
    const [isDuplicatesModalOpen, setIsDuplicatesModalOpen] = useState(false);

    // ── Pilar 2: Blind Global Search ("Existe en otra cartera") for restricted reps ──
    const [blindSearchMatches, setBlindSearchMatches] = useState<BlindGlobalSearchMatch[]>([]);
    const [isBlindSearching, setIsBlindSearching] = useState(false);
    const [blindTransferSendingId, setBlindTransferSendingId] = useState<string | null>(null);
    const [blindTransferSentIds, setBlindTransferSentIds] = useState<Record<string, boolean>>({});
    const blindSearchSeqRef = useRef(0);

    // ── Pilar 3: Live Duplicate Groups Counter for Admins ──
    const duplicateGroupsCount = useMemo(
        () => (isAdmin ? groupDuplicateLeads(leads).length : 0),
        [isAdmin, leads]
    );

    useEffect(() => {
        if (!activeCompanyId) return;
        let cancelled = false;
        leadIntakeSettingsService.getSettings(activeCompanyId).then((cfg) => {
            if (!cancelled) setIntakeSettings(cfg);
        });
        return () => {
            cancelled = true;
        };
    }, [activeCompanyId]);

    const discoveredIntakeFields = useMemo(
        () => discoverAvailableIntakeFields(leads, intakeSettings.custom_field_labels),
        [leads, intakeSettings.custom_field_labels],
    );

    const enabledTableIntakeFields = useMemo(() => {
        const enabledSet = new Set(intakeSettings.visible_in_table || []);
        return discoveredIntakeFields.filter((f) => enabledSet.has(f.key));
    }, [discoveredIntakeFields, intakeSettings.visible_in_table]);

    // All available columns with labels (base + SaaS-configured Excel/Form columns)
    const ALL_COLUMNS: { id: string; label: string; icon: string }[] = useMemo(() => {
        const base: { id: string; label: string; icon: string }[] = [
            { id: 'name',              label: 'Nombre / Empresa',    icon: '👤' },
            { id: 'email',             label: 'Email',               icon: '✉️' },
            { id: 'phone',             label: 'Teléfono',            icon: '📞' },
            { id: 'status',            label: 'Estado',              icon: '🏷️' },
            { id: 'priority',          label: 'Prioridad',           icon: '⭐' },
            { id: 'source',            label: 'Fuente',              icon: '📡' },
            { id: 'industry',          label: 'Rubro / Industria',   icon: '🏢' },
            { id: 'value',             label: 'Valor',               icon: '💰' },
            { id: 'assigned_to',       label: 'Asignado',            icon: '👥' },
            { id: 'last_follow_up_at', label: 'Último Seguimiento',  icon: '🕐' },
            { id: 'next_followup_date', label: 'Próximo Seguimiento', icon: '🗓️' },
            { id: 'internal_won_date', label: 'Fecha Cierre',        icon: '✅' },
            { id: 'created_at',        label: 'Creado el',           icon: '📅' },
            { id: 'interested_product_id', label: 'Producto',        icon: '📦' },
        ];
        const dynamicCols = enabledTableIntakeFields.map((f) => ({
            id: `intake:${f.key}`,
            label: f.shortLabel,
            icon: f.key === 'punto_de_mejora' ? '🎯' : f.key === 'urgencia' ? '🔥' : '📋',
        }));
        return [...base, ...dynamicCols];
    }, [enabledTableIntakeFields]);

    // Column order persistence
    const [columnOrder, setColumnOrder] = useState<string[]>(() => {
        const defaultCols = ['name', 'email', 'phone', 'status', 'priority', 'source', 'industry', 'value', 'assigned_to', 'last_follow_up_at', 'next_followup_date', 'internal_won_date', 'created_at', 'interested_product_id'];
        try {
            const saved = localStorage.getItem('lead_column_order');
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    const withNext = insertNextFollowUpColumnInOrder(parsed);
                    const otherNewCols = defaultCols.filter(c => !withNext.includes(c));
                    const merged = otherNewCols.length > 0 ? [...withNext.slice(0, 1), ...otherNewCols, ...withNext.slice(1)] : withNext;
                    if (merged.length !== parsed.length) {
                        localStorage.setItem('lead_column_order', JSON.stringify(merged));
                    }
                    return merged;
                }
            }
        } catch {}
        return defaultCols;
    });

    // Column visibility — persists per device
    const [visibleColumns, setVisibleColumns] = useState<string[]>(() => {
        const defaultCols = ['name', 'email', 'phone', 'status', 'priority', 'source', 'industry', 'value', 'assigned_to', 'last_follow_up_at', 'next_followup_date', 'internal_won_date', 'created_at', 'interested_product_id'];
        try {
            const saved = localStorage.getItem('lead_visible_columns');
            if (saved) {
                const parsed: string[] = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    // Filter to only columns that actually exist in ALL_COLUMNS, and guarantee 'name' is included
                    const validIds = new Set(ALL_COLUMNS.map(c => c.id));
                    let sanitized = parsed.filter(c => validIds.has(c));
                    if (sanitized.length > 0) {
                        const alreadyMigrated = localStorage.getItem('lead_col_migrated_next_followup_v1') === '1';
                        if (!alreadyMigrated) {
                            sanitized = insertNextFollowUpColumnInOrder(sanitized);
                            localStorage.setItem('lead_col_migrated_next_followup_v1', '1');
                            localStorage.setItem('lead_visible_columns', JSON.stringify(sanitized));
                        }
                        return sanitized.includes('name') ? sanitized : ['name', ...sanitized];
                    }
                }
            }
        } catch {}
        try { localStorage.setItem('lead_col_migrated_next_followup_v1', '1'); } catch {}
        return defaultCols;
    });
    const [showColumnModal, setShowColumnModal] = useState(false);
    const columnModalRef = useRef<HTMLDivElement>(null);

    // Sync company-configured Excel/Form columns into order & visibility without breaking saved columns
    useEffect(() => {
        const enabledIntakeIds = (intakeSettings.visible_in_table || []).map((k) => `intake:${k}`);
        const enabledSet = new Set(enabledIntakeIds);

        let manualHidden: string[] = [];
        try {
            const raw = localStorage.getItem('lead_manual_hidden_intake_cols');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) manualHidden = parsed;
            }
        } catch {}
        const manualHiddenSet = new Set(manualHidden);

        setColumnOrder((prev) => {
            const cleaned = prev.filter((id) => !id.startsWith('intake:') || enabledSet.has(id));
            const missing = enabledIntakeIds.filter((id) => !cleaned.includes(id));
            if (missing.length === 0 && cleaned.length === prev.length) return prev;
            const next = [...cleaned];
            const anchorIdx = next.indexOf('industry');
            const insertAt = anchorIdx >= 0 ? anchorIdx + 1 : Math.min(next.length, 7);
            next.splice(insertAt, 0, ...missing);
            localStorage.setItem('lead_column_order', JSON.stringify(next));
            return next;
        });

        setVisibleColumns((prev) => {
            const cleaned = prev.filter((id) => !id.startsWith('intake:') || enabledSet.has(id));
            const toAdd = enabledIntakeIds.filter(
                (id) => !cleaned.includes(id) && !manualHiddenSet.has(id),
            );
            if (toAdd.length === 0 && cleaned.length === prev.length) return prev;
            const next = [...cleaned, ...toAdd];
            localStorage.setItem('lead_visible_columns', JSON.stringify(next));
            return next;
        });
    }, [intakeSettings.visible_in_table]);

    const toggleColumnVisibility = (colId: string) => {
        if (colId === 'name') return; // name is always required
        setVisibleColumns(prev => {
            const removing = prev.includes(colId);
            const next = removing ? prev.filter(c => c !== colId) : [...prev, colId];
            localStorage.setItem('lead_visible_columns', JSON.stringify(next));
            if (colId.startsWith('intake:')) {
                try {
                    const raw = localStorage.getItem('lead_manual_hidden_intake_cols');
                    const parsed: string[] = raw ? JSON.parse(raw) : [];
                    const updatedHidden = removing
                        ? [...new Set([...parsed, colId])]
                        : parsed.filter((id) => id !== colId);
                    localStorage.setItem('lead_manual_hidden_intake_cols', JSON.stringify(updatedHidden));
                } catch {}
            }
            return next;
        });
    };

    // Close column modal on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (columnModalRef.current && !columnModalRef.current.contains(e.target as Node)) setShowColumnModal(false);
        };
        if (showColumnModal) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showColumnModal]);

    // Column width persistence
    const DEFAULT_COL_WIDTHS: Record<string, number> = {
        name: 200, email: 180, phone: 140, status: 140,
        priority: 120, source: 130, industry: 150, value: 110, assigned_to: 140,
        last_follow_up_at: 145, next_followup_date: 155, internal_won_date: 130, created_at: 120,
        interested_product_id: 140,
        'intake:punto_de_mejora': 185,
        'intake:urgencia': 170,
    };
    const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => {
        try {
            const saved = localStorage.getItem('lead_column_widths');
            return saved ? { ...DEFAULT_COL_WIDTHS, ...JSON.parse(saved) } : { ...DEFAULT_COL_WIDTHS };
        } catch { return { ...DEFAULT_COL_WIDTHS }; }
    });
    const resizingCol = useRef<string | null>(null);
    const resizeStartX = useRef<number>(0);
    const resizeStartWidth = useRef<number>(0);

    const handleColResizeStart = (e: React.MouseEvent, colId: string) => {
        e.preventDefault();
        e.stopPropagation();
        // Read the ACTUAL rendered width of the <th> — not the stored value,
        // which may differ from what the browser painted.
        const th = (e.currentTarget as HTMLElement).closest('th');
        const actualWidth = th ? th.getBoundingClientRect().width : (columnWidths[colId] ?? DEFAULT_COL_WIDTHS[colId] ?? 140);
        resizingCol.current = colId;
        resizeStartX.current = e.clientX;
        resizeStartWidth.current = actualWidth;
        document.body.classList.add('arias-table-resizing');

        const onMouseMove = (ev: MouseEvent) => {
            if (!resizingCol.current) return;
            const delta = ev.clientX - resizeStartX.current;
            const newWidth = Math.max(80, resizeStartWidth.current + delta);
            setColumnWidths(prev => ({ ...prev, [resizingCol.current!]: newWidth }));
        };
        const onMouseUp = () => {
            document.body.classList.remove('arias-table-resizing');
            if (resizingCol.current) {
                setColumnWidths(prev => {
                    const next = { ...prev };
                    localStorage.setItem('lead_column_widths', JSON.stringify(next));
                    return next;
                });
                resizingCol.current = null;
            }
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
        };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    };


    const handleOnDragEnd = (result: any) => {
        if (!result.destination) return;
        const items = Array.from(columnOrder);
        const [reorderedItem] = items.splice(result.source.index, 1);
        items.splice(result.destination.index, 0, reorderedItem);
        setColumnOrder(items);
        localStorage.setItem('lead_column_order', JSON.stringify(items));
    };

    const [isImporting, setIsImporting] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');

    // ── Pilar 2: Debounced Blind Global Search ("Existe en otra cartera") ──
    useEffect(() => {
        const clean = searchTerm.trim();
        if (canViewAllLeads || clean.length < 3 || !activeCompanyId) {
            setBlindSearchMatches([]);
            setIsBlindSearching(false);
            return;
        }
        const seq = ++blindSearchSeqRef.current;
        setIsBlindSearching(true);
        const timer = window.setTimeout(async () => {
            try {
                const matches = await leadDedupeService.searchBlindGlobal(activeCompanyId, clean);
                if (blindSearchSeqRef.current !== seq) return;
                setBlindSearchMatches(matches);
            } catch {
                if (blindSearchSeqRef.current !== seq) return;
                setBlindSearchMatches([]);
            } finally {
                if (blindSearchSeqRef.current === seq) {
                    setIsBlindSearching(false);
                }
            }
        }, 320);
        return () => window.clearTimeout(timer);
    }, [canViewAllLeads, searchTerm, activeCompanyId]);
    const [priorityFilter, setPriorityFilter] = useState<LeadPriority | 'all' | LeadPriority[]>('all');
    const [assignedFilter, setAssignedFilter] = useState<string | 'all' | string[]>('all');
    const [statusFilter, setStatusFilter] = useState<LeadStatus | 'all' | LeadStatus[]>('all');
    const [sourceFilter, setSourceFilter] = useState<string | 'all' | string[]>('all');
    const [lossReasonFilter, setLossReasonFilter] = useState<string | 'all' | string[]>('all');
    const [lostAtStageFilter, setLostAtStageFilter] = useState<string | 'all' | string[]>('all');
    const [productFilter, setProductFilter] = useState<string | 'all' | string[]>('all');
    const [products, setProducts] = useState<LeadProduct[]>([]);
    const [industryFilter, setIndustryFilter] = useState<string | 'all'>('all');
    const [painFilter, setPainFilter] = useState<string | 'all'>('all');
    const [urgencyFilter, setUrgencyFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');

    const painOptions = useMemo(() => {
        const set = new Set<string>();
        for (const l of leads) {
            const pain = getLeadIntakeFieldValue(l, 'punto_de_mejora');
            if (pain) set.add(pain);
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    }, [leads]);
    const [filteredLeadId, setFilteredLeadId] = useState<string | null>(null);
    const [isAssignedFilterOpen, setIsAssignedFilterOpen] = useState(false);
    const assignedFilterRef = useRef<HTMLDivElement>(null);
    const [filteredLeadIds, setFilteredLeadIds] = useState<string[] | null>(null);
    const [completedLeadIds, setCompletedLeadIds] = useState<string[] | null>(null);
    const [calendarDateLabel, setCalendarDateLabel] = useState<string | null>(null);
    const [marketingFilterLabel, setMarketingFilterLabel] = useState<string | null>(null);
    const cameFromRef = useRef<string | null>(null);
    const [startDateFilter, setStartDateFilter] = useState<string | null>(null);
    const [endDateFilter, setEndDateFilter] = useState<string | null>(null);
    const [minContactCountFilter, setMinContactCountFilter] = useState<number | null>(null);
    const [pipelineFilter, setPipelineFilter] = useState<PipelineFilter>(null);
    const [uncontactedOnly, setUncontactedOnly] = useState<boolean>(false);
    const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
    // ── Pipeline Segments — 'active' | 'pool' | 'all' ─────────────────────────
    // 'active' = hide Llamada fría + En Nutrición (default for agents)
    // 'pool'   = show ONLY Llamada fría + En Nutrición (campaign targets)
    // 'all'    = no segment filter (legacy behaviour)
    const [pipelineView, setPipelineView] = useState<'active' | 'pool' | 'all'>('active');
    const BACKGROUND_STATUSES = ['Llamada fría', 'En Nutrición'] as const;

    const [isUploading, setIsUploading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();
    const processedStateRef = useRef<string | null>(null);
    const processedOpenRequestRef = useRef<number | null>(null);
    const [lossReasons, setLossReasons] = useState<LossReason[]>([]);
    const [industries, setIndustries] = useState<Industry[]>([]);
    const [isLossModalOpen, setIsLossModalOpen] = useState(false);
    const [lossData, setLossData] = useState({
        lost_reason_id: '',
        lost_notes: '',
        action_type: 'call' as ActionType,
        duration_minutes: '' as number | '',
    });
    const [lossValidationError, setLossValidationError] = useState<CycleClosureValidationResult | null>(null);
    const [isErroneousModalOpen, setIsErroneousModalOpen] = useState(false);
    const [erroneousData, setErroneousData] = useState({
        reason: '',
        notes: '',
        action_type: 'call' as ActionType,
        duration_minutes: '' as number | '',
    });
    const [erroneousValidationError, setErroneousValidationError] = useState<CycleClosureValidationResult | null>(null);
    const [associatedClient, setAssociatedClient] = useState<{ id: string; nombre: string } | null>(null);
    const [confirmText, setConfirmText] = useState('');
    const [isRevertModalOpen, setIsRevertModalOpen] = useState(false);
    const [pendingRevertStatus, setPendingRevertStatus] = useState<LeadStatus | null>(null);

    const [isWonModalOpen, setIsWonModalOpen] = useState(false);
    const [wonData, setWonData] = useState({
        won_date: format(new Date(), 'yyyy-MM-dd'),
        closing_amount: 0,
        tipo_cobro: 'contado' as 'contado' | 'credito' | 'mensual',
        anticipo: 0,
        plazo_meses: 12,
        notas_pago: '',
        duration_minutes: '' as number | '',
        schedule_post_sale: false,
        post_sale_date: '',
        post_sale_time: '09:00',
        post_sale_note: '',
    });
    const [wonValidationError, setWonValidationError] = useState<CycleClosureValidationResult | null>(null);
    const [pendingWonStatus, setPendingWonStatus] = useState<LeadStatus | null>(null);
    const [isCallLoggerOpen, setIsCallLoggerOpen] = useState(false);
    // callStartedAt: set when user taps tel:// on mobile — carries the real call start time
    const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
    // Handle incoming state from Dashboard or Calendar
    useEffect(() => {
        if (location.state) {
            const state = location.state as any;
            // Build dedup key ignoring _t (timestamp added by "Listos para Comprar" to force re-apply)
            const { _t, ...stateWithout_t } = state;
            const stateKey = JSON.stringify(stateWithout_t) + (_t ? `-${_t}` : '');

            // Only apply filters once per state change to allow manual clearing
            if (processedStateRef.current !== stateKey) {
                if (state.priority) setPriorityFilter(state.priority);
                if (state.status) setStatusFilter(state.status);
                if (state.source) setSourceFilter(state.source);
                if (state.assignedFilter) setAssignedFilter(state.assignedFilter);
                if (state.lossReasonId) setLossReasonFilter(state.lossReasonId);
                if (state.lostAtStage) setLostAtStageFilter(state.lostAtStage);
                if (state.leadIds) {
                    setFilteredLeadIds(state.leadIds);
                    if (!state.status) setStatusFilter('all');
                    if (viewMode === 'kanban') setViewMode('list');
                }
                if (state.marketingFilterLabel) {
                    setMarketingFilterLabel(String(state.marketingFilterLabel));
                }
                if (state.completedLeadIds) setCompletedLeadIds(state.completedLeadIds);
                if (state.calendarDate) setCalendarDateLabel(state.calendarDate);
                if (state.fromCalendar) cameFromRef.current = 'calendar';
                if (state.fromPerformance) {
                    cameFromRef.current = {
                        destination: 'performance',
                        activeTab: state.activeTab,
                        filters: state.filters
                    } as any;
                }
                // Dashboard sends full ISO timestamps — normalize to yyyy-MM-dd for date picker compatibility
                if (state.startDate) {
                    const sd = String(state.startDate);
                    setStartDateFilter(sd.length > 10 ? sd.substring(0, 10) : sd);
                }
                if (state.endDate) {
                    const ed = String(state.endDate);
                    setEndDateFilter(ed.length > 10 ? ed.substring(0, 10) : ed);
                }

                const isUuidFormat = (val: any) =>
                    typeof val === 'string' &&
                    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());

                if (state.leadId && isUuidFormat(state.leadId)) {
                    setFilteredLeadId(state.leadId);
                    if (viewMode === 'kanban') setViewMode('list');
                }
                if (state.minContactCount) {
                    setMinContactCountFilter(state.minContactCount);
                }
                if (state.productFilter !== undefined) {
                    setProductFilter(state.productFilter);
                }
                if (state.uncontactedOnly !== undefined) {
                    setUncontactedOnly(state.uncontactedOnly);
                }
                if (state.pipelineFilter) {
                    setPipelineFilter(state.pipelineFilter);
                }
                if (state.pipelineView) {
                    setPipelineView(state.pipelineView);
                }
                if (state.openCreateModal) {
                    const openReq = typeof state.openCreateModal === 'number' ? state.openCreateModal : 1;
                    if (processedOpenRequestRef.current !== openReq) {
                        setIsModalOpen(true);
                        processedOpenRequestRef.current = openReq;
                    }
                }
                // Filter leads by activity type (from Rendimiento → channel cards)
                if (state.actionTypeFilter) {
                    supabase
                        .from('call_activities')
                        .select('lead_id')
                        .eq('action_type', state.actionTypeFilter)
                        .then(({ data: rows }) => {
                            if (rows && rows.length > 0) {
                                const ids = [...new Set(rows.map((r: any) => r.lead_id as string))];
                                setFilteredLeadIds(ids);
                                if (viewMode === 'kanban') setViewMode('list');
                            } else {
                                setFilteredLeadIds([]);
                            }
                        });
                }
                processedStateRef.current = stateKey;
            }

            // If leads are already loaded OR when they load, handle selection/opening for the specific lead
            if ((state.leadId || state.clientName || state.contactPerson) && leads.length > 0) {
                const normalizePhonetic = (raw: string | null | undefined): string => {
                    if (!raw) return '';
                    return String(raw)
                        .toLowerCase()
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '')
                        .replace(/\(servicios\)/gi, '')
                        .replace(/\b(s\.?a\.?\s*de\s*c\.?v\.?|s\.?a\.?s\.?\s*de\s*c\.?v\.?|s\.?a\.?|ltda\.?)\b/gi, '')
                        .replace(/ck/g, 'k')
                        .replace(/qu/g, 'k')
                        .replace(/q/g, 'k')
                        .replace(/[^a-z0-9]/g, '')
                        .trim();
                };

                let targetLead = state.leadId ? leads.find(l => l.id === state.leadId) : undefined;

                if (!targetLead && (state.clientName || state.contactPerson)) {
                    const normClient = normalizePhonetic(state.clientName);
                    const normContact = normalizePhonetic(state.contactPerson);

                    targetLead = leads.find(l => {
                        const lComp = normalizePhonetic(l.company_name);
                        const lName = normalizePhonetic(l.name);
                        if (normClient && normClient.length >= 3) {
                            if (lComp === normClient || lName === normClient) return true;
                            if (lComp.length >= 4 && (lComp.includes(normClient) || normClient.includes(lComp))) return true;
                            if (lName.length >= 4 && (lName.includes(normClient) || normClient.includes(lName))) return true;
                        }
                        if (normContact && normContact.length >= 4) {
                            if (lName === normContact || lComp === normContact) return true;
                            if (lName.length >= 4 && (lName.includes(normContact) || normContact.includes(lName))) return true;
                        }
                        return false;
                    });
                }

                if (targetLead) {
                    setFilteredLeadId(targetLead.id);
                    if (viewMode === 'kanban') setViewMode('list');
                    setSelectedLead(targetLead);
                    setIsDetailOpen(true);
                    loadFollowUps(targetLead.id);

                    // Clear state to prevent reopening on reload
                    window.history.replaceState({}, document.title);
                } else if (state.clientName || state.contactPerson) {
                    // Fallback if no matching lead exists yet: filter specifically by search term instead of showing all leads
                    setFilteredLeadId(null);
                    setPipelineView('all');
                    setSearchTerm(String(state.clientName || state.contactPerson).replace(/\s*\(Servicios\)\s*/i, '').trim());
                    if (viewMode === 'kanban') setViewMode('list');
                    window.history.replaceState({}, document.title);
                }
            }
        }
    }, [location.state, leads.length]);
    // -- Click-to-Call mobile: detect return from dialer and auto-open logger --
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState !== 'visible') return;
            const pending = callTracker.getPending();
            if (!pending) return;

            const callLead = leads.find(l => l.id === pending.leadId);
            if (!callLead) {
                callTracker.clear();
                return;
            }

            const startedAt = pending.startedAt;
            callTracker.clear(); // clear before opening

            // Open the lead detail + logger with the real call start time
            openLeadDetail(callLead);
            setCallStartedAt(startedAt);
            // Small delay to let the panel animate in
            setTimeout(() => setIsCallLoggerOpen(true), 300);
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [leads]);

    // Listen for global "Open Create Lead" events (from MobileNav)
    useEffect(() => {
        const handleOpenCreateLead = () => setIsModalOpen(true);
        window.addEventListener('open-create-lead', handleOpenCreateLead);
        return () => window.removeEventListener('open-create-lead', handleOpenCreateLead);
    }, []);

    // Force grid view on mobile initially, but allow changes
    useEffect(() => {
        if (window.innerWidth < 768) {
            setViewMode('grid');
        }
    }, []);

    // Update local state when lead is selected
    useEffect(() => {
        if (selectedLead) {
            // ?? ROBUST FIX: Always load follow-ups when a lead is selected
            loadFollowUps(selectedLead.id);
        }
    }, [selectedLead?.id]); // Use .id to prevent re-running on every re-render

    // Consultar si hay un cliente de onboarding asociado al lead
    useEffect(() => {
        const checkAssociatedClient = async () => {
            if ((isLossModalOpen || isRevertModalOpen) && selectedLead?.id) {
                try {
                    const { data, error } = await supabase
                        .from('clients')
                        .select('id, nombre')
                        .eq('lead_id', selectedLead.id)
                        .maybeSingle();
                    if (error) throw error;
                    setAssociatedClient(data || null);
                } catch (err) {
                    console.error('Error checking associated client:', err);
                    setAssociatedClient(null);
                }
            } else {
                setAssociatedClient(null);
            }
            setConfirmText('');
        };
        checkAssociatedClient();
    }, [isLossModalOpen, isRevertModalOpen, selectedLead?.id]);

    const toggleLeadSelection = (id: string) => {
        setSelectedLeadIds(prev =>
            prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
        );
    };

    const toggleSelectAll = () => {
        if (selectedLeadIds.length === filteredLeads.length) {
            setSelectedLeadIds([]);
        } else {
            setSelectedLeadIds(filteredLeads.map(l => l.id));
        }
    };

    const handleBulkDelete = async () => {
        if (!window.confirm(`¿Estás seguro de que deseas eliminar ${selectedLeadIds.length} prospectos?`)) return;

        try {
            await leadsService.deleteLeadsBulk(selectedLeadIds);
            toast.success(`${selectedLeadIds.length} prospectos eliminados correctamente`);
            setSelectedLeadIds([]);
            loadLeads();
        } catch (error: any) {
            console.error('[Leads] handleBulkDelete error:', error);
            toast.error("Error al eliminar los prospectos: " + (error?.message || "Error desconocido"));
        }
    };

    const filteredLeads = useMemo(() => {
        const base = leads.filter(lead => {

            // 🔒 Role-based visibility: collaborators only see their assigned leads
            if (!canViewAllLeads && lead.assigned_to !== profile?.id) return false;

            // Filter by specific lead ID if set (Direct skip)
            if (filteredLeadId) return lead.id === filteredLeadId;

            // Filter by list of lead IDs (KPI logic)
            if (filteredLeadIds && !filteredLeadIds.includes(lead.id)) return false;

            // Filter by search term
            if (searchTerm.trim()) {
                const term = searchTerm.toLowerCase().trim();
                const prodName = products.find(p => p.id === lead.interested_product_id)?.name || '';
                const intakeValues = Object.values(extractLeadIntakeProfile(lead).values);
                const matchesSearch =
                    lead.name?.toLowerCase().includes(term) ||
                    lead.email?.toLowerCase().includes(term) ||
                    lead.company_name?.toLowerCase().includes(term) ||
                    lead.phone?.toLowerCase().includes(term) ||
                    lead.next_action_notes?.toLowerCase().includes(term) ||
                    prodName.toLowerCase().includes(term) ||
                    intakeValues.some(v => v.toLowerCase().includes(term));

                if (!matchesSearch) return false;
            }


            // Filter by priority
            if (priorityFilter !== 'all') {
                if (Array.isArray(priorityFilter)) {
                    if (!priorityFilter.includes(lead.priority as LeadPriority)) return false;
                } else {
                    if (lead.priority !== priorityFilter) return false;
                }
            }

            // Filter by assigned user
            if (assignedFilter !== 'all') {
                if (Array.isArray(assignedFilter)) {
                    if (assignedFilter.includes('unassigned')) {
                        if (lead.assigned_to && !assignedFilter.includes(lead.assigned_to)) return false;
                    } else {
                        if (!lead.assigned_to || !assignedFilter.includes(lead.assigned_to)) return false;
                    }
                } else if (assignedFilter === 'unassigned') {
                    if (lead.assigned_to) return false;
                } else {
                    if (lead.assigned_to !== assignedFilter) return false;
                }
            }

            // Filter by status
            if (statusFilter === 'all') {
                // EXCEPTION: If we are coming from a specific dashboard link (filteredLeadIds), don't auto-hide
                if (filteredLeadIds || filteredLeadId) {
                    // Stay visible — coming from a direct link, show the specific lead regardless of segment
                } else {
                    // Always auto-hide Erroneous and Lost from the general list
                    if (lead.status === 'Erróneo' || lead.status === 'Perdido') return false;

                    // ── Pipeline Segment logic ────────────────────────────────
                    if (pipelineView === 'active') {
                        // Active pipeline: hide background statuses (Llamada fría + En Nutrición)
                        if ((BACKGROUND_STATUSES as readonly string[]).includes(lead.status)) return false;
                    } else if (pipelineView === 'pool') {
                        // Campaign pool: show ONLY background statuses
                        if (!(BACKGROUND_STATUSES as readonly string[]).includes(lead.status)) return false;
                    } else {
                        // 'all': keep old behaviour — hide En Nutrición but NOT Llamada fría
                        if (lead.status === 'En Nutrición') return false;
                    }
                    // ─────────────────────────────────────────────────────────
                }
            } else {
                if (Array.isArray(statusFilter)) {
                    if (!statusFilter.includes(lead.status)) return false;
                } else {
                    if (lead.status !== statusFilter) return false;
                }
            }

            // Filter by source
            if (sourceFilter !== 'all') {
                if (Array.isArray(sourceFilter)) {
                    if (!lead.source || !sourceFilter.includes(lead.source)) return false;
                } else {
                    if (lead.source !== sourceFilter) return false;
                }
            }

            // Filter by loss reason
            if (lossReasonFilter !== 'all') {
                if (Array.isArray(lossReasonFilter)) {
                    if (!lead.lost_reason_id || !lossReasonFilter.includes(lead.lost_reason_id)) return false;
                } else {
                    if (lead.lost_reason_id !== lossReasonFilter) return false;
                }
            }

            // Filter by loss stage
            if (lostAtStageFilter !== 'all') {
                if (Array.isArray(lostAtStageFilter)) {
                    if (!lead.lost_at_stage || !lostAtStageFilter.includes(lead.lost_at_stage)) return false;
                } else {
                    if (lead.lost_at_stage !== lostAtStageFilter) return false;
                }
            }

            // Filter by date range (if provided from dashboard)
            if (startDateFilter || endDateFilter) {
                // For Cerrado/Cliente: use internal_won_date (matches the SQL that powers the funnel)
                // For all other statuses: use created_at
                const isWonFilter = Array.isArray(statusFilter)
                    ? (statusFilter.includes('Cerrado') || statusFilter.includes('Cliente'))
                    : (statusFilter === 'Cerrado' || statusFilter === 'Cliente');

                // Parse date at noon to avoid UTC-midnight shifting to previous day in local timezone
                const rawWonDate = (isWonFilter && (lead.status === 'Cerrado' || lead.status === 'Cliente') && lead.internal_won_date)
                    ? lead.internal_won_date.substring(0, 10) + 'T12:00:00'
                    : null;
                const dateToCompare = rawWonDate ? new Date(rawWonDate) : new Date(lead.created_at);

                // Direct comparison — use T12:00:00 for yyyy-MM-dd to avoid UTC midnight timezone shifts
                const startBound = startDateFilter ? new Date(startDateFilter + 'T00:00:00') : null;
                const endBound = endDateFilter ? new Date(endDateFilter + 'T23:59:59') : null;
                if (startBound && dateToCompare < startBound) return false;
                if (endBound && dateToCompare > endBound) return false;
            }

            // Filter by minimum contact count (from escalation widget)
            if (minContactCountFilter && (lead.contact_count || 0) < minContactCountFilter) return false;

            // Filter by product of interest
            if (productFilter !== 'all') {
                if (Array.isArray(productFilter)) {
                    const hasProduct = lead.interested_product_id && productFilter.includes(lead.interested_product_id);
                    const matchesNone = productFilter.includes('none') && !lead.interested_product_id;
                    if (!hasProduct && !matchesNone) return false;
                } else {
                    if (productFilter === 'none') {
                        if (lead.interested_product_id) return false;
                    } else if (lead.interested_product_id !== productFilter) {
                        return false;
                    }
                }
            }

            // Filter by rubro / industria (stored as the industry name)
            if (industryFilter !== 'all') {
                if ((lead.industry || '') !== industryFilter) return false;
            }

            // Filter by Punto de Mejora (Dolor del formulario)
            if (painFilter !== 'all') {
                if (getLeadIntakeFieldValue(lead, 'punto_de_mejora') !== painFilter) return false;
            }

            // Filter by Urgencia del formulario
            if (urgencyFilter !== 'all') {
                if (extractLeadIntakeProfile(lead).urgencyLevel !== urgencyFilter) return false;
            }

            // Filter by uncontacted only (0 contacts and no follow up recorded)
            if (uncontactedOnly) {
                if (lead.status !== 'Prospecto') return false;
                const hasBeenContacted = ((lead.contact_count || 0) > 0) || !!lead.last_follow_up_at;
                if (hasBeenContacted) return false;
            }

            // Filter by WhatsApp Reactivation inactivity (must have valid phone & active prospect stage)
            if (inactivityFilter !== 'all') {
                if (['Cerrado', 'Cliente', 'Perdido', 'Erróneo'].includes(lead.status)) return false;
                const phoneDigits = String(lead.phone || '').replace(/\D/g, '');
                if (phoneDigits.length < 8) return false;

                if (inactivityFilter === 'never') {
                    const hasFollowUp = Boolean(lead.last_follow_up_at);
                    if (hasFollowUp) return false;
                } else {
                    const daysMap: Record<string, number> = { '15d': 15, '30d': 30, '60d': 60, '90d': 90 };
                    const minDays = daysMap[inactivityFilter] || 15;
                    const refIso = lead.last_follow_up_at || lead.created_at;
                    const daysElapsed = refIso
                        ? Math.floor((Date.now() - new Date(refIso).getTime()) / (1000 * 60 * 60 * 24))
                        : 999;
                    if (daysElapsed < minDays) return false;
                }
            }

            if (waCampaignFilter === 'not_sent') {
                if (waCampaignByLeadId[lead.id]) return false;
                const phoneDigits = String(lead.phone || '').replace(/\D/g, '');
                if (phoneDigits.length < 8) return false;
            } else if (waCampaignFilter === 'sent') {
                if (!waCampaignByLeadId[lead.id]) return false;
            }

            return true;
        });

        // Apply pipeline intelligence filter on top of standard filters
        return applyPipelineFilter(base, pipelineFilter, profile?.company_id);
    }, [leads, canViewAllLeads, profile?.id, priorityFilter, assignedFilter, statusFilter, sourceFilter, lossReasonFilter, lostAtStageFilter, productFilter, industryFilter, painFilter, urgencyFilter, filteredLeadId, filteredLeadIds, searchTerm, startDateFilter, endDateFilter, minContactCountFilter, uncontactedOnly, inactivityFilter, waCampaignFilter, waCampaignByLeadId, pipelineFilter, pipelineView]);

    const waCampaignCounts = useMemo(() => {
        let notSent = 0;
        let sent = 0;
        for (const l of leads) {
            if (!canViewAllLeads && l.assigned_to !== profile?.id) continue;
            if (l.status === 'Erróneo' || l.status === 'Perdido') continue;
            if (waCampaignByLeadId[l.id]) {
                sent++;
            } else {
                const phoneDigits = String(l.phone || '').replace(/\D/g, '');
                if (phoneDigits.length >= 8) notSent++;
            }
        }
        return { notSent, sent };
    }, [leads, canViewAllLeads, profile?.id, waCampaignByLeadId]);

    // Leads that have passed ALL filters EXCEPT the pipeline chip filter.
    // Used so chip counters respect the active date/status/priority filters.
    const prePipelineLeads = useMemo(() => {
        return filteredLeads.length > 0 || pipelineFilter === null
            ? filteredLeads  // if no pipeline filter active, this IS filteredLeads
            : leads.filter(lead => {
                if (!lead) return false;
                if (!canViewAllLeads && lead.assigned_to !== profile?.id) return false;
                if (filteredLeadId) return lead.id === filteredLeadId;
                if (filteredLeadIds && !filteredLeadIds.includes(lead.id)) return false;
                if (startDateFilter || endDateFilter) {
                    const isWonFilter = Array.isArray(statusFilter)
                        ? (statusFilter.includes('Cerrado') || statusFilter.includes('Cliente'))
                        : (statusFilter === 'Cerrado' || statusFilter === 'Cliente');
                    // Parse date at noon to avoid UTC-midnight shifting to previous day in local timezone
                    const rawWonDate2 = (isWonFilter && (lead.status === 'Cerrado' || lead.status === 'Cliente') && lead.internal_won_date)
                        ? lead.internal_won_date.substring(0, 10) + 'T12:00:00'
                        : null;
                    const dateToCompare = rawWonDate2 ? new Date(rawWonDate2) : new Date(lead.created_at);
                    const startBound = startDateFilter ? new Date(startDateFilter + 'T00:00:00') : null;
                    const endBound = endDateFilter ? new Date(endDateFilter + 'T23:59:59') : null;
                    if (startBound && dateToCompare < startBound) return false;
                    if (endBound && dateToCompare > endBound) return false;
                }
                return true;
            });
    }, [filteredLeads, pipelineFilter, leads, canViewAllLeads, profile?.id, filteredLeadId, filteredLeadIds, startDateFilter, endDateFilter, statusFilter]);

    const sortedLeads = useMemo(() => {
        if (!sortConfig) return filteredLeads;
        return [...filteredLeads].sort((a, b) => {
            const { key, direction } = sortConfig;
            if (key === 'next_followup_date' || key === 'last_follow_up_at') {
                return compareLeadFollowUpDates(a, b, key, direction);
            }
            const valA = key.startsWith('intake:')
                ? getLeadIntakeFieldValue(a, key.slice(7))
                : ((a as any)[key] ?? '');
            const valB = key.startsWith('intake:')
                ? getLeadIntakeFieldValue(b, key.slice(7))
                : ((b as any)[key] ?? '');
            if (valA < valB) return direction === 'asc' ? -1 : 1;
            if (valA > valB) return direction === 'asc' ? 1 : -1;
            return 0;
        });
    }, [filteredLeads, sortConfig]);

    // ─── Client-side Pagination ─────────────────────────────────────────────
    // Renders only 50 rows to the DOM instead of all 500+
    // Data stays in memory (React Query cache) — only DOM rendering is limited
    const ROWS_PER_PAGE = 50;
    const [currentPage, setCurrentPage] = useState(1);
    const totalPages = Math.max(1, Math.ceil(sortedLeads.length / ROWS_PER_PAGE));
    const paginatedLeads = useMemo(() => {
        const start = (currentPage - 1) * ROWS_PER_PAGE;
        return sortedLeads.slice(start, start + ROWS_PER_PAGE);
    }, [sortedLeads, currentPage]);

    // Reset page when filters change
    useEffect(() => {
        setCurrentPage(1);
    }, [filteredLeads.length]);

    const filteredPipelineTotal = useMemo(() => {
        return filteredLeads.reduce((sum, lead) => sum + (lead.value || 0), 0);
    }, [filteredLeads]);

    // Viewport-aware flag: avoids mounting hidden 50-row mobile cards on desktop (and vice-versa)
    const [isDesktop, setIsDesktop] = useState<boolean>(() =>
        typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
    );
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const mq = window.matchMedia('(min-width: 768px)');
        const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
        setIsDesktop(mq.matches);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    // Single O(N) memoized pass for Pipeline Activo / Pool de Campañas badges (replaces 2 inline 2,300+ scans per render)
    const pipelineViewCounts = useMemo(() => {
        let active = 0;
        let pool = 0;
        const bgSet = new Set<string>(BACKGROUND_STATUSES as readonly string[]);
        const assignedSet = Array.isArray(assignedFilter) ? new Set(assignedFilter) : null;

        for (const l of leads) {
            if (!canViewAllLeads && l.assigned_to !== profile?.id) continue;
            if (assignedFilter !== 'all') {
                if (assignedSet) {
                    if (!assignedSet.has(l.assigned_to ?? '')) continue;
                } else if (assignedFilter === 'unassigned') {
                    if (l.assigned_to) continue;
                } else if (l.assigned_to !== assignedFilter) {
                    continue;
                }
            }
            if (bgSet.has(l.status)) {
                pool++;
            } else if (l.status !== 'Erróneo' && l.status !== 'Perdido') {
                active++;
            }
        }
        return { active, pool };
    }, [leads, canViewAllLeads, profile?.id, assignedFilter]);

    // Stable visible column order reference so React.memo(LeadTable) skips redundant re-renders
    const visibleColumnOrder = useMemo(() => {
        const visibleSet = new Set(visibleColumns);
        return columnOrder.filter((c) => visibleSet.has(c));
    }, [columnOrder, visibleColumns]);

    // Supabase Realtime — actualiza la lista cuando otro usuario crea/edita/elimina un lead
    useEffect(() => {
        const channel = supabase.channel('leads-live')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' },
                () => queryClient.invalidateQueries({ queryKey: ['leads'] })
            ).subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [queryClient]);

    useEffect(() => {
        loadTeamMembers();
        loadLossReasons();
        loadIndustries();
        loadProducts();
    }, [activeCompanyId]);

    // ── "Listos para Comprar" URL param handler ────────────────────────────
    // Triggered by the sidebar button (/leads?ready=1)
    // Queries lead_ai_memory for leads the AI flagged as cierre_inminente
    // — the same source used by the sidebar badge, so badge=1 means list=1 lead.
    useEffect(() => {
        if (searchParams.get('ready') !== '1') return;

        const applyReadyFilter = async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                const simId = localStorage.getItem('simulated_company_id');
                let companyId = simId;
                if (!companyId && user) {
                    const { data: profile } = await supabase
                        .from('profiles')
                        .select('company_id')
                        .eq('id', user.id)
                        .single();
                    companyId = profile?.company_id || null;
                }
                if (!companyId) return;
                const { data: aiLeads } = await supabase
                    .from('lead_ai_memory')
                    .select('lead_id')
                    .eq('company_id', companyId)
                    .eq('next_action', 'cierre_inminente');

                const hotIds = (aiLeads || []).map((r: any) => r.lead_id).filter(Boolean);

                if (hotIds.length > 0) {
                    // Show exactly the AI-flagged leads
                    setFilteredLeadIds(hotIds);
                    setStatusFilter('all');
                    if (viewMode === 'kanban') setViewMode('list');
                } else {
                    // No AI leads yet — fall back to high-intent status filter
                    const BUYING_KEYWORDS = ['negoci', 'cotiz', 'propuesta', 'demo', 'oferta'];
                    const distinctStatuses = [...new Set(leads.map(l => l.status).filter(Boolean))];
                    const hotStatuses = distinctStatuses.filter(s =>
                        BUYING_KEYWORDS.some(kw => s?.toLowerCase().includes(kw))
                    ) as LeadStatus[];
                    setStatusFilter(hotStatuses.length > 0 ? hotStatuses : (['Cotizado'] as unknown as LeadStatus[]));
                }
            } catch {
                // silently ignore
            } finally {
                setSearchParams(prev => {
                    const next = new URLSearchParams(prev);
                    next.delete('ready');
                    return next;
                }, { replace: true });
            }
        };

        applyReadyFilter();
    }, [searchParams]);

    // ── Deep-link /leads?lead=<uuid> (e.g. from WhatsApp hot-lead alerts) ──────
    const handledDeepLinkRef = useRef<string | null>(null);
    useEffect(() => {
        const deepLinkId = searchParams.get('lead');
        if (!deepLinkId) return;
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(deepLinkId.trim());
        if (!isUuid || loading) return;
        if (handledDeepLinkRef.current === deepLinkId) return;

        let cancelled = false;
        const openFromDeepLink = async () => {
            try {
                let target = leads.find((l) => l.id === deepLinkId) || null;
                if (!target) {
                    target = await leadsService.getLeadById(deepLinkId);
                }
                if (cancelled) return;
                handledDeepLinkRef.current = deepLinkId;
                if (target) {
                    setPipelineView('all');
                    setFilteredLeadId(target.id);
                    setViewMode((prev) => (prev === 'kanban' ? 'list' : prev));
                    openLeadDetail(target);
                } else {
                    toast.error('No se encontró el prospecto solicitado');
                }
            } catch {
                if (!cancelled) toast.error('No se pudo abrir el prospecto del enlace');
            } finally {
                if (!cancelled) {
                    setSearchParams((prev) => {
                        const next = new URLSearchParams(prev);
                        next.delete('lead');
                        return next;
                    }, { replace: true });
                }
            }
        };

        openFromDeepLink();
        return () => {
            cancelled = true;
        };
    }, [searchParams, loading, leads.length]);

    const loadLossReasons = async () => {
        try {
            const reasons = await lossReasonsService.getLossReasons();
            setLossReasons(reasons);
        } catch (error) {
            logger.error('Failed to load loss reasons', error, { action: 'loadLossReasons' });
        }
    };

    const loadIndustries = async () => {
        try {
            const data = await industriesService.getIndustries();
            setIndustries(data);
        } catch (error) {
            logger.error('Failed to load industries', error, { action: 'loadIndustries' });
        }
    };

    const loadProducts = async () => {
        try {
            const data = await leadProductsService.getProducts();
            setProducts(data);
        } catch (error) {
            logger.error('Failed to load products', error, { action: 'loadProducts' });
        }
    };

    const handleDeleteLead = async (id: string, name: string) => {
        if (!confirm(`¿Estás seguro de eliminar el lead "${name}"? Esta acción no se puede deshacer.`)) return;
        try {
            await leadsService.deleteLead(id);
            toast.success(`Lead "${name}" eliminado correctamente`);
            if (selectedLead?.id === id) setIsDetailOpen(false);
            loadLeads();
        } catch (error: any) {
            logger.error('Delete failed', error, { action: 'handleDeleteLead', leadId: id });
            toast.error(`Error al eliminar: ${error.message}`);
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !selectedLead || !profile?.company_id) return;

        if (file.type !== 'application/pdf') {
            toast.error('Solo se permiten archivos PDF');
            return;
        }

        setIsUploading(true);
        try {
            const path = await storageService.uploadLeadDocument(profile.company_id, selectedLead.id, file);
            await leadsService.updateLead(selectedLead.id, { document_path: path });
            setSelectedLead({ ...selectedLead, document_path: path });
            queryClient.invalidateQueries({ queryKey: ['leads'] });
            toast.success('PDF cargado correctamente');
        } catch (error: any) {
            logger.error('Upload failed', error, { action: 'handleFileUpload', leadId: selectedLead.id });
            toast.error('Error al subir el archivo: ' + error.message);
        } finally {
            setIsUploading(false);
        }
    };

    const handleFileDownload = async () => {
        if (!selectedLead?.document_path) return;
        try {
            if (selectedLead.document_path.startsWith('cotizacion:')) {
                const cotId = selectedLead.document_path.replace('cotizacion:', '');
                navigate(`/cotizaciones/${cotId}`);
                setIsDetailOpen(false);
                return;
            }
            const url = await storageService.getDownloadUrl(selectedLead.document_path);
            const a = document.createElement('a');
            a.href = url;
            a.download = selectedLead.document_path.split('/').pop() || 'documento.pdf';
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } catch (error: any) {
            toast.error('Error al descargar: ' + error.message);
        }
    };


    const handleFileDelete = async () => {
        if (!selectedLead?.document_path) return;
        if (!confirm('¿Estás seguro de eliminar este documento?')) return;

        try {
            if (!selectedLead.document_path.startsWith('cotizacion:')) {
                await storageService.deleteFile(selectedLead.document_path);
            }
            await leadsService.updateLead(selectedLead.id, { document_path: null });
            setSelectedLead({ ...selectedLead, document_path: null });
            queryClient.invalidateQueries({ queryKey: ['leads'] });
            toast.success('Documento eliminado');
        } catch (error: any) {
            toast.error('Error al eliminar: ' + error.message);
        }
    };

    const loadLeads = () => {
        // Uses exact: false to match ['leads', anyCompanyId] — required after queryKey was scoped per company
        queryClient.invalidateQueries({ queryKey: ['leads'], exact: false });
    };

    const handleDownloadTemplate = () => {
        csvHelper.generateExcelTemplate();
    };

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (priorityFilterRef.current && !priorityFilterRef.current.contains(event.target as Node)) {
                setIsPriorityFilterOpen(false);
            }
            if (assignedFilterRef.current && !assignedFilterRef.current.contains(event.target as Node)) {
                setIsAssignedFilterOpen(false);
            }
            if (lossReasonFilterRef.current && !lossReasonFilterRef.current.contains(event.target as Node)) {
                setIsLossReasonFilterOpen(false);
            }
            if (lostAtStageFilterRef.current && !lostAtStageFilterRef.current.contains(event.target as Node)) {
                setIsLostAtStageFilterOpen(false);
            }
            if (statusFilterRef.current && !statusFilterRef.current.contains(event.target as Node)) {
                setIsStatusFilterOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            setIsImporting(true);
            const data = await csvHelper.parse(file, teamMembers);

            if (data.length === 0) {
                toast.error('El archivo está vacío.');
                return;
            }


            if (confirm(`¿Estás seguro de que quieres importar ${data.length} leads?`)) {
                const results = await leadsService.importLeads(data);

                // Clear all filters so imported leads are visible
                setSearchTerm('');
                setPriorityFilter('all');
                setFilteredLeadId(null);

                // Add successfully imported leads to cache and then do a full sync
                if (results.inserted.length > 0) {
                    queryClient.invalidateQueries({ queryKey: ['leads'] });
                }

                // Show detailed results
                if (results.inserted.length > 0 && results.skipped.length === 0 && results.errors.length === 0) {
                    // Perfect import - all leads inserted
                    const leadText = results.inserted.length === 1 ? 'lead importado' : 'leads importados';
                    toast.success(`✅ ${results.inserted.length.toLocaleString()} ${leadText} correctamente`);
                } else if (results.inserted.length > 0 && (results.skipped.length > 0 || results.errors.length > 0)) {
                    // Partial import - some succeeded, some skipped/failed
                    const messages = [
                        `✅ ${results.inserted.length.toLocaleString()} importado(s)`,
                        results.skipped.length > 0 ? `⚠️ ${results.skipped.length.toLocaleString()} omitido(s) (ya existían)` : '',
                        results.errors.length > 0 ? `❌ ${results.errors.length.toLocaleString()} error(es)` : ''
                    ].filter(Boolean).join('\n');

                    toast.success(messages, { duration: 6000 });
                } else if (results.inserted.length === 0 && results.skipped.length > 0) {
                    // All duplicates - nothing new imported
                    const duplicateText = results.skipped.length === 1 
                        ? 'Este lead ya existe en tu base de datos' 
                        : `Los ${results.skipped.length.toLocaleString()} leads ya existen en tu base de datos`;

                    toast(duplicateText, { duration: 6000, icon: 'ℹ️' });
                } else {
                    // All failed
                    toast.error('❌ No se pudo importar ningún lead. Revisa el formato del archivo.');
                }

                // Background sync to ensure consistency
                setTimeout(async () => {
                    try {
                        queryClient.invalidateQueries({ queryKey: ['leads'] });
                    } catch (err) {
                        console.error('Background sync failed:', err);
                    }
                }, 2000);
            }
        } catch (error: any) {
            logger.error('Lead import failed', error, { action: 'handleImportCSV' });
            toast.error(`Fallo en la importación: ${error.message || 'Verifica el formato del archivo'}`);
        } finally {
            setIsImporting(false);
            // Reset input
            e.target.value = '';
        }
    };


    const loadTeamMembers = async () => {
        try {
            const data = await leadsService.getTeamMembers();
            setTeamMembers(data || []);
        } catch (error) {
            logger.error('Failed to load team', error, { action: 'loadTeamMembers' });
        }
    };

    const loadFollowUps = async (leadId: string) => {
        try {
            const [followUpsData, messagesData, activitiesData] = await Promise.all([
                leadsService.getFollowUps(leadId),
                leadsService.getLeadMessages(leadId),
                callActivityService.getLeadCalls(leadId),
            ]);
                                            } catch (error) {
            logger.error('Failed to load history', error, { action: 'loadFollowUps', leadId });
        }
    };

    const handleSubmit = async (
        e: React.FormEvent,
        options?: { confirmedDistinct?: boolean }
    ) => {
        e.preventDefault();
        if (isSubmitting) return; // Guard against double submit
        setIsSubmitting(true);
        try {
            // Defense-in-depth Pilar 1 check before insert (prevents race condition on rapid submit)
            if (hasEnoughSignalForDuplicateCheck(formData)) {
                try {
                    const dedupeRes = await leadDedupeService.checkDuplicatesGlobal({
                        companyId: activeCompanyId || null,
                        phone: formData.phone || null,
                        email: formData.email || null,
                        name: formData.name || null,
                        companyName: formData.company_name || null,
                    });
                    const decision = evaluateDuplicateGuard(
                        dedupeRes.matches,
                        dedupeRes.policy,
                        !!options?.confirmedDistinct
                    );
                    if (decision.action === 'block_exact') {
                        toast.error('Duplicado exacto detectado: este prospecto ya existe en la empresa.');
                        return;
                    }
                    if (decision.action === 'warn_confirm') {
                        toast.error('Confirma en el aviso anti-duplicados que es una persona distinta.');
                        return;
                    }
                } catch {
                    // Non-blocking fallback if RPC is unavailable in offline/dev mode
                }
            }

            const effectiveFollowUpAssignee =
                formData.next_followup_assignee || formData.assigned_to || profile?.id || null;
            // Clean data - convert empty strings to null for UUID fields
            const cleanData = {
                ...formData,
                next_followup_assignee: formData.next_followup_date ? effectiveFollowUpAssignee : null,
                next_followup_date: formData.next_followup_date || null,
            };
            const newLead = await leadsService.createLead(cleanData);

            // If a follow-up date was set, create a real follow_up record so it appears in the Calendar
            if (cleanData.next_followup_date && newLead?.id) {
                const companyTimezone = rawTimezone || DEFAULT_TIMEZONE;
                const followUpDateTime = localToUtcISO(
                    `${cleanData.next_followup_date}T${followUpTime}`,
                    companyTimezone
                );
                await leadsService.createFollowUp({
                    lead_id: newLead.id,
                    date: followUpDateTime,
                    notes: formData.next_action_notes?.trim() || 'Seguimiento programado',
                    action_type: 'call',
                }, effectiveFollowUpAssignee || newLead.assigned_to || undefined);
            }

            setIsModalOpen(false);
            resetForm();
            loadLeads();
            toast.success('Nuevo lead creado');
        } catch (error: any) {
            logger.error('Failed to create lead', error, { action: 'handleSubmit' });
            toast.error(`Error: ${error.message}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleUpdateLead = async (updates: Partial<Lead>, options?: { closureNote?: string }) => {
        if (!selectedLead) return;

        // Protect internal_won_date: warn if changing AWAY from Cerrado/Cliente when already closed
        const currentStatus = selectedLead.status;
        const newStatus = updates.status as LeadStatus;
        const isLeavingClosedStatus = 'status' in updates
            && (currentStatus === 'Cerrado' || currentStatus === 'Cliente')
            && newStatus !== 'Cerrado' && newStatus !== 'Cliente'
            && selectedLead.internal_won_date;

        if (isLeavingClosedStatus) {
            const closedDate = format(new Date(selectedLead.internal_won_date!), 'dd/MM/yyyy');
            const confirmed = window.confirm(
                `⚠️ ADVERTENCIA: Este lead tiene una fecha de cierre registrada el ${closedDate}.\n\n` +
                `Cambiar el estado a "${STATUS_CONFIG[newStatus]?.label || newStatus}" lo removerá del funnel y de las estadísticas del período en que se cerró.\n\n` +
                `¿Estás seguro de que deseas continuar?`
            );
            if (!confirmed) return;
            // Proceed with the update but preserve internal_won_date (don't erase it)
        }

        // Intercept status change to non-won status if there is a client onboarding
        if ('status' in updates && newStatus !== 'Cerrado' && newStatus !== 'Cliente') {
            const { data: clientData } = await supabase
                .from('clients')
                .select('id, nombre')
                .eq('lead_id', selectedLead.id)
                .maybeSingle();

            if (clientData) {
                setAssociatedClient(clientData);
                setConfirmText('');
                if (newStatus === 'Perdido') {
                    setLossData({
                        lost_reason_id: '',
                        lost_notes: options?.closureNote || '',
                        action_type: 'call',
                        duration_minutes: '',
                    });
                    setLossValidationError(null);
                    setIsLossModalOpen(true);
                } else {
                    setPendingRevertStatus(newStatus);
                    setIsRevertModalOpen(true);
                }
                return;
            }
        }

        // Intercept status change to 'Perdido' (no client case)
        if ('status' in updates && updates.status === 'Perdido') {
            setAssociatedClient(null);
            setLossData({
                lost_reason_id: '',
                lost_notes: options?.closureNote || '',
                action_type: 'call',
                duration_minutes: '',
            });
            setLossValidationError(null);
            setIsLossModalOpen(true);
            return;
        }

        // Intercept status change to 'Erróneo' — quick discard modal with validation & agenda cleanup
        if ('status' in updates && updates.status === 'Erróneo') {
            setAssociatedClient(null);
            setErroneousData({
                reason: '',
                notes: options?.closureNote || '',
                action_type: 'call',
                duration_minutes: '',
            });
            setErroneousValidationError(null);
            setIsErroneousModalOpen(true);
            return;
        }

        // Intercept status change to 'Cerrado' or 'Cliente' — always show financial + closure note modal
        if ('status' in updates && (updates.status === 'Cerrado' || updates.status === 'Cliente')) {
            setPendingWonStatus(updates.status);
            // Pre-fill with existing date if already closed, else today
            const existingDate = selectedLead.internal_won_date
                ? format(new Date(selectedLead.internal_won_date.substring(0, 10) + 'T12:00:00'), 'yyyy-MM-dd')
                : format(new Date(), 'yyyy-MM-dd');
            const initialAmount = Number(selectedLead.closing_amount) || Number(selectedLead.value) || 0;
            setWonData({
                won_date: existingDate,
                closing_amount: initialAmount,
                tipo_cobro: 'contado',
                anticipo: initialAmount,
                plazo_meses: 12,
                notas_pago: options?.closureNote || '',
                duration_minutes: '',
                schedule_post_sale: false,
                post_sale_date: '',
                post_sale_time: '09:00',
                post_sale_note: '',
            });
            setWonValidationError(null);
            setIsWonModalOpen(true);
            return;
        }
        try {
            // Clean data - convert empty strings to null for optional fields
            const cleanUpdates = { ...updates };
            if ('next_followup_assignee' in cleanUpdates && !cleanUpdates.next_followup_assignee) {
                cleanUpdates.next_followup_assignee = null;
            }
            if ('next_followup_date' in cleanUpdates && !cleanUpdates.next_followup_date) {
                cleanUpdates.next_followup_date = null;
            }
            if ('assigned_to' in cleanUpdates && !cleanUpdates.assigned_to) {
                cleanUpdates.assigned_to = null;
            }

            const updatedLead = await leadsService.updateLead(selectedLead.id, cleanUpdates);
            setSelectedLead({ ...selectedLead, ...updatedLead });
            loadLeads();

            // Show specific feedback based on what changed
            if ('status' in cleanUpdates) {
                toast.success(`Estado cambiado a: ${STATUS_CONFIG[cleanUpdates.status as LeadStatus]?.label || cleanUpdates.status}`);
                // Auto-log → feeds "Cambios Estado" KPI
                callActivityService.logStatusChange({
                    companyId: activeCompanyId,
                    leadId: selectedLead.id,
                    statusBefore: selectedLead.status,
                    statusAfter: cleanUpdates.status as string,
                }).catch(() => {/* non-blocking */});
            } else if ('priority' in cleanUpdates) {
                toast.success(`Prioridad cambiada a: ${PRIORITY_CONFIG[cleanUpdates.priority as LeadPriority]?.label || cleanUpdates.priority}`);
            } else if ('assigned_to' in cleanUpdates) {
                toast.success('Responsable actualizado');
            } else {
                toast.success('Cambio guardado');
            }
        } catch (error: any) {
            logger.error('Update failed', error, { action: 'handleUpdateLead', leadId: selectedLead.id });
            toast.error(`Error al guardar: ${error.message}`);
        }
    };

    const handleConfirmLoss = async () => {
        if (!selectedLead) return;

        const check = validateCycleClosure({
            targetStatus: 'Perdido',
            lostReasonId: lossData.lost_reason_id,
            notes: lossData.lost_notes,
        });
        if (!check.valid) {
            setLossValidationError(check);
            toast.error(check.title);
            return;
        }
        setLossValidationError(null);

        if (associatedClient && confirmText.trim().toLowerCase() !== 'perdido') {
            toast.error('Escribe "Perdido" para confirmar');
            return;
        }

        try {
            if (associatedClient) {
                // Enviar alertas
                if (profile?.company_id) {
                    await notificationsService.notifyAdminsOfClientReversion(
                        profile.company_id,
                        selectedLead.id,
                        associatedClient.nombre,
                        profile.email || 'agente',
                        'reverted',
                        'Perdido'
                    );
                }

                // Loguear en auditoría
                try {
                    await auditLogService.logEvent(
                        'CLIENT_AUTO_DELETED_BY_LEAD_LOSS',
                        'client',
                        associatedClient.id,
                        associatedClient.nombre,
                        `Cliente "${associatedClient.nombre}" eliminado automáticamente al marcar lead "${selectedLead.name}" como perdido.`
                    );
                } catch (logErr) {
                    console.error('Failed to log audit event:', logErr);
                }

                await clientsService.delete(associatedClient.id);
            }

            // Capture the stage where the lead was lost
            const lost_at_stage = selectedLead.status;
            const reasonText = lossReasons.find(r => r.id === lossData.lost_reason_id)?.reason || 'Motivo no especificado';
            const cleanNotes = lossData.lost_notes.trim();

            // Log closing effort & optional duration to call_activities BEFORE updating status
            // so advisor effort counts in KPIs and same-day scheduled follow-ups complete fairly on time.
            if (activeCompanyId) {
                await callActivityService.logCall({
                    companyId: activeCompanyId,
                    leadId: selectedLead.id,
                    outcome: 'connected',
                    actionType: lossData.action_type || 'call',
                    notes: `[Perdido · ${reasonText}] ${cleanNotes}`,
                    statusBefore: lost_at_stage,
                    statusAfter: 'Perdido',
                    durationSeconds: lossData.duration_minutes ? Number(lossData.duration_minutes) * 60 : undefined,
                }).catch(() => {/* non-blocking */});
            }

            await leadsService.updateLead(selectedLead.id, {
                status: 'Perdido',
                lost_reason_id: lossData.lost_reason_id,
                lost_at_stage,
                lost_notes: cleanNotes,
                lost_date: new Date().toISOString(),
                next_followup_date: null
            });

            // Create history entry for traceability
            const traceabilityNote = `LEAD PERDIDO. Motivo: ${reasonText}. Notas: ${cleanNotes}`;
            await leadsService.createFollowUp({
                lead_id: selectedLead.id,
                notes: traceabilityNote,
                action_type: 'other',
                date: format(new Date(), 'yyyy-MM-dd'),
                completed: true
            });

            setSelectedLead({
                ...selectedLead,
                status: 'Perdido',
                lost_at_stage,
                lost_reason_id: lossData.lost_reason_id,
                lost_notes: cleanNotes,
                next_followup_date: null,
            });
            queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
            loadLeads();
            loadFollowUps(selectedLead.id); // Refresh history view

            setIsLossModalOpen(false);
            setLossData({ lost_reason_id: '', lost_notes: '', action_type: 'call', duration_minutes: '' });
            setLossValidationError(null);
            setConfirmText('');

            toast.success('Lead marcado como perdido (seguimientos pendientes cerrados)');
        } catch (error: any) {
            logger.error('Failed to mark as lost', error, { action: 'handleConfirmLoss', leadId: selectedLead.id });
            toast.error(`Error: ${error.message}`);
        }
    };

    const handleConfirmErroneous = async () => {
        if (!selectedLead) return;

        const check = validateCycleClosure({
            targetStatus: 'Erróneo',
            discardReason: erroneousData.reason,
            notes: erroneousData.notes,
        });
        if (!check.valid) {
            setErroneousValidationError(check);
            toast.error(check.title);
            return;
        }
        setErroneousValidationError(null);

        try {
            const prevStage = selectedLead.status;
            const cleanNotes = erroneousData.notes.trim();
            const fullDiscardNote = cleanNotes
                ? `${erroneousData.reason} — ${cleanNotes}`
                : erroneousData.reason;

            if (activeCompanyId) {
                await callActivityService.logCall({
                    companyId: activeCompanyId,
                    leadId: selectedLead.id,
                    outcome: 'wrong_number',
                    actionType: erroneousData.action_type || 'call',
                    notes: `[Erróneo · ${fullDiscardNote}]`,
                    statusBefore: prevStage,
                    statusAfter: 'Erróneo',
                    durationSeconds: erroneousData.duration_minutes ? Number(erroneousData.duration_minutes) * 60 : undefined,
                }).catch(() => {/* non-blocking */});
            }

            await leadsService.updateLead(selectedLead.id, {
                status: 'Erróneo',
                lost_at_stage: prevStage,
                lost_notes: fullDiscardNote,
                next_followup_date: null,
            });

            await leadsService.createFollowUp({
                lead_id: selectedLead.id,
                notes: `LEAD ERRÓNEO / DESCARTADO. Causa: ${fullDiscardNote}`,
                action_type: 'other',
                date: format(new Date(), 'yyyy-MM-dd'),
                completed: true,
            });

            setSelectedLead({
                ...selectedLead,
                status: 'Erróneo',
                lost_at_stage: prevStage,
                lost_notes: fullDiscardNote,
                next_followup_date: null,
            });
            queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
            loadLeads();
            loadFollowUps(selectedLead.id);

            setIsErroneousModalOpen(false);
            setErroneousData({ reason: '', notes: '', action_type: 'call', duration_minutes: '' });
            setErroneousValidationError(null);
            toast.success('Contacto marcado como Erróneo (excluido de agenda y campañas)');
        } catch (error: any) {
            logger.error('Failed to mark as erroneous', error, { action: 'handleConfirmErroneous', leadId: selectedLead.id });
            toast.error(`Error: ${error.message}`);
        }
    };

    const handleConfirmRevert = async () => {
        if (!selectedLead || !pendingRevertStatus) return;

        const targetStatusLabel = STATUS_CONFIG[pendingRevertStatus]?.label || pendingRevertStatus;

        if (associatedClient && confirmText.trim().toLowerCase() !== targetStatusLabel.toLowerCase()) {
            toast.error(`Escribe "${targetStatusLabel}" para confirmar`);
            return;
        }

        try {
            if (associatedClient) {
                // Enviar alertas
                if (profile?.company_id) {
                    await notificationsService.notifyAdminsOfClientReversion(
                        profile.company_id,
                        selectedLead.id,
                        associatedClient.nombre,
                        profile.email || 'agente',
                        'reverted',
                        targetStatusLabel
                    );
                }

                // Loguear en auditoría
                try {
                    await auditLogService.logEvent(
                        'CLIENT_AUTO_DELETED_BY_LEAD_REVERSION',
                        'client',
                        associatedClient.id,
                        associatedClient.nombre,
                        `Cliente "${associatedClient.nombre}" eliminado automáticamente al revertir estado del lead "${selectedLead.name}" a "${targetStatusLabel}".`
                    );
                } catch (logErr) {
                    console.error('Failed to log audit event:', logErr);
                }

                await clientsService.delete(associatedClient.id);
            }

            const updatedLead = await leadsService.updateLead(selectedLead.id, {
                status: pendingRevertStatus
            });
            setSelectedLead({ ...selectedLead, ...updatedLead });
            loadLeads();

            // Auto-log status change → feeds "Cambios Estado" KPI
            callActivityService.logStatusChange({
                companyId: activeCompanyId,
                leadId: selectedLead.id,
                statusBefore: selectedLead.status,
                statusAfter: pendingRevertStatus,
            }).catch(() => {/* non-blocking */});

            setIsRevertModalOpen(false);
            setPendingRevertStatus(null);
            setConfirmText('');
            toast.success(`Estado revertido a: ${targetStatusLabel}`);
        } catch (error: any) {
            logger.error('Revert status failed', error, { action: 'handleConfirmRevert', leadId: selectedLead.id });
            toast.error(`Error al revertir: ${error.message}`);
        }
    };

    const handleConfirmWon = async () => {
        if (!selectedLead || !pendingWonStatus) return;

        const check = validateCycleClosure({
            targetStatus: pendingWonStatus,
            wonDate: wonData.won_date,
            notes: wonData.notas_pago,
        });
        if (!check.valid) {
            setWonValidationError(check);
            toast.error(check.title);
            return;
        }
        if (wonData.schedule_post_sale && !wonData.post_sale_date) {
            setWonValidationError({
                valid: false,
                missingFields: ['won_date'],
                title: 'Selecciona fecha para el seguimiento post-venta',
                guidance: 'Activaste el recordatorio post-venta / onboarding — elige una fecha o desactiva el switch si no lo necesitas.',
            });
            toast.error('Selecciona fecha para el seguimiento post-venta');
            return;
        }
        setWonValidationError(null);

        try {
            const finalClosingAmount = Math.max(0, Number(wonData.closing_amount) || 0);
            const finalAnticipo = wonData.tipo_cobro === 'contado'
                ? finalClosingAmount
                : Math.min(Math.max(0, Number(wonData.anticipo) || 0), finalClosingAmount);
            const finalPlazo = wonData.tipo_cobro === 'credito'
                ? Math.max(1, Number(wonData.plazo_meses) || 12)
                : (wonData.tipo_cobro === 'mensual' ? 12 : 1);
            const cleanWonNote = wonData.notas_pago.trim();
            const wonIso = new Date(`${wonData.won_date}T12:00:00`).toISOString();

            // 0. Registrar gestión de cierre en call_activities (suma tiempo/esfuerzo y completa seguimiento de hoy a tiempo)
            if (activeCompanyId) {
                await callActivityService.logCall({
                    companyId: activeCompanyId,
                    leadId: selectedLead.id,
                    outcome: 'connected',
                    actionType: 'call',
                    notes: `[Cierre Ganado · ${pendingWonStatus}] ${cleanWonNote}`,
                    statusBefore: selectedLead.status,
                    statusAfter: pendingWonStatus,
                    durationSeconds: wonData.duration_minutes ? Number(wonData.duration_minutes) * 60 : undefined,
                }).catch(() => {/* non-blocking */});
            }

            // 1. Actualizar el Lead con monto real, fecha oficial y limpiar agenda comercial pendiente
            await leadsService.updateLead(selectedLead.id, {
                status: pendingWonStatus,
                closing_amount: finalClosingAmount,
                internal_won_date: wonIso,
                next_followup_date: null,
            });

            // 2. Automatización Contable & Financiera (Single Source of Truth para Dashboard y Finanzas)
            const companyId = selectedLead.company_id || activeCompanyId;
            if (companyId) {
                try {
                    // Verificar si ya existe una cotización asociada a este lead
                    const { data: existingCots } = await supabase
                        .from('cotizaciones')
                        .select('id, estado')
                        .eq('lead_id', selectedLead.id)
                        .order('created_at', { ascending: false });

                    let activeCotId: string | null = null;
                    const paymentDesc = wonData.notas_pago || (
                        wonData.tipo_cobro === 'contado'
                            ? 'Pago de Contado (100% Upfront)'
                            : wonData.tipo_cobro === 'mensual'
                            ? `Suscripción Mensual de $${finalClosingAmount.toLocaleString()}/mes`
                            : `Anticipo $${finalAnticipo.toLocaleString()} + ${finalPlazo} cuotas de ~$${Math.round((finalClosingAmount - finalAnticipo) / finalPlazo).toLocaleString()}/mes`
                    );

                    if (existingCots && existingCots.length > 0) {
                        activeCotId = existingCots[0].id;
                        await supabase
                            .from('cotizaciones')
                            .update({
                                estado: 'aceptada',
                                total_anual: finalClosingAmount,
                                tipo_pago: wonData.tipo_cobro,
                                monto_anticipo: finalAnticipo,
                                cuotas: finalPlazo,
                                plazo_meses: finalPlazo,
                                descripcion_pago: paymentDesc
                            })
                            .eq('id', activeCotId);
                    } else {
                        // Crear automáticamente la cotización ganada
                        const { data: newCot } = await supabase
                            .from('cotizaciones')
                            .insert({
                                company_id: companyId,
                                lead_id: selectedLead.id,
                                nombre_cliente: selectedLead.name,
                                empresa_cliente: selectedLead.company_name || null,
                                email_cliente: selectedLead.email || null,
                                telefono_cliente: selectedLead.phone || null,
                                plan_nombre: 'Acuerdo Comercial',
                                volumen_dtes: 0,
                                costo_plan_anual: finalClosingAmount,
                                costo_plan_mensual: wonData.tipo_cobro === 'credito' && finalPlazo > 0
                                    ? Math.round((finalClosingAmount - finalAnticipo) / finalPlazo)
                                    : (wonData.tipo_cobro === 'mensual' ? finalClosingAmount : 0),
                                costo_implementacion: 0,
                                incluir_implementacion: false,
                                modulos_adicionales: [],
                                servicio_whatsapp: false,
                                costo_whatsapp: 0,
                                servicio_personalizacion: false,
                                costo_personalizacion: 0,
                                subtotal_anual: finalClosingAmount,
                                subtotal_mensual: 0,
                                descuento_porcentaje: 0,
                                descuento_monto: 0,
                                iva_porcentaje: 0,
                                iva_monto: 0,
                                total_anual: finalClosingAmount,
                                total_mensual: 0,
                                estado: 'aceptada',
                                tipo_pago: wonData.tipo_cobro,
                                plazo_meses: finalPlazo,
                                cuotas: finalPlazo,
                                monto_anticipo: finalAnticipo,
                                descripcion_pago: paymentDesc,
                                created_by: profile?.id
                            })
                            .select('id')
                            .single();

                        if (newCot) activeCotId = newCot.id;
                    }

                    // 3. Registrar el pago inicial recibido hoy en la tabla 'pagos'
                    if (activeCotId && finalAnticipo > 0) {
                        const { data: existingPagos } = await supabase
                            .from('pagos')
                            .select('id')
                            .eq('cotizacion_id', activeCotId)
                            .limit(1);

                        if (!existingPagos || existingPagos.length === 0) {
                            await supabase
                                .from('pagos')
                                .insert({
                                    company_id: companyId,
                                    cotizacion_id: activeCotId,
                                    lead_id: selectedLead.id,
                                    monto: finalAnticipo,
                                    fecha_pago: wonData.won_date,
                                    tipo: wonData.tipo_cobro === 'contado' ? 'otro' : 'anticipo',
                                    metodo_pago: 'transferencia',
                                    notas: wonData.tipo_cobro === 'contado' ? 'Pago de contado al cierre' : 'Prima / Anticipo pactado al cierre',
                                    registrado_por: profile?.id
                                });
                        }
                    }

                    // 4. Si es financiado en cuotas con saldo pendiente, generar tabla de amortización
                    if (wonData.tipo_cobro === 'credito' && (finalClosingAmount - finalAnticipo) > 0) {
                        const { data: existingPlanes } = await supabase
                            .from('planes_pago')
                            .select('id')
                            .eq('lead_id', selectedLead.id)
                            .limit(1);

                        if (!existingPlanes || existingPlanes.length === 0) {
                            await planPagoService.generarPlanAmortizacion({
                                lead_id: selectedLead.id,
                                cotizacion_id: activeCotId,
                                monto_total: finalClosingAmount,
                                monto_anticipo: finalAnticipo,
                                saldo_a_financiar: finalClosingAmount - finalAnticipo,
                                plazo_meses: finalPlazo,
                                tasa_interes_anual: 0,
                                sistema_amortizacion: 'flat',
                                fecha_inicio: wonData.won_date,
                            });
                        }
                    }
                } catch (finErr) {
                    console.warn('[handleConfirmWon] Error sincronizando finanzas secundarias:', finErr);
                }
            }

            // Create history entry for traceability
            const statusLabel = STATUS_CONFIG[pendingWonStatus]?.label || pendingWonStatus;
            const termsSummary = wonData.tipo_cobro === 'contado'
                ? `Contado ($${finalClosingAmount.toLocaleString()})`
                : wonData.tipo_cobro === 'mensual'
                ? `Suscripción ($${finalClosingAmount.toLocaleString()}/mes)`
                : `Anticipo $${finalAnticipo.toLocaleString()} + ${finalPlazo} cuotas de ~$${Math.round((finalClosingAmount - finalAnticipo) / finalPlazo).toLocaleString()}/mes`;
            const traceabilityNote = `¡TRATO GANADO! Marcado como ${statusLabel} el ${wonData.won_date}. Venta: $${finalClosingAmount.toLocaleString()} [${termsSummary}]. Nota: ${cleanWonNote}`;

            await leadsService.createFollowUp({
                lead_id: selectedLead.id,
                notes: traceabilityNote,
                action_type: 'other',
                date: format(new Date(), 'yyyy-MM-dd'),
                completed: true
            });

            // Optional post-sale / onboarding follow-up ONLY if explicitly requested by the advisor
            let postSaleIso: string | null = null;
            if (wonData.schedule_post_sale && wonData.post_sale_date) {
                postSaleIso = localToUtcISO(
                    `${wonData.post_sale_date}T${wonData.post_sale_time || '09:00'}`,
                    rawTimezone || DEFAULT_TIMEZONE
                );
                await leadsService.createFollowUp({
                    lead_id: selectedLead.id,
                    company_id: companyId || undefined,
                    date: postSaleIso,
                    notes: wonData.post_sale_note.trim() || 'Seguimiento post-venta / onboarding',
                    action_type: 'meeting',
                }, selectedLead.assigned_to || undefined);
            }

            setSelectedLead({
                ...selectedLead,
                status: pendingWonStatus,
                closing_amount: finalClosingAmount,
                internal_won_date: wonIso,
                next_followup_date: postSaleIso,
            });
            queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
            setIsWonModalOpen(false);
            setPendingWonStatus(null);
            setWonValidationError(null);
            loadLeads();
            loadFollowUps(selectedLead.id); // Refresh history view
            toast.success(
                postSaleIso
                    ? '¡Trato cerrado! Agenda comercial limpiada y cita post-venta agendada.'
                    : '¡Felicitaciones! Trato cerrado, registrado en Finanzas y sin seguimientos comerciales pendientes.'
            );
        } catch (error: any) {
            logger.error('Failed to mark as won', error, { action: 'handleConfirmWon', leadId: selectedLead.id });
            toast.error(`Error: ${error.message}`);
        }
    };

    // handleAddFollowUp removed - simplified UI

    const openLeadDetail = (lead: Lead) => {
        setSelectedLead(lead);
        setIsDetailOpen(true);
        setIsCallLoggerOpen(false);
        loadFollowUps(lead.id);
    };

    const resetForm = () => {
        setFormData({
            name: '', company_name: '', email: '', phone: '',
            status: 'Prospecto', priority: 'medium', value: 0, closing_amount: 0, source: '',
            next_followup_date: '', next_followup_assignee: '', next_action_notes: '',
            assigned_to: ''
        });
        setFollowUpTime('09:00'); // Reset hour to default
    };


    return (
        <>
            
            <div className="w-full max-w-[1500px] mx-auto pb-6 space-y-3 overflow-x-hidden">
                <LeadToolbar 
                filteredLeads={filteredLeads}
                leads={leads}
                filteredPipelineTotal={filteredPipelineTotal}
                teamMembers={teamMembers}
                lossReasons={lossReasons}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                viewMode={viewMode}
                setViewMode={setViewMode}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                priorityFilter={priorityFilter}
                setPriorityFilter={setPriorityFilter}
                assignedFilter={assignedFilter}
                setAssignedFilter={setAssignedFilter}
                sourceFilter={sourceFilter}
                setSourceFilter={setSourceFilter}
                lossReasonFilter={lossReasonFilter}
                setLossReasonFilter={setLossReasonFilter}
                lostAtStageFilter={lostAtStageFilter}
                setLostAtStageFilter={setLostAtStageFilter}
                startDateFilter={startDateFilter}
                setStartDateFilter={setStartDateFilter}
                endDateFilter={endDateFilter}
                setEndDateFilter={setEndDateFilter}
                filteredLeadId={filteredLeadId}
                setFilteredLeadId={setFilteredLeadId}
                filteredLeadIds={filteredLeadIds}
                setFilteredLeadIds={setFilteredLeadIds}
                completedLeadIds={completedLeadIds}
                setCompletedLeadIds={setCompletedLeadIds}
                calendarDateLabel={calendarDateLabel}
                setCalendarDateLabel={setCalendarDateLabel}
                handleDownloadTemplate={handleDownloadTemplate}
                handleImportCSV={handleImportCSV}
                isImporting={isImporting}
                setIsModalOpen={setIsModalOpen}
                navigate={navigate}
                cameFromRef={cameFromRef}
                setMinContactCountFilter={setMinContactCountFilter}
                csvHelper={csvHelper}
                productFilter={productFilter}
                setProductFilter={setProductFilter}
                products={products}
                industryFilter={industryFilter}
                setIndustryFilter={setIndustryFilter}
                industries={industries}
                painFilter={painFilter}
                setPainFilter={setPainFilter}
                painOptions={painOptions}
                urgencyFilter={urgencyFilter}
                setUrgencyFilter={setUrgencyFilter}
                onOpenIntakeSettings={() => setIsIntakeSettingsOpen(true)}
                onOpenDuplicates={() => setIsDuplicatesModalOpen(true)}
                duplicateGroupsCount={duplicateGroupsCount}
                isAdmin={isAdmin}
                workspaceProps={{ workspaces, canRollup, selectedWorkspace, setSelectedWorkspace }}
            />
            {/* ── PILAR 2: Blind Global Search Banner ("Existe en otra cartera") ── */}
            {!canViewAllLeads && searchTerm.trim().length >= 3 && (isBlindSearching || blindSearchMatches.length > 0) && (
                <div
                    data-testid="blind-global-search-banner"
                    className="bg-gradient-to-r from-amber-50 via-white to-indigo-50/70 border-2 border-amber-200/90 rounded-2xl p-4 shadow-sm animate-in fade-in duration-200"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                                <Shield className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                                <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                                    Radar Global — Coincidencias en Otra Cartera
                                </h3>
                                <p className="text-[11px] font-medium text-slate-600">
                                    {isBlindSearching && blindSearchMatches.length === 0
                                        ? 'Buscando coincidencias globales en la empresa sin exponer datos privados...'
                                        : `Encontramos ${blindSearchMatches.length} ${blindSearchMatches.length === 1 ? 'prospecto ya registrado' : 'prospectos ya registrados'} bajo otro asesor. Solicita transferencia en lugar de crear un duplicado.`}
                                </p>
                            </div>
                        </div>
                        {isBlindSearching && <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0" />}
                    </div>

                    {blindSearchMatches.length > 0 && (
                        <div className="space-y-2">
                            {blindSearchMatches.map((match) => {
                                const isSent = !!blindTransferSentIds[match.lead_id];
                                const isSending = blindTransferSendingId === match.lead_id;
                                const lastActivity = match.last_follow_up_at || match.created_at;
                                const formattedDate = (() => {
                                    try {
                                        return lastActivity ? format(new Date(lastActivity), 'dd MMM yyyy', { locale: es }) : 'Sin actividad';
                                    } catch {
                                        return '—';
                                    }
                                })();

                                return (
                                    <div
                                        key={match.lead_id}
                                        className="bg-white rounded-xl border border-amber-200/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs"
                                    >
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-sm font-black text-slate-900 truncate">{match.name}</span>
                                                {match.company_name && (
                                                    <span className="text-xs font-semibold text-slate-500 truncate">· {match.company_name}</span>
                                                )}
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                    {match.status}
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-semibold text-slate-600">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100/80 text-amber-900">
                                                    <User className="w-3 h-3" />
                                                    Asignado a: {match.assigned_to_name}
                                                </span>
                                                <span className="text-slate-400">·</span>
                                                <span className="text-slate-500">Última actividad: {formattedDate}</span>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            disabled={isSent || isSending}
                                            onClick={async () => {
                                                if (blindTransferSendingId || blindTransferSentIds[match.lead_id]) return;
                                                setBlindTransferSendingId(match.lead_id);
                                                try {
                                                    await leadDedupeService.requestLeadTransfer(
                                                        match.lead_id,
                                                        `Buscó "${searchTerm.trim()}" desde Lead Discovery.`
                                                    );
                                                    setBlindTransferSentIds((prev) => ({ ...prev, [match.lead_id]: true }));
                                                    toast.success(`Solicitud enviada a ${match.assigned_to_name} y administradores`);
                                                } catch (err: any) {
                                                    toast.error(err?.message || 'No se pudo enviar la solicitud');
                                                } finally {
                                                    setBlindTransferSendingId(null);
                                                }
                                            }}
                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                                                isSent
                                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                                    : 'bg-slate-900 hover:bg-slate-800 text-white shadow-xs'
                                            }`}
                                        >
                                            {isSending ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : isSent ? (
                                                <Check className="w-3.5 h-3.5" />
                                            ) : (
                                                <Send className="w-3.5 h-3.5" />
                                            )}
                                            {isSent ? 'Solicitud enviada' : 'Solicitar transferencia'}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
            {/* ── Marketing / Meta Ads Redirect Filter Banner ───────────────────────── */}
            {marketingFilterLabel && filteredLeadIds && !uncontactedOnly && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 bg-blue-50/90 border border-blue-200/80 rounded-2xl px-4 py-2.5 shadow-sm animate-in fade-in">
                    <div className="flex items-center gap-2 min-w-0">
                        <Target className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                        <div className="min-w-0">
                            <span className="text-xs font-black text-slate-900">
                                {marketingFilterLabel}
                            </span>
                            <span className="text-[11px] font-semibold text-[#1D4ED8] ml-2">
                                · {filteredLeadIds.length} lead{filteredLeadIds.length === 1 ? '' : 's'}
                            </span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => navigate('/marketing/planning?tab=analytics')}
                            className="inline-flex items-center gap-1.5 bg-white hover:bg-blue-100/70 text-[#1D4ED8] text-[11px] font-bold px-3 py-1 rounded-xl transition-all border border-blue-200 shadow-xs cursor-pointer"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            Volver a Estadísticas &amp; Ads
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setFilteredLeadIds(null);
                                setMarketingFilterLabel(null);
                            }}
                            className="inline-flex items-center gap-1 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold px-2.5 py-1 rounded-xl transition-all border border-slate-200 shadow-xs cursor-pointer"
                        >
                            <X className="w-3 h-3" />
                            Quitar filtro
                        </button>
                    </div>
                </div>
            )}
            {/* ── Uncontacted Filter Banner ──────────────────────────── */}
            {uncontactedOnly && (
                <div className="flex items-center justify-between bg-rose-50 border border-rose-200/80 rounded-2xl px-4 py-2.5 shadow-sm animate-in fade-in">
                    <div className="flex items-center gap-2">
                        <PhoneOff className="w-4 h-4 text-rose-600 shrink-0" />
                        <div>
                            <span className="text-xs font-black text-rose-800">Filtrando: Leads Sin Contactar</span>
                            {productFilter !== 'all' && (
                                <span className="ml-2 text-[11px] font-bold text-rose-700 bg-rose-100/90 border border-rose-200 px-2 py-0.5 rounded-lg inline-flex items-center gap-1">
                                    📦 {Array.isArray(productFilter)
                                        ? productFilter.map(id => id === 'none' ? 'Sin producto' : products.find(p => p.id === id)?.name || id).join(', ')
                                        : (productFilter === 'none' ? 'Sin producto' : products.find(p => p.id === productFilter)?.name || productFilter)}
                                </span>
                            )}
                            <span className="text-[11px] text-rose-600 font-medium ml-2 hidden sm:inline">Mostrando prospectos activos que aún no han recibido llamadas ni seguimientos</span>
                        </div>
                    </div>
                    <button
                        onClick={() => { setUncontactedOnly(false); setPipelineFilter(null); setProductFilter('all'); setFilteredLeadIds(null); }}
                        className="flex items-center gap-1 bg-white hover:bg-rose-100 text-rose-700 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-xl transition-all border border-rose-200 shadow-xs cursor-pointer"
                    >
                        <X className="w-3 h-3" />
                        Quitar filtro
                    </button>
                </div>
            )}
            {/* ── Pipeline Segment Toggle & WhatsApp Reactivation Filter Bar ── */}
            {!filteredLeadId && !filteredLeadIds && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-gray-100 rounded-2xl px-3.5 py-2 shadow-sm">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {statusFilter === 'all' && (
                            <>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1 hidden sm:block shrink-0">Vista:</span>
                                <button
                                    onClick={() => { setPipelineView('active'); }}
                                    className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                                        pipelineView === 'active'
                                            ? 'bg-indigo-600 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    <span>Pipeline Activo</span>
                                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                                        pipelineView === 'active' ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-600'
                                    }`}>
                                        {pipelineViewCounts.active}
                                    </span>
                                </button>
                                <button
                                    onClick={() => { setPipelineView('pool'); }}
                                    className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                                        pipelineView === 'pool'
                                            ? 'bg-amber-600 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    <span>Pool de Campañas</span>
                                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                                        pipelineView === 'pool' ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-700'
                                    }`}>
                                        {pipelineViewCounts.pool}
                                    </span>
                                </button>
                                <button
                                    onClick={() => { setPipelineView('all'); }}
                                    className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                                        pipelineView === 'all'
                                            ? 'bg-slate-800 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-50'
                                    }`}
                                >
                                    <span>Todos</span>
                                </button>
                                <div className="w-px h-5 bg-slate-200 mx-1 hidden sm:block" />
                            </>
                        )}

                        {/* Inactivity Filter for WhatsApp Reactivation */}
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-0.5 shrink-0 flex items-center gap-1">
                            <MessageSquare className="w-3 h-3 text-indigo-600" />
                            Sin respuesta:
                        </span>
                        {(
                            [
                                { id: 'all', label: 'Todos' },
                                { id: 'never', label: 'Sin seguimiento' },
                                { id: '15d', label: '+15 días' },
                                { id: '30d', label: '+30 días' },
                                { id: '60d', label: '+60 días' },
                                { id: '90d', label: '+90 días' },
                            ] as const
                        ).map((opt) => (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                    setInactivityFilter(opt.id);
                                    setSelectedLeadIds([]);
                                }}
                                className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                                    inactivityFilter === opt.id
                                        ? 'bg-[#EEF0FF] text-indigo-700 border border-indigo-200 font-bold'
                                        : 'text-slate-500 hover:bg-slate-50'
                                }`}
                            >
                                {opt.label}
                            </button>
                        ))}

                        <div className="w-px h-5 bg-slate-200 mx-1 hidden sm:block shrink-0" />

                        <button
                            type="button"
                            onClick={() => {
                                setWaCampaignFilter((prev) => (prev === 'not_sent' ? 'all' : 'not_sent'));
                                setSelectedLeadIds([]);
                            }}
                            className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] transition inline-flex items-center gap-1 ${
                                waCampaignFilter === 'not_sent'
                                    ? 'bg-indigo-600 text-white font-bold shadow-2xs'
                                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 font-semibold'
                            }`}
                            title="Muestra únicamente prospectos a los que todavía NUNCA les has enviado campaña de WhatsApp"
                        >
                            <span>{`Sin campaña WA (${waCampaignCounts.notSent})`}</span>
                        </button>

                        {waCampaignCounts.sent > 0 && (
                            <button
                                type="button"
                                onClick={() => {
                                    setWaCampaignFilter((prev) => (prev === 'sent' ? 'all' : 'sent'));
                                    setSelectedLeadIds([]);
                                }}
                                className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] transition inline-flex items-center gap-1 ${
                                    waCampaignFilter === 'sent'
                                        ? 'bg-indigo-600 text-white font-bold shadow-2xs'
                                        : 'bg-indigo-50/70 text-indigo-700 border border-indigo-200/70 hover:bg-indigo-100/70 font-semibold'
                                }`}
                                title="Muestra los prospectos que ya fueron incluidos en una campaña de WhatsApp"
                            >
                                <span>{`Ya en campaña WA (${waCampaignCounts.sent})`}</span>
                            </button>
                        )}
                    </div>

                    {/* Quick 1-click Reactivation Batch Trigger */}
                    {(inactivityFilter !== 'all' || waCampaignFilter === 'not_sent' || selectedLeadIds.length > 0) && filteredLeads.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                if (selectedLeadIds.length === 0) {
                                    setSelectedLeadIds(filteredLeads.slice(0, 30).map((l) => l.id));
                                }
                                setIsWaReactivationOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs transition shrink-0"
                        >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>
                                {selectedLeadIds.length > 0
                                    ? `Reactivar por WhatsApp (${selectedLeadIds.length})`
                                    : `Reactivar lote por WhatsApp (${Math.min(30, filteredLeads.length)})`}
                            </span>
                        </button>
                    )}
                </div>
            )}
{/* VIEW SELECTOR & MAIN CONTENT - Mobile Cards (only mounted on mobile viewports) */}
                {!isDesktop && viewMode === 'grid' && (
                    <div className="space-y-4 md:hidden">
                        {loading ? (
                            <div className="space-y-4">
                                {[1, 2, 3].map(i => (
                                    <div key={i} className="bg-white rounded-[2rem] p-5 shadow-sm border border-gray-100 animate-pulse">
                                        <div className="flex justify-between items-start mb-4">
                                            <div className="flex gap-2">
                                                <div className="w-16 h-5 bg-gray-100 rounded-full" />
                                                <div className="w-16 h-5 bg-gray-100 rounded-full" />
                                            </div>
                                        </div>
                                        <div className="h-6 bg-gray-100 rounded-lg w-3/4 mb-2" />
                                        <div className="h-4 bg-gray-100 rounded-lg w-1/2 mb-6" />
                                        <div className="flex justify-between items-center mt-4 pt-4 border-t border-gray-50">
                                            <div className="w-20 h-8 bg-gray-100 rounded-lg" />
                                            <div className="flex gap-2">
                                                <div className="w-10 h-10 bg-gray-100 rounded-xl" />
                                                <div className="w-10 h-10 bg-gray-100 rounded-xl" />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : filteredLeads.length === 0 ? (
                            <div className="bg-white rounded-3xl p-12 text-center border-2 border-dashed border-gray-100">
                                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <Search className="w-8 h-8 text-gray-300" />
                                </div>
                                <h3 className="text-lg font-black text-gray-900">Sin resultados</h3>
                                <p className="text-gray-400 text-sm font-bold mt-1">Intenta con otros filtros o términos de búsqueda</p>
                            </div>
                        ) : (
                            paginatedLeads.map((lead) => (
                                <div
                                    key={lead.id}
                                    className="bg-white rounded-[2rem] p-5 shadow-sm border border-gray-100 active:scale-[0.98] transition-all relative overflow-hidden"
                                >
                                    <div className="flex justify-between items-start mb-4">
                                        <div className="flex gap-2 items-center flex-wrap">
                                            <StatusBadge status={lead.status} />
                                            <PriorityBadge priority={lead.priority} />
                                            {lead.document_path && (
                                                <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-widest rounded-full bg-blue-50 text-blue-600 border border-blue-100 flex items-center gap-1">
                                                    <FileText className="w-3 h-3" /> Cotizado
                                                </span>
                                            )}
                                            {/* F3 — Response Velocity (oculto en estados terminales) */}
                                            {!isTerminalLeadStatus(lead.status) && (
                                                <ResponseVelocityBadge nextFollowupDate={lead.next_followup_date} />
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <div
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleLeadSelection(lead.id);
                                                }}
                                                className={`w-8 h-8 rounded-full border-2 flex items-center justify-center transition-all ${selectedLeadIds.includes(lead.id) ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-gray-50 border-gray-200 text-transparent'}`}
                                            >
                                                <CheckCircle className="w-5 h-5 shadow-sm" />
                                            </div>
                                        </div>
                                    </div>

                                    <div onClick={() => openLeadDetail(lead)}>
                                        <h3 className="text-xl font-black text-gray-900 leading-tight mb-1">{lead.name}</h3>
                                        {lead.company_name && (
                                            <p className="text-sm font-bold text-gray-400 uppercase tracking-widest">{lead.company_name}</p>
                                        )}

                                        <div className="mt-6 flex justify-between items-end border-b border-gray-50 pb-4">
                                            <div>
                                                <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Valor Potencial</p>
                                                <p className="text-xl font-black text-[#4449AA] tracking-tighter">${(lead.value || 0).toLocaleString()}</p>
                                            </div>
                                            {!isTerminalLeadStatus(lead.status) && lead.next_followup_date && (
                                                <div className="text-right">
                                                    <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Próximo</p>
                                                    <div className="flex items-center gap-1.5 justify-end">
                                                        <Calendar className="w-3.5 h-3.5 text-blue-500" />
                                                        <span className="text-xs font-black text-blue-900">
                                                            {(() => { try { return format(new Date(lead.next_followup_date.substring(0, 10) + 'T12:00:00'), 'dd MMM', { locale: es }); } catch { return '—'; } })()}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div className="mt-4 flex items-center justify-between">
                                            {lead.assigned_to && (() => {
                                                const owner = teamMembers.find(m => m.id === lead.assigned_to);
                                                return (
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-7 h-7 rounded-full bg-indigo-50 border-2 border-white shadow-sm overflow-hidden flex items-center justify-center">
                                                            {owner?.avatar_url ? <img src={owner.avatar_url} className="w-full h-full object-cover" /> : <User className="w-4 h-4 text-indigo-300" />}
                                                        </div>
                                                        <p className="text-xs font-bold text-gray-600">{owner?.full_name?.split(' ')[0] || 'Agente'}</p>
                                                    </div>
                                                );
                                            })()}

                                            <div className="flex gap-2">
                                                {lead.phone && (
                                                    <a
                                                        href={`tel:${lead.phone}`}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            // ?? Mobile click-to-call: record exact start time
                                                            callTracker.start(lead.id);
                                                        }}
                                                        className="w-11 h-11 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center shadow-sm active:bg-indigo-100"
                                                    >
                                                        <Phone className="w-5 h-5" />
                                                    </a>
                                                )}
                                                {lead.phone && (
                                                    <a
                                                        href={`https://wa.me/${lead.phone.replace(/\D/g, '')}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="w-11 h-11 bg-green-50 text-green-600 rounded-2xl flex items-center justify-center shadow-sm active:bg-green-100"
                                                    >
                                                        <MessageSquare className="w-5 h-5" />
                                                    </a>
                                                )}
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        openLeadDetail(lead);
                                                    }}
                                                    className="w-11 h-11 bg-gray-50 text-gray-400 rounded-2xl flex items-center justify-center shadow-sm active:bg-gray-100"
                                                >
                                                    <ChevronRight className="w-5 h-5" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                        {/* Mobile Grid Pagination */}
                        {totalPages > 1 && (
                            <div className="flex items-center justify-between px-2 py-3 mt-2">
                                <p className="text-[11px] font-bold text-gray-400">
                                    {((currentPage - 1) * ROWS_PER_PAGE) + 1}–{Math.min(currentPage * ROWS_PER_PAGE, sortedLeads.length)} de {sortedLeads.length}
                                </p>
                                <div className="flex items-center gap-1">
                                    <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="px-3 py-1.5 text-[10px] font-black rounded-lg disabled:opacity-30 text-gray-500 hover:bg-indigo-50">Anterior</button>
                                    <span className="w-8 h-8 flex items-center justify-center text-[11px] font-black bg-[#4449AA] text-white rounded-lg">{currentPage}</span>
                                    <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="px-3 py-1.5 text-[10px] font-black rounded-lg disabled:opacity-30 text-gray-500 hover:bg-indigo-50">Siguiente</button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Render corresponding view based on viewMode */}
                {/* Mobile loading indicator for List/Kanban modes */}
                {/* ─── Pipeline Intelligence Bar ──────────────────────── */}
                <PipelineIntelligenceBar
                    leads={prePipelineLeads}
                    activeFilter={pipelineFilter}
                    onFilterChange={setPipelineFilter}
                    companyId={profile?.company_id}
                    isAdmin={isAdmin}
                />

                {loading && viewMode !== 'grid' && (

                    <div className="md:hidden flex items-center justify-center py-16">
                        <div className="flex flex-col items-center gap-3">
                            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
                            <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Cargando...</p>
                        </div>
                    </div>
                )}
                {loading ? (
                    <div className="hidden md:grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                        {[1, 2, 3, 4, 5, 6].map(i => (
                            <div key={i} className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 animate-pulse">
                                <div className="flex justify-between mb-4">
                                    <div className="w-20 h-5 bg-gray-100 rounded-full" />
                                    <div className="w-10 h-5 bg-gray-100 rounded-full" />
                                </div>
                                <div className="h-6 bg-gray-100 rounded-lg w-3/4 mb-2" />
                                <div className="h-4 bg-gray-100 rounded-lg w-1/2 mb-6" />
                                <div className="space-y-3 mt-4">
                                    <div className="h-3 bg-gray-50 rounded w-full" />
                                    <div className="h-3 bg-gray-50 rounded w-5/6" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : viewMode === 'grid' ? (
                    /* Grid View — only mounted on desktop viewports */
                    isDesktop ? (
                        <LeadGrid 
                            paginatedLeads={paginatedLeads}
                            teamMembers={teamMembers}
                            openLeadDetail={openLeadDetail}
                            handleDeleteLead={handleDeleteLead}
                            isAdmin={isAdmin}
                            callTracker={callTracker}
                            setCurrentPage={setCurrentPage}
                            currentPage={currentPage}
                            totalPages={totalPages}
                            ROWS_PER_PAGE={ROWS_PER_PAGE}
                            sortedLeads={sortedLeads}
                        />
                    ) : null
                     ) : viewMode === 'list' ? (
                    /* List View - Snappy Zero-Delay Switch & Safe Z-Index Layer */
                    <div className="relative z-10">
                        {/* Mobile List Cards — only mounted on mobile viewports */}
                        {!isDesktop && (
                        <div className="md:hidden space-y-2">
                            {filteredLeads.length === 0 ? (
                                <div className="bg-white rounded-2xl p-10 text-center border border-gray-100">
                                    <Search className="w-8 h-8 text-gray-300 mx-auto mb-3" />
                                    <h3 className="text-base font-black text-gray-900">Sin resultados</h3>
                                    <p className="text-gray-400 text-sm font-bold mt-1">Intenta con otros filtros</p>
                                </div>
                            ) : (
                                paginatedLeads.map((lead) => (
                                    <div
                                        key={lead.id}
                                        onClick={() => openLeadDetail(lead)}
                                        className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm active:scale-[0.98] transition-all cursor-pointer"
                                    >
                                        <div className="flex items-center justify-between">
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                                    <h4 className="text-sm font-black text-gray-900 truncate">{lead.name}</h4>
                                                    <StatusBadge status={lead.status} />
                                                    {lead.document_path && (
                                                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full border border-blue-100 bg-blue-50 text-blue-600 flex items-center gap-0.5 uppercase tracking-widest"><FileText className="w-2.5 h-2.5" /> Cotizado</span>
                                                    )}
                                                    {(lead.contact_count || 0) > 0 && (
                                                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${(lead.contact_count || 0) >= 6 ? 'bg-red-50 text-red-600' :
                                                            (lead.contact_count || 0) >= 4 ? 'bg-amber-50 text-amber-600' :
                                                                'bg-emerald-50 text-emerald-600'
                                                            }`}>📞{lead.contact_count}</span>
                                                    )}
                                                    {(lead.engagement_score || 0) > 0 && (
                                                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${(lead.engagement_score || 0) >= 10 ? 'bg-rose-50 text-rose-600' :
                                                            (lead.engagement_score || 0) >= 5 ? 'bg-orange-50 text-orange-600' :
                                                                'bg-sky-50 text-sky-600'
                                                            }`} title={`Engagement Score: ${lead.engagement_score}`}>🔥{lead.engagement_score}</span>
                                                    )}
                                                </div>
                                                <p className="text-xs font-bold text-gray-400 truncate">{lead.company_name || 'Sin empresa'}</p>
                                            </div>
                                            <div className="text-right ml-3 shrink-0">
                                                <p className="text-sm font-black text-[#4449AA] tracking-tight">${(lead.value || 0).toLocaleString()}</p>
                                                <p className="text-[10px] font-bold text-gray-300 uppercase tracking-widest">Valor</p>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                        )}
                        {/* Desktop Table — only mounted on desktop viewports */}
                        {isDesktop && (
                        <div className="relative hidden md:block">
                            {/* Column visibility toggle — z-20 stays above table headers (z-4) and STRICTLY below LeadToolbar popovers (z-40/z-80) */}
                            <div ref={columnModalRef} data-testid="leads-columns-pill" className="absolute top-2.5 right-3 z-20">
                                <button
                                    onClick={() => setShowColumnModal(!showColumnModal)}
                                    title="Configurar columnas"
                                    className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[9px] font-black transition-all shadow-sm cursor-pointer ${
                                        showColumnModal ? 'bg-indigo-600 border-indigo-600 text-white shadow-indigo-200' : 'bg-white border-gray-200 text-gray-400 hover:text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50'
                                    }`}
                                >
                                    <SlidersHorizontal className="w-2.5 h-2.5" />
                                    <span>Columnas</span>
                                    <span className={`px-1 py-0.5 rounded text-[8px] font-black ${ showColumnModal ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500' }`}>{visibleColumns.length}</span>
                                </button>
                                {showColumnModal && (
                                    <div className="absolute right-0 top-full mt-1.5 w-52 bg-white rounded-2xl shadow-2xl border border-gray-100 z-30 overflow-hidden">
                                        <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-50 bg-gray-50/60">
                                            <h3 className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Columnas</h3>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    onClick={() => {
                                                        const defaultCols = [
                                                            'name', 'email', 'phone', 'status', 'priority', 'source', 'industry',
                                                            ...(intakeSettings.visible_in_table || []).map((k) => `intake:${k}`),
                                                            'value', 'assigned_to', 'last_follow_up_at', 'next_followup_date', 'internal_won_date', 'created_at', 'interested_product_id',
                                                        ];
                                                        localStorage.removeItem('lead_manual_hidden_intake_cols');
                                                        setVisibleColumns(defaultCols);
                                                        localStorage.setItem('lead_visible_columns', JSON.stringify(defaultCols));
                                                    }}
                                                    className="text-[9px] font-bold text-gray-400 hover:text-gray-600 transition-colors"
                                                    title="Restablecer a columnas por defecto"
                                                >Defecto</button>
                                                <span className="text-gray-200">|</span>
                                                <button
                                                    onClick={() => {
                                                        const all = ALL_COLUMNS.map(c => c.id);
                                                        localStorage.removeItem('lead_manual_hidden_intake_cols');
                                                        setVisibleColumns(all);
                                                        localStorage.setItem('lead_visible_columns', JSON.stringify(all));
                                                    }}
                                                    className="text-[9px] font-black text-indigo-500 hover:text-indigo-700 transition-colors"
                                                >Todas</button>
                                            </div>
                                        </div>
                                        <div className="py-1 max-h-72 overflow-y-auto">
                                            {ALL_COLUMNS.map(col => {
                                                const isVisible = visibleColumns.includes(col.id);
                                                const isRequired = col.id === 'name';
                                                return (
                                                    <button
                                                        key={col.id}
                                                        onClick={() => toggleColumnVisibility(col.id)}
                                                        disabled={isRequired}
                                                        className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors group ${isRequired ? 'cursor-not-allowed' : 'hover:bg-indigo-50'}`}
                                                    >
                                                        <span className={`shrink-0 transition-colors ${isVisible ? 'text-indigo-500' : 'text-gray-200 group-hover:text-gray-400'}`}>
                                                            {isVisible ? (
                                                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                                                            ) : (
                                                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                                                            )}
                                                        </span>
                                                        <span className={`text-[11px] font-bold uppercase tracking-wide flex-1 transition-colors ${isVisible ? 'text-gray-700' : 'text-gray-300'}`}>{col.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Table card */}
                            <div className="bg-white rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.02)] border border-slate-200/60 overflow-hidden">
                                <div ref={leadsWrapperRef} className="arias-table-wrapper">
                                    <div ref={leadsTableRef} className="arias-table">
                                        <LeadTable 
                                            columnOrder={visibleColumnOrder}
                                            columnWidths={columnWidths}
                                            DEFAULT_COL_WIDTHS={DEFAULT_COL_WIDTHS}
                                            handleOnDragEnd={handleOnDragEnd}
                                            handleColResizeStart={handleColResizeStart}
                                            selectedLeadIds={selectedLeadIds}
                                            toggleLeadSelection={toggleLeadSelection}
                                            toggleSelectAll={toggleSelectAll}
                                            sortedLeads={sortedLeads}
                                            paginatedLeads={paginatedLeads}
                                            sortConfig={sortConfig}
                                            setSortConfig={setSortConfig}
                                            teamMembers={teamMembers}
                                            openLeadDetail={openLeadDetail}
                                            completedLeadIds={completedLeadIds}
                                            isAdmin={isAdmin}
                                            handleDeleteLead={handleDeleteLead}
                                            storageService={storageService}
                                            navigate={navigate}
                                            products={products}
                                            waCampaignByLeadId={waCampaignByLeadId}
                                            intakeFields={discoveredIntakeFields}
                                            companyTimezone={rawTimezone || DEFAULT_TIMEZONE}
                                        />
                                    </div>
                                </div>

                            {/* Pagination Controls */}
                            {totalPages > 1 && (
                                <div className="flex items-center justify-between px-6 py-3 border-t border-gray-100 bg-[#FAFAFB]/60">
                                    <p className="text-[11px] font-bold text-gray-400">
                                        {((currentPage - 1) * ROWS_PER_PAGE) + 1}–{Math.min(currentPage * ROWS_PER_PAGE, sortedLeads.length)} de {sortedLeads.length} leads
                                    </p>
                                    <div className="flex items-center gap-1">
                                        <button
                                            onClick={() => setCurrentPage(1)}
                                            disabled={currentPage === 1}
                                            className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed text-gray-500 hover:bg-indigo-50 hover:text-indigo-600"
                                        >
                                            «
                                        </button>
                                        <button
                                            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                            disabled={currentPage === 1}
                                            className="px-3 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed text-gray-500 hover:bg-indigo-50 hover:text-indigo-600"
                                        >
                                            Anterior
                                        </button>
                                        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                            let page: number;
                                            if (totalPages <= 5) {
                                                page = i + 1;
                                            } else if (currentPage <= 3) {
                                                page = i + 1;
                                            } else if (currentPage >= totalPages - 2) {
                                                page = totalPages - 4 + i;
                                            } else {
                                                page = currentPage - 2 + i;
                                            }
                                            return (
                                                <button
                                                    key={page}
                                                    onClick={() => setCurrentPage(page)}
                                                    className={`w-8 h-8 text-[11px] font-black rounded-lg transition-all ${
                                                        currentPage === page
                                                            ? 'bg-[#4449AA] text-white shadow-md shadow-indigo-200'
                                                            : 'text-gray-500 hover:bg-indigo-50 hover:text-indigo-600'
                                                    }`}
                                                >
                                                    {page}
                                                </button>
                                            );
                                        })}
                                        <button
                                            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                            disabled={currentPage === totalPages}
                                            className="px-3 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed text-gray-500 hover:bg-indigo-50 hover:text-indigo-600"
                                        >
                                            Siguiente
                                        </button>
                                        <button
                                            onClick={() => setCurrentPage(totalPages)}
                                            disabled={currentPage === totalPages}
                                            className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed text-gray-500 hover:bg-indigo-50 hover:text-indigo-600"
                                        >
                                            »
                                        </button>
                                    </div>
                                </div>
                            )}
                            </div>{/* /bg-white card */}
                        </div>
                        )}{/* /relative hidden md:block */}

                        {/* Floating Bulk Actions Bar */}
                        {selectedLeadIds.length > 0 && !isWaReactivationOpen && (
                            <div className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-8 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-5 duration-300">
                                <div className="bg-white px-5 py-3 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] border border-gray-100 flex items-center gap-4">
                                    {/* Counter */}
                                    <div className="flex items-center gap-2 pr-4 border-r border-gray-100">
                                        <div className="w-7 h-7 bg-[#4449AA] rounded-full flex items-center justify-center text-[11px] font-black text-white shrink-0">
                                            {selectedLeadIds.length}
                                        </div>
                                        <span className="text-xs font-bold text-gray-500 uppercase tracking-widest whitespace-nowrap">Seleccionados</span>
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-2">
                                        {/* Cancelar — text link */}
                                        <button
                                            onClick={() => setSelectedLeadIds([])}
                                            className="text-xs font-black text-gray-400 hover:text-gray-600 uppercase tracking-widest transition-colors px-2"
                                        >
                                            Cancelar
                                        </button>

                                        <div className="w-px h-5 bg-gray-100" />

                                        {/* PRIMARY: Asignar — full text + icon */}
                                        <button
                                            onClick={() => setIsBulkAssignOpen(true)}
                                            className="flex items-center gap-2 bg-[#4449AA] text-white hover:bg-indigo-700 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-md shadow-indigo-200 whitespace-nowrap"
                                        >
                                            <User className="w-3.5 h-3.5 shrink-0" />
                                            Asignar agente
                                        </button>

                                        {/* PRIMARY WHATSAPP REACTIVATION: Send to Chat WhatsApp */}
                                        <button
                                            type="button"
                                            onClick={() => setIsWaReactivationOpen(true)}
                                            className="flex items-center gap-2 bg-emerald-600 text-white hover:bg-emerald-700 px-4 py-2.5 rounded-xl text-xs font-bold transition-all active:scale-95 shadow-sm whitespace-nowrap"
                                        >
                                            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                            Reactivar por WhatsApp
                                        </button>

                                        {/* SECONDARY: Preparar Mensaje — icon only + tooltip */}
                                        <button
                                            title="Preparar Mensaje masivo"
                                            onClick={() => navigate('/marketing/campaign/new', {
                                                state: { preSelectedLeads: selectedLeadIds, campaignSource: 'leads-bulk' }
                                            })}
                                            className="w-9 h-9 flex items-center justify-center bg-indigo-50 text-indigo-600 hover:bg-[#4449AA] hover:text-white rounded-xl transition-all active:scale-95 shrink-0"
                                        >
                                            <Send className="w-4 h-4" />
                                        </button>

                                        {/* SECONDARY: Eliminar — icon only + tooltip */}
                                        <button
                                            title="Eliminar seleccionados"
                                            onClick={handleBulkDelete}
                                            className="w-9 h-9 flex items-center justify-center bg-rose-50 text-rose-500 hover:bg-rose-600 hover:text-white rounded-xl transition-all active:scale-95 shrink-0"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    /* Kanban View */
                    <LeadKanban
                        leads={filteredLeads}
                        teamMembers={teamMembers}
                        onUpdateStatus={async (leadId, newStatus) => {
                            const lead = leads.find(l => l.id === leadId);
                            if (!lead) return;

                            // Intercept status change to non-won status if there is a client onboarding
                            if (newStatus !== 'Cerrado' && newStatus !== 'Cliente') {
                                const { data: clientData } = await supabase
                                    .from('clients')
                                    .select('id, nombre')
                                    .eq('lead_id', leadId)
                                    .maybeSingle();

                                if (clientData) {
                                    setSelectedLead(lead);
                                    setAssociatedClient(clientData);
                                    setConfirmText('');
                                    if (newStatus === 'Perdido') {
                                        setIsLossModalOpen(true);
                                    } else {
                                        setPendingRevertStatus(newStatus);
                                        setIsRevertModalOpen(true);
                                    }
                                    return;
                                }
                            }

                            // Intercept status change to 'Perdido' - Open Loss Modal (no client case)
                            if (newStatus === 'Perdido') {
                                setSelectedLead(lead);
                                setAssociatedClient(null);
                                setLossData({ lost_reason_id: '', lost_notes: '', action_type: 'call', duration_minutes: '' });
                                setLossValidationError(null);
                                setIsLossModalOpen(true);
                                return;
                            }

                            // Intercept status change to 'Erróneo' - Open Discard Modal
                            if (newStatus === 'Erróneo') {
                                setSelectedLead(lead);
                                setAssociatedClient(null);
                                setErroneousData({ reason: '', notes: '', action_type: 'call', duration_minutes: '' });
                                setErroneousValidationError(null);
                                setIsErroneousModalOpen(true);
                                return;
                            }

                            // Intercept status change to 'Cerrado' or 'Cliente' - Open Won Modal
                            if (newStatus === 'Cerrado' || newStatus === 'Cliente') {
                                setSelectedLead(lead);
                                setPendingWonStatus(newStatus);
                                const amount = Number(lead.closing_amount) || Number(lead.value) || 0;
                                setWonData({
                                    won_date: format(new Date(), 'yyyy-MM-dd'),
                                    closing_amount: amount,
                                    tipo_cobro: 'contado',
                                    anticipo: amount,
                                    plazo_meses: 12,
                                    notas_pago: '',
                                    duration_minutes: '',
                                    schedule_post_sale: false,
                                    post_sale_date: '',
                                    post_sale_time: '09:00',
                                    post_sale_note: '',
                                });
                                setWonValidationError(null);
                                setIsWonModalOpen(true);
                                return;
                            }

                            try {
                                // Optimistic update via query cache
                                queryClient.setQueriesData({ queryKey: ['leads'] }, (old: any) => {
                                    if (!old) return old;
                                    if (Array.isArray(old.pages)) {
                                        return {
                                            ...old,
                                            pages: old.pages.map((page: any) => ({
                                                ...page,
                                                data: (page.data ?? []).map((l: Lead) => l.id === leadId ? { ...l, status: newStatus } : l),
                                            })),
                                        };
                                    }
                                    if (Array.isArray(old)) {
                                        return old.map((l: Lead) => l.id === leadId ? { ...l, status: newStatus } : l);
                                    }
                                    return old;
                                });

                                const prevStatus = lead.status;
                                await leadsService.updateLead(leadId, { status: newStatus });
                                toast.success(`Estado actualizado a ${newStatus}`);

                                // Auto-log status change → feeds "Cambios Estado" KPI
                                callActivityService.logStatusChange({
                                    companyId: activeCompanyId,
                                    leadId,
                                    statusBefore: prevStatus,
                                    statusAfter: newStatus,
                                }).catch(() => {/* non-blocking */});
                            } catch (error) {
                                // Rollback
                                queryClient.invalidateQueries({ queryKey: ['leads'] });
                                toast.error('Error al actualizar estado');
                            }
                        }}
                        onOpenDetail={openLeadDetail}
                    />
                )}

                {leads.length === 0 && !loading && (
                    <div className="text-center py-12 bg-white rounded-xl border border-gray-100">
                        <User className="mx-auto h-12 w-12 text-gray-300" />
                        <h3 className="mt-2 text-sm font-medium text-gray-900">No hay leads</h3>
                        <p className="mt-1 text-sm text-gray-500">Comienza creando un nuevo lead.</p>
                    </div>
                )}

                {leads.length > 0 && filteredLeads.length === 0 && !loading && (
                    <div className="text-center py-12 bg-white rounded-xl border border-gray-100">
                        <TrendingUp className="mx-auto h-12 w-12 text-gray-300" />
                        <h3 className="mt-2 text-sm font-medium text-gray-900">No hay leads con estos filtros</h3>
                        <p className="mt-1 text-sm text-gray-500">Intenta cambiar los filtros superiores o limpiar la búsqueda.</p>
                    </div>
                )}
            </div>
            {/* Create Lead Fullscreen (mounted only when open) */}
            {isModalOpen && (
                <CreateLeadFullscreen
                    isOpen={isModalOpen}
                    onClose={() => {
                        setIsModalOpen(false);
                        loadProducts();
                    }}
                    formData={formData}
                    setFormData={(data) => setFormData(prev => ({ ...prev, ...data }))}
                    teamMembers={teamMembers}
                    industries={industries}
                    onSubmit={handleSubmit}
                    followUpTime={followUpTime}
                    setFollowUpTime={setFollowUpTime}
                    products={products}
                    loadProducts={loadProducts}
                    companyId={activeCompanyId}
                    isAdmin={isAdmin}
                    isSubmitting={isSubmitting}
                    onOpenExistingLead={(leadId) => {
                        const found = leads.find((l) => l.id === leadId);
                        if (found) {
                            openLeadDetail(found);
                        } else {
                            setFilteredLeadId(leadId);
                        }
                    }}
                />
            )}

            {/* Pilar 3: Admin Duplicate Leads Detector & Atomic Merge Modal (mounted only when open) */}
            {isAdmin && isDuplicatesModalOpen && (
                <DuplicateLeadsManagerModal
                    isOpen={isDuplicatesModalOpen}
                    onClose={() => setIsDuplicatesModalOpen(false)}
                    companyId={activeCompanyId}
                    leads={leads}
                    teamMembers={teamMembers}
                    workspaces={workspaces}
                    onMerged={async () => {
                        await queryClient.invalidateQueries({ queryKey: ['leads'] });
                        await queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
                        loadLeads();
                    }}
                    onOpenLead={(lead) => openLeadDetail(lead)}
                />
            )}

            {/* Lead Detail Slide-Over (mounted only when open) */}
            {isDetailOpen && selectedLead && (
            <LeadDetailPanel
                isOpen={isDetailOpen}
                onClose={() => {
                    setIsDetailOpen(false);
                    loadProducts();
                }}
                lead={selectedLead}
                handleUpdateLead={handleUpdateLead}
                lossReasons={lossReasons}
                onLeadMutated={async () => {
                    queryClient.invalidateQueries({ queryKey: ['calendar-follow-ups'] });
                    loadLeads();
                    if (selectedLead?.id) {
                        const { data: fresh } = await supabase
                            .from('leads')
                            .select('*')
                            .eq('id', selectedLead.id)
                            .maybeSingle();
                        if (fresh) setSelectedLead(fresh as Lead);
                    }
                }}
                teamMembers={teamMembers}
                profile={profile}
                isAdmin={isAdmin}
                navigate={navigate}
                storageService={storageService}
                industries={industries}
                onIndustriesChanged={loadIndustries}
                handleFileDownload={handleFileDownload}
                handleFileDelete={handleFileDelete}
                handleFileUpload={handleFileUpload}
                isUploading={isUploading}
                isCallLoggerOpen={isCallLoggerOpen}
                setIsCallLoggerOpen={setIsCallLoggerOpen}
                callStartedAt={callStartedAt}
                setCallStartedAt={setCallStartedAt}
                handleDeleteLead={handleDeleteLead}
                StatusBadge={StatusBadge}
                PriorityBadge={PriorityBadge}
                products={products}
                loadProducts={loadProducts}
                intakeSettings={intakeSettings}
                onOpenIntakeSettings={() => setIsIntakeSettingsOpen(true)}
            />
            )}

            {/* Won Modal */}
            {/* Won Modal — HubSpot-Grade Financial Agreement */}
            {isWonModalOpen && selectedLead && (
                <div className="fixed inset-0 z-[10000] overflow-y-auto">
                    <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
                        <div className="fixed inset-0 transition-opacity bg-black/50 backdrop-blur-xs" onClick={() => setIsWonModalOpen(false)} />
                        <div className="inline-block align-bottom bg-white rounded-3xl text-left shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-xl sm:w-full relative z-10 overflow-hidden border border-slate-100">
                            
                            {/* Header Celebratorio */}
                            <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 px-6 py-5 text-white relative">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="w-12 h-12 bg-white/15 backdrop-blur-md rounded-2xl flex items-center justify-center shadow-inner border border-white/20">
                                            <Target className="w-6 h-6 text-white" />
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-xl font-black tracking-tight">¡Cierre de Venta Exitoso!</h3>
                                                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-white/20 text-white">
                                                    SaaS Ready
                                                </span>
                                            </div>
                                            <p className="text-xs text-emerald-100 font-medium mt-0.5">
                                                Registra los términos comerciales para automatizar caja y proyecciones
                                            </p>
                                        </div>
                                    </div>
                                    <button 
                                        onClick={() => setIsWonModalOpen(false)}
                                        className="text-white/70 hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition-colors"
                                    >
                                        <X className="w-5 h-5" />
                                    </button>
                                </div>
                            </div>

                            <div className="bg-white px-6 py-6 space-y-5 max-h-[78vh] overflow-y-auto">
                                
                                {/* Lead / Cliente Header */}
                                <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 flex items-center justify-between">
                                    <div>
                                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Prospecto / Empresa</p>
                                        <p className="text-base font-black text-slate-900 leading-snug">{selectedLead.name}</p>
                                        {selectedLead.company_name && (
                                            <p className="text-xs font-semibold text-slate-500 mt-0.5">{selectedLead.company_name}</p>
                                        )}
                                    </div>
                                    
                                    {/* Selector de Estado Final */}
                                    <div className="flex bg-slate-200/80 p-1 rounded-xl">
                                        <button
                                            type="button"
                                            onClick={() => setPendingWonStatus('Cerrado')}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                                pendingWonStatus === 'Cerrado'
                                                    ? 'bg-purple-600 text-white shadow-sm'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                        >
                                            Cerrado
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPendingWonStatus('Cliente')}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                                pendingWonStatus === 'Cliente'
                                                    ? 'bg-emerald-600 text-white shadow-sm'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                        >
                                            Cliente
                                        </button>
                                    </div>
                                </div>

                                {/* Fecha de Cierre & Monto Total */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block">
                                            Fecha Oficial de Cierre <span className="text-indigo-500">*</span>
                                        </label>
                                        <CustomDatePicker
                                            value={wonData.won_date}
                                            onChange={(date) => setWonData({ ...wonData, won_date: date })}
                                            variant="light"
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block">
                                            Monto Total de la Venta ($) <span className="text-emerald-500">*</span>
                                        </label>
                                        <div className="relative">
                                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-black">
                                                $
                                            </div>
                                            <input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={wonData.closing_amount === 0 ? '' : wonData.closing_amount}
                                                onChange={(e) => {
                                                    const val = parseFloat(e.target.value) || 0;
                                                    setWonData(prev => ({
                                                        ...prev,
                                                        closing_amount: val,
                                                        anticipo: prev.tipo_cobro === 'contado' ? val : prev.anticipo
                                                    }));
                                                }}
                                                placeholder="0.00"
                                                className="w-full pl-7 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black text-slate-800 focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Modalidad de Cobro / Términos de Pago (3 Modelos de Negocio Universales) */}
                                <div className="space-y-2 pt-2 border-t border-slate-100">
                                    <label className="text-[11px] font-black text-slate-700 uppercase tracking-wider block">
                                        Términos de Pago / Modelo de Cobro
                                    </label>
                                    <div className="grid grid-cols-3 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setWonData(prev => ({
                                                ...prev,
                                                tipo_cobro: 'contado',
                                                anticipo: prev.closing_amount,
                                                plazo_meses: 1
                                            }))}
                                            className={`p-3 rounded-xl border text-left transition-all ${
                                                wonData.tipo_cobro === 'contado'
                                                    ? 'border-emerald-500 bg-emerald-50/80 shadow-sm ring-1 ring-emerald-500'
                                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center gap-1.5 text-xs font-black text-emerald-800">
                                                <CreditCard className="w-3.5 h-3.5 text-emerald-600" /> Contado
                                            </div>
                                            <p className="text-[9.5px] text-slate-500 font-medium mt-1 leading-tight">
                                                100% pago único hoy
                                            </p>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setWonData(prev => ({
                                                ...prev,
                                                tipo_cobro: 'credito',
                                                anticipo: prev.anticipo === prev.closing_amount ? Math.round(prev.closing_amount * 0.2) : prev.anticipo,
                                                plazo_meses: prev.plazo_meses > 1 ? prev.plazo_meses : 12
                                            }))}
                                            className={`p-3 rounded-xl border text-left transition-all ${
                                                wonData.tipo_cobro === 'credito'
                                                    ? 'border-indigo-500 bg-indigo-50/80 shadow-sm ring-1 ring-indigo-500'
                                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center gap-1.5 text-xs font-black text-indigo-800">
                                                <Clock className="w-3.5 h-3.5 text-indigo-600" /> Prima + Cuotas
                                            </div>
                                            <p className="text-[9.5px] text-slate-500 font-medium mt-1 leading-tight">
                                                Anticipo + saldo financiado
                                            </p>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setWonData(prev => ({
                                                ...prev,
                                                tipo_cobro: 'mensual',
                                                anticipo: 0,
                                                plazo_meses: 12
                                            }))}
                                            className={`p-3 rounded-xl border text-left transition-all ${
                                                wonData.tipo_cobro === 'mensual'
                                                    ? 'border-purple-500 bg-purple-50/80 shadow-sm ring-1 ring-purple-500'
                                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center gap-1.5 text-xs font-black text-purple-800">
                                                <RefreshCw className="w-3.5 h-3.5 text-purple-600" /> Suscripción
                                            </div>
                                            <p className="text-[9.5px] text-slate-500 font-medium mt-1 leading-tight">
                                                Recurrencia mensual SaaS
                                            </p>
                                        </button>
                                    </div>
                                </div>

                                {/* Opciones Dinámicas según la modalidad */}
                                {wonData.tipo_cobro === 'credito' && (
                                    <div className="bg-indigo-50/60 border border-indigo-100/80 rounded-2xl p-4 space-y-4 animate-in fade-in duration-200">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            {/* Prima / Anticipo */}
                                            <div className="space-y-1.5">
                                                <div className="flex justify-between items-center">
                                                    <label className="text-[10.5px] font-black text-indigo-900 uppercase tracking-wider block">
                                                        Prima / Anticipo Hoy ($)
                                                    </label>
                                                    <span className="text-[9px] font-bold text-indigo-600">
                                                        {wonData.closing_amount > 0 ? `${Math.round(((wonData.anticipo || 0) / wonData.closing_amount) * 100)}%` : '0%'}
                                                    </span>
                                                </div>
                                                <div className="relative">
                                                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-black">
                                                        $
                                                    </div>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max={wonData.closing_amount}
                                                        step="any"
                                                        value={wonData.anticipo === 0 ? '' : wonData.anticipo}
                                                        onChange={(e) => setWonData(prev => ({ ...prev, anticipo: parseFloat(e.target.value) || 0 }))}
                                                        placeholder="0.00"
                                                        className="w-full pl-7 pr-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs font-black text-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                                                    />
                                                </div>
                                                {/* Botones de porcentaje rápido */}
                                                <div className="flex gap-1.5 pt-1">
                                                    {[0, 0.1, 0.2, 0.3, 0.5].map(pct => (
                                                        <button
                                                            key={pct}
                                                            type="button"
                                                            onClick={() => setWonData(prev => ({
                                                                ...prev,
                                                                anticipo: Math.round(prev.closing_amount * pct)
                                                            }))}
                                                            className="px-2 py-0.5 rounded-md bg-white border border-indigo-200/80 hover:bg-indigo-100/70 text-[9px] font-black text-indigo-700 transition-colors"
                                                        >
                                                            {pct === 0 ? '$0' : `${pct * 100}%`}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* Plazo en Meses */}
                                            <div className="space-y-1.5">
                                                <label className="text-[10.5px] font-black text-indigo-900 uppercase tracking-wider block">
                                                    Plazo de Financiamiento
                                                </label>
                                                <div className="flex gap-1">
                                                    {[3, 6, 12, 18, 24].map(meses => (
                                                        <button
                                                            key={meses}
                                                            type="button"
                                                            onClick={() => setWonData(prev => ({ ...prev, plazo_meses: meses }))}
                                                            className={`flex-1 py-2 rounded-xl text-xs font-black transition-all border ${
                                                                wonData.plazo_meses === meses
                                                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                                                    : 'bg-white text-indigo-900 border-indigo-200/70 hover:bg-indigo-100/50'
                                                            }`}
                                                        >
                                                            {meses}m
                                                        </button>
                                                    ))}
                                                </div>
                                                <p className="text-[9px] text-indigo-600 font-medium pt-1">
                                                    Financiamiento a {wonData.plazo_meses} cuotas mensuales
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Smart Real-time Financial Breakdown Card */}
                                <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-2.5 shadow-md">
                                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                                            <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Proyección Contable Inmediata
                                        </span>
                                        <span className="text-[10px] font-mono font-bold text-slate-300">
                                            Total: ${(wonData.closing_amount || 0).toLocaleString()}
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                                        <div className="bg-white/5 p-2 rounded-xl border border-white/10">
                                            <p className="text-[8.5px] font-extrabold text-emerald-400 uppercase tracking-wider">
                                                💵 Entra Hoy (Caja)
                                            </p>
                                            <p className="text-sm font-black font-mono text-emerald-300 mt-0.5">
                                                ${(wonData.tipo_cobro === 'contado' 
                                                    ? wonData.closing_amount 
                                                    : (wonData.anticipo || 0)
                                                ).toLocaleString()}
                                            </p>
                                            <p className="text-[7.5px] text-slate-400 font-medium">Capitalización</p>
                                        </div>

                                        <div className="bg-white/5 p-2 rounded-xl border border-white/10">
                                            <p className="text-[8.5px] font-extrabold text-indigo-400 uppercase tracking-wider">
                                                🔄 MRR Recurrente
                                            </p>
                                            <p className="text-sm font-black font-mono text-indigo-300 mt-0.5">
                                                ${(wonData.tipo_cobro === 'credito' && wonData.plazo_meses > 0
                                                    ? Math.round(Math.max(0, wonData.closing_amount - (wonData.anticipo || 0)) / wonData.plazo_meses)
                                                    : (wonData.tipo_cobro === 'mensual' ? wonData.closing_amount : 0)
                                                ).toLocaleString()}<span className="text-[9px] font-normal text-slate-400">/m</span>
                                            </p>
                                            <p className="text-[7.5px] text-slate-400 font-medium">
                                                {wonData.tipo_cobro === 'credito' ? `${wonData.plazo_meses} meses` : wonData.tipo_cobro === 'mensual' ? 'Mensual' : 'N/A'}
                                            </p>
                                        </div>

                                        <div className="bg-white/5 p-2 rounded-xl border border-white/10">
                                            <p className="text-[8.5px] font-extrabold text-amber-400 uppercase tracking-wider">
                                                ⏳ Por Cobrar (CxC)
                                            </p>
                                            <p className="text-sm font-black font-mono text-amber-300 mt-0.5">
                                                ${(wonData.tipo_cobro === 'contado' 
                                                    ? 0 
                                                    : Math.max(0, wonData.closing_amount - (wonData.anticipo || 0))
                                                ).toLocaleString()}
                                            </p>
                                            <p className="text-[7.5px] text-slate-400 font-medium">Saldo pendiente</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Nota obligatoria de cierre / acuerdo + tiempo opcional */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-black text-slate-700 uppercase tracking-wider">
                                            Nota de Cierre / Resumen del Acuerdo <span className="text-rose-500">*</span>
                                        </label>
                                        <span className={`text-[10px] font-bold ${wonData.notas_pago.trim().length >= MIN_WON_NOTES_LENGTH ? 'text-emerald-600' : 'text-amber-600'}`}>
                                            {wonData.notas_pago.trim().length}/{MIN_WON_NOTES_LENGTH} mín.
                                        </span>
                                    </div>
                                    <textarea
                                        value={wonData.notas_pago}
                                        onChange={(e) => {
                                            setWonData(prev => ({ ...prev, notas_pago: e.target.value }));
                                            if (wonValidationError) setWonValidationError(null);
                                        }}
                                        rows={2}
                                        placeholder="Ej: Aprobó plan anual ERP, transferencia confirmada, inicia capacitación el lunes..."
                                        className={`w-full rounded-xl border p-3 text-xs font-medium text-slate-800 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 resize-none ${
                                            wonValidationError?.missingFields.includes('notes')
                                                ? 'border-rose-500 ring-2 ring-rose-200 bg-rose-50/20'
                                                : 'border-slate-200'
                                        }`}
                                    />
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                                            <Clock className="w-3 h-3 text-emerald-600" /> Duración de llamada de cierre (opcional):
                                        </span>
                                        <div className="flex items-center gap-1">
                                            {[5, 10, 15, 30].map(min => (
                                                <button
                                                    key={min}
                                                    type="button"
                                                    onClick={() => setWonData(prev => ({ ...prev, duration_minutes: prev.duration_minutes === min ? '' : min }))}
                                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                                        wonData.duration_minutes === min
                                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                                    }`}
                                                >
                                                    {min}m
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Limpieza automática de agenda + seguimiento post-venta OPCIONAL (apagado por defecto) */}
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="text-[11px] font-black text-emerald-900">
                                                ✓ Agenda comercial cerrada automáticamente
                                            </p>
                                            <p className="text-[10.5px] text-emerald-700 font-medium">
                                                Los seguimientos comerciales pendientes se cerrarán para que no te salgan alertas.
                                            </p>
                                        </div>
                                    </div>
                                    <label className="flex items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 cursor-pointer">
                                        <span className="text-[11px] font-bold text-slate-700">
                                            ¿Agendar cita opcional de entrega / onboarding?
                                        </span>
                                        <input
                                            type="checkbox"
                                            checked={wonData.schedule_post_sale}
                                            onChange={(e) => setWonData(prev => ({
                                                ...prev,
                                                schedule_post_sale: e.target.checked,
                                                post_sale_date: e.target.checked && !prev.post_sale_date
                                                    ? format(new Date(Date.now() + 86400000), 'yyyy-MM-dd')
                                                    : prev.post_sale_date,
                                            }))}
                                            className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                                        />
                                    </label>
                                    {wonData.schedule_post_sale && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                            <input
                                                type="date"
                                                value={wonData.post_sale_date}
                                                onChange={(e) => setWonData(prev => ({ ...prev, post_sale_date: e.target.value }))}
                                                className="h-9 rounded-lg border border-emerald-300 bg-white px-2.5 text-xs font-bold text-slate-800"
                                            />
                                            <input
                                                type="text"
                                                value={wonData.post_sale_note}
                                                onChange={(e) => setWonData(prev => ({ ...prev, post_sale_note: e.target.value }))}
                                                placeholder="Ej: Kickoff / entrega de accesos"
                                                className="h-9 rounded-lg border border-emerald-300 bg-white px-2.5 text-xs font-medium text-slate-800"
                                            />
                                        </div>
                                    )}
                                </div>

                                {wonValidationError && !wonValidationError.valid && (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                        <div className="min-w-0">
                                            <p className="text-xs font-black">{wonValidationError.title}</p>
                                            <p className="text-[11px] text-amber-800 font-medium mt-0.5">{wonValidationError.guidance}</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Footer Buttons */}
                            <div className="bg-slate-50 px-6 py-4 flex gap-3 justify-end border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsWonModalOpen(false);
                                        setPendingWonStatus(null);
                                        setWonValidationError(null);
                                    }}
                                    className="px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider text-slate-600 hover:bg-slate-200/70 transition-all"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmWon}
                                    className="px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-600 hover:opacity-95 text-white transition-all shadow-md shadow-emerald-500/20 flex items-center gap-2 cursor-pointer"
                                >
                                    <Check className="w-4 h-4" /> Guardar y Cerrar
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Loss Modal */}
            {isLossModalOpen && selectedLead && (
                <div className="fixed inset-0 z-[10000] overflow-y-auto">
                    <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
                        <div className="fixed inset-0 transition-opacity bg-black/50" onClick={() => setIsLossModalOpen(false)} />
                        <div className="inline-block align-bottom bg-white rounded-3xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full relative z-10">
                            <div className="bg-gradient-to-br from-red-50 to-orange-50 px-6 py-5 border-b border-red-100">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 bg-red-500 rounded-2xl flex items-center justify-center shadow-lg">
                                        <X className="w-6 h-6 text-white" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-black text-gray-900">Lead Perdido</h3>
                                        <p className="text-sm font-medium text-gray-500 mt-0.5">Registra el motivo de pérdida</p>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-white px-6 py-6 space-y-5">
                                <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
                                    <p className="text-xs font-bold text-blue-700 uppercase tracking-wider mb-1">Lead Actual</p>
                                    <p className="text-lg font-black text-gray-900">{selectedLead.name}</p>
                                    <p className="text-sm font-medium text-gray-500">{selectedLead.company_name || 'Sin empresa'}</p>
                                    <div className="mt-2 flex items-center gap-2">
                                        <span className="text-xs font-bold text-gray-400">Etapa actual:</span>
                                        <span className={`text-xs font-black px-2 py-1 rounded-lg ${STATUS_CONFIG[selectedLead.status]?.bgColor} ${STATUS_CONFIG[selectedLead.status]?.color}`}>
                                            {STATUS_CONFIG[selectedLead.status]?.icon} {STATUS_CONFIG[selectedLead.status]?.label}
                                        </span>
                                    </div>
                                </div>

                                {associatedClient && (
                                    <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-900 space-y-3">
                                        <p className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-red-800">
                                            ⚠️ ¡ATENCIÓN: CLIENTE DE ONBOARDING DETECTADO!
                                        </p>
                                        <p className="text-xs font-semibold leading-relaxed text-red-700">
                                            Este lead tiene un proceso de cliente/onboarding activo llamado <strong className="font-black">{associatedClient.nombre}</strong>.
                                            Marcar este lead como perdido eliminará permanentemente su proceso de onboarding, sus documentos subidos y sus pagos pendientes/cobrados.
                                        </p>
                                        <div className="space-y-1">
                                            <label className="text-[10px] font-black uppercase tracking-wider text-red-600 block">
                                                Escribe <strong className="font-bold">Perdido</strong> para confirmar:
                                            </label>
                                            <input
                                                type="text"
                                                value={confirmText}
                                                onChange={(e) => setConfirmText(e.target.value)}
                                                placeholder="Perdido"
                                                className="w-full rounded-xl border border-red-200 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 text-xs font-black p-2.5 bg-white"
                                            />
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <label className="text-xs font-black text-gray-700 uppercase tracking-wider block">
                                        Motivo de Pérdida <span className="text-red-500">*</span>
                                    </label>
                                    <select
                                        value={lossData.lost_reason_id}
                                        onChange={(e) => {
                                            setLossData({ ...lossData, lost_reason_id: e.target.value });
                                            if (lossValidationError) setLossValidationError(null);
                                        }}
                                        className={`w-full rounded-xl border shadow-sm text-sm font-bold text-gray-700 bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-red-500 transition-all p-3 ${
                                            lossValidationError?.missingFields.includes('lost_reason')
                                                ? 'border-red-500 ring-2 ring-red-200 bg-red-50/20'
                                                : 'border-gray-200'
                                        }`}
                                    >
                                        <option value="">Selecciona un motivo...</option>
                                        {lossReasons.map(reason => (
                                            <option key={reason.id} value={reason.id}>
                                                {reason.reason}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs font-black text-gray-700 uppercase tracking-wider block">
                                            Notas de Cierre / Contexto <span className="text-red-500">*</span>
                                        </label>
                                        <span className={`text-[10px] font-bold ${lossData.lost_notes.trim().length >= MIN_LOSS_NOTES_LENGTH ? 'text-emerald-600' : 'text-amber-600'}`}>
                                            {lossData.lost_notes.trim().length}/{MIN_LOSS_NOTES_LENGTH} mín.
                                        </span>
                                    </div>
                                    <textarea
                                        value={lossData.lost_notes}
                                        onChange={(e) => {
                                            setLossData({ ...lossData, lost_notes: e.target.value });
                                            if (lossValidationError) setLossValidationError(null);
                                        }}
                                        placeholder="Explica brevemente qué respondió el cliente o por qué no avanzó (requerido para cerrar ciclo)..."
                                        rows={3}
                                        className={`w-full rounded-xl border shadow-sm text-sm font-medium text-gray-700 bg-gray-50/50 focus:bg-white focus:ring-2 focus:ring-red-500 transition-all p-3 resize-none ${
                                            lossValidationError?.missingFields.includes('notes')
                                                ? 'border-red-500 ring-2 ring-red-200 bg-red-50/20'
                                                : 'border-gray-200'
                                        }`}
                                    />
                                </div>

                                {/* Registro rápido de última gestión (tiempo y canal para KPIs) */}
                                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                                        <Clock className="w-3 h-3 text-indigo-600" /> Última gestión que definió el cierre (opcional)
                                    </p>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="flex items-center gap-1">
                                            {([
                                                { k: 'call', label: 'Llamada' },
                                                { k: 'whatsapp', label: 'WhatsApp' },
                                                { k: 'meeting', label: 'Reunión' },
                                                { k: 'email', label: 'Correo' },
                                            ] as Array<{ k: ActionType; label: string }>).map(ch => (
                                                <button
                                                    key={ch.k}
                                                    type="button"
                                                    onClick={() => setLossData(prev => ({ ...prev, action_type: ch.k }))}
                                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                                        lossData.action_type === ch.k
                                                            ? 'bg-slate-800 text-white border-slate-800'
                                                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                                    }`}
                                                >
                                                    {ch.label}
                                                </button>
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            {[1, 5, 10, 15].map(min => (
                                                <button
                                                    key={min}
                                                    type="button"
                                                    onClick={() => setLossData(prev => ({ ...prev, duration_minutes: prev.duration_minutes === min ? '' : min }))}
                                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                                        lossData.duration_minutes === min
                                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                                    }`}
                                                >
                                                    {min}m
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="px-3 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                                    ✓ Sin seguimiento futuro: los seguimientos pendientes de este prospecto se cerrarán automáticamente.
                                </div>

                                {lossValidationError && !lossValidationError.valid && (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                        <div className="min-w-0">
                                            <p className="text-xs font-black">{lossValidationError.title}</p>
                                            <p className="text-[11px] text-amber-800 font-medium mt-0.5 leading-snug">{lossValidationError.guidance}</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="bg-gray-50 px-6 py-4 flex gap-3 justify-end border-t border-gray-100">
                                <button
                                    onClick={() => {
                                        setIsLossModalOpen(false);
                                        setLossData({ lost_reason_id: '', lost_notes: '', action_type: 'call', duration_minutes: '' });
                                        setLossValidationError(null);
                                        setConfirmText('');
                                    }}
                                    className="px-6 py-3 rounded-xl font-black text-sm uppercase tracking-wider text-gray-600 hover:bg-gray-100 transition-all"
                                >
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmLoss}
                                    disabled={!!associatedClient && confirmText.trim().toLowerCase() !== 'perdido'}
                                    className="px-6 py-3 rounded-xl font-black text-sm uppercase tracking-wider bg-red-600 text-white hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-all shadow-lg hover:shadow-xl cursor-pointer"
                                >
                                    Confirmar Pérdida
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Erroneous / Discard Quick Modal */}
            {isErroneousModalOpen && selectedLead && (
                <div className="fixed inset-0 z-[10000] overflow-y-auto">
                    <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
                        <div className="fixed inset-0 transition-opacity bg-black/50" onClick={() => setIsErroneousModalOpen(false)} />
                        <div className="inline-block align-bottom bg-white rounded-3xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full relative z-10">
                            <div className="bg-gradient-to-br from-slate-100 to-slate-50 px-6 py-5 border-b border-slate-200">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 bg-slate-700 rounded-2xl flex items-center justify-center shadow-lg">
                                        <PhoneOff className="w-6 h-6 text-white" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-black text-slate-900">Descartar como Erróneo</h3>
                                        <p className="text-sm font-medium text-slate-500 mt-0.5">Selecciona la causa para excluirlo de agenda y campañas</p>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-white px-6 py-6 space-y-4">
                                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Contacto</p>
                                    <p className="text-base font-black text-slate-900">{selectedLead.name}</p>
                                    <p className="text-xs font-medium text-slate-500">{selectedLead.company_name || selectedLead.phone || 'Sin empresa'}</p>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                                        ¿Por qué es erróneo? <span className="text-red-500">*</span>
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {ERRONEOUS_DISCARD_REASONS.map(reason => {
                                            const active = erroneousData.reason === reason;
                                            return (
                                                <button
                                                    key={reason}
                                                    type="button"
                                                    onClick={() => {
                                                        setErroneousData(prev => ({ ...prev, reason }));
                                                        if (erroneousValidationError) setErroneousValidationError(null);
                                                    }}
                                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                                        active
                                                            ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                                                            : erroneousValidationError?.missingFields.includes('discard_reason')
                                                                ? 'bg-white text-slate-700 border-red-300 hover:border-slate-500'
                                                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                                                    }`}
                                                >
                                                    {reason}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                                        Nota breve{' '}
                                        <span className="text-slate-400 font-normal lowercase">
                                            {erroneousData.reason.toLowerCase().startsWith('otro') ? '(requerida)' : '(opcional)'}
                                        </span>
                                    </label>
                                    <textarea
                                        value={erroneousData.notes}
                                        onChange={(e) => {
                                            setErroneousData(prev => ({ ...prev, notes: e.target.value }));
                                            if (erroneousValidationError) setErroneousValidationError(null);
                                        }}
                                        placeholder="Ej: Contestó otra persona que no solicitó información / número fuera de servicio..."
                                        rows={2}
                                        className={`w-full rounded-xl border text-xs font-medium text-slate-800 bg-slate-50/50 focus:bg-white p-3 resize-none focus:outline-none focus:ring-2 focus:ring-slate-400/30 ${
                                            erroneousValidationError?.missingFields.includes('notes')
                                                ? 'border-red-500 ring-2 ring-red-200 bg-red-50/20'
                                                : 'border-slate-200'
                                        }`}
                                    />
                                </div>

                                <div className="flex items-center justify-between gap-2 flex-wrap bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                                        <Clock className="w-3 h-3 text-slate-600" /> Tiempo invertido (opcional):
                                    </span>
                                    <div className="flex items-center gap-1">
                                        {[1, 3, 5, 10].map(min => (
                                            <button
                                                key={min}
                                                type="button"
                                                onClick={() => setErroneousData(prev => ({ ...prev, duration_minutes: prev.duration_minutes === min ? '' : min }))}
                                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                                    erroneousData.duration_minutes === min
                                                        ? 'bg-slate-800 text-white border-slate-800'
                                                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                                }`}
                                            >
                                                {min}m
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="px-3 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                                    ✓ Se cerrarán automáticamente los seguimientos pendientes y no recibirá campañas de WhatsApp.
                                </div>

                                {erroneousValidationError && !erroneousValidationError.valid && (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                        <div className="min-w-0">
                                            <p className="text-xs font-black">{erroneousValidationError.title}</p>
                                            <p className="text-[11px] text-amber-800 font-medium mt-0.5 leading-snug">{erroneousValidationError.guidance}</p>
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className="bg-slate-50 px-6 py-4 flex gap-3 justify-end border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsErroneousModalOpen(false);
                                        setErroneousData({ reason: '', notes: '', action_type: 'call', duration_minutes: '' });
                                        setErroneousValidationError(null);
                                    }}
                                    className="px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider text-slate-600 hover:bg-slate-200/70 transition-all"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmErroneous}
                                    className="px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider bg-slate-800 text-white hover:bg-slate-900 transition-all shadow-md cursor-pointer"
                                >
                                    Confirmar Descarte
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Revert Client Onboarding Modal */}
            {isRevertModalOpen && selectedLead && pendingRevertStatus && associatedClient && (
                <div className="fixed inset-0 z-[10000] overflow-y-auto">
                    <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
                        <div className="fixed inset-0 transition-opacity bg-black/50" onClick={() => {
                            setIsRevertModalOpen(false);
                            setPendingRevertStatus(null);
                            setConfirmText('');
                        }} />
                        <div className="inline-block align-bottom bg-white rounded-3xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full relative z-10">
                            <div className="bg-gradient-to-br from-amber-50 to-orange-50 px-6 py-5 border-b border-amber-100">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 bg-amber-500 rounded-2xl flex items-center justify-center shadow-lg">
                                        <SlidersHorizontal className="w-6 h-6 text-white" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-black text-gray-900">Revertir Estado de Cliente</h3>
                                        <p className="text-sm font-medium text-gray-500 mt-0.5">El lead volverá a un estado previo</p>
                                    </div>
                                </div>
                            </div>
                            <div className="bg-white px-6 py-6 space-y-5">
                                <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
                                    <p className="text-xs font-bold text-blue-700 uppercase tracking-wider mb-1">Lead Actual</p>
                                    <p className="text-lg font-black text-gray-900">{selectedLead.name}</p>
                                    <div className="mt-2 flex items-center gap-2">
                                        <span className="text-xs font-bold text-gray-400">Cambio:</span>
                                        <span className="text-xs font-black px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                            {selectedLead.status}
                                        </span>
                                        <span className="text-xs font-bold text-gray-400">→</span>
                                        <span className="text-xs font-black px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                                            {STATUS_CONFIG[pendingRevertStatus]?.label || pendingRevertStatus}
                                        </span>
                                    </div>
                                </div>

                                <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-900 space-y-3">
                                    <p className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-red-800">
                                        ⚠️ ¡ADVERTENCIA: SE ELIMINARÁ EL ONBOARDING!
                                    </p>
                                    <p className="text-xs font-semibold leading-relaxed text-red-700">
                                        Este lead tiene un proceso de cliente/onboarding activo llamado <strong className="font-black">{associatedClient.nombre}</strong>.
                                        Mover este lead a <strong className="font-black">{STATUS_CONFIG[pendingRevertStatus]?.label || pendingRevertStatus}</strong> eliminará permanentemente su proceso de onboarding, sus documentos subidos y sus pagos.
                                    </p>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-red-600 block">
                                            Escribe <strong className="font-bold">{STATUS_CONFIG[pendingRevertStatus]?.label || pendingRevertStatus}</strong> para confirmar:
                                        </label>
                                        <input
                                            type="text"
                                            value={confirmText}
                                            onChange={(e) => setConfirmText(e.target.value)}
                                            placeholder={STATUS_CONFIG[pendingRevertStatus]?.label || pendingRevertStatus}
                                            className="w-full rounded-xl border border-red-200 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 text-xs font-black p-2.5 bg-white"
                                        />
                                    </div>
                                </div>
                            </div>
                            <div className="bg-gray-50 px-6 py-4 flex gap-3 justify-end border-t border-gray-100">
                                <button
                                    onClick={() => {
                                        setIsRevertModalOpen(false);
                                        setPendingRevertStatus(null);
                                        setConfirmText('');
                                    }}
                                    className="px-6 py-3 rounded-xl font-black text-sm uppercase tracking-wider text-gray-600 hover:bg-gray-100 transition-all"
                                >
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmRevert}
                                    disabled={confirmText.trim().toLowerCase() !== (STATUS_CONFIG[pendingRevertStatus]?.label || pendingRevertStatus).toLowerCase()}
                                    className="px-6 py-3 rounded-xl font-black text-sm uppercase tracking-wider bg-amber-600 text-white hover:bg-amber-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-all shadow-lg hover:shadow-xl"
                                >
                                    Confirmar Reversión
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── BULK ASSIGN MODAL ────────────────────────────────────── */}
            {isBulkAssignOpen && (
                <BulkAssignModal
                    isOpen={isBulkAssignOpen}
                    onClose={() => setIsBulkAssignOpen(false)}
                    filteredLeadIds={filteredLeads.map(l => l.id)}
                    preSelectedIds={selectedLeadIds.length > 0 ? selectedLeadIds : []}
                    teamMembers={teamMembers}
                    onSuccess={() => {
                        setSelectedLeadIds([]);
                        loadLeads();
                    }}
                />
            )}

            {/* ── WHATSAPP REACTIVATION MODAL ──────────────────────────── */}
            {isWaReactivationOpen && profile?.id && (
                <WhatsAppReactivationModal
                    isOpen={isWaReactivationOpen}
                    onClose={() => setIsWaReactivationOpen(false)}
                    leadsPool={filteredLeads.length > 0 ? filteredLeads : leads}
                    preSelectedLeadIds={selectedLeadIds}
                    initialInactivityFilter={inactivityFilter}
                    alreadyInCampaignLeadIds={Object.keys(waCampaignByLeadId)}
                    companyId={activeCompanyId}
                    currentUser={{
                        id: profile.id,
                        full_name: profile.full_name,
                        email: profile.email,
                    }}
                    defaultCampaignName={
                        inactivityFilter === 'never'
                            ? 'Reactivación Sin Seguimiento'
                            : inactivityFilter !== 'all'
                            ? `Reactivación +${inactivityFilter.replace('d', ' días')}`
                            : 'Reactivación WhatsApp'
                    }
                    onCompleted={() => {
                        loadLeads();
                        loadWaCampaignTickets();
                    }}
                    onGoToWhatsAppChat={() => {
                        setIsWaReactivationOpen(false);
                        navigate('/support/chat?filter=reactivados');
                    }}
                />
            )}

            {/* ── CONFIGURACIÓN SAAS DE CAMPOS DE FORMULARIO ────────────── */}
            <IntakeFieldSettingsModal
                isOpen={isIntakeSettingsOpen}
                onClose={() => setIsIntakeSettingsOpen(false)}
                companyId={activeCompanyId}
                userId={profile?.id}
                isAdmin={isAdmin}
                leads={leads}
                settings={intakeSettings}
                onSaved={(updated) => {
                    localStorage.removeItem('lead_manual_hidden_intake_cols');
                    setIntakeSettings(updated);
                }}
            />
        </>
    );
}
