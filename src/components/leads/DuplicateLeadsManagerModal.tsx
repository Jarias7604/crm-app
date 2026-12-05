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
} from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';
import type { Lead, Profile } from '../../types';
import {
    buildMergedLeadPreview,
    groupDuplicateLeads,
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
    onMerged: () => void | Promise<void>;
    onOpenLead?: (lead: Lead) => void;
}

export const DuplicateLeadsManagerModal: React.FC<DuplicateLeadsManagerModalProps> = ({
    isOpen,
    onClose,
    companyId,
    leads,
    teamMembers,
    onMerged,
    onOpenLead,
}) => {
    const [policy, setPolicy] = useState<DuplicatePolicy>('block_exact');
    const [loadingPolicy, setLoadingPolicy] = useState(false);
    const [savingPolicy, setSavingPolicy] = useState(false);
    const [filterStrength, setFilterStrength] = useState<'all' | 'exact' | 'possible'>('all');
    const [winnerByCluster, setWinnerByCluster] = useState<Record<string, string>>({});
    const [secondaryByCluster, setSecondaryByCluster] = useState<Record<string, string>>({});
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

    const visibleClusters = useMemo(() => {
        if (filterStrength === 'all') return clusters;
        return clusters.filter((c) => c.strength === filterStrength);
    }, [clusters, filterStrength]);

    const memberNameById = useMemo(() => {
        const map = new Map<string, string>();
        for (const m of teamMembers) {
            map.set(m.id, m.full_name || m.email || 'Asesor');
        }
        return map;
    }, [teamMembers]);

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

        setMergingClusterId(cluster.id);
        try {
            const res = await leadDedupeService.mergeDuplicateLeads(winner.id, duplicate.id);
            setConfirmingClusterId(null);
            toast.success(
                `Fusión completada: "${res.duplicate_name}" se integró en "${res.winner_name}" (${res.moved_records_count} registros trasladados).`,
                { duration: 5000 }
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
                                Consolida fichas duplicadas trasladando 100% de llamadas, seguimientos, cotizaciones, facturas y chats sin perder historial.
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
                <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-5 bg-slate-50/70">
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

                    {/* Filter Bar */}
                    {clusters.length > 0 && (
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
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
                            <p className="text-[11px] font-semibold text-slate-500">
                                Haz clic en una ficha para elegirla como <strong className="text-emerald-700">Principal (Ganadora)</strong>
                            </p>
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
                                    : 'No hay duplicados en esta categoría'}
                            </h3>
                            <p className="text-xs text-slate-500 font-medium mt-1 max-w-md mx-auto">
                                {clusters.length === 0
                                    ? 'No se detectaron fichas repetidas por teléfono, correo electrónico ni nombre completo. El Radar Anti-Duplicados sigue protegiendo cada nuevo registro.'
                                    : 'Cambia el filtro superior para revisar las demás coincidencias detectadas.'}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {visibleClusters.map((cluster) => {
                                const { winner, duplicate } = getClusterPair(cluster);
                                const preview = buildMergedLeadPreview(winner, duplicate);
                                const isConfirming = confirmingClusterId === cluster.id;
                                const isMerging = mergingClusterId === cluster.id;

                                return (
                                    <div
                                        key={cluster.id}
                                        data-testid="duplicate-cluster-card"
                                        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
                                    >
                                        {/* Cluster header */}
                                        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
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
                                            </div>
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

                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <h4 className="text-sm font-black text-slate-900">
                                                                    {lead.name}
                                                                </h4>
                                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                                                                    {lead.status}
                                                                </span>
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
                                                                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span>Creado: {formatShortDate(lead.created_at)}</span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* Enrichment preview & Merge CTA */}
                                            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                                <div className="flex items-start gap-2 text-xs text-slate-600 min-w-0">
                                                    <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                                                    <div className="min-w-0">
                                                        <span className="font-bold text-slate-800">
                                                            Resultado de la fusión:{' '}
                                                        </span>
                                                        <span>
                                                            Se trasladarán 100% de llamadas, seguimientos, cotizaciones, facturas y chats de{' '}
                                                            <strong>{duplicate.name}</strong>{' '}
                                                            <ArrowRight className="w-3 h-3 inline mx-0.5" />{' '}
                                                            <strong className="text-emerald-700">{winner.name}</strong>
                                                            {preview.enrichedFields.length > 0 && (
                                                                <>
                                                                    {' '}
                                                                    · Auto-completará:{' '}
                                                                    <strong>
                                                                        {preview.enrichedFields
                                                                            .map((f) => f.label)
                                                                            .join(', ')}
                                                                    </strong>
                                                                </>
                                                            )}
                                                            {' · '}Intentos combinados:{' '}
                                                            <strong>{preview.combinedContactCount}</strong>.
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
                                                                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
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
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
                    <span className="font-medium">
                        Todas las fusiones quedan registradas en el historial del prospecto y Auditoría del CRM.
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
