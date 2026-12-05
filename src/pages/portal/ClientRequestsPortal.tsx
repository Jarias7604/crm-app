import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
    Plus,
    Lock,
    GripVertical,
    ArrowUp,
    ArrowDown,
    ArrowUpToLine,
    CheckCircle2,
    AlertCircle,
    Sparkles,
    Bug,
    Users,
    MessageSquare,
    Paperclip,
    Send,
    X,
    LogOut,
    Loader2,
    ShieldCheck,
    Mail,
    Search,
    RotateCcw,
    FileText,
    ExternalLink,
    Pencil,
    ChevronDown,
    ChevronRight,
    ChevronUp,
    Check,
    ThumbsUp,
    Star,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
    CLIENT_REQUEST_STATUS_META,
    CLIENT_REQUEST_TYPE_META,
    CLIENT_REQUEST_URGENCY_META,
    CSAT_IMPROVE_TAGS,
    CSAT_POSITIVE_TAGS,
    EXECUTIVE_SURVEY_PILLARS,
    canClientEditRequest,
    findSimilarClientRequests,
    formatDisplayTitle,
    getClientVisibleSteps,
    moveQueueItemToTop,
    partitionClientRequests,
    resolvePortalViewState,
    resolvePortalVisibleSections,
    type ClientRequestAttachment,
    type ClientRequestComment,
    type ClientRequestItem,
    type ClientRequestType,
    type ClientRequestUrgency,
    type PortalSectionFilter,
} from '../../utils/clientRequests';
import {
    externalPortalService,
    extractFilesFromClipboard,
} from '../../services/clientRequests';
import { PasteAttachmentZone } from '../../components/portal/PasteAttachmentZone';
import { PortalBoardSkeleton } from '../../components/portal/PortalBoardSkeleton';
import { CustomSelect } from '../../components/ui/CustomSelect';

function formatShortDate(iso?: string | null): string {
    if (!iso) return '—';
    try {
        const clean = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso;
        return format(new Date(clean), 'd MMM yyyy', { locale: es });
    } catch {
        return iso;
    }
}

