import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/queryClient';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
    Inbox,
    Building2,
    Plus,
    Copy,
    ExternalLink,
    Search,
    Lock,
    Users,
    Send,
    Mail,
    X,
    Loader2,
    CheckCircle2,
    Eye,
    EyeOff,
    Trash2,
    FileText,
    Paperclip,
    UserPlus,
    UserCheck,
    Check,
    ChevronDown,
    ChevronRight,
    Pencil,
    Link2,
    Presentation,
    RefreshCw,
    GitMerge,
    Star,
    ThumbsUp,
    ArrowLeftRight,
    SlidersHorizontal,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../services/supabase';
import {
    CLIENT_REQUEST_STATUS_META,
    CLIENT_REQUEST_STATUS_ORDER,
    CLIENT_REQUEST_TYPE_META,
    CLIENT_REQUEST_URGENCY_META,
    computePortalSatisfactionSummary,
    detectSimilarRequestPairs,
    formatDisplayTitle,
    isNewClientRequest,
    slugifyPortalName,
    type ClientPortalAccount,
    type ClientPortalSurvey,
    type ClientPortalUser,
    type ClientRequestAttachment,
    type ClientRequestComment,
    type ClientRequestItem,
    type ClientRequestStatus,
    type ClientRequestType,
} from '../../utils/clientRequests';
import {
    clientRequestsAdminService,
    extractFilesFromClipboard,
} from '../../services/clientRequests';
import { PasteAttachmentZone } from '../../components/portal/PasteAttachmentZone';
import { CustomSelect } from '../../components/ui/CustomSelect';

const PRESET_PORTAL_MODULES = [
    'Facturación / DTE',
    'Inventario',
    'Ventas / POS',
    'Compras',
    'Contabilidad',
    'Finanzas / CxC',
    'Clientes / CRM',
    'Reportes',
    'Usuarios y Permisos',
    'Integraciones / WhatsApp',
    'App Móvil',
    'Otro',
];

const DEFAULT_SELECTED_MODULES = [
    'Facturación / DTE',
    'Inventario',
    'Reportes',
    'Usuarios y Permisos',
    'Otro',
];

function formatDateShort(iso?: string | null): string {
    if (!iso) return '—';
    try {
        const clean = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso;
        return format(new Date(clean), 'd MMM yyyy', { locale: es });
    } catch {
        return iso;
    }
}

