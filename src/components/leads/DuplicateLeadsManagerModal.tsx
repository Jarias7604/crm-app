import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    X,
    GitMerge,
    ShieldCheck,
    ShieldAlert,
    AlertTriangle,
    CheckCircle2,
    User,
    Phone,
    Mail,
    Building2,
    Calendar,
    DollarSign,
    ArrowRight,
    Loader2,
    Sparkles,
    ExternalLink,
    Crown,
    Trash2,
    Search,
    FileText,
    Clock,
    UserCheck,
} from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';
import type { Lead, Profile } from '../../types';
import {
    buildMergedLeadPreview,
    groupDuplicateLeads,
    normalizeTextForDedupe,
    type DuplicateCluster,
    type DuplicatePolicy,
} from '../../utils/leadDedupe';
import { leadDedupeService } from '../../services/leadDedupeService';

interface DuplicateLeadsManagerModalProps {
    isOpen: boolean;
    onClose: () => void;
    companyId: string;
    leads: Lead[];
    teamMembers: Profile[];
    workspaces?: Array<{ id: string; name: string; isParent: boolean }>;
    onMerged: () => void | Promise<void>;
    onOpenLead?: (lead: Lead) => void;
}

export const DuplicateLeadsManagerModal: React.FC<DuplicateLeadsManagerModalProps> = ({
    isOpen,
    onClose,
    companyId,
    leads,
    teamMembers,
    workspaces = [],
    onMerged,
    onOpenLead,
}) => {
    const [policy, setPolicy] = useState<DuplicatePolicy>('block_exact');
    const [loadingPolicy, setLoadingPolicy] = useState(false);
    const [savingPolicy, setSavingPolicy] = useState(false);
    const [filterStrength, setFilterStrength] = useState<'all' | 'exact' | 'possible'>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [winnerByCluster, setWinnerByCluster] = useState<Record<string, string>>({});
    const [secondaryByCluster, setSecondaryByCluster] = useState<Record<string, string>>({});
    const [finalOwnerByCluster, setFinalOwnerByCluster] = useState<Record<string, string>>({});
    const [reassignFollowupsByCluster, setReassignFollowupsByCluster] = useState<Record<string, boolean>>({});
    const [confirmingClusterId, setConfirmingClusterId] = useState<string | null>(null);
    const [mergingClusterId, setMergingClusterId] = useState<string | null>(null);

    const clusters = useMemo(() => groupDuplicateLeads(leads), [leads]);

    const exactCount = useMemo(
        () => clusters.filter((c) => c.strength === 'exact').length,
        [clusters]
    );
    const possibleCount = useMemo(
        () => clusters.filter((c) => c.strength === 'possible').length,
        [clusters]
    );

    const memberNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const m of teamMembers) {
            map.set(m.id, m.full_name || m.email || 'Asesor');
        }
        return map;
    }, [teamMembers]);

    const workspaceNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const w of workspaces) {
            map.set(w.id, w.name);
        }
        return map;
    }, [workspaces]);

    const visibleClusters = useMemo(() => {
        const q = normalizeTextForDedupe(searchQuery);
        const digits = searchQuery.replace(/[^0-9]/g, '');

        return clusters.filter((cluster) => {
            if (filterStrength !== 'all' && cluster.strength !== filterStrength) return false;
            if (!q && !digits) return true;
            return cluster.leads.some((lead) => {
                const ownerName = lead.assigned_to ? memberNameById.get(lead.assigned_to) || '' : '';
                const haystack = normalizeTextForDedupe(
                    `${lead.name || ''} ${lead.company_name || ''} ${lead.email || ''} ${ownerName}`
                );
                const phoneDigits = String(lead.phone || '').replace(/[^0-9]/g, '');
                return (
                    (q.length > 0 && haystack.includes(q)) ||
                    (digits.length >= 3 && phoneDigits.includes(digits))
                );
            });
        });
    }, [clusters, filterStrength, searchQuery, memberNameById]);

    useEffect(() => {
        if (!isOpen || !companyId) return;
        let cancelled = false;
        setLoadingPolicy(true);
        leadDedupeService
            .getCompanyDuplicatePolicy(companyId)
            .then((p) => {
                if (!cancelled) setPolicy(p);
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setLoadingPolicy(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, companyId]);

    useEffect(() => {
        if (!isOpen) {
            setConfirmingClusterId(null);
            setMergingClusterId(null);
            setSearchQuery('');
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const getClusterPair = (cluster: DuplicateCluster): { winner: Lead; duplicate: Lead } => {
        const chosenWinnerId = winnerByCluster[cluster.id];
        const winner =
            cluster.leads.find((l) => l.id === chosenWinnerId) || cluster.leads[0];
        const remaining = cluster.leads.filter((l) => l.id !== winner.id);
        const chosenSecondaryId = secondaryByCluster[cluster.id];
        const duplicate =
            remaining.find((l) => l.id === chosenSecondaryId) || remaining[0];
        return { winner, duplicate };
    };

    const getFinalOwnerId = (cluster: DuplicateCluster, winner: Lead, duplicate: Lead): string => {
        if (cluster.id in finalOwnerByCluster) return finalOwnerByCluster[cluster.id];
        return winner.assigned_to || duplicate.assigned_to || '';
    };

    const getReassignPending = (clusterId: string): boolean => {
        if (clusterId in reassignFollowupsByCluster) return reassignFollowupsByCluster[clusterId];
        return true; // Default ON to prevent double-calling by the other advisor
    };

    const handlePolicyChange = async (nextPolicy: DuplicatePolicy) => {
        if (savingPolicy || nextPolicy === policy || !companyId) return;
        setSavingPolicy(true);
        try {
            const updated = await leadDedupeService.updateCompanyDuplicatePolicy(
                companyId,
                nextPolicy
            );
            setPolicy(updated);
            toast.success(
                updated === 'block_exact'
                    ? 'Política activada: Bloqueo automático de duplicados exactos'
                    : 'Política activada: Advertencia con confirmación explícita'
            );
        } catch (err: any) {
            toast.error(err?.message || 'Error al guardar la política de duplicados');
        } finally {
            setSavingPolicy(false);
        }
    };

    const handleExecuteMerge = async (cluster: DuplicateCluster) => {
        const { winner, duplicate } = getClusterPair(cluster);
        if (!winner || !duplicate || mergingClusterId) return;

        const chosenOwnerId = getFinalOwnerId(cluster, winner, duplicate);
        const reassignPending = getReassignPending(cluster.id);

        setMergingClusterId(cluster.id);
        try {
            const overrides: Record<string, any> = {
                reassign_pending_followups: reassignPending,
                notify_previous_owner: true,
            };
            if (chosenOwnerId) {
                overrides.assigned_to = chosenOwnerId;
            }
            const res = await leadDedupeService.mergeDuplicateLeads(winner.id, duplicate.id, overrides);
            setConfirmingClusterId(null);
            const finalOwnerLabel = chosenOwnerId ? memberNameById.get(chosenOwnerId) : null;
            toast.success(
                `¡Listo! Quedó 1 sola ficha de "${res.winner_name}"${finalOwnerLabel ? ` asignada a ${finalOwnerLabel}` : ''} (${res.moved_records_count} registros trasladados).`,
                { duration: 5500 }
            );
            await onMerged();
        } catch (err: any) {
            toast.error(err?.message || 'Error al fusionar las fichas duplicadas');
        } finally {
            setMergingClusterId(null);
        }
    };

    const formatShortDate = (iso?: string | null) => {
        if (!iso) return '—';
        try {
            return format(new Date(iso), 'dd MMM yyyy', { locale: es });
        } catch {
            return '—';
        }
    };

    const formatFollowUpDateTime = (iso?: string | null) => {
        if (!iso) return 'Sin programar';
        try {
            const dt = new Date(iso);
            const hasTime = String(iso).includes('T');
            return hasTime
                ? format(dt, 'dd MMM yyyy · h:mm a', { locale: es })
                : format(dt, 'dd MMM yyyy', { locale: es });
        } catch {
            return '—';
        }
    };

    const hasQuote = (lead: Lead) =>
        Boolean(lead.document_path?.startsWith('cotizacion:')) ||
        (lead.cotizaciones?.length ?? 0) > 0;

    return createPortal(
        <div className="fixed inset-0 z-[230] flex items-center justify-center p-3 md:p-6">
            <div
                className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
                onClick={onClose}
            />

            <div
                data-testid="duplicate-manager-modal"
                className="relative w-full max-w-5xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            >
                {/* Header */}
                <div className="bg-gradient-to-r from-[#142136] via-[#1E2F4D] to-[#4449AA] px-6 py-4 flex items-center justify-between gap-4 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                            <GitMerge className="w-5 h-5 text-white" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="text-base md:text-lg font-black text-white tracking-tight">
                                    Centro Anti-Duplicados y Fusión
                                </h2>
                                <span
                                    className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                                        clusters.length > 0
                                            ? 'bg-rose-500/90 text-white'
                                            : 'bg-emerald-500/90 text-white'
                                    }`}
                                >
                                    {clusters.length}{' '}
                                    {clusters.length === 1 ? 'grupo detectado' : 'grupos detectados'}
                                </span>
                            </div>
                            <p className="text-xs text-slate-200/90 font-medium mt-0.5 truncate">
                                Unifica fichas repetidas en 1 sola ficha conservando cotizaciones, seguimientos, calendario, llamadas y chats bajo el responsable que elijas.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                        aria-label="Cerrar"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-4 bg-slate-50/70">
                    {/* SaaS Policy Control Bar */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <ShieldCheck className="w-4 h-4 text-[#4449AA]" />
                                    <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                                        Política Anti-Duplicados de la Empresa (SaaS)
                                    </h3>
                                    {(loadingPolicy || savingPolicy) && (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                                    )}
                                </div>
                                <p className="text-xs text-slate-500 font-medium mt-0.5">
                                    Aplica en tiempo real a todos los vendedores al crear prospectos, respetando privacidad entre carteras.
                                </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                <button
                                    type="button"
                                    disabled={savingPolicy}
                                    onClick={() => handlePolicyChange('block_exact')}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                                        policy === 'block_exact'
                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                    }`}
                                >
                                    <ShieldAlert className="w-3.5 h-3.5" />
                                    Bloquear exactos (Recomendado)
                                </button>
                                <button
                                    type="button"
                                    disabled={savingPolicy}
                                    onClick={() => handlePolicyChange('warn_only')}
                                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                                        policy === 'warn_only'
                                            ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                    }`}
                                >
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    Solo advertir
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Filter + Instant Search Bar */}
                    {clusters.length > 0 && (
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 w-fit">
                                <button
                                    type="button"
                                    onClick={() => setFilterStrength('all')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                        filterStrength === 'all'
                                            ? 'bg-slate-900 text-white'
                                            : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    Todos ({clusters.length})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFilterStrength('exact')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                        filterStrength === 'exact'
                                            ? 'bg-rose-600 text-white'
                                            : 'text-slate-600 hover:bg-rose-50 hover:text-rose-700'
                                    }`}
                                >
                                    Teléfono / Correo ({exactCount})
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFilterStrength('possible')}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                        filterStrength === 'possible'
                                            ? 'bg-amber-500 text-white'
                                            : 'text-slate-600 hover:bg-amber-50 hover:text-amber-700'
                                    }`}
                                >
                                    Mismo nombre ({possibleCount})
                                </button>
                            </div>

                            {/* Live Search across all detected groups */}
                            <div className="relative flex-1 md:max-w-xs">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    data-testid="duplicate-search-input"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Buscar por nombre, teléfono, asesor..."
                                    className="w-full h-9 pl-8 pr-8 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Empty State */}
                    {visibleClusters.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                                <CheckCircle2 className="w-7 h-7" />
                            </div>
                            <h3 className="text-base font-black text-slate-900">
                                {clusters.length === 0
                                    ? 'Tu base de prospectos está 100% limpia'
                                    : 'No hay duplicados con este filtro o búsqueda'}
                            </h3>
                            <p className="text-xs text-slate-500 font-medium mt-1 max-w-md mx-auto">
                                {clusters.length === 0
                                    ? 'No se detectaron fichas repetidas por teléfono, correo electrónico ni nombre completo. El Radar Anti-Duplicados sigue protegiendo cada nuevo registro.'
                                    : 'Limpia la búsqueda o cambia la pestaña superior para revisar los demás grupos detectados.'}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {visibleClusters.map((cluster) => {
                                const { winner, duplicate } = getClusterPair(cluster);
                                const preview = buildMergedLeadPreview(winner, duplicate);
                                const finalOwnerId = getFinalOwnerId(cluster, winner, duplicate);
                                const finalOwnerLabel = finalOwnerId
                                    ? memberNameById.get(finalOwnerId) || 'Asesor asignado'
                                    : 'Sin asignar';
                                const reassignPending = getReassignPending(cluster.id);
                                const isConfirming = confirmingClusterId === cluster.id;
                                const isMerging = mergingClusterId === cluster.id;
                                const stationName =
                                    workspaces.length > 1
                                        ? workspaceNameById.get(cluster.companyId)
                                        : null;

                                return (
                                    <div
                                        key={cluster.id}
                                        data-testid="duplicate-cluster-card"
                                        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
                                    >
                                        {/* Cluster header */}
                                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span
                                                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                                                        cluster.strength === 'exact'
                                                            ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                                                    }`}
                                                >
                                                    {cluster.strength === 'exact'
                                                        ? 'Duplicado Exacto'
                                                        : 'Mismo Nombre'}
                                                </span>
                                                <span className="text-xs font-bold text-slate-800">
                                                    {cluster.matchLabel}
                                                </span>
                                                <span className="text-[11px] font-semibold text-slate-500">
                                                    · {cluster.leads.length} fichas
                                                </span>
                                                {stationName && (
                                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                        🏢 {stationName}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-[10px] font-semibold text-slate-500">
                                                Clic en una tarjeta para elegirla como <strong className="text-emerald-700">Principal</strong>
                                            </span>
                                        </div>

                                        {/* Lead Comparison Cards */}
                                        <div className="p-4">
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {cluster.leads.map((lead) => {
                                                    const isWinner = lead.id === winner.id;
                                                    const isSecondary = lead.id === duplicate.id;
                                                    const ownerName = lead.assigned_to
                                                        ? memberNameById.get(lead.assigned_to) || 'Asesor'
                                                        : 'Sin asignar';
                                                    const quoted = hasQuote(lead);

                                                    return (
                                                        <div
                                                            key={lead.id}
                                                            onClick={() => {
                                                                setWinnerByCluster((prev) => ({
                                                                    ...prev,
                                                                    [cluster.id]: lead.id,
                                                                }));
                                                                if (secondaryByCluster[cluster.id] === lead.id) {
                                                                    setSecondaryByCluster((prev) => ({
                                                                        ...prev,
                                                                        [cluster.id]: winner.id,
                                                                    }));
                                                                }
                                                                setConfirmingClusterId(null);
                                                            }}
                                                            className={`rounded-xl border-2 p-3.5 transition-all cursor-pointer relative ${
                                                                isWinner
                                                                    ? 'border-emerald-500 bg-emerald-50/40 shadow-sm'
                                                                    : isSecondary
                                                                    ? 'border-rose-300 bg-rose-50/30 hover:border-rose-400'
                                                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                                {isWinner ? (
                                                                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                                                                        <Crown className="w-3 h-3" />
                                                                        Ficha Principal (Se conserva)
                                                                    </span>
                                                                ) : isSecondary ? (
                                                                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                                                                        <Trash2 className="w-3 h-3" />
                                                                        Duplicada (Se integra y elimina)
                                                                    </span>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setSecondaryByCluster((prev) => ({
                                                                                ...prev,
                                                                                [cluster.id]: lead.id,
                                                                            }));
                                                                        }}
                                                                        className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 hover:bg-rose-100 hover:text-rose-700"
                                                                    >
                                                                        Seleccionar para fusionar
                                                                    </button>
                                                                )}

                                                                {onOpenLead && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            onClose();
                                                                            onOpenLead(lead);
                                                                        }}
                                                                        className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                                                                    >
                                                                        Ver
                                                                        <ExternalLink className="w-3 h-3" />
                                                                    </button>
                                                                )}
                                                            </div>

                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <h4 className="text-sm font-black text-slate-900">
                                                                    {lead.name}
                                                                </h4>
                                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                                    {lead.status}
                                                                </span>
                                                                {quoted && (
                                                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                                                        <FileText className="w-2.5 h-2.5" />
                                                                        COTIZADO
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 font-medium">
                                                                <div className="flex items-center gap-1.5 truncate">
                                                                    <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                                                    <span className="truncate font-bold text-slate-800">
                                                                        {ownerName}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-1.5 truncate">
                                                                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span className="truncate">
                                                                        {lead.company_name || 'Sin empresa'}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-1.5 truncate">
                                                                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span className="truncate">
                                                                        {lead.phone || 'Sin teléfono'}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-1.5 truncate">
                                                                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span className="truncate">
                                                                        {lead.email || 'Sin correo'}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-1.5">
                                                                    <DollarSign className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                                                    <span>
                                                                        ${(lead.value || 0).toLocaleString()} · 📞 {lead.contact_count || 0}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-1.5">
                                                                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span className="truncate">
                                                                        Último: {formatShortDate(lead.last_follow_up_at || lead.created_at)}
                                                                    </span>
                                                                </div>
                                                                <div className="sm:col-span-2 flex items-center gap-1.5 pt-0.5">
                                                                    <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                                                    <span className="text-[11px] font-bold text-indigo-700">
                                                                        Próx. seguimiento:{' '}
                                                                        <span className="font-semibold text-slate-700">
                                                                            {formatFollowUpDateTime(lead.next_followup_date)}
                                                                        </span>
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* Owner Assignment & Anti-Double-Call Controls */}
                                            <div className="mt-3 pt-3 border-t border-slate-100 bg-slate-50/70 rounded-xl p-3 space-y-2.5">
                                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <label className="inline-flex items-center gap-1.5 text-xs font-black text-slate-700">
                                                            <UserCheck className="w-3.5 h-3.5 text-[#4449AA]" />
                                                            Responsable final:
                                                        </label>
                                                        <select
                                                            data-testid="merge-final-owner-select"
                                                            value={finalOwnerId}
                                                            onChange={(e) =>
                                                                setFinalOwnerByCluster((prev) => ({
                                                                    ...prev,
                                                                    [cluster.id]: e.target.value,
                                                                }))
                                                            }
                                                            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                                                        >
                                                            <option value="">Sin asignar</option>
                                                            {teamMembers.map((m) => (
                                                                <option key={m.id} value={m.id}>
                                                                    {m.full_name || m.email}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </div>

                                                    <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                                                        <input
                                                            type="checkbox"
                                                            checked={reassignPending}
                                                            onChange={(e) =>
                                                                setReassignFollowupsByCluster((prev) => ({
                                                                    ...prev,
                                                                    [cluster.id]: e.target.checked,
                                                                }))
                                                            }
                                                            className="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                                        />
                                                        <span>
                                                            Reasignar seguimientos pendientes a este responsable y notificar al otro asesor
                                                        </span>
                                                    </label>
                                                </div>

                                                {/* Enrichment preview & Merge CTA */}
                                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                                                    <div className="flex items-start gap-2 text-xs text-slate-600 min-w-0">
                                                        <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                                                        <div className="min-w-0">
                                                            <span className="font-bold text-slate-900">
                                                                Quedará 1 sola ficha:{' '}
                                                            </span>
                                                            <span>
                                                                Se trasladarán <strong>cotizaciones</strong>, llamadas, notas, calendario y chats de{' '}
                                                                <strong>{duplicate.name}</strong>{' '}
                                                                <ArrowRight className="w-3 h-3 inline mx-0.5" />{' '}
                                                                <strong className="text-emerald-700">{winner.name}</strong>{' '}
                                                                (asignada a <strong>{finalOwnerLabel}</strong>)
                                                                {preview.transfersQuoteFromDuplicate && (
                                                                    <> · <strong className="text-blue-700">Trasladará cotización</strong></>
                                                                )}
                                                                {preview.resultingNextFollowUpDate && (
                                                                    <>
                                                                        {' '}· <strong>Próx. seguimiento activo:</strong>{' '}
                                                                        <span className="text-indigo-700 font-bold">
                                                                            {formatFollowUpDateTime(preview.resultingNextFollowUpDate)}
                                                                        </span>
                                                                    </>
                                                                )}
                                                                {preview.enrichedFields.length > 0 && (
                                                                    <>
                                                                        {' '}· Auto-completará:{' '}
                                                                        <strong>
                                                                            {preview.enrichedFields
                                                                                .map((f) => f.label)
                                                                                .join(', ')}
                                                                        </strong>
                                                                    </>
                                                                )}
                                                                {' · '}Intentos: <strong>{preview.combinedContactCount}</strong>.
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2 shrink-0 justify-end">
                                                        {isConfirming ? (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    disabled={isMerging}
                                                                    onClick={() => setConfirmingClusterId(null)}
                                                                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                                                                >
                                                                    Cancelar
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={isMerging}
                                                                    onClick={() => handleExecuteMerge(cluster)}
                                                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-sm transition cursor-pointer"
                                                                >
                                                                    {isMerging ? (
                                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                                    ) : (
                                                                        <GitMerge className="w-3.5 h-3.5" />
                                                                    )}
                                                                    {isMerging ? 'Fusionando...' : 'Confirmar Fusión'}
                                                                </button>
                                                            </>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={isMerging}
                                                                onClick={() => setConfirmingClusterId(cluster.id)}
                                                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4449AA] hover:bg-[#383d8f] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                                                            >
                                                                <GitMerge className="w-3.5 h-3.5" />
                                                                Fusionar en 1 clic
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
                    <span className="font-medium">
                        Al fusionar, la ficha duplicada se elimina permanentemente y solo queda 1 ficha unificada con trazabilidad en Auditoría.
                    </span>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition cursor-pointer"
                    >
                        Cerrar
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