export default function ClientRequestsPortal() {
    const { slug = '' } = useParams<{ slug: string }>();
    const [searchParams, setSearchParams] = useSearchParams();

    // Portal public branding
    const [portalInfo, setPortalInfo] = useState<{
        id: string;
        name: string;
        slug: string;
        software_name: string;
        modules: string[];
        logo_url: string | null;
        accent_color: string;
        provider_name?: string;
        last_reordered_by_name?: string | null;
        last_reordered_at?: string | null;
        survey_requested_at?: string | null;
    } | null>(null);
    const [portalError, setPortalError] = useState<string | null>(null);
    const [bootLoading, setBootLoading] = useState(true);

    // Auth state (6-digit OTP via Resend -> 30-day session)
    const [sessionToken, setSessionToken] = useState<string | null>(() =>
        slug ? externalPortalService.getStoredSessionToken(slug) : null
    );
    const [sessionLoadError, setSessionLoadError] = useState<string | null>(null);
    const boardReqSeqRef = useRef(0);
    const detailReqSeqRef = useRef(0);
    const prevSlugRef = useRef(slug);

    // Keep session token & branding cleanly scoped when navigating between portal slugs
    useEffect(() => {
        if (prevSlugRef.current === slug) return;
        prevSlugRef.current = slug;
        boardReqSeqRef.current += 1;
        const stored = slug ? externalPortalService.getStoredSessionToken(slug) : null;
        setSessionToken(stored);
        setUser(null);
        setSessionLoadError(null);
        setPortalInfo(null);
        setPortalError(null);
        setBootLoading(true);
        setRequests([]);
        setSelectedRequestId(null);
        setDetailRequest(null);
        setDetailComments([]);
    }, [slug]);
    const [user, setUser] = useState<{ id: string; email: string; full_name: string; role_label: string | null } | null>(null);
    const [teammates, setTeammates] = useState<Array<{ id: string; full_name: string; email: string; role_label: string | null }>>([]);
    const [showTeammates, setShowTeammates] = useState(false);

    // OTP Login form
    const [loginStep, setLoginStep] = useState<'email' | 'code'>('email');
    const [loginEmail, setLoginEmail] = useState('');
    const [loginName, setLoginName] = useState('');
    const [needsName, setNeedsName] = useState(false);
    const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
    const [authBusy, setAuthBusy] = useState(false);
    const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

    // Requests board state
    const [requests, setRequests] = useState<ClientRequestItem[]>([]);
    const [loadingBoard, setLoadingBoard] = useState(false);
    const [activeTab, setActiveTab] = useState<'active' | 'completed'>('active');
    const [sectionFilter, setSectionFilter] = useState<PortalSectionFilter>('all');
    const [typeFilter, setTypeFilter] = useState<'all' | ClientRequestType>('all');
    const [moduleFilter, setModuleFilter] = useState<string>('all');
    const [searchTerm, setSearchTerm] = useState('');

    // Teammate Upvotes (+1 También me afecta — prevents duplicates)
    const [myUpvotedIds, setMyUpvotedIds] = useState<Set<string>>(() => new Set());
    const [upvotingId, setUpvotingId] = useState<string | null>(null);

    // Drag & Drop (strictly En cola / queued ONLY)
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [dragOverId, setDragOverId] = useState<string | null>(null);
    const [savingOrder, setSavingOrder] = useState(false);

    // New Request Modal
    const [showNewModal, setShowNewModal] = useState(false);
    const [newType, setNewType] = useState<ClientRequestType>('bug');
    const [newTitle, setNewTitle] = useState('');
    const [newDescription, setNewDescription] = useState('');
    const [newModule, setNewModule] = useState('');
    const [newUrgency, setNewUrgency] = useState<ClientRequestUrgency>('normal');
    const [newAttachments, setNewAttachments] = useState<ClientRequestAttachment[]>([]);
    const [newUploadingCount, setNewUploadingCount] = useState(0);
    const [creatingRequest, setCreatingRequest] = useState(false);

    // Request Detail Drawer
    const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
    const [detailRequest, setDetailRequest] = useState<ClientRequestItem | null>(null);
    const [detailComments, setDetailComments] = useState<ClientRequestComment[]>([]);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [commentBody, setCommentBody] = useState('');
    const [commentAttachments, setCommentAttachments] = useState<ClientRequestAttachment[]>([]);
    const [commentUploadingCount, setCommentUploadingCount] = useState(0);
    const [sendingComment, setSendingComment] = useState(false);
    const [showClarificationBox, setShowClarificationBox] = useState(false);

    // Approval decision & Micro-CSAT UI (when status === 'ready_for_approval' or unrated completed)
    const [showAdjustInput, setShowAdjustInput] = useState(false);
    const [showApproveCsat, setShowApproveCsat] = useState(false);
    const [adjustNote, setAdjustNote] = useState('');
    const [submittingDecision, setSubmittingDecision] = useState(false);
    const [csatRating, setCsatRating] = useState<number>(0);
    const [csatTags, setCsatTags] = useState<string[]>([]);
    const [csatComment, setCsatComment] = useState('');
    const [submittingCsat, setSubmittingCsat] = useState(false);

    // Executive 5-Question Satisfaction Survey Modal
    const [showSurveyModal, setShowSurveyModal] = useState(false);
    const [surveyBannerDismissed, setSurveyBannerDismissed] = useState(false);
    const [surveyScores, setSurveyScores] = useState({
        score_speed: 5,
        score_quality: 5,
        score_communication: 5,
        score_portal_ux: 5,
    });
    const [surveyNps, setSurveyNps] = useState<number>(9);
    const [surveyComment, setSurveyComment] = useState('');
    const [submittingSurvey, setSubmittingSurvey] = useState(false);

    // Queued-only client editing (strictly disabled once status !== 'queued')
    const [urgencyPopoverReqId, setUrgencyPopoverReqId] = useState<string | null>(null);
    const [savingUrgencyId, setSavingUrgencyId] = useState<string | null>(null);
    const [isEditingDetail, setIsEditingDetail] = useState(false);
    const [editType, setEditType] = useState<ClientRequestType>('bug');
    const [editTitle, setEditTitle] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [editModule, setEditModule] = useState('');
    const [editUrgency, setEditUrgency] = useState<ClientRequestUrgency>('normal');
    const [editAttachments, setEditAttachments] = useState<ClientRequestAttachment[]>([]);
    const [editUploadingCount, setEditUploadingCount] = useState(0);
    const [savingDetailEdit, setSavingDetailEdit] = useState(false);

    // Collapsible toggle for "Requieren tu aprobación" when a client has many pending approvals
    const [attentionCollapsed, setAttentionCollapsed] = useState(false);

    // Lightbox preview for images
    const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

    // 1. Load public portal branding
    useEffect(() => {
        if (!slug) {
            setPortalError('Enlace de portal incompleto.');
            setBootLoading(false);
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const { account } = await externalPortalService.getPortalInfo(slug);
                if (!cancelled) {
                    setPortalInfo(account);
                    if (account.modules?.length > 0) setNewModule(account.modules[0]);
                }
            } catch (err: any) {
                if (!cancelled) setPortalError(err.message || 'Portal no encontrado.');
            } finally {
                if (!cancelled) setBootLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [slug]);

    // Keep browser tab title branded for the external client portal
    useEffect(() => {
        const prevTitle = document.title;
        document.title = portalInfo?.name
            ? `${portalInfo.name} · Portal de Solicitudes`
            : 'Portal de Solicitudes';
        return () => {
            document.title = prevTitle;
        };
    }, [portalInfo?.name]);

    // 2. Load requests when session token is available
    const [refreshingBoard, setRefreshingBoard] = useState(false);
    const lastSilentSyncRef = useRef<number>(0);

    const loadBoard = useCallback(
        async (token: string, silent = false) => {
            const seq = ++boardReqSeqRef.current;
            if (!silent) {
                setLoadingBoard(true);
                setSessionLoadError(null);
            } else {
                setRefreshingBoard(true);
            }
            try {
                const res = await externalPortalService.listRequests(token);
                if (seq !== boardReqSeqRef.current) return;
                setUser(res.user);
                setSessionLoadError(null);
                setPortalError(null);
                setPortalInfo(prev => ({ ...(prev || {}), ...res.account }));
                setTeammates(res.teammates || []);
                setRequests(res.requests || []);
                if (Array.isArray(res.my_upvoted_request_ids)) {
                    setMyUpvotedIds(new Set(res.my_upvoted_request_ids));
                }
            } catch (err: any) {
                if (seq !== boardReqSeqRef.current) return;
                if (err.status === 401 || err.code === 'SESSION_EXPIRED') {
                    externalPortalService.clearSessionToken(slug);
                    setSessionToken(null);
                    setUser(null);
                    setSessionLoadError(null);
                    if (!silent) toast.error('Tu sesión expiró. Solicita un nuevo código.');
                } else if (!silent) {
                    const msg = err.message || 'No se pudieron cargar las solicitudes.';
                    setSessionLoadError(msg);
                    toast.error(msg);
                }
            } finally {
                if (seq === boardReqSeqRef.current) {
                    if (!silent) setLoadingBoard(false);
                    else setRefreshingBoard(false);
                }
            }
        },
        [slug]
    );

    useEffect(() => {
        if (sessionToken) {
            loadBoard(sessionToken);
        }
    }, [sessionToken, loadBoard]);

    // Deep link ?req=<id> from email notifications
    useEffect(() => {
        const reqParam = searchParams.get('req');
        if (reqParam && sessionToken && requests.length > 0 && !selectedRequestId) {
            if (requests.some(r => r.id === reqParam)) {
                setSelectedRequestId(reqParam);
            }
        }
    }, [searchParams, sessionToken, requests, selectedRequestId]);

    // Single close helper so X button, backdrop click, and Escape never get trapped by ?req=
    const closeDetailDrawer = useCallback(() => {
        setIsEditingDetail(false);
        setSelectedRequestId(null);
        if (searchParams.get('req')) {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('req');
            setSearchParams(nextParams, { replace: true });
        }
    }, [searchParams, setSearchParams]);

    // Escape key closes lightbox / urgency popover / detail drawer / new modal
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (lightboxUrl) {
                setLightboxUrl(null);
            } else if (showSurveyModal) {
                setShowSurveyModal(false);
            } else if (urgencyPopoverReqId) {
                setUrgencyPopoverReqId(null);
            } else if (isEditingDetail) {
                setIsEditingDetail(false);
            } else if (selectedRequestId) {
                closeDetailDrawer();
            } else if (showNewModal) {
                setShowNewModal(false);
            } else if (showTeammates) {
                setShowTeammates(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [lightboxUrl, showSurveyModal, urgencyPopoverReqId, isEditingDetail, selectedRequestId, showNewModal, showTeammates, closeDetailDrawer]);

    // Close inline priority menu on outside click
    useEffect(() => {
        if (!urgencyPopoverReqId) return;
        const onDocClick = () => setUrgencyPopoverReqId(null);
        window.addEventListener('click', onDocClick);
        return () => window.removeEventListener('click', onDocClick);
    }, [urgencyPopoverReqId]);

    // Load request detail + comments (guarded against out-of-order responses)
    const loadDetail = useCallback(
        async (requestId: string, silent = false) => {
            if (!sessionToken) return;
            const seq = ++detailReqSeqRef.current;
            if (!silent) {
                setLoadingDetail(true);
                setIsEditingDetail(false);
                setShowAdjustInput(false);
                setShowApproveCsat(false);
                setShowClarificationBox(false);
                setAdjustNote('');
                setCsatRating(0);
                setCsatTags([]);
                setCsatComment('');
            }
            try {
                const res = await externalPortalService.getRequestDetail(sessionToken, requestId);
                if (seq !== detailReqSeqRef.current) return;
                setDetailRequest(res.request);
                setDetailComments(res.comments || []);
                if (!canClientEditRequest(res.request.status)) {
                    setIsEditingDetail(false);
                }
            } catch (err: any) {
                if (seq !== detailReqSeqRef.current) return;
                if (!silent) {
                    toast.error(err.message || 'No se pudo cargar el detalle.');
                    closeDetailDrawer();
                }
            } finally {
                if (!silent && seq === detailReqSeqRef.current) {
                    setLoadingDetail(false);
                }
            }
        },
        [sessionToken, closeDetailDrawer]
    );

    useEffect(() => {
        if (selectedRequestId) {
            loadDetail(selectedRequestId, false);
        } else {
            setDetailRequest(null);
            setDetailComments([]);
        }
    }, [selectedRequestId, loadDetail]);

    // Auto-refresh board & open drawer whenever the client returns to this tab or every 20s while visible
    const syncPortalNow = useCallback(
        (force = false) => {
            if (!sessionToken) return;
            const now = Date.now();
            if (!force && now - lastSilentSyncRef.current < 3000) return;
            lastSilentSyncRef.current = now;
            void loadBoard(sessionToken, true);
            if (selectedRequestId) {
                void loadDetail(selectedRequestId, true);
            }
        },
        [sessionToken, selectedRequestId, loadBoard, loadDetail]
    );

    useEffect(() => {
        if (!sessionToken) return;
        const onVisible = () => {
            if (document.visibilityState === 'visible') {
                syncPortalNow(false);
            }
        };
        const onFocus = () => syncPortalNow(false);
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') {
                syncPortalNow(true);
            }
        }, 20_000);
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onFocus);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onFocus);
        };
    }, [sessionToken, syncPortalNow]);

    // ─── OTP Handlers ─────────────────────────────────────────────────────────
    const handleRequestOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        const email = loginEmail.trim().toLowerCase();
        if (!email || !email.includes('@')) {
            toast.error('Ingresa un correo válido.');
            return;
        }
        setAuthBusy(true);
        try {
            const res = await externalPortalService.requestOtp(slug, email, loginName.trim() || undefined);
            setNeedsName(Boolean(res.needs_name));
            setLoginStep('code');
            setOtpDigits(['', '', '', '', '', '']);
            toast.success(`Código de 6 dígitos enviado a ${email}`);
            setTimeout(() => otpRefs.current[0]?.focus(), 80);
        } catch (err: any) {
            toast.error(err.message || 'No se pudo enviar el código.');
        } finally {
            setAuthBusy(false);
        }
    };

    const handleVerifyOtp = async (codeOverride?: string) => {
        if (authBusy) return;
        const code = (codeOverride ?? otpDigits.join('')).replace(/\D/g, '');
        if (code.length !== 6) {
            toast.error('Ingresa los 6 dígitos del código.');
            return;
        }
        if (needsName && loginName.trim().length < 2) {
            toast.error('Escribe tu nombre completo para identificarte en las solicitudes.');
            return;
        }
        setAuthBusy(true);
        try {
            const res = await externalPortalService.verifyOtp(
                slug,
                loginEmail.trim().toLowerCase(),
                code,
                loginName.trim() || undefined
            );
            externalPortalService.saveSessionToken(slug, res.session_token);
            setSessionToken(res.session_token);
            setUser(res.user);
            setSessionLoadError(null);
            toast.success(`Bienvenido, ${res.user.full_name}`);
        } catch (err: any) {
            toast.error(err.message || 'Código incorrecto.');
        } finally {
            setAuthBusy(false);
        }
    };

    const handleOtpChange = (index: number, raw: string) => {
        const digits = raw.replace(/\D/g, '');
        if (!digits) {
            const next = [...otpDigits];
            next[index] = '';
            setOtpDigits(next);
            return;
        }
        if (digits.length > 1) {
            const next = [...otpDigits];
            for (let i = 0; i < 6 && i < digits.length; i++) {
                next[i] = digits[i];
            }
            setOtpDigits(next);
            const focusIdx = Math.min(5, digits.length - 1);
            otpRefs.current[focusIdx]?.focus();
            if (digits.length >= 6 && !needsName) {
                handleVerifyOtp(next.join(''));
            }
            return;
        }
        const next = [...otpDigits];
        next[index] = digits[0];
        setOtpDigits(next);
        if (index < 5) {
            otpRefs.current[index + 1]?.focus();
        } else if (!needsName && next.every(Boolean)) {
            handleVerifyOtp(next.join(''));
        }
    };

    const handleLogout = async () => {
        boardReqSeqRef.current += 1;
        if (sessionToken) {
            externalPortalService.logout(sessionToken).catch(() => {});
        }
        externalPortalService.clearSessionToken(slug);
        setSessionToken(null);
        setUser(null);
        setSessionLoadError(null);
        setRequests([]);
        setLoginStep('email');
        setOtpDigits(['', '', '', '', '', '']);
    };

    // ─── Upload & Ctrl+V Handlers ─────────────────────────────────────────────
    const uploadFilesInto = async (
        files: File[],
        target: 'new' | 'comment' | 'edit'
    ) => {
        if (!sessionToken || files.length === 0) return;
        const setCount =
            target === 'new'
                ? setNewUploadingCount
                : target === 'edit'
                    ? setEditUploadingCount
                    : setCommentUploadingCount;
        const setList =
            target === 'new'
                ? setNewAttachments
                : target === 'edit'
                    ? setEditAttachments
                    : setCommentAttachments;

        setCount(c => c + files.length);
        let uploadedOk = 0;
        for (const file of files) {
            try {
                const att = await externalPortalService.uploadFile(sessionToken, file, user?.full_name);
                setList(prev => [...prev, att]);
                uploadedOk += 1;
            } catch (err: any) {
                toast.error(err.message || `Error al subir ${file.name}`);
            } finally {
                setCount(c => Math.max(0, c - 1));
            }
        }
        if (uploadedOk > 0) {
            toast.success(
                uploadedOk === 1 ? 'Adjunto pegado y listo' : `${uploadedOk} adjuntos listos`
            );
        }
    };

    const handleModalPaste = (e: React.ClipboardEvent) => {
        const files = extractFilesFromClipboard(e.clipboardData);
        if (files.length > 0) {
            e.preventDefault();
            uploadFilesInto(files, 'new');
        }
    };

    const handleCommentPaste = (e: React.ClipboardEvent) => {
        const files = extractFilesFromClipboard(e.clipboardData);
        if (files.length > 0) {
            e.preventDefault();
            uploadFilesInto(files, 'comment');
        }
    };

    const handleEditPaste = (e: React.ClipboardEvent) => {
        if (!isEditingDetail) return;
        const files = extractFilesFromClipboard(e.clipboardData);
        if (files.length > 0) {
            e.preventDefault();
            uploadFilesInto(files, 'edit');
        }
    };

    // ─── Create Request ───────────────────────────────────────────────────────
    const handleCreateRequest = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!sessionToken) return;
        if (newTitle.trim().length < 3) {
            toast.error('Escribe un título claro.');
            return;
        }
        if (newUploadingCount > 0) {
            toast.error('Espera un segundo mientras terminan de subir los adjuntos.');
            return;
        }
        setCreatingRequest(true);
        try {
            const { request: created } = await externalPortalService.createRequest(sessionToken, {
                request_type: newType,
                title: newTitle.trim(),
                description: newDescription.trim(),
                module_name: newModule || null,
                urgency: newUrgency,
                attachments: newAttachments,
            });
            setRequests(prev => [...prev, created]);
            setShowNewModal(false);
            setNewTitle('');
            setNewDescription('');
            setNewAttachments([]);
            setNewUrgency('normal');
            setActiveTab('active');
            setSectionFilter('all');
            toast.success(`Solicitud ${created.request_code} enviada a tu cola`);
        } catch (err: any) {
            toast.error(err.message || 'Error al crear la solicitud.');
        } finally {
            setCreatingRequest(false);
        }
    };

    // Live Anti-Duplicate Radar while typing a new request title
    const similarNewMatches = useMemo(
        () => (showNewModal ? findSimilarClientRequests(newTitle, newModule || null, requests) : []),
        [showNewModal, newTitle, newModule, requests]
    );

    // Faceted counts for Module dropdown & Type segmented control (reflects active tab, section & search)
    const portalScopedForTab = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return requests.filter(r => {
            if (activeTab === 'completed') {
                if (r.status !== 'completed') return false;
            } else {
                if (r.status === 'completed') return false;
                if (sectionFilter === 'attention' && r.status !== 'ready_for_approval' && r.status !== 'waiting_client') return false;
                if (sectionFilter === 'in_progress' && (r.status === 'queued' || r.status === 'ready_for_approval' || r.status === 'waiting_client')) return false;
                if (sectionFilter === 'queued' && r.status !== 'queued') return false;
            }
            if (q) {
                const hay = `${r.request_code} ${r.title} ${r.description} ${r.requester_name} ${r.module_name || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [requests, activeTab, sectionFilter, searchTerm]);

    const portalModuleCounts = useMemo(() => {
        const map = new Map<string, number>();
        let total = 0;
        portalScopedForTab.forEach((r) => {
            if (typeFilter !== 'all' && r.request_type !== typeFilter) return;
            total += 1;
            if (r.module_name) {
                map.set(r.module_name, (map.get(r.module_name) || 0) + 1);
            }
        });
        return { map, total };
    }, [portalScopedForTab, typeFilter]);

    const portalTypeCounts = useMemo(() => {
        let all = 0;
        let bug = 0;
        let feature = 0;
        portalScopedForTab.forEach((r) => {
            if (moduleFilter !== 'all' && (r.module_name || '') !== moduleFilter) return;
            all += 1;
            if (r.request_type === 'bug') bug += 1;
            else if (r.request_type === 'feature') feature += 1;
        });
        return { all, bug, feature };
    }, [portalScopedForTab, moduleFilter]);

    const availableModules = useMemo(() => {
        const set = new Set<string>();
        (portalInfo?.modules || []).forEach((m) => {
            if (m) set.add(m);
        });
        requests.forEach((r) => {
            if (r.module_name) set.add(r.module_name);
        });
        return Array.from(set).sort((a, b) => {
            const diff = (portalModuleCounts.map.get(b) || 0) - (portalModuleCounts.map.get(a) || 0);
            return diff !== 0 ? diff : a.localeCompare(b);
        });
    }, [portalInfo?.modules, requests, portalModuleCounts]);

    // ─── Partition & Filter Requests ──────────────────────────────────────────
    const filteredRequests = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return requests.filter(r => {
            if (typeFilter !== 'all' && r.request_type !== typeFilter) return false;
            if (moduleFilter !== 'all' && (r.module_name || '') !== moduleFilter) return false;
            if (q) {
                const hay = `${r.request_code} ${r.title} ${r.description} ${r.requester_name} ${r.module_name || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [requests, typeFilter, moduleFilter, searchTerm]);

    const { activeLocked, queued, completed } = useMemo(
        () => partitionClientRequests(filteredRequests),
        [filteredRequests]
    );

    // Full unfiltered queued order for safe reordering
    const allQueuedOrdered = useMemo(
        () =>
            requests
                .filter(r => r.status === 'queued')
                .sort((a, b) => a.client_priority_rank - b.client_priority_rank),
        [requests]
    );

    const canReorderNow = typeFilter === 'all' && moduleFilter === 'all' && !searchTerm.trim();

    const commitQueueOrder = async (newOrderedIds: string[]) => {
        if (!sessionToken) return;
        // Optimistic update
        const rankMap = new Map<string, number>();
        newOrderedIds.forEach((id, idx) => rankMap.set(id, idx + 1));
        const previousRequests = requests;
        setRequests(prev =>
            prev.map(r =>
                r.status === 'queued' && rankMap.has(r.id)
                    ? { ...r, client_priority_rank: rankMap.get(r.id)! }
                    : r
            )
        );
        setSavingOrder(true);
        try {
            const res = await externalPortalService.reorderQueue(sessionToken, newOrderedIds);
            if (res.last_reordered_by_name) {
                setPortalInfo(prev =>
                    prev
                        ? {
                              ...prev,
                              last_reordered_by_name: res.last_reordered_by_name,
                              last_reordered_at: res.last_reordered_at || new Date().toISOString(),
                          }
                        : prev
                );
            }
            toast.success('Orden de prioridad guardado', { duration: 1800 });
        } catch (err: any) {
            setRequests(previousRequests);
            toast.error(err.message || 'No se pudo actualizar el orden.');
        } finally {
            setSavingOrder(false);
        }
    };

    const handleMoveQueueItem = (id: string, direction: 'up' | 'down') => {
        const ids = allQueuedOrdered.map(r => r.id);
        const idx = ids.indexOf(id);
        if (idx === -1) return;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= ids.length) return;
        const next = [...ids];
        [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
        commitQueueOrder(next);
    };

    const handleMoveQueueToTop = (id: string) => {
        const ids = allQueuedOrdered.map(r => r.id);
        const next = moveQueueItemToTop(ids, id);
        if (next === ids) return;
        commitQueueOrder(next);
    };

    const handleToggleUpvote = async (requestId: string, requestCode?: string, closeModalOnSuccess = false) => {
        if (!sessionToken || upvotingId) return;
        const wasUpvoted = myUpvotedIds.has(requestId);
        setUpvotingId(requestId);
        setMyUpvotedIds(prev => {
            const next = new Set(prev);
            if (wasUpvoted) next.delete(requestId);
            else next.add(requestId);
            return next;
        });
        setRequests(prev =>
            prev.map(r =>
                r.id === requestId
                    ? { ...r, upvote_count: Math.max(0, (r.upvote_count || 0) + (wasUpvoted ? -1 : 1)) }
                    : r
            )
        );
        if (detailRequest?.id === requestId) {
            setDetailRequest(prev =>
                prev
                    ? { ...prev, upvote_count: Math.max(0, (prev.upvote_count || 0) + (wasUpvoted ? -1 : 1)) }
                    : prev
            );
        }
        try {
            const res = await externalPortalService.toggleUpvote(sessionToken, requestId);
            setMyUpvotedIds(prev => {
                const next = new Set(prev);
                if (res.upvoted) next.add(requestId);
                else next.delete(requestId);
                return next;
            });
            setRequests(prev =>
                prev.map(r => (r.id === requestId ? { ...r, upvote_count: res.upvote_count } : r))
            );
            if (detailRequest?.id === requestId) {
                setDetailRequest(prev => (prev ? { ...prev, upvote_count: res.upvote_count } : prev));
            }
            if (res.upvoted) {
                toast.success(
                    requestCode
                        ? `¡Apoyo +1 sumado a ${requestCode}! Evitamos duplicado`
                        : '¡Apoyo +1 registrado!',
                    { duration: 2200 }
                );
            }
            if (closeModalOnSuccess && res.upvoted) {
                setShowNewModal(false);
                setNewTitle('');
                setNewDescription('');
                setNewAttachments([]);
            }
        } catch (err: any) {
            setMyUpvotedIds(prev => {
                const next = new Set(prev);
                if (wasUpvoted) next.add(requestId);
                else next.delete(requestId);
                return next;
            });
            toast.error(err.message || 'No se pudo registrar tu voto.');
            void loadBoard(sessionToken, true);
        } finally {
            setUpvotingId(null);
        }
    };

    const handleQueueDrop = (targetId: string) => {
        if (savingOrder || !draggingId || draggingId === targetId) {
            setDraggingId(null);
            setDragOverId(null);
            return;
        }
        const ids = allQueuedOrdered.map(r => r.id);
        const fromIdx = ids.indexOf(draggingId);
        const toIdx = ids.indexOf(targetId);
        if (fromIdx === -1 || toIdx === -1) {
            setDraggingId(null);
            setDragOverId(null);
            return;
        }
        const next = [...ids];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        setDraggingId(null);
        setDragOverId(null);
        commitQueueOrder(next);
    };

    // ─── Client Edit (Strictly Queued / Untouched Requests ONLY) ──────────────
    const handleQuickUrgencyChange = async (req: ClientRequestItem, nextUrgency: ClientRequestUrgency) => {
        setUrgencyPopoverReqId(null);
        if (!sessionToken || !canClientEditRequest(req.status) || req.urgency === nextUrgency) return;
        const prevUrgency = req.urgency;
        setSavingUrgencyId(req.id);
        setRequests(prev => prev.map(r => (r.id === req.id ? { ...r, urgency: nextUrgency } : r)));
        if (detailRequest?.id === req.id) {
            setDetailRequest(prev => (prev ? { ...prev, urgency: nextUrgency } : prev));
        }
        try {
            const res = await externalPortalService.updateQueuedRequest(sessionToken, req.id, {
                urgency: nextUrgency,
            });
            setRequests(prev => prev.map(r => (r.id === req.id ? { ...r, ...res.request } : r)));
            if (detailRequest?.id === req.id) {
                setDetailRequest(res.request);
                if (res.comment) {
                    setDetailComments(prev => [...prev, res.comment!]);
                }
            }
            toast.success(`Prioridad cambiada a ${CLIENT_REQUEST_URGENCY_META[nextUrgency].label}`, {
                duration: 1800,
            });
        } catch (err: any) {
            setRequests(prev => prev.map(r => (r.id === req.id ? { ...r, urgency: prevUrgency } : r)));
            if (detailRequest?.id === req.id) {
                setDetailRequest(prev => (prev ? { ...prev, urgency: prevUrgency } : prev));
            }
            toast.error(err.message || 'No se pudo actualizar la prioridad.');
            if (err.status === 409) {
                void loadBoard(sessionToken, true);
            }
        } finally {
            setSavingUrgencyId(null);
        }
    };

    const startEditingDetail = () => {
        if (!detailRequest || !canClientEditRequest(detailRequest.status)) return;
        setEditType(detailRequest.request_type);
        setEditTitle(detailRequest.title || '');
        setEditDescription(detailRequest.description || '');
        setEditModule(detailRequest.module_name || '');
        setEditUrgency(detailRequest.urgency || 'normal');
        setEditAttachments(detailRequest.attachments || []);
        setEditUploadingCount(0);
        setShowClarificationBox(false);
        setIsEditingDetail(true);
    };

    const handleSaveDetailEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!sessionToken || !detailRequest || !canClientEditRequest(detailRequest.status)) return;
        if (editTitle.trim().length < 3) {
            toast.error('Escribe un título claro de al menos 3 caracteres.');
            return;
        }
        if (editUploadingCount > 0) {
            toast.error('Espera un segundo mientras terminan de subir los adjuntos.');
            return;
        }
        setSavingDetailEdit(true);
        try {
            const res = await externalPortalService.updateQueuedRequest(sessionToken, detailRequest.id, {
                request_type: editType,
                title: editTitle.trim(),
                description: editDescription.trim(),
                module_name: editModule || null,
                urgency: editUrgency,
                attachments: editAttachments,
            });
            setDetailRequest(res.request);
            setRequests(prev => prev.map(r => (r.id === res.request.id ? { ...r, ...res.request } : r)));
            if (res.comment) {
                setDetailComments(prev => [...prev, res.comment!]);
            }
            setIsEditingDetail(false);
            toast.success(res.unchanged ? 'Sin cambios pendientes' : 'Solicitud actualizada');
        } catch (err: any) {
            toast.error(err.message || 'No se pudieron guardar los cambios.');
            if (err.status === 409) {
                setIsEditingDetail(false);
                void loadBoard(sessionToken, true);
                void loadDetail(detailRequest.id, true);
            }
        } finally {
            setSavingDetailEdit(false);
        }
    };

    // ─── Comments & Review Decision ───────────────────────────────────────────
    const handleSendComment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!sessionToken || !detailRequest) return;
        if (!commentBody.trim() && commentAttachments.length === 0) return;
        if (commentUploadingCount > 0) {
            toast.error('Espera a que terminen de subir los adjuntos.');
            return;
        }
        setSendingComment(true);
        try {
            const res = await externalPortalService.addComment(
                sessionToken,
                detailRequest.id,
                commentBody.trim(),
                commentAttachments
            );
            setDetailComments(prev => [...prev, res.comment]);
            if (res.status !== detailRequest.status) {
                setDetailRequest(prev => (prev ? { ...prev, status: res.status } : prev));
                setRequests(prev =>
                    prev.map(r => (r.id === detailRequest.id ? { ...r, status: res.status } : r))
                );
            }
            setCommentBody('');
            setCommentAttachments([]);
            setShowClarificationBox(false);
        } catch (err: any) {
            toast.error(err.message || 'No se pudo enviar el comentario.');
        } finally {
            setSendingComment(false);
        }
    };

    const handleReviewDecision = async (
        decision: 'approve' | 'request_changes',
        includeCsat = false
    ) => {
        if (!sessionToken || !detailRequest) return;
        if (decision === 'request_changes' && !adjustNote.trim()) {
            toast.error('Escribe brevemente qué ajuste se necesita.');
            return;
        }
        setSubmittingDecision(true);
        try {
            const res = await externalPortalService.submitReviewDecision(
                sessionToken,
                detailRequest.id,
                decision,
                adjustNote.trim() || undefined,
                includeCsat && csatRating >= 1
                    ? {
                          rating: csatRating,
                          tags: csatTags,
                          comment: csatComment.trim() || undefined,
                      }
                    : undefined
            );
            toast.success(
                decision === 'approve'
                    ? includeCsat && csatRating >= 1
                        ? `¡Aprobado y calificado (${csatRating}/5★)! Gracias por tu opinión`
                        : '¡Aprobado y marcado como completado!'
                    : 'Ajuste reportado — regresó a En progreso'
            );
            setShowAdjustInput(false);
            setShowApproveCsat(false);
            setAdjustNote('');
            setCsatRating(0);
            setCsatTags([]);
            setCsatComment('');
            setRequests(prev =>
                prev.map(r =>
                    r.id === detailRequest.id
                        ? {
                              ...r,
                              status: res.status,
                              ...(res.csat_rating ? { csat_rating: res.csat_rating } : {}),
                          }
                        : r
                )
            );
            await loadDetail(detailRequest.id);
        } catch (err: any) {
            toast.error(err.message || 'No se pudo registrar tu decisión.');
        } finally {
            setSubmittingDecision(false);
        }
    };

    const handleSubmitStandaloneCsat = async () => {
        if (!sessionToken || !detailRequest || csatRating < 1) {
            toast.error('Elige de 1 a 5 estrellas.');
            return;
        }
        setSubmittingCsat(true);
        try {
            const res = await externalPortalService.submitDeliveryCsat(sessionToken, detailRequest.id, {
                rating: csatRating,
                tags: csatTags,
                comment: csatComment.trim() || undefined,
            });
            setDetailRequest(prev =>
                prev
                    ? {
                          ...prev,
                          csat_rating: res.csat_rating,
                          csat_tags: res.csat_tags,
                          csat_comment: res.csat_comment,
                          csat_rated_by: res.csat_rated_by,
                          csat_rated_at: res.csat_rated_at,
                      }
                    : prev
            );
            setRequests(prev =>
                prev.map(r => (r.id === detailRequest.id ? { ...r, csat_rating: res.csat_rating } : r))
            );
            toast.success(`¡Gracias! Calificación ${res.csat_rating}/5★ guardada`);
        } catch (err: any) {
            toast.error(err.message || 'No se pudo guardar la calificación.');
        } finally {
            setSubmittingCsat(false);
        }
    };

    const handleSubmitExecutiveSurvey = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!sessionToken) return;
        setSubmittingSurvey(true);
        try {
            await externalPortalService.submitExecutiveSurvey(sessionToken, {
                ...surveyScores,
                nps_score: surveyNps,
                comment: surveyComment.trim() || undefined,
            });
            setPortalInfo(prev => (prev ? { ...prev, survey_requested_at: null } : prev));
            setShowSurveyModal(false);
            setSurveyBannerDismissed(true);
            setSurveyComment('');
            toast.success('¡Muchas gracias! Tu evaluación ayuda a mejorar cada entrega.');
        } catch (err: any) {
            toast.error(err.message || 'No se pudo enviar la evaluación.');
        } finally {
            setSubmittingSurvey(false);
        }
    };

    // ─── Loading / Session Hydration / Not Found States ───────────────────────
    const viewState = resolvePortalViewState({
        bootLoading,
        hasPortalInfo: Boolean(portalInfo),
        portalError,
        hasSessionToken: Boolean(sessionToken),
        hasUser: Boolean(user),
        sessionLoadError,
    });

    if (viewState === 'boot_loading') {
        return (
            <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
            </div>
        );
    }

    if (viewState === 'restoring_session') {
        return (
            <PortalBoardSkeleton
                portalName={portalInfo?.name}
                softwareName={portalInfo?.software_name}
            />
        );
    }

    if (viewState === 'session_error') {
        return (
            <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
                <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs">
                    <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
                        <AlertCircle className="w-5 h-5" />
                    </div>
                    <h1 className="text-lg font-bold text-slate-900">No pudimos conectar con tu portal</h1>
                    <p className="text-sm text-slate-500 mt-1.5">
                        {sessionLoadError || 'Ocurrió un problema temporal al cargar tus solicitudes.'}
                    </p>
                    <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => sessionToken && loadBoard(sessionToken)}
                            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                            Reintentar
                        </button>
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            Cambiar cuenta
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (viewState === 'portal_error' || !portalInfo) {
        return (
            <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
                <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs">
                    <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
                        <AlertCircle className="w-5 h-5" />
                    </div>
                    <h1 className="text-lg font-bold text-slate-900">Portal no disponible</h1>
                    <p className="text-sm text-slate-500 mt-1.5">{portalError || 'Verifica el enlace con tu proveedor.'}</p>
                </div>
            </div>
        );
    }

    // ─── OTP LOGIN SCREEN (Clean Minimalist Enterprise Light) ─────────────────
    if (viewState === 'login' || !sessionToken || !user) {
        return (
            <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center items-center p-5">
                <div className="w-full max-w-[440px]">
                    <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_4px_24px_rgba(15,23,42,0.05)] overflow-hidden">
                        <div className="p-7 sm:p-8">
                            <div className="flex items-center gap-3.5 mb-6">
                                <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
                                    {portalInfo.name.slice(0, 2).toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                    <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold uppercase tracking-wider">
                                        {portalInfo.software_name}
                                    </span>
                                    <h1 className="text-base font-bold text-slate-900 truncate mt-0.5">{portalInfo.name}</h1>
                                </div>
                            </div>

                            {loginStep === 'email' ? (
                                <form onSubmit={handleRequestOtp} className="space-y-4">
                                    <div>
                                        <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                                            Portal de Solicitudes
                                        </h2>
                                        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                                            Ingresa tu correo corporativo y te enviaremos un <strong className="text-slate-700">código seguro de 6 dígitos</strong> para ver, crear y priorizar las solicitudes de tu empresa.
                                        </p>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                            Correo electrónico autorizado
                                        </label>
                                        <div className="relative">
                                            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                            <input
                                                type="email"
                                                required
                                                autoFocus
                                                value={loginEmail}
                                                onChange={(e) => setLoginEmail(e.target.value)}
                                                placeholder="nombre@tuempresa.com"
                                                className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-50/60 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/15 focus:border-sky-500 transition-all"
                                            />
                                        </div>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={authBusy}
                                        className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-2xs flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                        {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                                        Enviar código de acceso
                                    </button>
                                </form>
                            ) : (
                                <div className="space-y-4">
                                    <div>
                                        <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                                            Revisa tu correo
                                        </h2>
                                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                            Enviamos un código de 6 dígitos a <strong className="text-slate-900">{loginEmail}</strong>. Puedes pegarlo directo con <code>Ctrl + V</code>.
                                        </p>
                                    </div>

                                    {needsName && (
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                                Tu nombre completo
                                            </label>
                                            <input
                                                type="text"
                                                value={loginName}
                                                onChange={(e) => setLoginName(e.target.value)}
                                                placeholder="Ej. María González"
                                                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/15 focus:border-sky-500"
                                            />
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between gap-2">
                                        {otpDigits.map((digit, i) => (
                                            <input
                                                key={i}
                                                ref={(el) => { otpRefs.current[i] = el; }}
                                                type="text"
                                                inputMode="numeric"
                                                maxLength={6}
                                                value={digit}
                                                onChange={(e) => handleOtpChange(i, e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Backspace' && !otpDigits[i] && i > 0) {
                                                        otpRefs.current[i - 1]?.focus();
                                                    }
                                                }}
                                                className="w-11 h-12 text-center text-lg font-bold font-mono text-slate-900 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 transition-all"
                                            />
                                        ))}
                                    </div>

                                    <button
                                        type="button"
                                        disabled={authBusy}
                                        onClick={() => handleVerifyOtp()}
                                        className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-2xs flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                        {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                                        Verificar y entrar
                                    </button>

                                    <div className="flex items-center justify-between pt-1 text-xs">
                                        <button
                                            type="button"
                                            onClick={() => setLoginStep('email')}
                                            className="text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
                                        >
                                            ← Cambiar correo
                                        </button>
                                        <button
                                            type="button"
                                            disabled={authBusy}
                                            onClick={handleRequestOtp}
                                            className="text-sky-600 hover:text-sky-800 font-semibold cursor-pointer"
                                        >
                                            Reenviar código
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-400 mt-4">
                        <span>Sin contraseñas</span>
                        <span>·</span>
                        <span>Sesión segura 30 días</span>
                        <span>·</span>
                        <span>Exclusivo {portalInfo.name}</span>
                    </div>
                </div>
            </div>
        );
    }

    // ─── MAIN PORTAL BOARD (AUTHENTICATED EXTERNAL CLIENT) ────────────────────
    // Mutually-exclusive partition so top counters ALWAYS sum exactly to Activas:
    // attentionItems (ready_for_approval / waiting_client) + inWorkItems (in_progress / in_review) + queued === activeCount
    const attentionItems = activeLocked.filter(
        r => r.status === 'ready_for_approval' || r.status === 'waiting_client'
    );
    const inWorkItems = activeLocked.filter(
        r => r.status !== 'ready_for_approval' && r.status !== 'waiting_client'
    );
    const attentionCount = attentionItems.length;
    const inWorkCount = inWorkItems.length;
    const activeCount = attentionCount + inWorkCount + queued.length;
    const approvalCount = requests.filter(r => r.status === 'ready_for_approval').length;
    const waitingCount = requests.filter(r => r.status === 'waiting_client').length;
    const attentionPillLabel = approvalCount > 0 && waitingCount === 0 ? 'por aprobar' : 'por revisar';
    const firstName = (user.full_name || '').trim().split(/\s+/)[0] || user.full_name;
    // Prevent disappearing-pill trap if user resolves the last attention item while filtered on 'attention'
    const effectiveSectionFilter: PortalSectionFilter =
        sectionFilter === 'attention' && attentionCount === 0 ? 'all' : sectionFilter;
    const visibleSections = resolvePortalVisibleSections(activeTab, effectiveSectionFilter);
    const showAttentionSection =
        visibleSections.showLocked &&
        (visibleSections.onlyAttention || (effectiveSectionFilter === 'all' && attentionItems.length > 0));
    const showInWorkSection =
        visibleSections.showLocked &&
        !visibleSections.onlyAttention &&
        (inWorkItems.length > 0 || effectiveSectionFilter === 'in_progress');
    // Shared exact column tracks across ALL Portal tables for laser-straight vertical alignment
    const PORTAL_GRID_COLS = 'md:grid md:grid-cols-[54px_minmax(0,1fr)_88px_92px_82px_84px_150px] md:gap-2.5 md:items-center';

    const toggleSectionPill = (target: 'in_progress' | 'queued' | 'attention') => {
        if (activeTab === 'active' && sectionFilter === target) {
            setSectionFilter('all');
        } else {
            setActiveTab('active');
            setSectionFilter(target);
            if (target === 'attention') setAttentionCollapsed(false);
        }
    };

    const toggleCompletedPill = () => {
        if (activeTab === 'completed') {
            setActiveTab('active');
            setSectionFilter('all');
        } else {
            setActiveTab('completed');
            setSectionFilter('all');
        }
    };

    const guidedSummaryText = approvalCount > 0
        ? `Tienes ${approvalCount} entrega${approvalCount > 1 ? 's' : ''} lista${approvalCount > 1 ? 's' : ''} para tu aprobación. Haz clic en una fila para probar y aprobar.`
        : waitingCount > 0
            ? `El equipo espera tu confirmación en ${waitingCount} solicitud${waitingCount > 1 ? 'es' : ''} para continuar avanzando.`
            : queued.length > 0
                ? `Tienes ${queued.length} solicitud${queued.length > 1 ? 'es' : ''} en cola. Cambia prioridad en 1 clic, sube a #1 o arrastra ⋮⋮.`
                : inWorkCount > 0
                    ? `Nuestro equipo ya está trabajando ${inWorkCount} solicitud${inWorkCount > 1 ? 'es' : ''} de ${portalInfo.name}. Haz clic en cualquier fila para ver avances.`
                    : `Bienvenido al centro de solicitudes de ${portalInfo.name}. Reporta errores o solicita mejoras pegando capturas directo con Ctrl + V.`;

    return (
        <div className="min-h-screen bg-[#F7F8FA] text-slate-900 antialiased">
            {/* Executive Solid Deep Navy Top Header (crisp framing, zero AI purple gradients) */}
            <header className="sticky top-0 z-30 bg-[#0B1220] text-white border-b border-white/[0.08] shadow-[0_1px_12px_rgba(11,18,32,0.14)]">
                <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-white/10 ring-1 ring-inset ring-white/15 text-white flex items-center justify-center font-semibold text-xs tracking-tight shrink-0">
                            {portalInfo.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h1 className="text-sm sm:text-[15px] font-semibold text-white truncate tracking-[-0.01em]">
                                    {portalInfo.name}
                                </h1>
                                <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-white/[0.08] text-slate-300 text-[10px] font-medium tracking-wide">
                                    {portalInfo.software_name}
                                </span>
                            </div>
                            <p className="text-[11px] text-slate-400 truncate">
                                Portal de Solicitudes · <span className="font-medium text-slate-200">{user.full_name}</span>
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        {teammates.length > 1 && (
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setShowTeammates(v => !v)}
                                    className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
                                    title="Personas de tu empresa con acceso a este tablero"
                                >
                                    <Users className="w-3.5 h-3.5 text-slate-400" />
                                    {teammates.length} en tu equipo
                                </button>
                                {showTeammates && (
                                    <div className="absolute right-0 mt-2 w-64 bg-white text-slate-900 border border-slate-200/90 rounded-xl shadow-lg p-3.5 z-40">
                                        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                                            Acceso compartido ({portalInfo.name})
                                        </p>
                                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                                            {teammates.map(tm => (
                                                <div key={tm.id} className="text-xs py-1 border-b border-slate-100 last:border-0">
                                                    <p className="font-medium text-slate-800">{tm.full_name}</p>
                                                    <p className="text-[11px] text-slate-400 truncate">{tm.email}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <button
                            type="button"
                            data-testid="portal-open-survey-btn"
                            onClick={() => setShowSurveyModal(true)}
                            title="Evaluar experiencia de servicio (5 preguntas rápidas)"
                            className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                                portalInfo.survey_requested_at
                                    ? 'bg-amber-400/15 hover:bg-amber-400/20 text-amber-100 ring-1 ring-inset ring-amber-400/30'
                                    : 'bg-transparent hover:bg-white/[0.08] text-slate-300 hover:text-white'
                            }`}
                        >
                            <Star className={`w-3.5 h-3.5 ${portalInfo.survey_requested_at ? 'text-amber-300 fill-amber-300' : 'text-amber-300/80'}`} />
                            <span className="hidden lg:inline">Evaluar servicio</span>
                            {portalInfo.survey_requested_at && (
                                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#0B1220]" />
                            )}
                        </button>

                        <button
                            type="button"
                            onClick={() => syncPortalNow(true)}
                            disabled={refreshingBoard}
                            title="Actualizar estado de solicitudes"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-slate-200 hover:text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
                        >
                            <RotateCcw className={`w-3.5 h-3.5 text-slate-400 ${refreshingBoard ? 'animate-spin text-sky-400' : ''}`} />
                            <span className="hidden md:inline">Actualizar</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setShowNewModal(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-xs sm:text-[13px] font-semibold transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.2)] cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span>Nueva solicitud</span>
                        </button>

                        <button
                            type="button"
                            onClick={handleLogout}
                            className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-slate-400 hover:text-white transition-colors cursor-pointer"
                            title="Cerrar sesión"
                        >
                            <LogOut className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </header>

            {/* Main Container */}
            <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
                {/* Optional On-Demand 5-Question Survey Invite Banner (only when requested by provider) */}
                {portalInfo.survey_requested_at && !surveyBannerDismissed && (
                    <div
                        data-testid="portal-survey-invite-banner"
                        className="bg-white border border-slate-200/80 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.025)]"
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                                <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                            </span>
                            <p className="text-xs text-slate-600 leading-snug">
                                <strong className="text-slate-900 font-semibold">¿Cómo vamos con tu servicio?</strong>{' '}
                                Tu opinión en 5 preguntas rápidas (40 seg) nos ayuda a mejorar cada entrega para {portalInfo.name}.
                            </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                            <button
                                type="button"
                                onClick={() => setShowSurveyModal(true)}
                                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
                            >
                                Responder ahora
                            </button>
                            <button
                                type="button"
                                onClick={() => setSurveyBannerDismissed(true)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                                title="Después"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                )}

                {/* Open Editorial Hero Strip + Unified Architectural Status Capsule */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-0.5">
                    <div className="min-w-0">
                        <h2 className="text-[17px] font-semibold text-slate-900 tracking-[-0.015em] leading-snug">
                            Hola, {firstName}
                        </h2>
                        <p className="text-[13px] text-slate-500 leading-snug mt-0.5">
                            {guidedSummaryText}
                        </p>
                    </div>

                    <div
                        className="inline-flex flex-wrap items-center gap-0.5 bg-white border border-slate-200/80 rounded-xl p-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)] self-start lg:self-auto shrink-0"
                        data-testid="portal-status-pills"
                    >
                        {attentionCount > 0 && (
                            <button
                                type="button"
                                data-testid="portal-pill-attention"
                                onClick={() => toggleSectionPill('attention')}
                                aria-pressed={activeTab === 'active' && sectionFilter === 'attention'}
                                title="Filtrar entregas que requieren tu aprobación o respuesta"
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] transition-all cursor-pointer ${
                                    activeTab === 'active' && sectionFilter === 'attention'
                                        ? 'bg-teal-50 text-teal-900 font-semibold'
                                        : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 font-medium'
                                }`}
                            >
                                <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                                <span className="font-semibold tabular-nums text-slate-900">{attentionCount}</span>
                                <span>{attentionPillLabel}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            data-testid="portal-pill-in-progress"
                            onClick={() => toggleSectionPill('in_progress')}
                            aria-pressed={activeTab === 'active' && sectionFilter === 'in_progress'}
                            title="Filtrar solicitudes que el equipo está desarrollando"
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] transition-all cursor-pointer ${
                                activeTab === 'active' && sectionFilter === 'in_progress'
                                    ? 'bg-blue-50 text-blue-900 font-semibold'
                                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 font-medium'
                            }`}
                        >
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                            <span className="font-semibold tabular-nums text-slate-900">{inWorkCount}</span>
                            <span>en progreso</span>
                        </button>
                        <button
                            type="button"
                            data-testid="portal-pill-queued"
                            onClick={() => toggleSectionPill('queued')}
                            aria-pressed={activeTab === 'active' && sectionFilter === 'queued'}
                            title="Filtrar tu cola pendiente editable"
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] transition-all cursor-pointer ${
                                activeTab === 'active' && sectionFilter === 'queued'
                                    ? 'bg-slate-100 text-slate-900 font-semibold'
                                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 font-medium'
                            }`}
                        >
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            <span className="font-semibold tabular-nums text-slate-900">{queued.length}</span>
                            <span>en cola</span>
                        </button>
                        <span className="hidden sm:block h-3.5 w-px bg-slate-200/80 mx-0.5" />
                        <button
                            type="button"
                            data-testid="portal-pill-completed"
                            onClick={toggleCompletedPill}
                            aria-pressed={activeTab === 'completed'}
                            title="Ver historial de solicitudes cerradas y aprobadas"
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] transition-all cursor-pointer ${
                                activeTab === 'completed'
                                    ? 'bg-emerald-50 text-emerald-900 font-semibold'
                                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 font-medium'
                            }`}
                        >
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="font-semibold tabular-nums text-slate-900">{completed.length}</span>
                            <span>completadas</span>
                        </button>
                    </div>
                </div>

                {/* Single Airy Filter & Navigation Toolbar (Zero nested box clutter) */}
                <div className="bg-white border border-slate-200/75 rounded-xl px-2.5 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                        <div className="inline-flex items-center gap-0.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('active');
                                    setSectionFilter('all');
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                                    activeTab === 'active'
                                        ? 'bg-slate-100 text-slate-900 font-semibold'
                                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
                                }`}
                            >
                                <span>Activas</span>
                                <span className={`text-[11px] tabular-nums ${activeTab === 'active' ? 'text-slate-600' : 'text-slate-400'}`}>
                                    {activeCount}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('completed');
                                    setSectionFilter('all');
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                                    activeTab === 'completed'
                                        ? 'bg-slate-100 text-slate-900 font-semibold'
                                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
                                }`}
                            >
                                <span>Completadas</span>
                                <span className={`text-[11px] tabular-nums ${activeTab === 'completed' ? 'text-slate-600' : 'text-slate-400'}`}>
                                    {completed.length}
                                </span>
                            </button>
                        </div>

                        {activeTab === 'active' && sectionFilter !== 'all' && (
                            <button
                                type="button"
                                onClick={() => setSectionFilter('all')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 hover:bg-sky-100/80 text-[11px] font-medium transition-colors cursor-pointer"
                                title="Quitar filtro y mostrar todas las activas"
                            >
                                <span>
                                    {sectionFilter === 'in_progress'
                                        ? 'Viendo: Solo en progreso'
                                        : sectionFilter === 'queued'
                                            ? 'Viendo: Solo en cola'
                                            : `Viendo: ${attentionPillLabel}`}
                                </span>
                                <X className="w-3 h-3" />
                            </button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-0.5 text-xs">
                            {(
                                [
                                    ['all', 'Todas', portalTypeCounts.all],
                                    ['bug', 'Errores', portalTypeCounts.bug],
                                    ['feature', 'Mejoras', portalTypeCounts.feature],
                                ] as const
                            ).map(([k, lbl, cnt]) => (
                                <button
                                    key={k}
                                    type="button"
                                    onClick={() => setTypeFilter(k)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                                        typeFilter === k
                                            ? 'bg-slate-100 text-slate-900 font-semibold'
                                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium'
                                    }`}
                                >
                                    <span>{lbl}</span>
                                    <span className={`text-[11px] tabular-nums ${typeFilter === k ? 'text-sky-600 font-semibold' : 'text-slate-400'}`}>
                                        {cnt}
                                    </span>
                                </button>
                            ))}
                        </div>

                        <span className="hidden sm:block h-4 w-px bg-slate-200/80" />

                        {availableModules.length >= 2 && (
                            <div className="w-52" data-testid="portal-module-filter">
                                <CustomSelect
                                    value={moduleFilter}
                                    onChange={setModuleFilter}
                                    searchable={availableModules.length >= 7}
                                    buttonClassName="w-full h-8 flex items-center justify-between gap-1.5 bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/70 hover:border-slate-300 rounded-lg px-2.5 text-xs text-left transition-all cursor-pointer"
                                    options={[
                                        { value: 'all', label: 'Todos los módulos', badge: portalModuleCounts.total },
                                        ...availableModules.map((mod) => ({
                                            value: mod,
                                            label: mod,
                                            badge: portalModuleCounts.map.get(mod) || 0,
                                        })),
                                    ]}
                                />
                            </div>
                        )}

                        <div className="relative flex-1 sm:w-56">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Buscar por código o título..."
                                className="w-full h-8 pl-8 pr-3 text-xs bg-slate-50/80 hover:bg-slate-100/70 focus:bg-white border border-transparent focus:border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/10 transition-all placeholder:text-slate-400"
                            />
                        </div>
                    </div>
                </div>

                {loadingBoard ? (
                    <div className="bg-white border border-slate-200/75 rounded-2xl p-16 flex items-center justify-center">
                        <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
                    </div>
                ) : !visibleSections.showCompleted ? (
                    <div className="space-y-5">
                        {/* ZONE 1A: REQUIEREN TU APROBACIÓN / RESPUESTA (CLIENT ACTION REQUIRED) */}
                        {showAttentionSection && (
                            <section className="space-y-2" data-testid="portal-attention-section">
                                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-2 h-2 rounded-full bg-teal-500 shrink-0" />
                                        <h3 className="text-[13px] font-semibold text-slate-900 tracking-[-0.01em]">
                                            {approvalCount > 0 && waitingCount === 0
                                                ? 'Requieren tu aprobación'
                                                : 'Requieren tu atención'}
                                        </h3>
                                        <span className="px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[11px] font-semibold tabular-nums leading-none">
                                            {attentionItems.length}
                                        </span>
                                        <span className="text-[12px] text-slate-400 hidden sm:inline truncate">
                                            · Haz clic en una fila para probar y aprobar
                                        </span>
                                    </div>
                                    {effectiveSectionFilter === 'all' && attentionItems.length > 0 && (
                                        <button
                                            type="button"
                                            data-testid="portal-toggle-attention-collapse"
                                            onClick={() => setAttentionCollapsed(v => !v)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/50 text-[12px] font-medium transition-colors cursor-pointer"
                                        >
                                            {attentionCollapsed ? (
                                                <>
                                                    Ver las {attentionItems.length}
                                                    <ChevronDown className="w-3.5 h-3.5" />
                                                </>
                                            ) : (
                                                <>
                                                    Ocultar
                                                    <ChevronUp className="w-3.5 h-3.5" />
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>

                                {attentionItems.length === 0 ? (
                                    <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-8 text-center">
                                        <p className="text-sm font-medium text-slate-700">
                                            No tienes solicitudes pendientes de tu aprobación.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setSectionFilter('all')}
                                            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
                                        >
                                            Ver todas las activas ({activeCount})
                                        </button>
                                    </div>
                                ) : !attentionCollapsed ? (
                                    <div className="bg-white border border-slate-200/75 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.025),0_4px_14px_rgba(15,23,42,0.02)]">
                                        {/* Desktop Table Header — Shared Exact Grid Rails */}
                                        <div className={`hidden ${PORTAL_GRID_COLS} px-5 py-2.5 bg-[#FAFBFD] border-b border-slate-100 text-[10.5px] font-medium uppercase tracking-[0.06em] text-slate-400`}>
                                            <span>Orden</span>
                                            <span>Solicitud</span>
                                            <span>Prioridad</span>
                                            <span>Solicitante</span>
                                            <span>Solicitada</span>
                                            <span>Entrega est.</span>
                                            <span className="text-right">Acción</span>
                                        </div>
                                        <div className="divide-y divide-slate-100/90">
                                            {attentionItems.map((req) => {
                                                const st = CLIENT_REQUEST_STATUS_META[req.status];
                                                const tp = CLIENT_REQUEST_TYPE_META[req.request_type];
                                                const urg = CLIENT_REQUEST_URGENCY_META[req.urgency || 'normal'];
                                                const needsReply = req.status === 'waiting_client';
                                                return (
                                                    <div
                                                        key={req.id}
                                                        onClick={() => setSelectedRequestId(req.id)}
                                                        className={`group px-5 py-2.5 ${PORTAL_GRID_COLS} flex flex-col gap-2 hover:bg-slate-50/75 transition-colors cursor-pointer`}
                                                    >
                                                        {/* Col 1: Soft Borderless Status Glyph */}
                                                        <div className="flex items-center justify-between md:justify-start">
                                                            <div
                                                                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                                                                    needsReply
                                                                        ? 'bg-amber-50 text-amber-600'
                                                                        : 'bg-teal-50/90 text-teal-600'
                                                                }`}
                                                                title={needsReply ? 'Esperando tu respuesta' : 'Lista para tu aprobación'}
                                                            >
                                                                <Lock className="w-3.5 h-3.5" />
                                                            </div>
                                                            <span className={`md:hidden inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-medium ${st.badgeCls}`}>
                                                                <span className={`w-1.5 h-1.5 rounded-full ${st.dotCls}`} />
                                                                {needsReply ? 'Responder' : 'Revisar y aprobar'}
                                                            </span>
                                                        </div>

                                                        {/* Col 2: Title-First Hero + Whisper-Clean Inline Metadata */}
                                                        <div className="min-w-0">
                                                            <p className="text-[13.5px] font-medium text-slate-900 group-hover:text-slate-950 leading-[1.38] line-clamp-2 tracking-[-0.005em] transition-colors">
                                                                {formatDisplayTitle(req.title)}
                                                            </p>
                                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11.5px] text-slate-400">
                                                                <span className="font-mono text-[11px] text-slate-400">
                                                                    {req.request_code}
                                                                </span>
                                                                <span className="text-slate-300">·</span>
                                                                <span className={`inline-flex items-center gap-1 font-medium ${tp.textCls}`}>
                                                                    <span className={`w-1.5 h-1.5 rounded-full ${tp.dotCls}`} />
                                                                    {tp.shortLabel}
                                                                </span>
                                                                {req.module_name && (
                                                                    <>
                                                                        <span className="text-slate-300">·</span>
                                                                        <span className="text-slate-500">{req.module_name}</span>
                                                                    </>
                                                                )}
                                                                {req.attachments?.length > 0 && (
                                                                    <>
                                                                        <span className="text-slate-300">·</span>
                                                                        <span
                                                                            data-testid={`portal-att-badge-${req.request_code}`}
                                                                            title={`${req.attachments.length} ${req.attachments.length === 1 ? 'captura / archivo adjunto' : 'capturas / archivos adjuntos'} — clic para ver`}
                                                                            className="inline-flex items-center gap-1 text-slate-500 font-medium"
                                                                        >
                                                                            <Paperclip className="w-3 h-3 text-slate-400" />
                                                                            {req.attachments.length}
                                                                        </span>
                                                                    </>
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

                                                        {/* Col 4: Solicitante */}
                                                        <div className="flex items-center gap-1.5 min-w-0 text-[12px] text-slate-600">
                                                            <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-500 font-medium text-[10px] flex items-center justify-center shrink-0">
                                                                {(req.requester_name || '?').slice(0, 1).toUpperCase()}
                                                            </span>
                                                            <span className="truncate">{req.requester_name}</span>
                                                        </div>

                                                        {/* Col 5: Fecha solicitada */}
                                                        <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                            {req.requested_at ? (
                                                                <span className="text-slate-500">{formatShortDate(req.requested_at)}</span>
                                                            ) : (
                                                                <span className="text-slate-300" title="Sin fecha registrada">—</span>
                                                            )}
                                                        </div>

                                                        {/* Col 6: Entrega estimada */}
                                                        <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                            {req.due_date ? (
                                                                <span className="font-medium text-slate-700">{formatShortDate(req.due_date)}</span>
                                                            ) : (
                                                                <span className="text-slate-300" title="Fecha de entrega por definir">—</span>
                                                            )}
                                                        </div>

                                                        {/* Col 7: Soft Light Action CTA */}
                                                        <div className="hidden md:flex justify-end items-center">
                                                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                                                                needsReply
                                                                    ? 'bg-amber-50/90 text-amber-800 group-hover:bg-amber-100'
                                                                    : 'bg-teal-50/85 text-teal-700 group-hover:bg-teal-600 group-hover:text-white'
                                                            }`}>
                                                                <span>{needsReply ? 'Responder' : 'Revisar y aprobar'}</span>
                                                                <ChevronRight className="w-3.5 h-3.5 opacity-70 group-hover:translate-x-0.5 transition-transform" />
                                                            </span>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : null}
                            </section>
                        )}

                        {/* ZONE 1B: EN PROGRESO (ACTIVELY BEING WORKED ON BY TEAM — LOCKED ORDER) */}
                        {showInWorkSection && (
                            <section className="space-y-2" data-testid="portal-inwork-section">
                                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                                        <h3 className="text-[13px] font-semibold text-slate-900 tracking-[-0.01em]">
                                            En progreso
                                        </h3>
                                        <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold tabular-nums leading-none">
                                            {inWorkItems.length}
                                        </span>
                                        <span className="text-[12px] text-slate-400 hidden sm:inline truncate">
                                            · Orden bloqueado mientras el equipo desarrolla
                                        </span>
                                    </div>
                                </div>

                                {inWorkItems.length === 0 ? (
                                    <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-8 text-center">
                                        <p className="text-sm font-medium text-slate-700">
                                            No hay solicitudes en progreso en este momento.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setSectionFilter('all')}
                                            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
                                        >
                                            Ver todas las activas ({activeCount})
                                        </button>
                                    </div>
                                ) : (
                                    <div className="bg-white border border-slate-200/75 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.025),0_4px_14px_rgba(15,23,42,0.02)]">
                                        {/* Desktop Table Header — Shared Exact Grid Rails */}
                                        <div className={`hidden ${PORTAL_GRID_COLS} px-5 py-2.5 bg-[#FAFBFD] border-b border-slate-100 text-[10.5px] font-medium uppercase tracking-[0.06em] text-slate-400`}>
                                            <span>Orden</span>
                                            <span>Solicitud</span>
                                            <span>Prioridad</span>
                                            <span>Solicitante</span>
                                            <span>Solicitada</span>
                                            <span>Entrega est.</span>
                                            <span className="text-right">Estado</span>
                                        </div>
                                        <div className="divide-y divide-slate-100/90">
                                            {inWorkItems.map((req) => {
                                                const st = CLIENT_REQUEST_STATUS_META[req.status];
                                                const tp = CLIENT_REQUEST_TYPE_META[req.request_type];
                                                const urg = CLIENT_REQUEST_URGENCY_META[req.urgency || 'normal'];
                                                return (
                                                    <div
                                                        key={req.id}
                                                        onClick={() => setSelectedRequestId(req.id)}
                                                        className={`group px-5 py-2.5 ${PORTAL_GRID_COLS} flex flex-col gap-2 hover:bg-slate-50/75 transition-colors cursor-pointer`}
                                                    >
                                                        {/* Col 1: Soft Borderless Lock */}
                                                        <div className="flex items-center justify-between md:justify-start">
                                                            <div
                                                                className="w-7 h-7 rounded-full bg-blue-50/90 text-blue-600 flex items-center justify-center shrink-0"
                                                                title="Orden bloqueado — en análisis o ejecución"
                                                            >
                                                                <Lock className="w-3.5 h-3.5" />
                                                            </div>
                                                            <span className={`md:hidden inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-medium ${st.badgeCls}`}>
                                                                <span className={`w-1.5 h-1.5 rounded-full ${st.dotCls}`} />
                                                                {st.clientLabel}
                                                            </span>
                                                        </div>

                                                        {/* Col 2: Title-First Hero + Quiet Metadata */}
                                                        <div className="min-w-0">
                                                            <p className="text-[13.5px] font-medium text-slate-900 group-hover:text-slate-950 leading-[1.38] line-clamp-2 tracking-[-0.005em] transition-colors">
                                                                {formatDisplayTitle(req.title)}
                                                            </p>
                                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11.5px] text-slate-400">
                                                                <span className="font-mono text-[11px] text-slate-400">
                                                                    {req.request_code}
                                                                </span>
                                                                <span className="text-slate-300">·</span>
                                                                <span className={`inline-flex items-center gap-1 font-medium ${tp.textCls}`}>
                                                                    <span className={`w-1.5 h-1.5 rounded-full ${tp.dotCls}`} />
                                                                    {tp.shortLabel}
                                                                </span>
                                                                {req.module_name && (
                                                                    <>
                                                                        <span className="text-slate-300">·</span>
                                                                        <span className="text-slate-500">{req.module_name}</span>
                                                                    </>
                                                                )}
                                                                {req.attachments?.length > 0 && (
                                                                    <>
                                                                        <span className="text-slate-300">·</span>
                                                                        <span
                                                                            data-testid={`portal-att-badge-${req.request_code}`}
                                                                            title={`${req.attachments.length} ${req.attachments.length === 1 ? 'captura / archivo adjunto' : 'capturas / archivos adjuntos'} — clic para ver`}
                                                                            className="inline-flex items-center gap-1 text-slate-500 font-medium"
                                                                        >
                                                                            <Paperclip className="w-3 h-3 text-slate-400" />
                                                                            {req.attachments.length}
                                                                        </span>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {/* Col 3: Prioridad */}
                                                        <div>
                                                            <span className={`inline-flex items-center gap-1.5 text-[12px] ${urg.inlineCls}`}>
                                                                <span className={`w-1.5 h-1.5 rounded-full ${urg.dotCls}`} />
                                                                {urg.label}
                                                            </span>
                                                        </div>

                                                        {/* Col 4: Solicitante */}
                                                        <div className="flex items-center gap-1.5 min-w-0 text-[12px] text-slate-600">
                                                            <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-500 font-medium text-[10px] flex items-center justify-center shrink-0">
                                                                {(req.requester_name || '?').slice(0, 1).toUpperCase()}
                                                            </span>
                                                            <span className="truncate">{req.requester_name}</span>
                                                        </div>

                                                        {/* Col 5: Fecha solicitada */}
                                                        <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                            {req.requested_at ? (
                                                                <span className="text-slate-500">{formatShortDate(req.requested_at)}</span>
                                                            ) : (
                                                                <span className="text-slate-300" title="Sin fecha registrada">—</span>
                                                            )}
                                                        </div>

                                                        {/* Col 6: Entrega estimada */}
                                                        <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                            {req.due_date ? (
                                                                <span className="font-medium text-slate-700">{formatShortDate(req.due_date)}</span>
                                                            ) : (
                                                                <span className="text-slate-300" title="Fecha de entrega por definir">—</span>
                                                            )}
                                                        </div>

                                                        {/* Col 7: Soft Status Pill + Hover Chevron */}
                                                        <div className="hidden md:flex justify-end items-center gap-1">
                                                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap ${st.badgeCls}`}>
                                                                <span className={`w-1.5 h-1.5 rounded-full ${st.dotCls}`} />
                                                                {st.clientLabel}
                                                            </span>
                                                            <ChevronRight className="w-3.5 h-3.5 text-slate-300 opacity-0 group-hover:opacity-100 group-hover:text-slate-600 transition-all" />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </section>
                        )}

                        {/* ZONE 2: CLIENT-PRIORITIZED QUEUE (DRAG & DROP ENABLED) */}
                        {visibleSections.showQueued && (
                        <section className="space-y-2">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-1">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                                    <h3 className="text-[13px] font-semibold text-slate-900 tracking-[-0.01em]">
                                        En cola · Tu prioridad
                                    </h3>
                                    <span className="px-1.5 py-0.5 rounded-full bg-slate-200/70 text-slate-600 text-[11px] font-semibold tabular-nums leading-none">
                                        {queued.length}
                                    </span>
                                    {savingOrder && <Loader2 className="w-3.5 h-3.5 text-sky-600 animate-spin" />}
                                </div>
                                <span className="text-[12px] text-slate-400 self-start sm:self-auto">
                                    {canReorderNow ? (
                                        <>
                                            Cambia prioridad en 1 clic, sube a #1 con <code>⤒</code> o arrastra ⋮⋮
                                            {portalInfo.last_reordered_by_name && (
                                                <span className="hidden xl:inline text-slate-400">
                                                    {' '}· Último orden: {portalInfo.last_reordered_by_name}
                                                </span>
                                            )}
                                        </>
                                    ) : (
                                        'Quita los filtros para cambiar el orden de prioridad'
                                    )}
                                </span>
                            </div>

                            {queued.length === 0 ? (
                                (searchTerm.trim() || typeFilter !== 'all' || moduleFilter !== 'all') ? (
                                    <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-7 text-center">
                                        <p className="text-sm font-medium text-slate-700">
                                            Sin solicitudes en cola que coincidan con tu filtro
                                        </p>
                                        <p className="text-xs text-slate-500 mt-1">
                                            Prueba limpiando la búsqueda, el módulo o el filtro de tipo para ver todas tus solicitudes.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => { setSearchTerm(''); setTypeFilter('all'); setModuleFilter('all'); }}
                                            className="mt-3.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                                        >
                                            Limpiar filtros
                                        </button>
                                    </div>
                                ) : (
                                <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-7 sm:p-8 text-center">
                                    <p className="text-sm font-semibold text-slate-800">
                                        {activeLocked.length > 0
                                            ? 'No tienes solicitudes pendientes en cola — todo está en atención'
                                            : '¿Necesitas reportar un error o pedir una mejora?'}
                                    </p>
                                    <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto">
                                        Así de fácil funciona tu portal en 3 pasos:
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-2xl mx-auto mt-4 text-left">
                                        <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/70">
                                            <p className="text-[11px] font-semibold text-slate-800">1. Crea y pega fotos</p>
                                            <p className="text-[11px] text-slate-500 mt-0.5">Presiona <code>Ctrl + V</code> para pegar capturas o archivos al instante.</p>
                                        </div>
                                        <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/70">
                                            <p className="text-[11px] font-semibold text-slate-800">2. Define prioridad</p>
                                            <p className="text-[11px] text-slate-500 mt-0.5">Si agregas varias, arrastra arriba la más importante para tu empresa.</p>
                                        </div>
                                        <div className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/70">
                                            <p className="text-[11px] font-semibold text-slate-800">3. Recibe notificaciones</p>
                                            <p className="text-[11px] text-slate-500 mt-0.5">Te notificamos por correo cada vez que cambie el estado o la fecha de entrega.</p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setShowNewModal(true)}
                                        className="mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                        Nueva solicitud
                                    </button>
                                </div>
                                )
                            ) : (
                                <div className="bg-white border border-slate-200/75 rounded-2xl overflow-visible shadow-[0_1px_2px_rgba(15,23,42,0.025),0_4px_14px_rgba(15,23,42,0.02)]">
                                    {/* Desktop Table Header — Shared Exact Grid Rails */}
                                    <div className={`hidden ${PORTAL_GRID_COLS} px-5 py-2.5 bg-[#FAFBFD] border-b border-slate-100 rounded-t-2xl text-[10.5px] font-medium uppercase tracking-[0.06em] text-slate-400`}>
                                        <span>Orden</span>
                                        <span>Solicitud</span>
                                        <span>Prioridad</span>
                                        <span>Solicitante</span>
                                        <span>Solicitada</span>
                                        <span>Entrega est.</span>
                                        <span className="text-right">Mover</span>
                                    </div>
                                    <div className="divide-y divide-slate-100/90">
                                        {queued.map((req, idx) => {
                                            const tp = CLIENT_REQUEST_TYPE_META[req.request_type];
                                            const urg = CLIENT_REQUEST_URGENCY_META[req.urgency || 'normal'];
                                            const isFirst = idx === 0 && canReorderNow;
                                            const isDragOver = dragOverId === req.id && draggingId !== req.id;
                                            const isUrgencyMenuOpen = urgencyPopoverReqId === req.id;
                                            const isSavingUrgency = savingUrgencyId === req.id;

                                            return (
                                                <div
                                                    key={req.id}
                                                    draggable={canReorderNow}
                                                    onDragStart={() => setDraggingId(req.id)}
                                                    onDragOver={(e) => {
                                                        if (!canReorderNow) return;
                                                        e.preventDefault();
                                                        setDragOverId(req.id);
                                                    }}
                                                    onDragLeave={() => setDragOverId(prev => (prev === req.id ? null : prev))}
                                                    onDrop={(e) => {
                                                        e.preventDefault();
                                                        if (canReorderNow) handleQueueDrop(req.id);
                                                    }}
                                                    onDragEnd={() => {
                                                        setDraggingId(null);
                                                        setDragOverId(null);
                                                    }}
                                                    onClick={() => setSelectedRequestId(req.id)}
                                                    className={`group px-5 py-2.5 ${PORTAL_GRID_COLS} flex flex-col gap-2 transition-colors cursor-pointer last:rounded-b-2xl ${
                                                        isUrgencyMenuOpen ? 'relative z-30' : ''
                                                    } ${
                                                        draggingId === req.id ? 'opacity-40 bg-slate-50' : 'hover:bg-slate-50/75'
                                                    } ${isDragOver ? 'border-t-2 border-t-slate-900 bg-slate-50' : ''}`}
                                                >
                                                    {/* Col 1: Drag Handle + Clean Queue Order # */}
                                                    <div
                                                        className="flex items-center justify-between md:justify-start gap-1"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <div className="flex items-center gap-1">
                                                            {canReorderNow && (
                                                                <span
                                                                    className="text-slate-300 group-hover:text-slate-400 hover:!text-slate-700 cursor-grab active:cursor-grabbing transition-colors"
                                                                    title="Arrastra para cambiar prioridad"
                                                                >
                                                                    <GripVertical className="w-3.5 h-3.5" />
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`min-w-[26px] h-6 px-1.5 rounded-md text-[11.5px] tabular-nums flex items-center justify-center ${
                                                                    isFirst
                                                                        ? 'bg-slate-900 text-white font-semibold'
                                                                        : 'text-slate-400 font-medium'
                                                                }`}
                                                            >
                                                                #{req.client_priority_rank}
                                                            </span>
                                                        </div>
                                                        <div className="relative md:hidden" onClick={(e) => e.stopPropagation()}>
                                                            <button
                                                                type="button"
                                                                disabled={isSavingUrgency}
                                                                onClick={() => setUrgencyPopoverReqId(prev => (prev === req.id ? null : req.id))}
                                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer ${urg.badgeCls}`}
                                                                title="Cambiar nivel de prioridad"
                                                            >
                                                                <span className={`w-1.5 h-1.5 rounded-full ${urg.dotCls}`} />
                                                                {urg.label}
                                                                <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                                                            </button>
                                                            {isUrgencyMenuOpen && (
                                                                <div className="absolute right-0 mt-1.5 w-40 bg-white border border-slate-200/90 rounded-xl shadow-lg py-1 z-40">
                                                                    {(['critical', 'high', 'normal', 'low'] as const).map((lvl) => {
                                                                        const m = CLIENT_REQUEST_URGENCY_META[lvl];
                                                                        const active = (req.urgency || 'normal') === lvl;
                                                                        return (
                                                                            <button
                                                                                key={lvl}
                                                                                type="button"
                                                                                onClick={() => handleQuickUrgencyChange(req, lvl)}
                                                                                className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 cursor-pointer ${active ? 'font-semibold text-slate-900 bg-slate-50/70' : 'text-slate-700'}`}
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

                                                    {/* Col 2: Title-First Hero + Quiet Inline Metadata */}
                                                    <div className="min-w-0">
                                                        <p className="text-[13.5px] font-medium text-slate-900 group-hover:text-slate-950 leading-[1.38] line-clamp-2 tracking-[-0.005em] transition-colors">
                                                            {formatDisplayTitle(req.title)}
                                                        </p>
                                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11.5px] text-slate-400">
                                                            <span className="font-mono text-[11px] text-slate-400">
                                                                {req.request_code}
                                                            </span>
                                                            <span className="text-slate-300">·</span>
                                                            <span className={`inline-flex items-center gap-1 font-medium ${tp.textCls}`}>
                                                                <span className={`w-1.5 h-1.5 rounded-full ${tp.dotCls}`} />
                                                                {tp.shortLabel}
                                                            </span>
                                                            {isFirst && (
                                                                <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 text-[10px] font-medium">
                                                                    Siguiente
                                                                </span>
                                                            )}
                                                            {req.module_name && (
                                                                <>
                                                                    <span className="text-slate-300">·</span>
                                                                    <span className="text-slate-500">{req.module_name}</span>
                                                                </>
                                                            )}
                                                            {req.attachments?.length > 0 && (
                                                                <>
                                                                    <span className="text-slate-300">·</span>
                                                                    <span
                                                                        data-testid={`portal-att-badge-${req.request_code}`}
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
                                                                        title="Personas de tu equipo que también necesitan esta solicitud"
                                                                    >
                                                                        <ThumbsUp className="w-3 h-3" />
                                                                        +{req.upvote_count}
                                                                    </span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Col 3: Prioridad (1-click tactile ghost picker while En cola) */}
                                                    <div
                                                        className="hidden md:block relative"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <button
                                                            type="button"
                                                            data-testid={`portal-queued-urgency-btn-${req.request_code}`}
                                                            disabled={isSavingUrgency}
                                                            onClick={() =>
                                                                setUrgencyPopoverReqId(prev => (prev === req.id ? null : req.id))
                                                            }
                                                            title="Clic para cambiar nivel de prioridad (editable mientras está en cola)"
                                                            className={`group/urg inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg text-[12px] hover:bg-slate-100/90 transition-colors cursor-pointer ${urg.inlineCls}`}
                                                        >
                                                            {isSavingUrgency ? (
                                                                <Loader2 className="w-3 h-3 animate-spin" />
                                                            ) : (
                                                                <span className={`w-1.5 h-1.5 rounded-full ${urg.dotCls}`} />
                                                            )}
                                                            <span>{urg.label}</span>
                                                            <ChevronDown className="w-3 h-3 opacity-25 group-hover:opacity-65 group-hover/urg:opacity-90 transition-opacity" />
                                                        </button>
                                                        {isUrgencyMenuOpen && (
                                                            <div
                                                                data-testid="portal-queued-urgency-menu"
                                                                className="absolute left-0 mt-1.5 w-44 bg-white border border-slate-200/90 rounded-xl shadow-lg py-1.5 z-40"
                                                            >
                                                                <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                                                    Nivel de prioridad
                                                                </p>
                                                                {(['critical', 'high', 'normal', 'low'] as const).map((lvl) => {
                                                                    const m = CLIENT_REQUEST_URGENCY_META[lvl];
                                                                    const active = (req.urgency || 'normal') === lvl;
                                                                    return (
                                                                        <button
                                                                            key={lvl}
                                                                            type="button"
                                                                            data-testid={`portal-urgency-opt-${lvl}`}
                                                                            onClick={() => handleQuickUrgencyChange(req, lvl)}
                                                                            className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer ${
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

                                                    {/* Col 4: Solicitante */}
                                                    <div className="flex items-center gap-1.5 min-w-0 text-[12px] text-slate-600">
                                                        <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-500 font-medium text-[10px] flex items-center justify-center shrink-0">
                                                            {(req.requester_name || '?').slice(0, 1).toUpperCase()}
                                                        </span>
                                                        <span className="truncate">{req.requester_name}</span>
                                                    </div>

                                                    {/* Col 5: Fecha solicitada */}
                                                    <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                        <span className="md:hidden text-slate-400 mr-1">Solicitada:</span>
                                                        {req.requested_at ? (
                                                            <span className="text-slate-500">{formatShortDate(req.requested_at)}</span>
                                                        ) : (
                                                            <span className="text-slate-300" title="Sin fecha registrada">—</span>
                                                        )}
                                                    </div>

                                                    {/* Col 6: Entrega estimada */}
                                                    <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                        {req.due_date ? (
                                                            <span className="font-medium text-slate-700">{formatShortDate(req.due_date)}</span>
                                                        ) : (
                                                            <span className="text-slate-300" title="Fecha de entrega por definir">—</span>
                                                        )}
                                                    </div>

                                                    {/* Col 7: Clean Ghost Reorder Controls + Hover Open Cue */}
                                                    <div
                                                        className="flex items-center justify-end gap-0.5 shrink-0"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        {canReorderNow && queued.length > 1 ? (
                                                            <>
                                                                {idx > 0 && (
                                                                    <button
                                                                        type="button"
                                                                        data-testid={`portal-move-top-${req.request_code}`}
                                                                        disabled={savingOrder}
                                                                        onClick={() => handleMoveQueueToTop(req.id)}
                                                                        className="w-7 h-7 rounded-lg hover:bg-sky-50 disabled:opacity-25 flex items-center justify-center text-slate-400 hover:text-sky-700 transition-colors cursor-pointer"
                                                                        title="Enviar al #1 (atender siguiente)"
                                                                    >
                                                                        <ArrowUpToLine className="w-3.5 h-3.5" />
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    disabled={idx === 0 || savingOrder}
                                                                    onClick={() => handleMoveQueueItem(req.id, 'up')}
                                                                    className="w-7 h-7 rounded-lg hover:bg-slate-100 disabled:opacity-25 flex items-center justify-center text-slate-400 hover:text-slate-800 transition-colors cursor-pointer"
                                                                    title="Subir prioridad"
                                                                >
                                                                    <ArrowUp className="w-3.5 h-3.5" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={idx === queued.length - 1 || savingOrder}
                                                                    onClick={() => handleMoveQueueItem(req.id, 'down')}
                                                                    className="w-7 h-7 rounded-lg hover:bg-slate-100 disabled:opacity-25 flex items-center justify-center text-slate-400 hover:text-slate-800 transition-colors cursor-pointer"
                                                                    title="Bajar prioridad"
                                                                >
                                                                    <ArrowDown className="w-3.5 h-3.5" />
                                                                </button>
                                                            </>
                                                        ) : (
                                                            <span className="text-[11px] text-slate-300">—</span>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedRequestId(req.id)}
                                                            className="hidden md:inline-flex items-center justify-center w-5 h-7 text-slate-300 opacity-0 group-hover:opacity-100 hover:text-slate-700 transition-all cursor-pointer"
                                                            title="Abrir detalle"
                                                        >
                                                            <ChevronRight className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </section>
                        )}
                    </div>
                ) : (
                    /* TAB 2: COMPLETED REQUESTS */
                    <section>
                        {completed.length === 0 ? (
                            <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center">
                                <p className="text-sm font-medium text-slate-500">Aún no hay solicitudes completadas.</p>
                            </div>
                        ) : (
                            <div className="bg-white border border-slate-200/75 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.025),0_4px_14px_rgba(15,23,42,0.02)]">
                                <div className={`hidden ${PORTAL_GRID_COLS} px-5 py-2.5 bg-[#FAFBFD] border-b border-slate-100 text-[10.5px] font-medium uppercase tracking-[0.06em] text-slate-400`}>
                                    <span>Estado</span>
                                    <span>Solicitud</span>
                                    <span>Prioridad</span>
                                    <span>Solicitante</span>
                                    <span>Solicitada</span>
                                    <span>Entregada</span>
                                    <span className="text-right">Cierre</span>
                                </div>
                                <div className="divide-y divide-slate-100/90">
                                    {completed.map((req) => {
                                        const tp = CLIENT_REQUEST_TYPE_META[req.request_type];
                                        const urg = CLIENT_REQUEST_URGENCY_META[req.urgency || 'normal'];
                                        return (
                                            <div
                                                key={req.id}
                                                onClick={() => setSelectedRequestId(req.id)}
                                                className={`group px-5 py-2.5 ${PORTAL_GRID_COLS} flex flex-col gap-2 hover:bg-slate-50/75 transition-colors cursor-pointer`}
                                            >
                                                <div className="flex items-center justify-between md:justify-start">
                                                    <span className="w-7 h-7 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                                        <CheckCircle2 className="w-4 h-4" />
                                                    </span>
                                                    <span className="md:hidden inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-emerald-50 text-emerald-700">
                                                        Completado
                                                    </span>
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-[13.5px] font-medium text-slate-700 group-hover:text-slate-950 leading-[1.38] line-clamp-2 tracking-[-0.005em] transition-colors">
                                                        {formatDisplayTitle(req.title)}
                                                    </p>
                                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11.5px] text-slate-400">
                                                        <span className="font-mono text-[11px] text-slate-400">
                                                            {req.request_code}
                                                        </span>
                                                        <span className="text-slate-300">·</span>
                                                        <span className={`inline-flex items-center gap-1 font-medium ${tp.textCls}`}>
                                                            <span className={`w-1.5 h-1.5 rounded-full ${tp.dotCls}`} />
                                                            {tp.shortLabel}
                                                        </span>
                                                        {req.attachments?.length > 0 && (
                                                            <>
                                                                <span className="text-slate-300">·</span>
                                                                <span
                                                                    data-testid={`portal-att-badge-${req.request_code}`}
                                                                    title={`${req.attachments.length} ${req.attachments.length === 1 ? 'captura / archivo adjunto' : 'capturas / archivos adjuntos'} — clic para ver`}
                                                                    className="inline-flex items-center gap-1 text-slate-500 font-medium"
                                                                >
                                                                    <Paperclip className="w-3 h-3 text-slate-400" />
                                                                    {req.attachments.length}
                                                                </span>
                                                            </>
                                                        )}
                                                        {req.approved_by_name && (
                                                            <>
                                                                <span className="text-slate-300">·</span>
                                                                <span className="text-emerald-700">
                                                                    Aprobada por {req.approved_by_name}
                                                                </span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                                <div>
                                                    <span className={`inline-flex items-center gap-1.5 text-[12px] ${urg.inlineCls}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${urg.dotCls}`} />
                                                        {urg.label}
                                                    </span>
                                                </div>
                                                <div className="text-[12px] text-slate-500 truncate">{req.requester_name}</div>
                                                <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                    {req.requested_at ? (
                                                        <span className="text-slate-500">{formatShortDate(req.requested_at)}</span>
                                                    ) : (
                                                        <span className="text-slate-300" title="Sin fecha registrada">—</span>
                                                    )}
                                                </div>
                                                <div className="text-[12px] tabular-nums whitespace-nowrap">
                                                    {req.completed_at ? (
                                                        <span className="text-emerald-700 font-medium">{formatShortDate(req.completed_at)}</span>
                                                    ) : (
                                                        <span className="text-slate-300" title="Sin fecha registrada">—</span>
                                                    )}
                                                </div>
                                                <div className="hidden md:flex justify-end items-center gap-1">
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-emerald-50/90 text-emerald-700">
                                                        <Check className="w-3 h-3" />
                                                        Completado
                                                    </span>
                                                    <ChevronRight className="w-3.5 h-3.5 text-slate-300 opacity-0 group-hover:opacity-100 group-hover:text-slate-600 transition-all" />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </section>
                )}
            </main>

            {/* ─── NEW REQUEST MODAL (With Global Ctrl+V Capture) ──────────────── */}
            {showNewModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
                    onClick={() => setShowNewModal(false)}
                >
                    <div
                        onPaste={handleModalPaste}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden"
                    >
                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Nueva solicitud</h2>
                                <p className="text-xs text-slate-400">
                                    Solicitante: <strong className="text-slate-600">{user.full_name}</strong> · Pega fotos directo con <code>Ctrl + V</code>
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowNewModal(false)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleCreateRequest} className="p-6 space-y-4 overflow-y-auto">
                            {/* Type Selector: Bug vs Feature */}
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setNewType('bug')}
                                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                        newType === 'bug'
                                            ? 'border-rose-300 bg-rose-50/60 ring-2 ring-rose-500/10'
                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                    }`}
                                >
                                    <div className="flex items-center gap-2 text-xs font-semibold text-rose-700">
                                        <Bug className="w-4 h-4" />
                                        Error del sistema
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-0.5">Algo falló o no funciona bien</p>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setNewType('feature')}
                                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                        newType === 'feature'
                                            ? 'border-sky-300 bg-sky-50/60 ring-2 ring-sky-500/10'
                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                    }`}
                                >
                                    <div className="flex items-center gap-2 text-xs font-semibold text-sky-700">
                                        <Sparkles className="w-4 h-4" />
                                        Mejora / Personalización
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-0.5">Nueva función, reporte o cambio</p>
                                </button>
                            </div>

                            {/* Title */}
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Título corto *
                                </label>
                                <input
                                    type="text"
                                    required
                                    autoFocus
                                    value={newTitle}
                                    onChange={(e) => setNewTitle(e.target.value)}
                                    placeholder={
                                        newType === 'bug'
                                            ? 'Ej. Error al imprimir factura con descuento'
                                            : 'Ej. Agregar filtro por sucursal en reporte de ventas'
                                    }
                                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/15 focus:border-sky-500"
                                />
                                {/* Live Anti-Duplicate Radar (prevents duplicate submissions across teammates) */}
                                {similarNewMatches.length > 0 && (
                                    <div
                                        data-testid="portal-similar-radar"
                                        className="mt-2.5 rounded-xl border border-sky-200/90 bg-sky-50/50 p-3 space-y-2"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-[11px] font-semibold text-slate-900">
                                                ¿Ya existe una solicitud parecida en tu tablero?
                                            </p>
                                            <span className="text-[10px] text-sky-700 font-semibold">
                                                Evita duplicados
                                            </span>
                                        </div>
                                        <div className="space-y-1.5">
                                            {similarNewMatches.map(({ request: m }) => {
                                                const st = CLIENT_REQUEST_STATUS_META[m.status];
                                                const alreadyVoted = myUpvotedIds.has(m.id);
                                                return (
                                                    <div
                                                        key={m.id}
                                                        className="bg-white border border-sky-100 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="font-mono text-[10px] font-semibold text-sky-700">
                                                                    {m.request_code}
                                                                </span>
                                                                <span className={`px-1.5 py-0.5 rounded-full border text-[9px] font-semibold ${st.badgeCls}`}>
                                                                    {st.clientLabel}
                                                                </span>
                                                            </div>
                                                            <p className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                                                                {m.title}
                                                            </p>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            {m.status !== 'completed' && (
                                                                <button
                                                                    type="button"
                                                                    data-testid={`portal-radar-upvote-${m.request_code}`}
                                                                    disabled={upvotingId === m.id}
                                                                    onClick={() => handleToggleUpvote(m.id, m.request_code, true)}
                                                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                                                                        alreadyVoted
                                                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                                                                    }`}
                                                                >
                                                                    <ThumbsUp className="w-3 h-3" />
                                                                    {alreadyVoted ? 'Apoyada' : '+1 Apoyar'}
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setShowNewModal(false);
                                                                    setSelectedRequestId(m.id);
                                                                }}
                                                                className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                                                            >
                                                                Ver
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Module & Urgency (Modern Floating Dropdowns — zero native OS select) */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                        Módulo / Área
                                    </label>
                                    <CustomSelect
                                        value={newModule}
                                        onChange={setNewModule}
                                        searchable={(portalInfo.modules || []).length >= 7}
                                        buttonClassName="w-full h-10 flex items-center justify-between bg-white border border-slate-200 hover:border-sky-400 rounded-xl px-3 text-left transition-all cursor-pointer"
                                        options={[
                                            { value: '', label: 'General' },
                                            ...(portalInfo.modules || []).map((mod) => ({
                                                value: mod,
                                                label: mod,
                                            })),
                                        ]}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                        Impacto
                                    </label>
                                    <CustomSelect
                                        value={newUrgency}
                                        onChange={(val) => setNewUrgency(val as ClientRequestUrgency)}
                                        searchable={false}
                                        buttonClassName="w-full h-10 flex items-center justify-between bg-white border border-slate-200 hover:border-sky-400 rounded-xl px-3 text-left transition-all cursor-pointer"
                                        options={[
                                            {
                                                value: 'low',
                                                label: 'Bajo',
                                                icon: <span className="w-2 h-2 rounded-full bg-slate-300 inline-block" />,
                                            },
                                            {
                                                value: 'normal',
                                                label: 'Normal',
                                                icon: <span className="w-2 h-2 rounded-full bg-slate-400 inline-block" />,
                                            },
                                            {
                                                value: 'high',
                                                label: 'Alto',
                                                icon: <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />,
                                            },
                                            {
                                                value: 'critical',
                                                label: 'Crítico (detiene operación)',
                                                shortLabel: 'Crítico',
                                                icon: <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />,
                                            },
                                        ]}
                                    />
                                </div>
                            </div>

                            {/* Description */}
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Detalle (puedes presionar Ctrl + V aquí para pegar capturas)
                                </label>
                                <textarea
                                    rows={4}
                                    value={newDescription}
                                    onChange={(e) => setNewDescription(e.target.value)}
                                    placeholder="Explícanos qué ocurre o qué necesitas. Pega cualquier captura con Ctrl + V..."
                                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 resize-none"
                                />
                            </div>

                            {/* Ctrl+V + Drag & Drop Attachments */}
                            <PasteAttachmentZone
                                attachments={newAttachments}
                                uploadingCount={newUploadingCount}
                                onFilesSelected={(files) => uploadFilesInto(files, 'new')}
                                onRemove={(p) => setNewAttachments(prev => prev.filter(a => a.path !== p))}
                            />

                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setShowNewModal(false)}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={creatingRequest || newUploadingCount > 0}
                                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                >
                                    {creatingRequest && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    Enviar solicitud
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ─── DETAIL SLIDE-OVER DRAWER ───────────────────────────────────── */}
            {selectedRequestId && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end"
                    onClick={closeDetailDrawer}
                >
                    <div
                        onPaste={handleEditPaste}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white w-full max-w-xl h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
                    >
                        {loadingDetail || !detailRequest ? (
                            <div className="flex-1 flex items-center justify-center">
                                <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
                            </div>
                        ) : (
                            <>
                                {/* Clean Minimalist Light Drawer Header */}
                                <div className="px-6 py-4 bg-white border-b border-slate-200/80 flex items-start justify-between gap-3 shrink-0">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                            <span className="font-mono text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                                {detailRequest.request_code}
                                            </span>
                                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-medium ${CLIENT_REQUEST_TYPE_META[detailRequest.request_type].badgeCls}`}>
                                                {CLIENT_REQUEST_TYPE_META[detailRequest.request_type].label}
                                            </span>
                                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${CLIENT_REQUEST_STATUS_META[detailRequest.status].badgeCls}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${CLIENT_REQUEST_STATUS_META[detailRequest.status].dotCls}`} />
                                                {CLIENT_REQUEST_STATUS_META[detailRequest.status].clientLabel}
                                            </span>
                                        </div>
                                        <h2 className="text-base font-semibold text-slate-900 leading-snug tracking-[-0.01em]">
                                            {formatDisplayTitle(detailRequest.title)}
                                        </h2>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {canClientEditRequest(detailRequest.status) && !isEditingDetail && (
                                            <button
                                                type="button"
                                                data-testid="portal-drawer-edit-btn"
                                                onClick={startEditingDetail}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
                                                title="Editar solicitud mientras sigue en cola"
                                            >
                                                <Pencil className="w-3.5 h-3.5" />
                                                Editar
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={closeDetailDrawer}
                                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0 transition-colors"
                                        >
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>

                                {/* Drawer Scrollable Body */}
                                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                                    {/* Dynamic Minimalist Progress Bar */}
                                    <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3.5">
                                        <div className="flex items-center justify-between gap-1">
                                            {getClientVisibleSteps(detailRequest.status, detailRequest.request_type).map((step, i, arr) => (
                                                <React.Fragment key={step.key}>
                                                    <div className="flex flex-col items-center text-center min-w-0 flex-1">
                                                        <div
                                                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold mb-1 ${
                                                                step.state === 'done'
                                                                    ? 'bg-emerald-500 text-white'
                                                                    : step.state === 'current'
                                                                        ? 'bg-slate-900 text-white ring-4 ring-slate-900/10'
                                                                        : 'bg-slate-200 text-slate-500'
                                                            }`}
                                                        >
                                                            {step.state === 'done' ? '✓' : i + 1}
                                                        </div>
                                                        <span
                                                            className={`text-[10px] leading-tight truncate max-w-full ${
                                                                step.state === 'current'
                                                                    ? 'font-bold text-slate-900'
                                                                    : step.state === 'done'
                                                                        ? 'font-semibold text-emerald-700'
                                                                        : 'text-slate-400'
                                                            }`}
                                                        >
                                                            {step.label}
                                                        </span>
                                                    </div>
                                                    {i < arr.length - 1 && (
                                                        <div className={`h-0.5 flex-1 -mt-4 rounded ${step.state === 'done' ? 'bg-emerald-400' : 'bg-slate-200'}`} />
                                                    )}
                                                </React.Fragment>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Approval CTA + Integrated 1-Click Micro-CSAT (Only when ready_for_approval) */}
                                    {detailRequest.status === 'ready_for_approval' && (
                                        <div className="bg-teal-50/60 border border-teal-200/80 rounded-xl p-4 space-y-3">
                                            <div>
                                                <p className="text-xs font-bold text-teal-950">
                                                    Tu entrega está lista para validación
                                                </p>
                                                <p className="text-[11px] text-teal-800/80 mt-0.5">
                                                    Pruébala y confirma si podemos cerrarla o si requiere algún ajuste.
                                                </p>
                                            </div>
                                            {showApproveCsat ? (
                                                <div
                                                    data-testid="portal-csat-box"
                                                    className="bg-white border border-teal-200/80 rounded-xl p-3.5 space-y-3"
                                                >
                                                    <div>
                                                        <p className="text-xs font-bold text-slate-900">
                                                            ¿Qué tan satisfecho quedaste con esta entrega?
                                                        </p>
                                                        <div className="flex items-center gap-1.5 mt-2">
                                                            {[1, 2, 3, 4, 5].map((star) => (
                                                                <button
                                                                    key={star}
                                                                    type="button"
                                                                    data-testid={`portal-csat-star-${star}`}
                                                                    onClick={() => {
                                                                        setCsatRating(star);
                                                                        setCsatTags([]);
                                                                    }}
                                                                    className="p-1 rounded-lg hover:bg-amber-50 transition-transform hover:scale-110 cursor-pointer"
                                                                    title={`${star} estrella${star > 1 ? 's' : ''}`}
                                                                >
                                                                    <Star
                                                                        className={`w-6 h-6 ${
                                                                            star <= csatRating
                                                                                ? 'fill-amber-400 text-amber-500'
                                                                                : 'text-slate-300'
                                                                        }`}
                                                                    />
                                                                </button>
                                                            ))}
                                                            {csatRating > 0 && (
                                                                <span className="ml-1.5 text-xs font-bold text-slate-700">
                                                                    {csatRating}/5
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {csatRating > 0 && (
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {(csatRating >= 4 ? CSAT_POSITIVE_TAGS : CSAT_IMPROVE_TAGS).map((tag) => {
                                                                const active = csatTags.includes(tag);
                                                                return (
                                                                    <button
                                                                        key={tag}
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setCsatTags(prev =>
                                                                                prev.includes(tag)
                                                                                    ? prev.filter(t => t !== tag)
                                                                                    : [...prev, tag]
                                                                            )
                                                                        }
                                                                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                                                                            active
                                                                                ? 'bg-slate-900 border-slate-900 text-white'
                                                                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300'
                                                                        }`}
                                                                    >
                                                                        {tag}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}

                                                    <input
                                                        type="text"
                                                        value={csatComment}
                                                        onChange={(e) => setCsatComment(e.target.value)}
                                                        placeholder="Comentario opcional (ej. quedó exacto a lo que necesitábamos)..."
                                                        className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-teal-500"
                                                    />

                                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                                        <button
                                                            type="button"
                                                            data-testid="portal-csat-confirm-btn"
                                                            disabled={submittingDecision}
                                                            onClick={() => handleReviewDecision('approve', csatRating >= 1)}
                                                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                                        >
                                                            {submittingDecision ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                                            {csatRating >= 1 ? 'Confirmar y cerrar' : 'Aprobar sin calificar'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowApproveCsat(false)}
                                                            className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 cursor-pointer"
                                                        >
                                                            Volver
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : !showAdjustInput ? (
                                                <div className="flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        data-testid="portal-approve-start-btn"
                                                        disabled={submittingDecision}
                                                        onClick={() => {
                                                            setShowApproveCsat(true);
                                                            setCsatRating(5);
                                                        }}
                                                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                                        Aprobar y cerrar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowAdjustInput(true)}
                                                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                        <RotateCcw className="w-3.5 h-3.5" />
                                                        Pedir ajuste
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="space-y-2">
                                                    <textarea
                                                        rows={2}
                                                        value={adjustNote}
                                                        onChange={(e) => setAdjustNote(e.target.value)}
                                                        placeholder="Indica brevemente qué ajuste hace falta..."
                                                        className="w-full px-3 py-2 text-xs bg-white border border-teal-200 rounded-lg focus:outline-none focus:border-teal-500"
                                                    />
                                                    <div className="flex gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={submittingDecision}
                                                            onClick={() => handleReviewDecision('request_changes')}
                                                            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                                                        >
                                                            Enviar ajuste
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowAdjustInput(false)}
                                                            className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:bg-white cursor-pointer"
                                                        >
                                                            Cancelar
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Delivery CSAT Card on Completed items (rated summary OR 1-click optional rating) */}
                                    {detailRequest.status === 'completed' && !detailRequest.merged_into_request_id && (
                                        detailRequest.csat_rating ? (
                                            <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <div className="flex items-center gap-0.5">
                                                        {[1, 2, 3, 4, 5].map((s) => (
                                                            <Star
                                                                key={s}
                                                                className={`w-3.5 h-3.5 ${
                                                                    s <= (detailRequest.csat_rating || 0)
                                                                        ? 'fill-amber-400 text-amber-500'
                                                                        : 'text-slate-300'
                                                                }`}
                                                            />
                                                        ))}
                                                    </div>
                                                    <span className="text-xs font-bold text-emerald-900">
                                                        Entrega calificada ({detailRequest.csat_rating}/5)
                                                    </span>
                                                </div>
                                                {detailRequest.csat_rated_by && (
                                                    <span className="text-[11px] text-emerald-700">
                                                        Por {detailRequest.csat_rated_by}
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3.5 space-y-2.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="text-xs font-bold text-slate-800">
                                                        ¿Cómo calificas esta entrega?
                                                    </p>
                                                    <div className="flex items-center gap-1">
                                                        {[1, 2, 3, 4, 5].map((star) => (
                                                            <button
                                                                key={star}
                                                                type="button"
                                                                onClick={() => {
                                                                    setCsatRating(star);
                                                                    setCsatTags([]);
                                                                }}
                                                                className="p-0.5 hover:scale-110 transition-transform cursor-pointer"
                                                            >
                                                                <Star
                                                                    className={`w-5 h-5 ${
                                                                        star <= csatRating
                                                                            ? 'fill-amber-400 text-amber-500'
                                                                            : 'text-slate-300'
                                                                    }`}
                                                                />
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                {csatRating > 0 && (
                                                    <div className="space-y-2 pt-1">
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {(csatRating >= 4 ? CSAT_POSITIVE_TAGS : CSAT_IMPROVE_TAGS).map((tag) => {
                                                                const active = csatTags.includes(tag);
                                                                return (
                                                                    <button
                                                                        key={tag}
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setCsatTags(prev =>
                                                                                prev.includes(tag)
                                                                                    ? prev.filter(t => t !== tag)
                                                                                    : [...prev, tag]
                                                                            )
                                                                        }
                                                                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                                                                            active
                                                                                ? 'bg-slate-900 border-slate-900 text-white'
                                                                                : 'bg-white border-slate-200 text-slate-600'
                                                                        }`}
                                                                    >
                                                                        {tag}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            <input
                                                                type="text"
                                                                value={csatComment}
                                                                onChange={(e) => setCsatComment(e.target.value)}
                                                                placeholder="Comentario opcional..."
                                                                className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-400"
                                                            />
                                                            <button
                                                                type="button"
                                                                disabled={submittingCsat}
                                                                onClick={handleSubmitStandaloneCsat}
                                                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                                                            >
                                                                {submittingCsat ? 'Guardando...' : 'Enviar'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )
                                    )}

                                    {/* Metadata Grid */}
                                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Solicitante</p>
                                            <p className="font-semibold text-slate-800 mt-0.5">{detailRequest.requester_name}</p>
                                        </div>
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Fecha solicitada</p>
                                            <p className={`font-semibold mt-0.5 ${detailRequest.requested_at ? 'text-slate-800' : 'text-slate-400'}`}>
                                                {detailRequest.requested_at ? formatShortDate(detailRequest.requested_at) : 'Sin fecha'}
                                            </p>
                                        </div>
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Fecha tentativa entrega</p>
                                            <p className="font-semibold text-slate-800 mt-0.5">
                                                {detailRequest.due_date ? formatShortDate(detailRequest.due_date) : 'Por definir'}
                                            </p>
                                        </div>
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Prioridad</p>
                                            <div className="flex items-center justify-between gap-2 mt-0.5">
                                                <p className="font-semibold text-slate-800 flex items-center gap-1">
                                                    {detailRequest.status === 'queued' ? (
                                                        <>#{detailRequest.client_priority_rank} en cola</>
                                                    ) : (
                                                        <>
                                                            <Lock className="w-3 h-3 text-slate-400" />
                                                            Bloqueada (en curso)
                                                        </>
                                                    )}
                                                </p>
                                                {detailRequest.status !== 'completed' && !detailRequest.merged_into_request_id && (
                                                    <button
                                                        type="button"
                                                        data-testid="portal-drawer-upvote-btn"
                                                        disabled={upvotingId === detailRequest.id}
                                                        onClick={() => handleToggleUpvote(detailRequest.id, detailRequest.request_code)}
                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer ${
                                                            myUpvotedIds.has(detailRequest.id)
                                                                ? 'bg-sky-50 border-sky-200 text-sky-800'
                                                                : 'bg-white border-slate-200 hover:border-sky-300 text-slate-600'
                                                        }`}
                                                        title="Sumar apoyo de tu equipo a esta solicitud"
                                                    >
                                                        <ThumbsUp className="w-2.5 h-2.5" />
                                                        {myUpvotedIds.has(detailRequest.id)
                                                            ? `Apoyada${(detailRequest.upvote_count || 0) > 0 ? ` (${detailRequest.upvote_count})` : ''}`
                                                            : `Apoyar${(detailRequest.upvote_count || 0) > 0 ? ` (${detailRequest.upvote_count})` : ''}`}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Inline Editor (ONLY when status === 'queued' and user clicked Editar) */}
                                    {isEditingDetail && canClientEditRequest(detailRequest.status) ? (
                                        <form
                                            onSubmit={handleSaveDetailEdit}
                                            data-testid="portal-edit-form"
                                            className="space-y-4 bg-slate-50/90 border border-slate-200/90 rounded-2xl p-4"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div>
                                                    <p className="text-xs font-bold text-slate-900">
                                                        Editar solicitud en cola
                                                    </p>
                                                    <p className="text-[11px] text-slate-500">
                                                        Puedes ajustar prioridad, detalle o pegar capturas con <code>Ctrl + V</code> antes de que inicie el equipo.
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-2 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setEditType('bug')}
                                                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                                        editType === 'bug'
                                                            ? 'border-rose-300 bg-rose-50/70 ring-2 ring-rose-500/10'
                                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                                                        <Bug className="w-3.5 h-3.5" />
                                                        Error del sistema
                                                    </div>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setEditType('feature')}
                                                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                                                        editType === 'feature'
                                                            ? 'border-sky-300 bg-sky-50/70 ring-2 ring-sky-500/10'
                                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                                                        <Sparkles className="w-3.5 h-3.5" />
                                                        Mejora / Personalización
                                                    </div>
                                                </button>
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                    Título corto *
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    value={editTitle}
                                                    onChange={(e) => setEditTitle(e.target.value)}
                                                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/15 focus:border-sky-500"
                                                />
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                        Módulo / Área
                                                    </label>
                                                    <CustomSelect
                                                        value={editModule}
                                                        onChange={setEditModule}
                                                        searchable={(portalInfo.modules || []).length >= 7}
                                                        buttonClassName="w-full h-9 flex items-center justify-between bg-white border border-slate-200 hover:border-sky-400 rounded-xl px-3 text-left transition-all cursor-pointer"
                                                        options={[
                                                            { value: '', label: 'General' },
                                                            ...Array.from(
                                                                new Set([
                                                                    ...(portalInfo.modules || []),
                                                                    ...(editModule ? [editModule] : []),
                                                                ])
                                                            ).map((mod) => ({ value: mod, label: mod })),
                                                        ]}
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                        Nivel de prioridad
                                                    </label>
                                                    <CustomSelect
                                                        value={editUrgency}
                                                        onChange={(val) => setEditUrgency(val as ClientRequestUrgency)}
                                                        searchable={false}
                                                        buttonClassName="w-full h-9 flex items-center justify-between bg-white border border-slate-200 hover:border-sky-400 rounded-xl px-3 text-left transition-all cursor-pointer"
                                                        options={[
                                                            {
                                                                value: 'low',
                                                                label: 'Baja',
                                                                icon: <span className="w-2 h-2 rounded-full bg-slate-300 inline-block" />,
                                                            },
                                                            {
                                                                value: 'normal',
                                                                label: 'Normal',
                                                                icon: <span className="w-2 h-2 rounded-full bg-slate-400 inline-block" />,
                                                            },
                                                            {
                                                                value: 'high',
                                                                label: 'Alta',
                                                                icon: <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />,
                                                            },
                                                            {
                                                                value: 'critical',
                                                                label: 'Crítico (detiene operación)',
                                                                shortLabel: 'Crítico',
                                                                icon: <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />,
                                                            },
                                                        ]}
                                                    />
                                                </div>
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                    Detalle / alcance
                                                </label>
                                                <textarea
                                                    rows={5}
                                                    value={editDescription}
                                                    onChange={(e) => setEditDescription(e.target.value)}
                                                    placeholder="Describe el comportamiento actual, lo que necesitas o pega capturas con Ctrl + V..."
                                                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/15 focus:border-sky-500 resize-y"
                                                />
                                            </div>

                                            <PasteAttachmentZone
                                                attachments={editAttachments}
                                                uploadingCount={editUploadingCount}
                                                onFilesSelected={(files) => uploadFilesInto(files, 'edit')}
                                                onRemove={(p) => setEditAttachments(prev => prev.filter(a => a.path !== p))}
                                            />

                                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/80">
                                                <button
                                                    type="button"
                                                    disabled={savingDetailEdit}
                                                    onClick={() => setIsEditingDetail(false)}
                                                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-white cursor-pointer"
                                                >
                                                    Cancelar
                                                </button>
                                                <button
                                                    type="submit"
                                                    data-testid="portal-save-edit-btn"
                                                    disabled={savingDetailEdit || editUploadingCount > 0}
                                                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                                                >
                                                    {savingDetailEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                                    Guardar cambios
                                                </button>
                                            </div>
                                        </form>
                                    ) : (
                                        <>
                                            {/* Description (Editable while queued; immutable once in progress) */}
                                            {(detailRequest.description || canClientEditRequest(detailRequest.status)) && (
                                                <div>
                                                    <div className="flex items-center justify-between mb-1.5">
                                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                                            Alcance original de la solicitud
                                                        </p>
                                                        {canClientEditRequest(detailRequest.status) ? (
                                                            <button
                                                                type="button"
                                                                onClick={startEditingDetail}
                                                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:text-sky-800 cursor-pointer"
                                                            >
                                                                <Pencil className="w-3 h-3" />
                                                                Editable en cola
                                                            </button>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400">Referencia fija</span>
                                                        )}
                                                    </div>
                                                    {detailRequest.description ? (
                                                        <div className="text-sm text-slate-700 whitespace-pre-line leading-relaxed bg-slate-50/80 border border-slate-200/80 rounded-xl p-3.5">
                                                            {detailRequest.description}
                                                        </div>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={startEditingDetail}
                                                            className="w-full text-left text-xs text-slate-400 hover:text-sky-700 bg-slate-50/60 hover:bg-sky-50/40 border border-dashed border-slate-200 hover:border-sky-300 rounded-xl p-3.5 transition-colors cursor-pointer"
                                                        >
                                                            + Agregar descripción o capturas de referencia mientras está en cola
                                                        </button>
                                                    )}
                                                </div>
                                            )}

                                            {/* Request Attachments */}
                                            {detailRequest.attachments?.length > 0 && (
                                                <div>
                                                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                                                        Capturas y archivos ({detailRequest.attachments.length})
                                                    </p>
                                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                                        {detailRequest.attachments.map((att) => {
                                                            const isImg = att.mime_type?.startsWith('image/');
                                                            return isImg && att.signed_url ? (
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
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}

                                    {/* Activity & Clarifications Thread (clean separation between system events & human notes) */}
                                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                            <MessageSquare className="w-3.5 h-3.5" />
                                            Bitácora de avances ({detailComments.length})
                                        </p>

                                        {detailComments.length === 0 ? (
                                            <p className="text-xs text-slate-400 py-2">Sin actualizaciones todavía.</p>
                                        ) : (
                                            <div className="space-y-2">
                                                {detailComments.map((c) =>
                                                    c.author_type === 'system' ? (
                                                        <div
                                                            key={c.id}
                                                            className="flex items-start justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] text-slate-500"
                                                        >
                                                            <span className="whitespace-pre-line leading-snug">{c.body}</span>
                                                            <span className="text-[10px] text-slate-400 shrink-0">
                                                                {format(new Date(c.created_at), 'd MMM · h:mm a', { locale: es })}
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <div
                                                            key={c.id}
                                                            className={`p-3 rounded-xl border text-xs ${
                                                                c.author_type === 'staff'
                                                                    ? 'bg-sky-50/50 border-sky-100 text-slate-800'
                                                                    : 'bg-white border-slate-200 text-slate-800'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between gap-2 mb-1">
                                                                <span className="font-bold text-slate-800">
                                                                    {c.author_name}
                                                                    {c.author_type === 'staff' && (
                                                                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[9px] font-bold uppercase">
                                                                            Soporte
                                                                        </span>
                                                                    )}
                                                                </span>
                                                                <span className="text-[10px] text-slate-400">
                                                                    {format(new Date(c.created_at), 'd MMM · h:mm a', { locale: es })}
                                                                </span>
                                                            </div>
                                                            <p className="whitespace-pre-line leading-relaxed">{c.body}</p>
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
                                                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px] text-slate-700"
                                                                            >
                                                                                <FileText className="w-3 h-3" />
                                                                                {att.name}
                                                                            </a>
                                                                        )
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Anti-Chat State-Driven Footer (prevents WhatsApp-style thread sprawl) */}
                                {detailRequest.status === 'completed' ? (
                                    <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                                            <p className="text-xs text-slate-600 leading-snug">
                                                <strong className="text-slate-900">Solicitud cerrada.</strong> Para reportar otro error o pedir un nuevo cambio, crea una nueva solicitud.
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedRequestId(null);
                                                setShowNewModal(true);
                                            }}
                                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 inline-flex items-center gap-1 cursor-pointer"
                                        >
                                            <Plus className="w-3.5 h-3.5" />
                                            Nueva solicitud
                                        </button>
                                    </div>
                                ) : detailRequest.status === 'ready_for_approval' ? (
                                    <div className="px-5 py-3.5 border-t border-teal-100 bg-teal-50/50 text-xs text-teal-800 flex items-center justify-between gap-2 shrink-0">
                                        <span>Usa los botones <strong>Aprobar y cerrar</strong> o <strong>Pedir ajuste</strong> arriba para concluir esta entrega.</span>
                                    </div>
                                ) : detailRequest.status === 'waiting_client' || showClarificationBox ? (
                                    <form
                                        onSubmit={handleSendComment}
                                        onPaste={handleCommentPaste}
                                        className={`p-4 border-t space-y-2.5 shrink-0 ${
                                            detailRequest.status === 'waiting_client'
                                                ? 'border-amber-200 bg-amber-50/60'
                                                : 'border-slate-200 bg-slate-50/80'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className={`text-[11px] font-semibold ${
                                                detailRequest.status === 'waiting_client' ? 'text-amber-900' : 'text-slate-600'
                                            }`}>
                                                {detailRequest.status === 'waiting_client'
                                                    ? 'El equipo espera tu respuesta para continuar'
                                                    : 'Aclaración solo para esta solicitud (si es otro tema, crea una nueva)'}
                                            </span>
                                            {detailRequest.status !== 'waiting_client' && (
                                                <button
                                                    type="button"
                                                    onClick={() => setShowClarificationBox(false)}
                                                    className="text-[11px] text-slate-400 hover:text-slate-700 font-medium cursor-pointer"
                                                >
                                                    Ocultar
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex items-end gap-2">
                                            <textarea
                                                rows={2}
                                                autoFocus
                                                value={commentBody}
                                                onChange={(e) => setCommentBody(e.target.value)}
                                                placeholder={
                                                    detailRequest.status === 'waiting_client'
                                                        ? 'Responde al equipo o pega una captura con Ctrl + V...'
                                                        : 'Agrega un dato o captura adicional para este mismo caso...'
                                                }
                                                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500 resize-none"
                                            />
                                            <button
                                                type="submit"
                                                disabled={sendingComment || commentUploadingCount > 0 || (!commentBody.trim() && commentAttachments.length === 0)}
                                                className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                                            >
                                                {sendingComment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                                                Enviar
                                            </button>
                                        </div>
                                        <PasteAttachmentZone
                                            compact
                                            hintText="Ctrl + V o clic para adjuntar evidencia"
                                            attachments={commentAttachments}
                                            uploadingCount={commentUploadingCount}
                                            onFilesSelected={(files) => uploadFilesInto(files, 'comment')}
                                            onRemove={(p) => setCommentAttachments(prev => prev.filter(a => a.path !== p))}
                                        />
                                    </form>
                                ) : (
                                    <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
                                        <span className="text-[11px] text-slate-500">
                                            Te avisaremos por correo cuando haya un avance o necesitemos tu respuesta.
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setShowClarificationBox(true)}
                                            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                                        >
                                            <Plus className="w-3.5 h-3.5" />
                                            Agregar aclaración
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* ─── EXECUTIVE 5-QUESTION SATISFACTION SURVEY MODAL ─────────────── */}
            {showSurveyModal && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
                    onClick={() => setShowSurveyModal(false)}
                >
                    <div
                        data-testid="portal-executive-survey-modal"
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
                    >
                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">
                                    Evaluar experiencia de servicio
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    5 preguntas rápidas (40 seg) · Tu opinión guía nuestras mejoras para {portalInfo.name}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowSurveyModal(false)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleSubmitExecutiveSurvey} className="p-6 space-y-4 overflow-y-auto">
                            <div className="space-y-3">
                                {EXECUTIVE_SURVEY_PILLARS.map((pillar) => {
                                    const current = surveyScores[pillar.key];
                                    return (
                                        <div
                                            key={pillar.key}
                                            className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                        >
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-slate-900">{pillar.label}</p>
                                                <p className="text-[11px] text-slate-500">{pillar.question}</p>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                {[1, 2, 3, 4, 5].map((star) => (
                                                    <button
                                                        key={star}
                                                        type="button"
                                                        onClick={() =>
                                                            setSurveyScores(prev => ({ ...prev, [pillar.key]: star }))
                                                        }
                                                        className="p-0.5 hover:scale-110 transition-transform cursor-pointer"
                                                    >
                                                        <Star
                                                            className={`w-5 h-5 ${
                                                                star <= current
                                                                    ? 'fill-amber-400 text-amber-500'
                                                                    : 'text-slate-300'
                                                            }`}
                                                        />
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Question 5: Executive NPS (0-10) */}
                            <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-2.5">
                                <div>
                                    <p className="text-xs font-bold text-slate-900">
                                        5. Recomendación general (NPS)
                                    </p>
                                    <p className="text-[11px] text-slate-600">
                                        Del 0 al 10, ¿qué tan probable es que recomiendes nuestro servicio?
                                    </p>
                                </div>
                                <div className="grid grid-cols-11 gap-1">
                                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                        <button
                                            key={n}
                                            type="button"
                                            data-testid={`portal-nps-${n}`}
                                            onClick={() => setSurveyNps(n)}
                                            className={`h-8 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                                surveyNps === n
                                                    ? n >= 9
                                                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                                        : n >= 7
                                                            ? 'bg-amber-500 border-amber-500 text-white shadow-xs'
                                                            : 'bg-rose-600 border-rose-600 text-white shadow-xs'
                                                    : 'bg-white border-slate-200 text-slate-700 hover:border-sky-400'
                                            }`}
                                        >
                                            {n}
                                        </button>
                                    ))}
                                </div>
                                <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                                    <span>Nada probable</span>
                                    <span>Totalmente probable</span>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    ¿Alguna sugerencia o comentario adicional? (opcional)
                                </label>
                                <textarea
                                    rows={2}
                                    value={surveyComment}
                                    onChange={(e) => setSurveyComment(e.target.value)}
                                    placeholder="Cuéntanos qué estamos haciendo bien o qué podemos mejorar..."
                                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500 resize-none"
                                />
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setShowSurveyModal(false)}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    data-testid="portal-survey-submit-btn"
                                    disabled={submittingSurvey}
                                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                    {submittingSurvey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    Enviar evaluación
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Image Lightbox */}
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
                        alt="Vista ampliada"
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-full max-h-full rounded-xl shadow-2xl"
                    />
                </div>
            )}
        </div>
    );
}