export default function ClientRequestsHub() {
    const navigate = useNavigate();
    const { profile } = useAuth();
    const queryClient = useQueryClient();
    const drawerSeqRef = useRef(0);
    const isPlatformSuper = profile?.role === 'super_admin' || Boolean((profile as any)?.is_platform_owner);
    const companyId = useMemo(
        () => (isPlatformSuper ? localStorage.getItem('simulated_company_id') : null) || profile?.company_id || '',
        [profile?.company_id, isPlatformSuper]
    );

    const [activeTab, setActiveTab] = useState<'requests' | 'portals'>('requests');
    const [loading, setLoading] = useState(true);

    const [accounts, setAccounts] = useState<ClientPortalAccount[]>([]);
    const [portalUsers, setPortalUsers] = useState<ClientPortalUser[]>([]);
    const [requests, setRequests] = useState<ClientRequestItem[]>([]);
    const [surveys, setSurveys] = useState<ClientPortalSurvey[]>([]);
    const [staffProfiles, setStaffProfiles] = useState<Array<{ id: string; full_name: string; email?: string | null }>>([]);

    // Request filters
    const [accountFilter, setAccountFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('active');
    const [typeFilter, setTypeFilter] = useState<'all' | ClientRequestType>('all');
    const [moduleFilter, setModuleFilter] = useState<string>('all');
    const [onlyMine, setOnlyMine] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [showFiltersPopover, setShowFiltersPopover] = useState(false);
    const filtersPopoverRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!showFiltersPopover) return;
        const onDocClick = (e: MouseEvent) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest?.('[data-custom-select-portal="true"]')) return;
            if (filtersPopoverRef.current && !filtersPopoverRef.current.contains(e.target as Node)) {
                setShowFiltersPopover(false);
            }
        };
        const onEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowFiltersPopover(false);
        };
        document.addEventListener('mousedown', onDocClick);
        document.addEventListener('keydown', onEsc);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            document.removeEventListener('keydown', onEsc);
        };
    }, [showFiltersPopover]);

    const activeSecondaryFiltersCount =
        (moduleFilter !== 'all' ? 1 : 0) + (typeFilter !== 'all' ? 1 : 0) + (onlyMine ? 1 : 0);

    // Inline 1-click row triage (Responsable & Estado without opening the drawer)
    const [inlineMenu, setInlineMenu] = useState<{ reqId: string; type: 'assignee' | 'status' } | null>(null);
    const [inlineSavingId, setInlineSavingId] = useState<string | null>(null);

    useEffect(() => {
        if (!inlineMenu) return;
        const onDocClick = () => setInlineMenu(null);
        const onEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setInlineMenu(null);
        };
        window.addEventListener('click', onDocClick);
        window.addEventListener('keydown', onEsc);
        return () => {
            window.removeEventListener('click', onDocClick);
            window.removeEventListener('keydown', onEsc);
        };
    }, [inlineMenu]);

    // Duplicate consolidation & Satisfaction modals
    const [showDuplicatesModal, setShowDuplicatesModal] = useState(false);
    const [swappedPairs, setSwappedPairs] = useState<Record<string, boolean>>({});
    const [mergingPairKey, setMergingPairKey] = useState<string | null>(null);
    const [showSatisfactionModal, setShowSatisfactionModal] = useState(false);
    const [requestingSurveyId, setRequestingSurveyId] = useState<string | null>(null);

    // Selected request drawer
    const [selectedReq, setSelectedReq] = useState<ClientRequestItem | null>(null);
    const [signedReqAttachments, setSignedReqAttachments] = useState<ClientRequestAttachment[]>([]);
    const [comments, setComments] = useState<ClientRequestComment[]>([]);
    const [loadingDetail, setLoadingDetail] = useState(false);

    // Drawer edit controls
    const [editStatus, setEditStatus] = useState<ClientRequestStatus>('queued');
    const [editDueDate, setEditDueDate] = useState('');
    const [editAssignee, setEditAssignee] = useState('');
    const [editInternalNotes, setEditInternalNotes] = useState('');
    const [sendEmailOnSave, setSendEmailOnSave] = useState(true);
    const [notifyAllCompany, setNotifyAllCompany] = useState(false);
    const [customEmailNote, setCustomEmailNote] = useState('');
    const [savingReq, setSavingReq] = useState(false);

    // Staff comment composer (privacy-by-default: internal until explicitly toggled public)
    const [replyBody, setReplyBody] = useState('');
    const [replyIsInternal, setReplyIsInternal] = useState(true);
    const [replyAttachments, setReplyAttachments] = useState<ClientRequestAttachment[]>([]);
    const [replyUploadingCount, setReplyUploadingCount] = useState(0);
    const [sendingReply, setSendingReply] = useState(false);

    // New / Edit Portal Account Modal
    const [showAccountModal, setShowAccountModal] = useState(false);
    const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
    const [accName, setAccName] = useState('');
    const [accSlug, setAccSlug] = useState('');
    const [accSlugTouched, setAccSlugTouched] = useState(false);
    const [accSoftware, setAccSoftware] = useState('SIPLE');
    const [accSelectedModules, setAccSelectedModules] = useState<string[]>(DEFAULT_SELECTED_MODULES);
    const [modulesDropdownOpen, setModulesDropdownOpen] = useState(false);
    const [customModuleInput, setCustomModuleInput] = useState('');
    const [accDomains, setAccDomains] = useState('');
    const [savingAccount, setSavingAccount] = useState(false);

    // Inline add user per portal account
    const [addingUserForAccountId, setAddingUserForAccountId] = useState<string | null>(null);
    const [newUserName, setNewUserName] = useState('');
    const [newUserEmail, setNewUserEmail] = useState('');
    const [newUserRole, setNewUserRole] = useState('');
    const [savingUser, setSavingUser] = useState(false);

    // Lightbox
    const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
    const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

    type HubQueryPayload = {
        accs: ClientPortalAccount[];
        users: ClientPortalUser[];
        reqs: ClientRequestItem[];
        surveys: ClientPortalSurvey[];
        staff: Array<{ id: string; full_name: string; email?: string | null }>;
    };

    const lastSyncedAtRef = useRef<number>(0);

    const hubQuery = useQuery<HubQueryPayload>({
        queryKey: queryKeys.clientRequests.hub(companyId),
        enabled: Boolean(companyId),
        staleTime: 10 * 1000,
        refetchOnMount: 'always',
        refetchOnWindowFocus: true,
        queryFn: async () => {
            const [accsRes, usersRes, reqsRes, surveysRes, staffRes] = await Promise.allSettled([
                clientRequestsAdminService.listPortalAccounts(companyId),
                clientRequestsAdminService.listPortalUsers(companyId),
                clientRequestsAdminService.listRequests(companyId),
                clientRequestsAdminService.listSurveys(companyId),
                supabase
                    .from('profiles')
                    .select('id, full_name, email')
                    .eq('company_id', companyId)
                    .eq('is_active', true)
                    .order('full_name'),
            ]);
            if (accsRes.status === 'rejected' && reqsRes.status === 'rejected') {
                throw accsRes.reason || reqsRes.reason;
            }
            if (reqsRes.status === 'rejected') {
                toast.error((reqsRes.reason as any)?.message || 'Error al cargar solicitudes');
            }
            if (accsRes.status === 'rejected') {
                toast.error((accsRes.reason as any)?.message || 'Error al cargar empresas cliente');
            }
            return {
                accs: accsRes.status === 'fulfilled' ? accsRes.value : [],
                users: usersRes.status === 'fulfilled' ? usersRes.value : [],
                reqs: reqsRes.status === 'fulfilled' ? reqsRes.value : [],
                surveys: surveysRes.status === 'fulfilled' ? surveysRes.value : [],
                staff: staffRes.status === 'fulfilled'
                    ? ((staffRes.value.data || []) as Array<{ id: string; full_name: string; email?: string | null }>)
                    : [],
            };
        },
    });

    const patchHubCache = useCallback(
        (updater: (prev: HubQueryPayload) => HubQueryPayload) => {
            if (!companyId) return;
            queryClient.setQueryData<HubQueryPayload>(
                queryKeys.clientRequests.hub(companyId),
                (old) => {
                    const base: HubQueryPayload = old || {
                        accs: accounts,
                        users: portalUsers,
                        reqs: requests,
                        surveys,
                        staff: staffProfiles,
                    };
                    return updater(base);
                }
            );
        },
        [companyId, queryClient, accounts, portalUsers, requests, surveys, staffProfiles]
    );

    // Sync ONLY when a genuinely newer server snapshot arrives (never overwrite optimistic edits on isFetching)
    useEffect(() => {
        if (hubQuery.data && hubQuery.dataUpdatedAt > lastSyncedAtRef.current) {
            lastSyncedAtRef.current = hubQuery.dataUpdatedAt;
            setAccounts(hubQuery.data.accs);
            setPortalUsers(hubQuery.data.users);
            setRequests(hubQuery.data.reqs);
            setSurveys(hubQuery.data.surveys || []);
            setStaffProfiles(hubQuery.data.staff);
            setLoading(false);
        } else if (hubQuery.isError) {
            toast.error((hubQuery.error as any)?.message || 'Error al cargar solicitudes de clientes');
            setLoading(false);
        } else if (!hubQuery.isLoading && !hubQuery.isFetching) {
            setLoading(false);
        }
    }, [hubQuery.data, hubQuery.dataUpdatedAt, hubQuery.isError, hubQuery.error, hubQuery.isLoading, hubQuery.isFetching]);

    // Reset sync timestamp when switching company
    useEffect(() => {
        lastSyncedAtRef.current = 0;
    }, [companyId]);

    // Real-time subscription: new client submissions & Ticket chain-sync updates appear live
    useEffect(() => {
        if (!companyId) return;
        const channel = supabase
            .channel(`client-requests-hub:${companyId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'client_requests',
                    filter: `company_id=eq.${companyId}`,
                },
                () => {
                    queryClient.invalidateQueries({ queryKey: queryKeys.clientRequests.hub(companyId) });
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [companyId, queryClient]);

    const loadAll = useCallback(async () => {
        if (!companyId) return;
        await queryClient.invalidateQueries({ queryKey: queryKeys.clientRequests.hub(companyId) });
    }, [companyId, queryClient]);

    // Open request drawer & sign attachments + fetch comments (guarded against out-of-order responses)
    const openRequestDrawer = async (req: ClientRequestItem) => {
        const seq = ++drawerSeqRef.current;
        setSelectedReq(req);
        setEditStatus(req.status);
        setEditDueDate(req.due_date || '');
        setEditAssignee(req.assigned_to || '');
        setEditInternalNotes(req.internal_notes || '');
        setCustomEmailNote('');
        setReplyBody('');
        setReplyAttachments([]);
        setReplyIsInternal(true);
        setLoadingDetail(true);
        try {
            const [comms, signed] = await Promise.all([
                clientRequestsAdminService.getComments(req.id),
                clientRequestsAdminService.signAttachments(req.attachments || []),
            ]);
            if (seq !== drawerSeqRef.current) return;
            setComments(comms);
            setSignedReqAttachments(signed);
        } catch {
            if (seq !== drawerSeqRef.current) return;
            setComments([]);
            setSignedReqAttachments(req.attachments || []);
        } finally {
            if (seq === drawerSeqRef.current) {
                setLoadingDetail(false);
            }
        }
    };

    // ─── KPIs & Filtering (Scoped to selected company pill for client review calls) ─
    const selectedAccount = useMemo(
        () => (accountFilter === 'all' ? null : accounts.find(a => a.id === accountFilter) || null),
        [accounts, accountFilter]
    );

    const scopedRequests = useMemo(
        () =>
            accountFilter === 'all'
                ? requests
                : requests.filter(r => r.portal_account_id === accountFilter),
        [requests, accountFilter]
    );

    const scopedSurveys = useMemo(
        () =>
            accountFilter === 'all'
                ? surveys
                : surveys.filter(s => s.portal_account_id === accountFilter),
        [surveys, accountFilter]
    );

    // Faceted base for Module & Type counts inside Filtros popover (reflects active company, status, onlyMine & search)
    const hubFacetBaseRequests = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return scopedRequests.filter((r) => {
            if (onlyMine && profile?.id && r.assigned_to !== profile.id) return false;
            if (statusFilter === 'new_incoming') {
                if (!isNewClientRequest(r)) return false;
            } else if (statusFilter === 'active') {
                if (r.status === 'completed') return false;
            } else if (statusFilter !== 'all' && r.status !== statusFilter) {
                return false;
            }
            if (q) {
                const hay = `${r.request_code} ${r.title} ${r.description || ''} ${r.requester_name} ${r.requester_email} ${r.portal_account?.name || ''} ${r.module_name || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [scopedRequests, onlyMine, profile?.id, statusFilter, searchTerm]);

    const hubModuleCounts = useMemo(() => {
        const map = new Map<string, number>();
        let total = 0;
        hubFacetBaseRequests.forEach((r) => {
            if (typeFilter !== 'all' && r.request_type !== typeFilter) return;
            total += 1;
            if (r.module_name) {
                map.set(r.module_name, (map.get(r.module_name) || 0) + 1);
            }
        });
        return { map, total };
    }, [hubFacetBaseRequests, typeFilter]);

    const hubTypeCounts = useMemo(() => {
        let all = 0;
        let bug = 0;
        let feature = 0;
        hubFacetBaseRequests.forEach((r) => {
            if (moduleFilter !== 'all' && (r.module_name || '') !== moduleFilter) return;
            all += 1;
            if (r.request_type === 'bug') bug += 1;
            else if (r.request_type === 'feature') feature += 1;
        });
        return { all, bug, feature };
    }, [hubFacetBaseRequests, moduleFilter]);

    const hubModuleOptions = useMemo(() => {
        const set = new Set<string>();
        if (selectedAccount?.modules) {
            selectedAccount.modules.forEach((m) => {
                if (m) set.add(m);
            });
        }
        scopedRequests.forEach((r) => {
            if (r.module_name) set.add(r.module_name);
        });
        return Array.from(set).sort((a, b) => {
            const diff = (hubModuleCounts.map.get(b) || 0) - (hubModuleCounts.map.get(a) || 0);
            return diff !== 0 ? diff : a.localeCompare(b);
        });
    }, [selectedAccount?.modules, scopedRequests, hubModuleCounts]);

    const duplicatePairs = useMemo(
        () => detectSimilarRequestPairs(scopedRequests),
        [scopedRequests]
    );

    const satisfactionSummary = useMemo(
        () => computePortalSatisfactionSummary(scopedRequests, scopedSurveys),
        [scopedRequests, scopedSurveys]
    );

    const kpis = useMemo(() => {
        return {
            nuevas: scopedRequests.filter(r => isNewClientRequest(r)).length,
            queued: scopedRequests.filter(r => r.status === 'queued').length,
            in_review: scopedRequests.filter(r => r.status === 'in_review').length,
            in_progress: scopedRequests.filter(r => r.status === 'in_progress').length,
            waiting: scopedRequests.filter(r => r.status === 'waiting_client').length,
            approval: scopedRequests.filter(r => r.status === 'ready_for_approval').length,
            completed: scopedRequests.filter(r => r.status === 'completed').length,
        };
    }, [scopedRequests]);

    const handleMergePair = async (duplicateId: string, primaryId: string, pairKey: string) => {
        setMergingPairKey(pairKey);
        try {
            const res = await clientRequestsAdminService.mergeDuplicateRequest(duplicateId, primaryId);
            toast.success(`${res.duplicate_code} consolidada dentro de ${res.primary_code}`);
            await loadAll();
        } catch (err: any) {
            toast.error(err.message || 'No se pudo consolidar las solicitudes.');
        } finally {
            setMergingPairKey(null);
        }
    };

    const handleRequestSurveyForAccount = async (acc: ClientPortalAccount) => {
        setRequestingSurveyId(acc.id);
        try {
            const ts = await clientRequestsAdminService.requestClientSurvey(acc.id);
            setAccounts(prev =>
                prev.map(a => (a.id === acc.id ? { ...a, survey_requested_at: ts } : a))
            );
            toast.success(`Invitación a encuesta 5★ activada en el portal de ${acc.name}`);
        } catch (err: any) {
            toast.error(err.message || 'No se pudo activar la invitación de encuesta.');
        } finally {
            setRequestingSurveyId(null);
        }
    };

    const filteredRequests = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        const statusOrderWeight: Record<ClientRequestStatus, number> = {
            ready_for_approval: 0,
            waiting_client: 1,
            in_progress: 2,
            in_review: 3,
            queued: 4,
            completed: 5,
        };

        return requests
            .filter(r => {
                if (accountFilter !== 'all' && r.portal_account_id !== accountFilter) return false;
                if (onlyMine && profile?.id && r.assigned_to !== profile.id) return false;
                if (typeFilter !== 'all' && r.request_type !== typeFilter) return false;
                if (moduleFilter !== 'all' && (r.module_name || '') !== moduleFilter) return false;
                if (statusFilter === 'new_incoming') {
                    if (!isNewClientRequest(r)) return false;
                } else if (statusFilter === 'active') {
                    if (r.status === 'completed') return false;
                } else if (statusFilter !== 'all' && r.status !== statusFilter) {
                    return false;
                }
                if (q) {
                    const hay = `${r.request_code} ${r.title} ${r.description || ''} ${r.requester_name} ${r.requester_email} ${r.portal_account?.name || ''} ${r.module_name || ''}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            })
            .sort((a, b) => {
                const wa = statusOrderWeight[a.status] ?? 9;
                const wb = statusOrderWeight[b.status] ?? 9;
                if (wa !== wb) return wa - wb;
                if (a.status === 'queued' && b.status === 'queued') {
                    return a.client_priority_rank - b.client_priority_rank;
                }
                return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
            });
    }, [requests, accountFilter, onlyMine, profile?.id, statusFilter, typeFilter, moduleFilter, searchTerm]);

    // ─── Inline 1-Click Row Triage (Responsable & Estado) ─────────────────────
    const handleQuickInlineUpdate = async (
        req: ClientRequestItem,
        patch: { assigned_to?: string | null; status?: ClientRequestStatus }
    ) => {
        setInlineMenu(null);
        const assigneeChanged = patch.assigned_to !== undefined && (patch.assigned_to || null) !== (req.assigned_to || null);
        const statusChanged = patch.status !== undefined && patch.status !== req.status;
        if (!assigneeChanged && !statusChanged) return;

        const prevReq = req;
        const nextAssigneeId = assigneeChanged ? (patch.assigned_to || null) : req.assigned_to;
        const nextProfile = nextAssigneeId
            ? staffProfiles.find(s => s.id === nextAssigneeId) || null
            : null;
        const optimistic: ClientRequestItem = {
            ...req,
            ...(assigneeChanged
                ? {
                      assigned_to: nextAssigneeId,
                      assigned_profile: nextProfile
                          ? { id: nextProfile.id, full_name: nextProfile.full_name, avatar_url: null }
                          : null,
                  }
                : {}),
            ...(statusChanged && patch.status ? { status: patch.status } : {}),
        };

        setInlineSavingId(req.id);
        setRequests(prev => prev.map(r => (r.id === req.id ? optimistic : r)));
        patchHubCache(prev => ({
            ...prev,
            reqs: prev.reqs.map(r => (r.id === req.id ? optimistic : r)),
        }));
        if (selectedReq?.id === req.id) {
            setSelectedReq(optimistic);
            if (assigneeChanged) setEditAssignee(nextAssigneeId || '');
            if (statusChanged && patch.status) setEditStatus(patch.status);
        }

        try {
            const updated = await clientRequestsAdminService.updateRequest(req.id, {
                ...(assigneeChanged ? { assigned_to: nextAssigneeId } : {}),
                ...(statusChanged && patch.status ? { status: patch.status } : {}),
            });
            const merged: ClientRequestItem = {
                ...optimistic,
                ...updated,
                portal_account: updated.portal_account || prevReq.portal_account,
                assigned_profile: optimistic.assigned_profile,
            };
            setRequests(prev => prev.map(r => (r.id === req.id ? merged : r)));
            patchHubCache(prev => ({
                ...prev,
                reqs: prev.reqs.map(r => (r.id === req.id ? merged : r)),
            }));
            if (selectedReq?.id === req.id) {
                setSelectedReq(merged);
            }
            if (statusChanged && patch.status) {
                try {
                    await clientRequestsAdminService.addStaffComment({
                        company_id: req.company_id || companyId,
                        request_id: req.id,
                        author_name: profile?.full_name || 'Soporte',
                        author_email: profile?.email || null,
                        body: `Estado actualizado a "${CLIENT_REQUEST_STATUS_META[patch.status].clientLabel}"`,
                        is_internal: false,
                    });
                } catch {
                    // Non-blocking audit log
                }
                toast.success(`${req.request_code} → ${CLIENT_REQUEST_STATUS_META[patch.status].label}`, {
                    duration: 1800,
                });
            } else if (assigneeChanged) {
                toast.success(
                    nextProfile
                        ? `${req.request_code} asignada a ${nextProfile.full_name}`
                        : `${req.request_code} sin asignar`,
                    { duration: 1800 }
                );
            }
        } catch (err: any) {
            setRequests(prev => prev.map(r => (r.id === req.id ? prevReq : r)));
            patchHubCache(prev => ({
                ...prev,
                reqs: prev.reqs.map(r => (r.id === req.id ? prevReq : r)),
            }));
            if (selectedReq?.id === req.id) {
                setSelectedReq(prevReq);
            }
            toast.error(err.message || 'No se pudo guardar el cambio rápido.');
        } finally {
            setInlineSavingId(null);
        }
    };

    // ─── Save Request Update + Optional Resend Email Notification ──────────────
    const handleSaveRequestUpdate = async () => {
        if (!selectedReq) return;
        const statusChanged = editStatus !== selectedReq.status;
        const dueChanged = (editDueDate || null) !== (selectedReq.due_date || null);
        const noteText = customEmailNote.trim();
        const reqCompanyId = selectedReq.company_id || companyId;
        setSavingReq(true);
        try {
            const updated = await clientRequestsAdminService.updateRequest(selectedReq.id, {
                status: editStatus,
                due_date: editDueDate || null,
                assigned_to: editAssignee || null,
                internal_notes: editInternalNotes.trim() || null,
            });

            const assignedProfile = editAssignee
                ? staffProfiles.find(s => s.id === editAssignee) || null
                : null;
            const merged: ClientRequestItem = {
                ...selectedReq,
                ...updated,
                portal_account: updated.portal_account || selectedReq.portal_account,
                assigned_profile: assignedProfile
                    ? { id: assignedProfile.id, full_name: assignedProfile.full_name, avatar_url: null }
                    : null,
            };

            // Commit immediately to local state AND React Query cache so tab-switch never reverts it
            setSelectedReq(merged);
            setEditStatus(merged.status);
            setEditDueDate(merged.due_date || '');
            setEditAssignee(merged.assigned_to || '');
            setRequests(prev => prev.map(r => (r.id === merged.id ? merged : r)));
            patchHubCache(prev => ({
                ...prev,
                reqs: prev.reqs.map(r => (r.id === merged.id ? merged : r)),
            }));
            setCustomEmailNote('');

            // Log visible system comment if status, due_date, or custom client note changed
            if (statusChanged || dueChanged || noteText) {
                const parts: string[] = [];
                if (statusChanged) {
                    parts.push(`Estado actualizado a "${CLIENT_REQUEST_STATUS_META[editStatus].clientLabel}"`);
                }
                if (dueChanged) {
                    parts.push(
                        editDueDate
                            ? `Fecha tentativa de entrega: ${formatDateShort(editDueDate)}`
                            : 'Fecha tentativa de entrega removida'
                    );
                }
                if (noteText) {
                    parts.push(noteText);
                }
                try {
                    await clientRequestsAdminService.addStaffComment({
                        company_id: reqCompanyId,
                        request_id: selectedReq.id,
                        author_name: profile?.full_name || 'Soporte',
                        author_email: profile?.email || null,
                        body: parts.join('\n'),
                        is_internal: false,
                    });
                } catch (commErr: any) {
                    console.warn('[ClientRequestsHub] Comment log failed after save:', commErr);
                }
            }

            let emailToast = 'Solicitud actualizada ✓';
            if (sendEmailOnSave && (statusChanged || dueChanged || noteText)) {
                try {
                    const notifyRes = await clientRequestsAdminService.notifyClientStatusChange({
                        requestId: selectedReq.id,
                        notifyAllCompanyUsers: notifyAllCompany,
                        customMessage: noteText || undefined,
                    });
                    if (notifyRes.sent) {
                        emailToast = `Actualizado y correo enviado a ${notifyRes.recipients.length} destinatario(s)`;
                    } else if (notifyRes.error) {
                        toast.error(`Actualizado, pero el correo falló: ${notifyRes.error}`);
                        emailToast = '';
                    }
                } catch (mailErr: any) {
                    toast.error(`Actualizado, pero no se pudo enviar correo: ${mailErr.message}`);
                    emailToast = '';
                }
            }

            if (emailToast) toast.success(emailToast);

            const freshComments = await clientRequestsAdminService.getComments(selectedReq.id);
            setComments(freshComments);
            void loadAll();
        } catch (err: any) {
            toast.error(err.message || 'Error al actualizar solicitud');
        } finally {
            setSavingReq(false);
        }
    };

    // ─── Staff Reply / Internal Note with Ctrl+V ──────────────────────────────
    const uploadStaffFiles = async (files: File[]) => {
        if (!selectedReq || files.length === 0) return;
        setReplyUploadingCount(c => c + files.length);
        for (const f of files) {
            try {
                const att = await clientRequestsAdminService.uploadStaffFile(
                    selectedReq.portal_account_id,
                    f,
                    profile?.full_name || 'Soporte'
                );
                setReplyAttachments(prev => [...prev, att]);
            } catch (err: any) {
                toast.error(err.message || `Error al subir ${f.name}`);
            } finally {
                setReplyUploadingCount(c => Math.max(0, c - 1));
            }
        }
    };

    const handleReplyPaste = (e: React.ClipboardEvent) => {
        const files = extractFilesFromClipboard(e.clipboardData);
        if (files.length > 0) {
            e.preventDefault();
            uploadStaffFiles(files);
        }
    };

    const handleSendStaffReply = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedReq) return;
        if (!replyBody.trim() && replyAttachments.length === 0) return;
        setSendingReply(true);
        try {
            await clientRequestsAdminService.addStaffComment({
                company_id: selectedReq.company_id || companyId,
                request_id: selectedReq.id,
                author_name: profile?.full_name || 'Soporte',
                author_email: profile?.email || null,
                body: replyBody.trim(),
                is_internal: replyIsInternal,
                attachments: replyAttachments,
            });
            setReplyBody('');
            setReplyAttachments([]);
            const fresh = await clientRequestsAdminService.getComments(selectedReq.id);
            setComments(fresh);
            toast.success(replyIsInternal ? 'Nota interna guardada' : 'Respuesta enviada al cliente');
        } catch (err: any) {
            toast.error(err.message || 'Error al guardar comentario');
        } finally {
            setSendingReply(false);
        }
    };

    const openNewAccountModal = () => {
        setEditingAccountId(null);
        setAccName('');
        setAccSlug('');
        setAccSlugTouched(false);
        setAccSoftware('SIPLE');
        setAccSelectedModules([...DEFAULT_SELECTED_MODULES]);
        setModulesDropdownOpen(false);
        setCustomModuleInput('');
        setAccDomains('');
        setShowAccountModal(true);
    };

    const openEditAccountModal = (acc: ClientPortalAccount) => {
        setEditingAccountId(acc.id);
        setAccName(acc.name);
        setAccSlug(acc.slug);
        setAccSlugTouched(true);
        setAccSoftware(acc.software_name || 'SIPLE');
        setAccSelectedModules(
            Array.isArray(acc.modules) && acc.modules.length > 0
                ? [...acc.modules]
                : [...DEFAULT_SELECTED_MODULES]
        );
        setModulesDropdownOpen(false);
        setCustomModuleInput('');
        setAccDomains((acc.allowed_domains || []).join(', '));
        setShowAccountModal(true);
    };

    const togglePortalModule = (mod: string) => {
        setAccSelectedModules(prev =>
            prev.includes(mod) ? prev.filter(m => m !== mod) : [...prev, mod]
        );
    };

    const handleAddCustomModule = () => {
        const clean = customModuleInput.trim();
        if (!clean) return;
        if (!accSelectedModules.includes(clean)) {
            setAccSelectedModules(prev => [...prev, clean]);
        }
        setCustomModuleInput('');
    };

    const allModuleOptions = useMemo(() => {
        const set = new Set<string>(PRESET_PORTAL_MODULES);
        accSelectedModules.forEach(m => set.add(m));
        return Array.from(set);
    }, [accSelectedModules]);

    // ─── Create / Update Portal Account & Users ───────────────────────────────
    const handleSaveAccount = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!companyId) return;
        const cleanSlug = slugifyPortalName(accSlug || accName);
        if (!accName.trim() || !cleanSlug) {
            toast.error('Ingresa el nombre de la empresa y un identificador URL válido.');
            return;
        }
        setSavingAccount(true);
        try {
            const modulesList = accSelectedModules.length > 0 ? accSelectedModules : ['General'];
            const domainsList = accDomains
                .split(',')
                .map(s => s.trim().toLowerCase().replace(/^@/, ''))
                .filter(Boolean);

            if (editingAccountId) {
                const updated = await clientRequestsAdminService.updatePortalAccount(editingAccountId, {
                    name: accName.trim(),
                    slug: cleanSlug,
                    software_name: accSoftware.trim() || 'Sistema',
                    modules: modulesList,
                    allowed_domains: domainsList,
                });
                setAccounts(prev => {
                    const next = prev.map(a => (a.id === updated.id ? updated : a)).sort((a, b) => a.name.localeCompare(b.name));
                    patchHubCache(p => ({ ...p, accs: next }));
                    return next;
                });
                toast.success(`Portal actualizado para ${updated.name}`);
            } else {
                const created = await clientRequestsAdminService.createPortalAccount({
                    company_id: companyId,
                    name: accName.trim(),
                    slug: cleanSlug,
                    software_name: accSoftware.trim() || 'Sistema',
                    modules: modulesList,
                    allowed_domains: domainsList,
                });
                setAccounts(prev => {
                    const next = [...prev, created].sort((a, b) => a.name.localeCompare(b.name));
                    patchHubCache(p => ({ ...p, accs: next }));
                    return next;
                });
                toast.success(`Portal creado para ${created.name}`);
            }
            setShowAccountModal(false);
            setEditingAccountId(null);
            setModulesDropdownOpen(false);
        } catch (err: any) {
            toast.error(err.message?.includes('unique') ? 'Ese enlace URL ya existe. Prueba otro.' : err.message || 'Error al guardar empresa cliente');
        } finally {
            setSavingAccount(false);
        }
    };

    const handleAddPortalUser = async (accountId: string) => {
        if (!newUserName.trim() || !newUserEmail.trim().includes('@')) {
            toast.error('Ingresa nombre y correo válido.');
            return;
        }
        setSavingUser(true);
        try {
            const created = await clientRequestsAdminService.addPortalUser({
                company_id: companyId,
                portal_account_id: accountId,
                full_name: newUserName.trim(),
                email: newUserEmail.trim().toLowerCase(),
                role_label: newUserRole.trim() || null,
            });
            setPortalUsers(prev => {
                const next = [...prev, created];
                patchHubCache(p => ({ ...p, users: next }));
                return next;
            });
            setNewUserName('');
            setNewUserEmail('');
            setNewUserRole('');
            setAddingUserForAccountId(null);
            toast.success(`${created.full_name} autorizado en el portal`);
        } catch (err: any) {
            toast.error(err.message?.includes('unique') ? 'Ese correo ya está registrado en esta empresa.' : err.message || 'Error al agregar usuario');
        } finally {
            setSavingUser(false);
        }
    };

    const copyPortalUrl = async (slug: string) => {
        const url = `${window.location.origin}/portal/solicitudes/${slug}`;
        try {
            await navigator.clipboard.writeText(url);
            setCopiedSlug(slug);
            toast.success('Enlace del portal copiado');
            setTimeout(() => setCopiedSlug(null), 2000);
        } catch {
            toast.error('No se pudo copiar al portapapeles');
        }
    };

    return (
        <div className="max-w-[1440px] mx-auto space-y-3">
            {/* Row 1: Compact Lean Page Header */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/90 text-slate-700 flex items-center justify-center shadow-[0_1px_2px_rgba(15,23,42,0.04)] shrink-0">
                        <Inbox className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                            Solicitudes de Clientes
                        </h1>
                        <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium">
                            <Link2 className="w-3 h-3 text-slate-400" />
                            Sincronizado con <strong className="text-slate-600 font-semibold">Tickets</strong> y <strong className="text-slate-600 font-semibold">Atrasados</strong>
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 border border-slate-200/70">
                        <button
                            type="button"
                            onClick={() => setActiveTab('requests')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                activeTab === 'requests'
                                    ? 'bg-white text-slate-900 shadow-2xs'
                                    : 'text-slate-500 hover:text-slate-900'
                            }`}
                        >
                            <Inbox className="w-3.5 h-3.5" />
                            Bandeja
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('portals')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                activeTab === 'portals'
                                    ? 'bg-white text-slate-900 shadow-2xs'
                                    : 'text-slate-500 hover:text-slate-900'
                            }`}
                        >
                            <Building2 className="w-3.5 h-3.5" />
                            <span>Portales</span>
                            <span className="px-1.5 rounded bg-slate-200/70 text-slate-600 text-[10px] font-semibold tabular-nums">
                                {accounts.length}
                            </span>
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => void loadAll()}
                        disabled={hubQuery.isFetching}
                        title="Actualizar bandeja"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer disabled:opacity-60"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${hubQuery.isFetching ? 'animate-spin text-sky-600' : ''}`} />
                    </button>

                    <button
                        type="button"
                        onClick={openNewAccountModal}
                        className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Nueva Empresa
                    </button>
                </div>
            </div>

            {activeTab === 'requests' ? (
                <>
                    {/* Row 2: Unified Lean Command Bar (Luxury minimalist enterprise aesthetic) */}
                    <div
                        data-testid="hub-lean-command-bar"
                        className="bg-white border border-slate-200/75 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.025),0_4px_14px_rgba(15,23,42,0.02)] overflow-visible"
                    >
                        {/* Band A: Client Quick Switcher + Smart Contextual Signals */}
                        {accounts.length > 0 && (
                            <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100">
                                <div className="flex flex-wrap items-center gap-1 min-w-0">
                                    <button
                                        type="button"
                                        onClick={() => setAccountFilter('all')}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                                            accountFilter === 'all'
                                                ? 'bg-sky-50 text-sky-900 font-semibold ring-1 ring-inset ring-sky-200/80'
                                                : 'text-slate-500 font-medium hover:bg-slate-100/80 hover:text-slate-900'
                                        }`}
                                    >
                                        <span>Todas</span>
                                        <span className={`text-[11px] tabular-nums ${
                                            accountFilter === 'all'
                                                ? 'text-sky-700 font-semibold'
                                                : 'text-slate-400'
                                        }`}>
                                            {requests.filter(r => r.status !== 'completed').length}
                                        </span>
                                    </button>
                                    {accounts.map((acc) => {
                                        const openCount = requests.filter(
                                            r => r.portal_account_id === acc.id && r.status !== 'completed'
                                        ).length;
                                        const newCount = requests.filter(
                                            r => r.portal_account_id === acc.id && isNewClientRequest(r)
                                        ).length;
                                        const active = accountFilter === acc.id;
                                        return (
                                            <button
                                                key={acc.id}
                                                type="button"
                                                onClick={() => setAccountFilter(active ? 'all' : acc.id)}
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                                                    active
                                                        ? 'bg-sky-50 text-sky-900 font-semibold ring-1 ring-inset ring-sky-200/80'
                                                        : 'text-slate-500 font-medium hover:bg-slate-100/80 hover:text-slate-900'
                                                }`}
                                            >
                                                <span>{acc.name}</span>
                                                <span className={`text-[11px] tabular-nums ${
                                                    active
                                                        ? 'text-sky-700 font-semibold'
                                                        : 'text-slate-400'
                                                }`}>
                                                    {openCount}
                                                </span>
                                                {newCount > 0 && (
                                                    <span
                                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[10px] font-medium"
                                                        title={`${newCount} solicitud(es) nueva(s) sin atender`}
                                                    >
                                                        <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                                                        {newCount} {newCount === 1 ? 'nueva' : 'nuevas'}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                    {duplicatePairs.length > 0 && (
                                        <button
                                            type="button"
                                            data-testid="hub-duplicates-btn"
                                            onClick={() => setShowDuplicatesModal(true)}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50/70 hover:bg-amber-50 text-amber-800 text-[11.5px] font-medium transition-colors cursor-pointer"
                                            title="Solicitudes similares detectadas para consolidar y evitar doble trabajo"
                                        >
                                            <GitMerge className="w-3 h-3 text-amber-600" />
                                            <span>Similares</span>
                                            <span className="font-semibold tabular-nums text-amber-900">
                                                {duplicatePairs.length}
                                            </span>
                                        </button>
                                    )}

                                    {(satisfactionSummary.ratedDeliveries > 0 || satisfactionSummary.surveyCount > 0) && (
                                        <button
                                            type="button"
                                            data-testid="hub-satisfaction-btn"
                                            onClick={() => setShowSatisfactionModal(true)}
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                                                satisfactionSummary.lowRatingAlerts > 0
                                                    ? 'bg-rose-50 text-rose-700 hover:bg-rose-100/70'
                                                    : 'bg-slate-100/80 text-slate-700 hover:bg-slate-100'
                                            }`}
                                            title="Ver calificaciones de entregas y encuestas 5 preguntas"
                                        >
                                            <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                            {satisfactionSummary.avgDeliveryCsat !== null
                                                ? `${satisfactionSummary.avgDeliveryCsat}★ CSAT`
                                                : `${satisfactionSummary.avgSurveyStars}★ Servicio`}
                                            {satisfactionSummary.npsScore !== null && (
                                                <span className="text-[10.5px] font-semibold text-slate-600">
                                                    · NPS {satisfactionSummary.npsScore}
                                                </span>
                                            )}
                                        </button>
                                    )}

                                    {selectedAccount && (
                                        <>
                                            <button
                                                type="button"
                                                data-testid="hub-request-survey-btn"
                                                disabled={requestingSurveyId === selectedAccount.id}
                                                onClick={() => handleRequestSurveyForAccount(selectedAccount)}
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                                                    selectedAccount.survey_requested_at
                                                        ? 'bg-sky-50 text-sky-800 hover:bg-sky-100/70'
                                                        : 'bg-slate-100/80 hover:bg-slate-200/70 text-slate-700'
                                                }`}
                                                title="Muestra una invitación amable en el portal del cliente para responder la encuesta de 5 preguntas"
                                            >
                                                <Star className="w-3 h-3 text-amber-500" />
                                                {selectedAccount.survey_requested_at ? 'Encuesta activa' : 'Pedir encuesta 5★'}
                                            </button>
                                            <a
                                                href={`/portal/solicitudes/${selectedAccount.slug}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-medium transition-colors shrink-0"
                                                title="Abre la vista limpia exclusiva de este cliente para compartir pantalla en reunión"
                                            >
                                                <Presentation className="w-3 h-3 text-slate-300" />
                                                Modo Reunión
                                            </a>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Band B: 1-Click Status Tabs + Compact Search + Secondary Filters Popover */}
                        <div className="px-4 py-2 bg-[#FAFBFD] rounded-b-2xl flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-0.5">
                                <button
                                    type="button"
                                    onClick={() => setStatusFilter('active')}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] transition-all cursor-pointer ${
                                        statusFilter === 'active'
                                            ? 'bg-white text-slate-900 font-semibold shadow-2xs ring-1 ring-slate-200/80'
                                            : 'text-slate-500 font-medium hover:bg-white/80 hover:text-slate-900'
                                    }`}
                                >
                                    <span>Activas</span>
                                    <span className={`tabular-nums text-[11px] ${
                                        statusFilter === 'active' ? 'text-slate-700 font-semibold' : 'text-slate-400'
                                    }`}>
                                        {scopedRequests.filter(r => r.status !== 'completed').length}
                                    </span>
                                </button>

                                {kpis.nuevas > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter(prev => (prev === 'new_incoming' ? 'active' : 'new_incoming'))}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] transition-all cursor-pointer ${
                                            statusFilter === 'new_incoming'
                                                ? 'bg-teal-50 text-teal-900 font-semibold ring-1 ring-teal-200/80'
                                                : 'text-slate-500 font-medium hover:bg-white/80 hover:text-slate-900'
                                        }`}
                                        title="Solicitudes recién llegadas en las últimas 24h sin asignar ni gestionar"
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                                        <span>Nuevas</span>
                                        <span className="font-semibold tabular-nums text-[11px] text-teal-700">
                                            {kpis.nuevas}
                                        </span>
                                    </button>
                                )}

                                {[
                                    { label: 'En cola', value: kpis.queued, dot: 'bg-slate-400', key: 'queued', isCheck: false },
                                    ...(kpis.in_review > 0
                                        ? [{ label: 'Revisión', value: kpis.in_review, dot: 'bg-sky-500', key: 'in_review', isCheck: false }]
                                        : []),
                                    { label: 'En progreso', value: kpis.in_progress, dot: 'bg-blue-500', key: 'in_progress', isCheck: false },
                                    ...(kpis.waiting > 0
                                        ? [{ label: 'Esperando', value: kpis.waiting, dot: 'bg-amber-500', key: 'waiting_client', isCheck: false }]
                                        : []),
                                    { label: 'Por aprobar', value: kpis.approval, dot: 'bg-teal-500', key: 'ready_for_approval', isCheck: false },
                                    { label: 'Completadas', value: kpis.completed, dot: 'bg-emerald-500', key: 'completed', isCheck: true },
                                ].map((k) => {
                                    const selected = statusFilter === k.key;
                                    return (
                                        <button
                                            key={k.key}
                                            type="button"
                                            onClick={() => setStatusFilter(prev => (prev === k.key ? 'active' : k.key))}
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] transition-all cursor-pointer ${
                                                selected
                                                    ? 'bg-white text-slate-900 font-semibold shadow-2xs ring-1 ring-slate-200/80'
                                                    : 'text-slate-500 font-medium hover:bg-white/80 hover:text-slate-900'
                                            }`}
                                        >
                                            {k.isCheck ? (
                                                <Check className="w-3 h-3 text-emerald-600" />
                                            ) : (
                                                <span className={`w-1.5 h-1.5 rounded-full ${k.dot}`} />
                                            )}
                                            <span>{k.label}</span>
                                            <span className={`tabular-nums text-[11px] ${
                                                selected ? 'text-slate-900 font-semibold' : 'text-slate-400'
                                            }`}>
                                                {k.value}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Right: Search + Secondary Filters Popover */}
                            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto justify-end">
                                {moduleFilter !== 'all' && (
                                    <button
                                        type="button"
                                        onClick={() => setModuleFilter('all')}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800 text-[11px] font-medium cursor-pointer hover:bg-sky-100/80"
                                        title="Quitar filtro de módulo"
                                    >
                                        <span className="max-w-[120px] truncate">{moduleFilter}</span>
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                                {typeFilter !== 'all' && (
                                    <button
                                        type="button"
                                        onClick={() => setTypeFilter('all')}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800 text-[11px] font-medium cursor-pointer hover:bg-sky-100/80"
                                        title="Quitar filtro de tipo"
                                    >
                                        <span>{typeFilter === 'bug' ? 'Solo Errores' : 'Solo Mejoras'}</span>
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                                {onlyMine && (
                                    <button
                                        type="button"
                                        onClick={() => setOnlyMine(false)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 text-sky-800 text-[11px] font-medium cursor-pointer hover:bg-sky-100/80"
                                        title="Quitar filtro Mis asignadas"
                                    >
                                        <span>Mis asignadas</span>
                                        <X className="w-3 h-3" />
                                    </button>
                                )}

                                <div className="relative flex-1 sm:flex-initial sm:w-56 lg:w-64">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        placeholder="Buscar código, título o detalle..."
                                        className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-slate-200/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/10 focus:border-slate-300 placeholder:text-slate-400"
                                    />
                                    {searchTerm && (
                                        <button
                                            type="button"
                                            onClick={() => setSearchTerm('')}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                            title="Limpiar búsqueda"
                                        >
                                            <X className="w-3 h-3" />
                                        </button>
                                    )}
                                </div>

                                <div className="relative" ref={filtersPopoverRef}>
                                    <button
                                        type="button"
                                        data-testid="hub-filters-popover-btn"
                                        onClick={() => setShowFiltersPopover(v => !v)}
                                        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
                                            showFiltersPopover || activeSecondaryFiltersCount > 0
                                                ? 'bg-sky-50 border-sky-200/90 text-sky-800 font-semibold'
                                                : 'bg-white border-slate-200/80 text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                                        }`}
                                    >
                                        <SlidersHorizontal className="w-3.5 h-3.5" />
                                        <span>Filtros</span>
                                        {activeSecondaryFiltersCount > 0 && (
                                            <span className="px-1.5 py-0.2 rounded-full bg-sky-600 text-white text-[10px] font-bold tabular-nums">
                                                {activeSecondaryFiltersCount}
                                            </span>
                                        )}
                                    </button>

                                    {showFiltersPopover && (
                                        <div
                                            data-testid="hub-filters-popover"
                                            className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-lg p-3.5 z-[90] space-y-3"
                                        >
                                            <div className="flex items-center justify-between">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                                    Filtros adicionales
                                                </p>
                                                {activeSecondaryFiltersCount > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setModuleFilter('all');
                                                            setTypeFilter('all');
                                                            setOnlyMine(false);
                                                        }}
                                                        className="text-[11px] font-semibold text-sky-600 hover:text-sky-800 cursor-pointer"
                                                    >
                                                        Limpiar
                                                    </button>
                                                )}
                                            </div>

                                            {hubModuleOptions.length >= 2 && (
                                                <div data-testid="hub-module-filter">
                                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                        Módulo / Área
                                                    </label>
                                                    <CustomSelect
                                                        value={moduleFilter}
                                                        onChange={setModuleFilter}
                                                        searchable={hubModuleOptions.length >= 7}
                                                        buttonClassName="w-full h-8 flex items-center justify-between gap-2 bg-slate-50/80 border border-slate-200 hover:border-sky-400 rounded-xl px-2.5 text-xs text-left transition-all cursor-pointer"
                                                        options={[
                                                            { value: 'all', label: 'Todos los módulos', badge: hubModuleCounts.total },
                                                            ...hubModuleOptions.map(mod => ({
                                                                value: mod,
                                                                label: mod,
                                                                badge: hubModuleCounts.map.get(mod) || 0,
                                                            })),
                                                        ]}
                                                    />
                                                </div>
                                            )}

                                            <div>
                                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                                    Tipo de solicitud
                                                </label>
                                                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-slate-100">
                                                    {(
                                                        [
                                                            ['all', 'Todas', hubTypeCounts.all],
                                                            ['bug', 'Errores', hubTypeCounts.bug],
                                                            ['feature', 'Mejoras', hubTypeCounts.feature],
                                                        ] as const
                                                    ).map(([val, lbl, cnt]) => (
                                                        <button
                                                            key={val}
                                                            type="button"
                                                            onClick={() => setTypeFilter(val)}
                                                            className={`inline-flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                                                                typeFilter === val
                                                                    ? 'bg-white text-slate-900 shadow-2xs'
                                                                    : 'text-slate-600 hover:text-slate-900'
                                                            }`}
                                                        >
                                                            <span>{lbl}</span>
                                                            <span className={`text-[10px] font-semibold tabular-nums ${typeFilter === val ? 'text-sky-600' : 'text-slate-400'}`}>
                                                                {cnt}
                                                            </span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="pt-2 border-t border-slate-100 space-y-2">
                                                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={onlyMine}
                                                        onChange={(e) => setOnlyMine(e.target.checked)}
                                                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                                                    />
                                                    Solo mis asignadas
                                                </label>
                                                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                                                    <input
                                                        type="checkbox"
                                                        data-testid="hub-include-completed-toggle"
                                                        checked={statusFilter === 'all'}
                                                        onChange={(e) => setStatusFilter(e.target.checked ? 'all' : 'active')}
                                                        className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                                                    />
                                                    Incluir completadas (historial total)
                                                </label>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Requests List */}
                    {loading ? (
                        <div className="bg-white border border-slate-200 rounded-2xl p-16 flex justify-center">
                            <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
                        </div>
                    ) : filteredRequests.length === 0 ? (
                        <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-12 text-center">
                            <p className="text-sm font-bold text-slate-700">
                                {accounts.length === 0
                                    ? 'Crea tu primera empresa cliente para generar su portal externo'
                                    : 'No hay solicitudes que coincidan con los filtros'}
                            </p>
                            <p className="text-xs text-slate-400 mt-1">
                                Tus clientes enviarán errores y mejoras directo desde su enlace y aquí los gestionas en orden de prioridad.
                            </p>
                            {accounts.length === 0 && (
                                <button
                                    type="button"
                                    onClick={openNewAccountModal}
                                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    Crear primera empresa cliente
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="bg-white border border-slate-200/75 rounded-2xl overflow-visible shadow-[0_1px_2px_rgba(15,23,42,0.025),0_4px_14px_rgba(15,23,42,0.02)]">
                            {/* Desktop Column Header (Lean + Dedicated Inline Responsable & Estado) */}
                            <div className="hidden lg:grid lg:grid-cols-[44px_minmax(0,1fr)_82px_124px_78px_78px_156px] gap-2.5 items-center px-5 py-2.5 bg-[#FAFBFD] border-b border-slate-100 rounded-t-2xl text-[10.5px] font-medium uppercase tracking-[0.06em] text-slate-400">
                                <span>Orden</span>
                                <span>{accountFilter === 'all' ? 'Solicitud · Empresa' : 'Solicitud'}</span>
                                <span>Prioridad</span>
                                <span>Responsable</span>
                                <span>Solicitada</span>
                                <span>Entrega</span>
                                <span className="text-right">Estado</span>
                            </div>

                            <div className="divide-y divide-slate-100/90">
                                {filteredRequests.map((req) => {
                                    const st = CLIENT_REQUEST_STATUS_META[req.status];
                                    const tp = CLIENT_REQUEST_TYPE_META[req.request_type];
                                    const urg = CLIENT_REQUEST_URGENCY_META[req.urgency || 'normal'];
                                    const isNew = isNewClientRequest(req);
                                    const isAssigneeMenuOpen = inlineMenu?.reqId === req.id && inlineMenu.type === 'assignee';
                                    const isStatusMenuOpen = inlineMenu?.reqId === req.id && inlineMenu.type === 'status';
                                    const isSavingRow = inlineSavingId === req.id;
                                    const assigneeName = req.assigned_profile?.full_name || null;
                                    const assigneeShort = assigneeName ? assigneeName.split(/\s+/)[0] : null;
                                    return (
                                        <div
                                            key={req.id}
                                            onClick={() => openRequestDrawer(req)}
                                            className={`group px-5 py-2.5 lg:grid lg:grid-cols-[44px_minmax(0,1fr)_82px_124px_78px_78px_156px] lg:gap-2.5 lg:items-center flex flex-col gap-2 hover:bg-slate-50/75 transition-colors cursor-pointer last:rounded-b-2xl ${
                                                isAssigneeMenuOpen || isStatusMenuOpen ? 'relative z-30' : ''
                                            }`}
                                        >
                                            {/* Col 1: Order / Soft Circular Lock */}
                                            <div className="flex items-center justify-between lg:justify-start shrink-0">
                                                <div>
                                                    {req.status === 'queued' ? (
                                                        <span
                                                            className={`min-w-[26px] h-6 px-1.5 rounded-md text-[11.5px] flex items-center justify-center tabular-nums ${
                                                                req.client_priority_rank === 1
                                                                    ? 'bg-slate-900 text-white font-semibold'
                                                                    : 'text-slate-400 font-medium'
                                                            }`}
                                                            title="Prioridad elegida por el cliente en su cola"
                                                        >
                                                            #{req.client_priority_rank}
                                                        </span>
                                                    ) : req.status === 'completed' ? (
                                                        <span className="w-7 h-7 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                                            <CheckCircle2 className="w-4 h-4" />
                                                        </span>
                                                    ) : (
                                                        <span
                                                            className={`w-7 h-7 rounded-full flex items-center justify-center ${
                                                                req.status === 'ready_for_approval'
                                                                    ? 'bg-teal-50/90 text-teal-600'
                                                                    : req.status === 'in_progress'
                                                                        ? 'bg-blue-50/90 text-blue-600'
                                                                        : req.status === 'waiting_client'
                                                                            ? 'bg-amber-50/90 text-amber-600'
                                                                            : 'bg-slate-100/80 text-slate-400'
                                                            }`}
                                                            title="Orden bloqueado (en curso)"
                                                        >
                                                            <Lock className="w-3.5 h-3.5" />
                                                        </span>
                                                    )}
                                                </div>
                                                <span className={`lg:hidden inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-medium ${st.badgeCls}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${st.dotCls}`} />
                                                    {st.label}
                                                </span>
                                            </div>

                                            {/* Col 2: Title-First Hero + Whisper-Clean Inline Metadata */}
                                            <div className="min-w-0">
                                                <p className="text-[13.5px] font-medium text-slate-900 group-hover:text-slate-950 leading-[1.38] line-clamp-2 tracking-[-0.005em] transition-colors">
                                                    {formatDisplayTitle(req.title)}
                                                </p>
                                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11.5px] text-slate-400">
                                                    {isNew && (
                                                        <>
                                                            <span
                                                                className="inline-flex items-center gap-1 text-teal-700 font-semibold"
                                                                title="Solicitud recién llegada — aún sin asignar ni gestionar"
                                                            >
                                                                <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                                                                Nueva
                                                            </span>
                                                            <span className="text-slate-300">·</span>
                                                        </>
                                                    )}
                                                    <span className="font-mono text-[11px] text-slate-400">
                                                        {req.request_code}
                                                    </span>
                                                    {accountFilter === 'all' && (
                                                        <>
                                                            <span className="text-slate-300">·</span>
                                                            <span className="text-slate-600 font-medium">
                                                                {req.portal_account?.name || 'Cliente'}
                                                            </span>
                                                        </>
                                                    )}
                                                    <span className="text-slate-300">·</span>
                                                    <span className={`inline-flex items-center gap-1 font-medium ${tp.textCls}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${tp.dotCls}`} />
                                                        {tp.shortLabel}
                                                    </span>
                                                    {req.module_name && (
                                                        <>
                                                            <span className="text-slate-300">·</span>
                                                            <span className="text-slate-500">
                                                                {req.module_name}
                                                            </span>
                                                        </>
                                                    )}
                                                    {req.requester_name && (
                                                        <>
                                                            <span className="text-slate-300">·</span>
                                                            <span className="text-slate-400 truncate max-w-[110px]" title={`Solicitó: ${req.requester_name}`}>
                                                                {req.requester_name}
                                                            </span>
                                                        </>
                                                    )}
                                                    {req.attachments?.length > 0 && (
                                                        <>
                                                            <span className="text-slate-300">·</span>
                                                            <span
                                                                data-testid={`hub-att-badge-${req.request_code}`}
                                                                title={`${req.attachments.length} ${req.attachments.length === 1 ? 'captura / archivo adjunto' : 'capturas / archivos adjuntos'} — clic para ver`}
                                                                className="inline-flex items-center gap-1 text-slate-500 font-medium"
                                                            >
                                                                <Paperclip className="w-3 h-3 text-slate-400" />
                                                                {req.attachments.length}
                                                            </span>
                                                        </>
                                                    )}
                                                    {(req.upvote_count || 0) > 0 && (
                                                        <>
                                                            <span className="text-slate-300">·</span>
                                                            <span
                                                                className="inline-flex items-center gap-0.5 text-sky-600 font-medium"
                                                                title="Apoyos de otros usuarios del cliente (+1 También me afecta)"
                                                            >
                                                                <ThumbsUp className="w-3 h-3" />
                                                                +{req.upvote_count}
                                                            </span>
                                                        </>
                                                    )}
                                                    {req.csat_rating && (
                                                        <>
                                                            <span className="text-slate-300">·</span>
                                                            <span
                                                                className={`inline-flex items-center gap-0.5 font-medium ${
                                                                    req.csat_rating <= 3 ? 'text-rose-600' : 'text-amber-600'
                                                                }`}
                                                                title={`Calificación del cliente: ${req.csat_rating}/5`}
                                                            >
                                                                <Star className="w-3 h-3 fill-current" />
                                                                {req.csat_rating}/5
                                                            </span>
                                                        </>
                                                    )}
                                                    {req.linked_ticket_id && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                navigate(`/support/tickets?ticket=${req.linked_ticket_id}`);
                                                            }}
                                                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-sky-50 text-slate-500 hover:text-sky-700 text-[10.5px] font-medium opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                                            title="Abrir Ticket técnico sincronizado"
                                                        >
                                                            <Link2 className="w-2.5 h-2.5" />
                                                            Ticket
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Col 3: Prioridad (Linear-style unboxed dot + label) */}
                                            <div>
                                                <span className={`inline-flex items-center gap-1.5 text-[12px] ${urg.inlineCls}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${urg.dotCls}`} />
                                                    {urg.label}
                                                </span>
                                            </div>

                                            {/* Col 4: Responsable (Clean Ghost 1-Click Inline Assignee Picker) */}
                                            <div className="relative" onClick={(e) => e.stopPropagation()}>
                                                <button
                                                    type="button"
                                                    data-testid={`hub-inline-assignee-${req.request_code}`}
                                                    disabled={isSavingRow}
                                                    onClick={() =>
                                                        setInlineMenu(prev =>
                                                            prev?.reqId === req.id && prev.type === 'assignee'
                                                                ? null
                                                                : { reqId: req.id, type: 'assignee' }
                                                        )
                                                    }
                                                    title={assigneeName ? `Responsable: ${assigneeName} — clic para reasignar` : 'Clic para asignar responsable técnico'}
                                                    className={`w-full max-w-[120px] inline-flex items-center justify-between gap-1 px-2 py-1 -ml-1.5 rounded-lg text-[12px] transition-colors cursor-pointer ${
                                                        assigneeName
                                                            ? 'text-slate-700 font-medium hover:bg-slate-100/90'
                                                            : 'text-slate-400 hover:bg-slate-100/90 hover:text-slate-700 font-normal'
                                                    }`}
                                                >
                                                    <span className="inline-flex items-center gap-1.5 min-w-0">
                                                        {assigneeName ? (
                                                            <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 font-medium text-[10px] flex items-center justify-center shrink-0">
                                                                {assigneeName.slice(0, 1).toUpperCase()}
                                                            </span>
                                                        ) : (
                                                            <UserCheck className="w-3.5 h-3.5 shrink-0 opacity-50" />
                                                        )}
                                                        <span className="truncate">{assigneeShort || 'Asignar'}</span>
                                                    </span>
                                                    <ChevronDown className="w-3 h-3 opacity-25 group-hover:opacity-60 shrink-0 transition-opacity" />
                                                </button>
                                                {isAssigneeMenuOpen && (
                                                    <div
                                                        data-testid="hub-inline-assignee-menu"
                                                        className="absolute left-0 mt-1.5 w-52 bg-white border border-slate-200/90 rounded-xl shadow-lg py-1.5 z-[80] max-h-60 overflow-y-auto"
                                                    >
                                                        <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                                            Responsable técnico
                                                        </p>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleQuickInlineUpdate(req, { assigned_to: null })}
                                                            className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 cursor-pointer ${
                                                                !req.assigned_to ? 'font-semibold text-slate-900 bg-slate-50/80' : 'text-slate-500'
                                                            }`}
                                                        >
                                                            <span>Sin asignar</span>
                                                            {!req.assigned_to && <Check className="w-3.5 h-3.5 text-sky-600" />}
                                                        </button>
                                                        {staffProfiles.map((sp) => {
                                                            const active = req.assigned_to === sp.id;
                                                            return (
                                                                <button
                                                                    key={sp.id}
                                                                    type="button"
                                                                    onClick={() => handleQuickInlineUpdate(req, { assigned_to: sp.id })}
                                                                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 cursor-pointer ${
                                                                        active ? 'font-semibold text-sky-900 bg-sky-50/70' : 'text-slate-700'
                                                                    }`}
                                                                >
                                                                    <span className="truncate">{sp.full_name}</span>
                                                                    {active && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Col 5: Solicitada */}
                                            <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                <span className="lg:hidden text-slate-400 mr-1">Solicitada:</span>
                                                {req.requested_at ? (
                                                    <span className="text-slate-500">{formatDateShort(req.requested_at)}</span>
                                                ) : (
                                                    <span className="text-slate-300" title="Sin fecha registrada">—</span>
                                                )}
                                            </div>

                                            {/* Col 6: Entrega estimada */}
                                            <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                {req.due_date ? (
                                                    <span className="font-medium text-slate-700">{formatDateShort(req.due_date)}</span>
                                                ) : (
                                                    <span className="text-slate-300" title="Fecha de entrega por definir">—</span>
                                                )}
                                            </div>

                                            {/* Col 7: Estado (Soft Borderless 1-Click Inline Status Picker) + Hover Drawer Cue */}
                                            <div
                                                className="hidden lg:flex justify-end items-center gap-1 relative"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <button
                                                    type="button"
                                                    data-testid={`hub-inline-status-${req.request_code}`}
                                                    disabled={isSavingRow}
                                                    onClick={() =>
                                                        setInlineMenu(prev =>
                                                            prev?.reqId === req.id && prev.type === 'status'
                                                                ? null
                                                                : { reqId: req.id, type: 'status' }
                                                        )
                                                    }
                                                    title="Clic para cambiar estado rápidamente"
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-all hover:brightness-95 cursor-pointer ${st.badgeCls}`}
                                                >
                                                    {isSavingRow ? (
                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                    ) : (
                                                        <span className={`w-1.5 h-1.5 rounded-full ${st.dotCls}`} />
                                                    )}
                                                    <span>{st.label}</span>
                                                    <ChevronDown className="w-3 h-3 opacity-45" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openRequestDrawer(req)}
                                                    className="inline-flex items-center justify-center w-4 h-6 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-slate-700 transition-all cursor-pointer"
                                                    title="Abrir detalle y notas"
                                                >
                                                    <ChevronRight className="w-3.5 h-3.5" />
                                                </button>
                                                {isStatusMenuOpen && (
                                                    <div
                                                        data-testid="hub-inline-status-menu"
                                                        className="absolute right-0 top-full mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-[80]"
                                                    >
                                                        <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                                            Cambiar estado
                                                        </p>
                                                        {CLIENT_REQUEST_STATUS_ORDER.map((stKey) => {
                                                            const m = CLIENT_REQUEST_STATUS_META[stKey];
                                                            const active = req.status === stKey;
                                                            return (
                                                                <button
                                                                    key={stKey}
                                                                    type="button"
                                                                    onClick={() => handleQuickInlineUpdate(req, { status: stKey })}
                                                                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 cursor-pointer ${
                                                                        active ? 'font-semibold text-slate-900 bg-slate-50/80' : 'text-slate-700'
                                                                    }`}
                                                                >
                                                                    <span className="inline-flex items-center gap-2">
                                                                        <span className={`w-2 h-2 rounded-full ${m.dotCls}`} />
                                                                        {m.label}
                                                                    </span>
                                                                    {active && <Check className="w-3.5 h-3.5 text-sky-600" />}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </>
            ) : (
                /* TAB 2: PORTAL ACCOUNTS & AUTHORIZED EXTERNAL USERS */
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {accounts.length === 0 ? (
                        <div className="col-span-full bg-white border border-dashed border-slate-200 rounded-2xl p-12 text-center">
                            <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                            <p className="text-sm font-bold text-slate-700">Sin empresas cliente configuradas</p>
                            <p className="text-xs text-slate-400 mt-1">
                                Agrega empresas de cualquiera de tus softwares (no necesitan ser clientes del CRM) y autoriza a su equipo.
                            </p>
                            <button
                                type="button"
                                onClick={openNewAccountModal}
                                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                Nueva Empresa Cliente
                            </button>
                        </div>
                    ) : (
                        accounts.map((acc) => {
                            const accUsers = portalUsers.filter(u => u.portal_account_id === acc.id);
                            const accOpenCount = requests.filter(
                                r => r.portal_account_id === acc.id && r.status !== 'completed'
                            ).length;
                            const portalUrl = `${window.location.origin}/portal/solicitudes/${acc.slug}`;

                            return (
                                <div key={acc.id} className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-base font-bold text-slate-900 truncate">{acc.name}</h3>
                                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                                    {acc.software_name}
                                                </span>
                                            </div>
                                            <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">{portalUrl}</p>
                                            {acc.allowed_domains?.length > 0 && (
                                                <p className="text-[11px] text-emerald-700 mt-1 font-medium">
                                                    Dominios auto-autorizados: {acc.allowed_domains.map(d => `@${d}`).join(', ')}
                                                </p>
                                            )}
                                        </div>
                                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold shrink-0">
                                            {accOpenCount} activas
                                        </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => copyPortalUrl(acc.slug)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                                        >
                                            {copiedSlug === acc.slug ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                            {copiedSlug === acc.slug ? 'Copiado' : 'Copiar enlace'}
                                        </button>
                                        <a
                                            href={`/portal/solicitudes/${acc.slug}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                                        >
                                            <ExternalLink className="w-3.5 h-3.5" />
                                            Abrir portal
                                        </a>
                                        <button
                                            type="button"
                                            onClick={() => openEditAccountModal(acc)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
                                            title="Editar módulos y configuración"
                                        >
                                            <Pencil className="w-3 h-3" />
                                            Editar
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setAddingUserForAccountId(prev => (prev === acc.id ? null : acc.id))}
                                            className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                                        >
                                            <UserPlus className="w-3.5 h-3.5" />
                                            Agregar usuario
                                        </button>
                                    </div>

                                    {/* Add User Inline Form */}
                                    {addingUserForAccountId === acc.id && (
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <input
                                                    type="text"
                                                    value={newUserName}
                                                    onChange={(e) => setNewUserName(e.target.value)}
                                                    placeholder="Nombre completo *"
                                                    className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                                                />
                                                <input
                                                    type="email"
                                                    value={newUserEmail}
                                                    onChange={(e) => setNewUserEmail(e.target.value)}
                                                    placeholder="correo@empresa.com *"
                                                    className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                                                />
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="text"
                                                    value={newUserRole}
                                                    onChange={(e) => setNewUserRole(e.target.value)}
                                                    placeholder="Cargo / área (opcional, ej. Contabilidad)"
                                                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                                                />
                                                <button
                                                    type="button"
                                                    disabled={savingUser}
                                                    onClick={() => handleAddPortalUser(acc.id)}
                                                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                                                >
                                                    {savingUser ? 'Guardando...' : 'Autorizar'}
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {/* Authorized Users List */}
                                    <div className="border-t border-slate-100 pt-3">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1">
                                            <Users className="w-3 h-3" />
                                            Usuarios autorizados ({accUsers.length}) — ven el mismo tablero de {acc.name}
                                        </p>
                                        {accUsers.length === 0 ? (
                                            <p className="text-xs text-slate-400">
                                                Agrega los correos autorizados (o configura el dominio corporativo).
                                            </p>
                                        ) : (
                                            <div className="space-y-1.5 max-h-44 overflow-y-auto">
                                                {accUsers.map((u) => (
                                                    <div
                                                        key={u.id}
                                                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 text-xs"
                                                    >
                                                        <div className="min-w-0">
                                                            <span className={`font-semibold ${u.is_active ? 'text-slate-800' : 'text-slate-400 line-through'}`}>
                                                                {u.full_name}
                                                            </span>
                                                            {u.role_label && (
                                                                <span className="ml-1.5 text-[10px] text-slate-400">({u.role_label})</span>
                                                            )}
                                                            <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    try {
                                                                        await clientRequestsAdminService.togglePortalUser(u.id, !u.is_active);
                                                                        setPortalUsers(prev =>
                                                                            prev.map(x => (x.id === u.id ? { ...x, is_active: !u.is_active } : x))
                                                                        );
                                                                        toast.success(u.is_active ? 'Acceso pausado' : 'Acceso activado');
                                                                    } catch (err: any) {
                                                                        toast.error(err?.message || 'No se pudo actualizar el acceso');
                                                                    }
                                                                }}
                                                                className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[10px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                                                            >
                                                                {u.is_active ? 'Pausar' : 'Activar'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    if (!window.confirm(`¿Eliminar acceso de ${u.full_name}?`)) return;
                                                                    try {
                                                                        await clientRequestsAdminService.deletePortalUser(u.id);
                                                                        setPortalUsers(prev => prev.filter(x => x.id !== u.id));
                                                                        toast.success('Acceso eliminado');
                                                                    } catch (err: any) {
                                                                        toast.error(err?.message || 'No se pudo eliminar el acceso');
                                                                    }
                                                                }}
                                                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                                                title="Eliminar acceso"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}

            {/* ─── STAFF DETAIL & MANAGEMENT DRAWER ───────────────────────────── */}
            {selectedReq && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end"
                    onClick={() => setSelectedReq(null)}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white w-full max-w-2xl h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
                    >
                        {/* Clean Minimalist Light Drawer Header */}
                        <div className="px-6 py-4 bg-white border-b border-slate-200/80 flex items-start justify-between gap-3 shrink-0">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                    {isNewClientRequest(selectedReq) && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200/80 text-teal-700 text-[10px] font-semibold">
                                            <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                                            Nueva
                                        </span>
                                    )}
                                    <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                        {selectedReq.request_code}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200/70 text-sky-800 text-[10px] font-semibold">
                                        {selectedReq.portal_account?.name}
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-medium ${CLIENT_REQUEST_TYPE_META[selectedReq.request_type].badgeCls}`}>
                                        {CLIENT_REQUEST_TYPE_META[selectedReq.request_type].label}
                                    </span>
                                </div>
                                <h2 className="text-base font-semibold text-slate-900 leading-snug tracking-[-0.01em]">{formatDisplayTitle(selectedReq.title)}</h2>
                                <p className="text-[11px] text-slate-500 mt-1">
                                    Solicitó: <strong className="text-slate-700 font-semibold">{selectedReq.requester_name}</strong> ({selectedReq.requester_email}) · {selectedReq.requested_at ? formatDateShort(selectedReq.requested_at) : 'Sin fecha'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedReq(null)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                            {/* Chain Sync Strip -> Direct link to Tickets */}
                            {selectedReq.linked_ticket_id && (
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                                    <div className="flex items-center gap-2 text-xs text-slate-700">
                                        <Link2 className="w-4 h-4 text-sky-600 shrink-0" />
                                        <span>
                                            <strong className="text-slate-900">Sincronizado en cadena con Tickets:</strong> cualquier cambio aquí o en Tickets se refleja en ambos lados automáticamente.
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => navigate(`/support/tickets?ticket=${selectedReq.linked_ticket_id}`)}
                                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                    >
                                        Abrir Ticket
                                        <ExternalLink className="w-3 h-3 text-slate-500" />
                                    </button>
                                </div>
                            )}

                            {/* Quick Status & Delivery Controls */}
                            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3.5">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                            Estado (salto libre)
                                        </label>
                                        <CustomSelect
                                            value={editStatus}
                                            onChange={(val) => setEditStatus(val as ClientRequestStatus)}
                                            searchable={false}
                                            buttonClassName="w-full h-9 flex items-center justify-between gap-2 bg-white border border-slate-200 hover:border-sky-400 rounded-xl px-3 text-left transition-all cursor-pointer"
                                            options={CLIENT_REQUEST_STATUS_ORDER.map(st => {
                                                const m = CLIENT_REQUEST_STATUS_META[st];
                                                return {
                                                    value: st,
                                                    label: `${m.label}${m.isOptional ? ' (opcional)' : ''}`,
                                                    shortLabel: m.label,
                                                    icon: <span className={`w-2 h-2 rounded-full inline-block ${m.dotCls}`} />,
                                                };
                                            })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                            Fecha tentativa (Due Date)
                                        </label>
                                        <input
                                            type="date"
                                            value={editDueDate}
                                            onChange={(e) => setEditDueDate(e.target.value)}
                                            className="w-full h-9 px-2.5 text-xs font-semibold bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                            Responsable técnico
                                        </label>
                                        <CustomSelect
                                            value={editAssignee}
                                            onChange={setEditAssignee}
                                            searchable={staffProfiles.length >= 6}
                                            buttonClassName="w-full h-9 flex items-center justify-between gap-2 bg-white border border-slate-200 hover:border-sky-400 rounded-xl px-3 text-left transition-all cursor-pointer"
                                            options={[
                                                { value: '', label: 'Sin asignar' },
                                                ...staffProfiles.map(s => ({
                                                    value: s.id,
                                                    label: s.full_name,
                                                })),
                                            ]}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <input
                                        type="text"
                                        value={customEmailNote}
                                        onChange={(e) => setCustomEmailNote(e.target.value)}
                                        placeholder="Mensaje opcional para incluir en el correo de actualización al cliente..."
                                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                                    />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                                        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={sendEmailOnSave}
                                                onChange={(e) => setSendEmailOnSave(e.target.checked)}
                                                className="rounded border-slate-300"
                                            />
                                            <Mail className="w-3.5 h-3.5 text-slate-400" />
                                            Notificar por email (Resend)
                                        </label>
                                        {sendEmailOnSave && (
                                            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] text-slate-500">
                                                <input
                                                    type="checkbox"
                                                    checked={notifyAllCompany}
                                                    onChange={(e) => setNotifyAllCompany(e.target.checked)}
                                                    className="rounded border-slate-300"
                                                />
                                                Copiar a todo el equipo cliente
                                            </label>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        disabled={savingReq}
                                        onClick={handleSaveRequestUpdate}
                                        className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                    >
                                        {savingReq && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        Guardar actualización
                                    </button>
                                </div>
                            </div>

                            {/* Description & Attachments */}
                            {selectedReq.description && (
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Descripción del cliente
                                    </p>
                                    <div className="text-sm text-slate-700 whitespace-pre-line bg-slate-50/70 border border-slate-100 rounded-xl p-3.5">
                                        {selectedReq.description}
                                    </div>
                                </div>
                            )}

                            {(signedReqAttachments.length > 0 || (loadingDetail && (selectedReq.attachments?.length || 0) > 0)) && (
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                                        Adjuntos del cliente ({signedReqAttachments.length || selectedReq.attachments?.length || 0})
                                    </p>
                                    {loadingDetail && signedReqAttachments.length === 0 ? (
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {(selectedReq.attachments || []).map(att => (
                                                <div
                                                    key={att.path}
                                                    className="aspect-video rounded-xl bg-slate-100 border border-slate-200 animate-pulse flex items-center justify-center text-[11px] text-slate-400"
                                                >
                                                    Cargando captura...
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {signedReqAttachments.map(att =>
                                                att.mime_type?.startsWith('image/') && att.signed_url ? (
                                                    <button
                                                        key={att.path}
                                                        type="button"
                                                        onClick={() => setLightboxUrl(att.signed_url!)}
                                                        title={`Ampliar: ${att.name}`}
                                                        className="group relative aspect-video rounded-xl overflow-hidden border border-slate-200 hover:border-sky-400 bg-slate-100 cursor-pointer shadow-xs transition-all"
                                                    >
                                                        <img
                                                            src={att.signed_url}
                                                            alt={att.name}
                                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                                        />
                                                        <span className="absolute inset-x-0 bottom-0 px-2 py-1 bg-slate-900/65 text-white text-[10px] font-medium truncate text-left">
                                                            {att.name}
                                                        </span>
                                                    </button>
                                                ) : (
                                                    <a
                                                        key={att.path}
                                                        href={att.signed_url || '#'}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs text-slate-700"
                                                    >
                                                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                                                        <span className="truncate flex-1">{att.name}</span>
                                                        <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                                                    </a>
                                                )
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Thread */}
                            <div className="pt-2 border-t border-slate-100 space-y-2.5">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Hilo de conversación y notas internas ({comments.length})
                                </p>
                                {loadingDetail ? (
                                    <div className="py-6 flex justify-center">
                                        <Loader2 className="w-5 h-5 text-slate-400 animate-spin" />
                                    </div>
                                ) : comments.length === 0 ? (
                                    <p className="text-xs text-slate-400">Sin mensajes todavía.</p>
                                ) : (
                                    comments.map(c => (
                                        <div
                                            key={c.id}
                                            className={`p-3 rounded-xl border text-xs ${
                                                c.is_internal
                                                    ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                                                    : c.author_type === 'staff'
                                                        ? 'bg-blue-50/40 border-blue-100 text-slate-800'
                                                        : c.author_type === 'system'
                                                            ? 'bg-slate-50 border-slate-100 text-slate-500'
                                                            : 'bg-white border-slate-200 text-slate-800'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-1">
                                                <span className="font-bold">
                                                    {c.author_name}
                                                    {c.is_internal && (
                                                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[9px] font-black uppercase">
                                                            Nota interna (privada)
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="text-[10px] text-slate-400">
                                                    {format(new Date(c.created_at), 'd MMM · h:mm a', { locale: es })}
                                                </span>
                                            </div>
                                            <p className="whitespace-pre-line">{c.body}</p>
                                            {c.attachments?.length > 0 && (
                                                <div className="flex flex-wrap gap-2 mt-2">
                                                    {c.attachments.map(att =>
                                                        att.mime_type?.startsWith('image/') && att.signed_url ? (
                                                            <img
                                                                key={att.path}
                                                                src={att.signed_url}
                                                                alt={att.name}
                                                                onClick={() => setLightboxUrl(att.signed_url!)}
                                                                className="w-24 h-16 rounded-lg object-cover border border-slate-200 cursor-pointer"
                                                            />
                                                        ) : (
                                                            <a
                                                                key={att.path}
                                                                href={att.signed_url || '#'}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px]"
                                                            >
                                                                <FileText className="w-3 h-3" />
                                                                {att.name}
                                                            </a>
                                                        )
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        {/* Staff Reply Composer */}
                        <form
                            onSubmit={handleSendStaffReply}
                            onPaste={handleReplyPaste}
                            className={`p-4 border-t space-y-2.5 shrink-0 ${
                                replyIsInternal ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50/80 border-slate-200'
                            }`}
                        >
                            <div className="flex items-center justify-between">
                                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                                    <button
                                        type="button"
                                        onClick={() => setReplyIsInternal(false)}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                                            !replyIsInternal ? 'bg-slate-900 text-white' : 'text-slate-600'
                                        }`}
                                    >
                                        <Eye className="w-3 h-3" />
                                        Visible al cliente
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setReplyIsInternal(true)}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                                            replyIsInternal ? 'bg-amber-600 text-white' : 'text-slate-600'
                                        }`}
                                    >
                                        <EyeOff className="w-3 h-3" />
                                        Nota interna
                                    </button>
                                </div>
                                <span className="text-[10px] text-slate-400">Pega capturas con Ctrl + V</span>
                            </div>

                            <div className="flex items-end gap-2">
                                <textarea
                                    rows={2}
                                    value={replyBody}
                                    onChange={(e) => setReplyBody(e.target.value)}
                                    placeholder={
                                        replyIsInternal
                                            ? 'Nota técnica privada (el cliente NO la verá)...'
                                            : 'Escribe actualización visible para el cliente...'
                                    }
                                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900 resize-none"
                                />
                                <button
                                    type="submit"
                                    disabled={sendingReply || replyUploadingCount > 0 || (!replyBody.trim() && replyAttachments.length === 0)}
                                    className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                                >
                                    {sendingReply ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                                    Enviar
                                </button>
                            </div>

                            <PasteAttachmentZone
                                compact
                                hintText="Ctrl + V o clic para adjuntar captura/documento"
                                attachments={replyAttachments}
                                uploadingCount={replyUploadingCount}
                                onFilesSelected={uploadStaffFiles}
                                onRemove={(p) => setReplyAttachments(prev => prev.filter(a => a.path !== p))}
                            />
                        </form>
                    </div>
                </div>
            )}

            {/* ─── NEW / EDIT CLIENT PORTAL ACCOUNT MODAL ─────────────────────── */}
            {showAccountModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
                    onClick={() => {
                        setShowAccountModal(false);
                        setModulesDropdownOpen(false);
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
                    >
                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">
                                    {editingAccountId ? 'Editar Empresa Cliente' : 'Nueva Empresa Cliente (Portal Externo)'}
                                </h2>
                                <p className="text-xs text-slate-400">Funciona para clientes de cualquier software externo</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowAccountModal(false);
                                    setModulesDropdownOpen(false);
                                }}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveAccount} className="p-6 space-y-4 overflow-y-auto">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">Nombre de la empresa cliente *</label>
                                <input
                                    type="text"
                                    required
                                    value={accName}
                                    onChange={(e) => {
                                        setAccName(e.target.value);
                                        if (!accSlugTouched) setAccSlug(slugifyPortalName(e.target.value));
                                    }}
                                    placeholder="Ej. Gasolinera JAR"
                                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">Identificador del enlace *</label>
                                    <input
                                        type="text"
                                        required
                                        value={accSlug}
                                        onChange={(e) => {
                                            setAccSlugTouched(true);
                                            setAccSlug(slugifyPortalName(e.target.value));
                                        }}
                                        placeholder="gasolinera-jar"
                                        className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
                                    />
                                    <p className="text-[10px] text-slate-400 mt-1 truncate font-mono">
                                        /portal/solicitudes/{accSlug || 'tu-cliente'}
                                    </p>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">Software que utiliza</label>
                                    <input
                                        type="text"
                                        value={accSoftware}
                                        onChange={(e) => setAccSoftware(e.target.value)}
                                        placeholder="Ej. SIPLE / POS / DTE"
                                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
                                    />
                                </div>
                            </div>

                            {/* Multi-select Checkbox Dropdown for Modules */}
                            <div className="relative">
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Módulos que el cliente puede elegir ({accSelectedModules.length})
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setModulesDropdownOpen(o => !o)}
                                    className="w-full px-3 py-2 text-left border border-slate-200 hover:border-slate-300 rounded-xl bg-white flex items-center justify-between gap-2 transition-colors cursor-pointer"
                                >
                                    <div className="flex flex-wrap gap-1 min-w-0 flex-1">
                                        {accSelectedModules.length === 0 ? (
                                            <span className="text-xs text-slate-400">Seleccionar módulos...</span>
                                        ) : (
                                            accSelectedModules.map((mod) => (
                                                <span
                                                    key={mod}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold"
                                                >
                                                    {mod}
                                                    <span
                                                        role="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            togglePortalModule(mod);
                                                        }}
                                                        className="text-slate-400 hover:text-rose-600 ml-0.5"
                                                    >
                                                        ×
                                                    </span>
                                                </span>
                                            ))
                                        )}
                                    </div>
                                    <ChevronDown
                                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                                            modulesDropdownOpen ? 'rotate-180' : ''
                                        }`}
                                    />
                                </button>

                                {modulesDropdownOpen && (
                                    <div className="mt-1.5 border border-slate-200 rounded-xl bg-white shadow-lg p-2 space-y-2 z-20">
                                        <div className="grid grid-cols-2 gap-1 max-h-44 overflow-y-auto pr-0.5">
                                            {allModuleOptions.map((mod) => {
                                                const checked = accSelectedModules.includes(mod);
                                                return (
                                                    <label
                                                        key={mod}
                                                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer select-none transition-colors ${
                                                            checked
                                                                ? 'bg-slate-900 text-white font-semibold'
                                                                : 'hover:bg-slate-50 text-slate-700'
                                                        }`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => togglePortalModule(mod)}
                                                            className="sr-only"
                                                        />
                                                        <span
                                                            className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                                                                checked
                                                                    ? 'bg-white text-slate-900 border-white'
                                                                    : 'border-slate-300 bg-white'
                                                            }`}
                                                        >
                                                            {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                                        </span>
                                                        <span className="truncate">{mod}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>

                                        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                                            <input
                                                type="text"
                                                value={customModuleInput}
                                                onChange={(e) => setCustomModuleInput(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        handleAddCustomModule();
                                                    }
                                                }}
                                                placeholder="+ Agregar otro módulo..."
                                                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleAddCustomModule}
                                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                                            >
                                                Agregar
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">
                                    Dominios corporativos auto-autorizados (opcional)
                                </label>
                                <input
                                    type="text"
                                    value={accDomains}
                                    onChange={(e) => setAccDomains(e.target.value)}
                                    placeholder="Ej. techolo.com (cualquier correo @techolo.com entra directo con código OTP)"
                                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowAccountModal(false);
                                        setModulesDropdownOpen(false);
                                    }}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingAccount}
                                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                >
                                    {savingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    {editingAccountId ? 'Guardar cambios' : 'Crear Portal'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Duplicate Consolidation Modal (Admin Anti-Duplicate Radar) */}
            {showDuplicatesModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
                    onClick={() => setShowDuplicatesModal(false)}
                >
                    <div
                        data-testid="hub-duplicates-modal"
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
                    >
                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                            <div>
                                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                                    <GitMerge className="w-4 h-4 text-amber-600" />
                                    Posibles solicitudes duplicadas ({duplicatePairs.length})
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Consolida pares similares en 1 clic: une contexto, adjuntos y votos en la principal y cierra la secundaria limpiamente.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowDuplicatesModal(false)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-3">
                            {duplicatePairs.length === 0 ? (
                                <div className="py-10 text-center text-sm text-slate-500">
                                    No quedan solicitudes similares pendientes de consolidar.
                                </div>
                            ) : (
                                duplicatePairs.map((pair) => {
                                    const pairKey = `${pair.primary.id}:${pair.secondary.id}`;
                                    const swapped = Boolean(swappedPairs[pairKey]);
                                    const primary = swapped ? pair.secondary : pair.primary;
                                    const secondary = swapped ? pair.primary : pair.secondary;
                                    const busy = mergingPairKey === pairKey;
                                    return (
                                        <div
                                            key={pairKey}
                                            className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50 space-y-3"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                                    <span className="font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md">
                                                        {Math.round(pair.score * 100)}% similitud
                                                    </span>
                                                    <span>Coincidencias: {pair.sharedTerms.join(', ')}</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setSwappedPairs(prev => ({ ...prev, [pairKey]: !prev[pairKey] }))
                                                    }
                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                                                >
                                                    <ArrowLeftRight className="w-3 h-3" />
                                                    Invertir principal
                                                </button>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <div className="p-3 rounded-xl bg-white border-2 border-sky-300">
                                                    <span className="inline-block px-1.5 py-0.5 rounded bg-sky-600 text-white text-[9px] font-bold uppercase mb-1">
                                                        Principal (se conserva)
                                                    </span>
                                                    <p className="font-mono text-[11px] font-bold text-sky-700">
                                                        {primary.request_code} · {primary.module_name || 'General'}
                                                    </p>
                                                    <p className="text-xs font-bold text-slate-900 mt-0.5 leading-snug">
                                                        {primary.title}
                                                    </p>
                                                </div>
                                                <div className="p-3 rounded-xl bg-white border border-slate-200">
                                                    <span className="inline-block px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold uppercase mb-1">
                                                        Duplicada (se consolida y cierra)
                                                    </span>
                                                    <p className="font-mono text-[11px] font-bold text-slate-500">
                                                        {secondary.request_code} · {secondary.module_name || 'General'}
                                                    </p>
                                                    <p className="text-xs font-semibold text-slate-700 mt-0.5 leading-snug">
                                                        {secondary.title}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex justify-end">
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => handleMergePair(secondary.id, primary.id, pairKey)}
                                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                                                >
                                                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitMerge className="w-3.5 h-3.5" />}
                                                    Consolidar {secondary.request_code} → {primary.request_code}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Client Satisfaction & 5-Question Surveys Pulse Modal */}
            {showSatisfactionModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
                    onClick={() => setShowSatisfactionModal(false)}
                >
                    <div
                        data-testid="hub-satisfaction-modal"
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
                    >
                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                            <div>
                                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                                    <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                                    Pulso de Satisfacción del Cliente (CSAT &amp; NPS)
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Calificaciones por entrega y encuestas ejecutivas de 5 preguntas.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowSatisfactionModal(false)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-5">
                            <div className="grid grid-cols-3 gap-3">
                                <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">CSAT Entregas</p>
                                    <p className="text-xl font-bold text-slate-900 mt-0.5">
                                        {satisfactionSummary.avgDeliveryCsat !== null ? `${satisfactionSummary.avgDeliveryCsat} / 5★` : '—'}
                                    </p>
                                    <p className="text-[11px] text-slate-500">{satisfactionSummary.ratedDeliveries} calificadas</p>
                                </div>
                                <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Encuestas 5P</p>
                                    <p className="text-xl font-bold text-slate-900 mt-0.5">
                                        {satisfactionSummary.avgSurveyStars !== null ? `${satisfactionSummary.avgSurveyStars} / 5★` : '—'}
                                    </p>
                                    <p className="text-[11px] text-slate-500">{satisfactionSummary.surveyCount} respuestas</p>
                                </div>
                                <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">NPS Global</p>
                                    <p className="text-xl font-bold text-slate-900 mt-0.5">
                                        {satisfactionSummary.npsScore !== null ? satisfactionSummary.npsScore : '—'}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                        {satisfactionSummary.lowRatingAlerts > 0
                                            ? `⚠️ ${satisfactionSummary.lowRatingAlerts} alerta(s) ≤ 3★`
                                            : 'Sin alertas bajas'}
                                    </p>
                                </div>
                            </div>

                            {scopedSurveys.length > 0 && (
                                <div className="space-y-2">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                        Encuestas ejecutivas (5 preguntas)
                                    </p>
                                    {scopedSurveys.map((sv) => (
                                        <div key={sv.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                                            <div className="flex items-center justify-between gap-2 text-xs">
                                                <span className="font-bold text-slate-900">{sv.respondent_name}</span>
                                                <span className="text-[11px] text-slate-400">{formatDateShort(sv.created_at)}</span>
                                            </div>
                                            <div className="flex flex-wrap gap-2 text-[11px]">
                                                <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Velocidad: <strong>{sv.score_speed}★</strong></span>
                                                <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Calidad: <strong>{sv.score_quality}★</strong></span>
                                                <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Comunicación: <strong>{sv.score_communication}★</strong></span>
                                                <span className="px-2 py-0.5 rounded bg-white border border-slate-200">Portal: <strong>{sv.score_portal_ux}★</strong></span>
                                                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">NPS: <strong>{sv.nps_score}/10</strong></span>
                                            </div>
                                            {sv.comment && (
                                                <p className="text-xs text-slate-600 italic">"{sv.comment}"</p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}

                            {scopedRequests.some(r => r.csat_rating) && (
                                <div className="space-y-2">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                        Calificaciones por entrega
                                    </p>
                                    {scopedRequests
                                        .filter(r => r.csat_rating)
                                        .map((r) => (
                                            <div key={r.id} className="p-3 rounded-xl border border-slate-200 bg-white flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold text-slate-900">
                                                        <span className="font-mono text-sky-700 mr-1.5">{r.request_code}</span>
                                                        {r.title}
                                                    </p>
                                                    {r.csat_tags && r.csat_tags.length > 0 && (
                                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                                            Etiquetas: {r.csat_tags.join(' · ')}
                                                        </p>
                                                    )}
                                                    {r.csat_comment && (
                                                        <p className="text-xs text-slate-600 italic mt-0.5">"{r.csat_comment}"</p>
                                                    )}
                                                </div>
                                                <span className={`px-2 py-1 rounded-lg border text-xs font-extrabold shrink-0 ${
                                                    (r.csat_rating || 0) <= 3
                                                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                                                        : 'bg-amber-50 border-amber-200 text-amber-800'
                                                }`}>
                                                    {r.csat_rating}/5★
                                                </span>
                                            </div>
                                        ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Lightbox */}
            {lightboxUrl && (
                <div
                    className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-6"
                    onClick={() => setLightboxUrl(null)}
                >
                    <button
                        type="button"
                        onClick={() => setLightboxUrl(null)}
                        className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                    <img
                        src={lightboxUrl}
                        alt="Adjunto ampliado"
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-full max-h-full rounded-xl shadow-2xl"
                    />
                </div>
            )}
        </div>
    );
}
