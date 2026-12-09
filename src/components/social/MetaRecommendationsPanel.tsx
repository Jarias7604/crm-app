import { useMemo, useState } from 'react';
import {
    AlertTriangle,
    ArrowRight,
    ArrowUpRight,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Clock,
    ExternalLink,
    EyeOff,
    History,
    Loader2,
    Pause,
    Radio,
    RefreshCw,
    RotateCcw,
    ShieldCheck,
    Sparkles,
    TrendingDown,
    TrendingUp,
    Users,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
    metaAdsService,
    type MetaAdsCampaignPoint,
    type MetaRecommendationAuditEntry,
    type MetaRecommendationCategory,
    type MetaRecommendationItem,
    type MetaRecommendationsResponse,
} from '../../services/social/metaAdsService';
import { CampaignThumbnail } from './CampaignDetailSheet';
import { fmtUsd, getStatusMeta } from './campaignDisplayUtils';
import {
    classifyCreativeRecommendation,
    getCreativeRecommendationActionLabel,
} from './metaCreativeBridge';

type RecFilter = 'all' | 'meta_native' | MetaRecommendationCategory;

interface MetaRecommendationsPanelProps {
    variant: 'full' | 'compact';
    companyId: string;
    selectedAdAccountId?: string;
    connected: boolean;
    loading: boolean;
    data: MetaRecommendationsResponse | null;
    campaigns: MetaAdsCampaignPoint[];
    canManageMetaAds: boolean;
    capiEnabled?: boolean;
    onRefresh: () => void;
    onMutated: () => void;
    onOpenCampaignDetail: (campaign: MetaAdsCampaignPoint) => void;
    onLaunchRelay: (sourceCampaign: MetaAdsCampaignPoint | null) => void;
    onApplyCreativeRecommendation?: (campaign: MetaAdsCampaignPoint, rec: MetaRecommendationItem) => void;
    onOpenErroneousLeads?: () => void;
    onOpenUncontactedLeads?: () => void;
    onOpenCapi?: () => void;
    onOpenAllTab?: () => void;
    onOpenConnect: () => void;
}

function getCategoryMeta(cat: MetaRecommendationCategory): {
    label: string;
    dotClass: string;
    textClass: string;
    pillClass: string;
    icon: typeof AlertTriangle;
} {
    switch (cat) {
        case 'critical':
            return {
                label: 'Urgente',
                dotClass: 'bg-rose-500',
                textClass: 'text-rose-700',
                pillClass: 'bg-rose-50 text-rose-700 border border-rose-200/70',
                icon: AlertTriangle,
            };
        case 'opportunity':
            return {
                label: 'Oportunidad',
                dotClass: 'bg-emerald-500',
                textClass: 'text-emerald-700',
                pillClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70',
                icon: TrendingUp,
            };
        case 'crm_quality':
            return {
                label: 'Calidad CRM',
                dotClass: 'bg-[#0176D3]',
                textClass: 'text-[#032D60]',
                pillClass: 'bg-[#EEF5FC] text-[#032D60] border border-[#C6DEF7]',
                icon: Users,
            };
        default:
            return {
                label: 'Atención',
                dotClass: 'bg-amber-500',
                textClass: 'text-amber-800',
                pillClass: 'bg-amber-50 text-amber-800 border border-amber-200/70',
                icon: Clock,
            };
    }
}

function formatSourceLabel(src: MetaRecommendationItem['source']): string {
    if (src === 'crm') return 'Solo CRM';
    if (src === 'meta_api') return 'Meta oficial';
    return 'Meta + CRM';
}

function formatAuditValue(val: Record<string, any> | null | undefined): string {
    if (!val || typeof val !== 'object') return '—';
    if (typeof val.daily_budget_usd === 'number') return `${fmtUsd(val.daily_budget_usd)}/día`;
    if (val.status) return String(val.status);
    if (val.success === true) return 'Aplicado OK';
    return '—';
}

function formatAuditTimeEs(iso: string): string {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return iso;
    try {
        return new Intl.DateTimeFormat('es-SV', {
            timeZone: 'America/El_Salvador',
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(ts));
    } catch {
        return iso.slice(0, 16).replace('T', ' ');
    }
}

export function MetaRecommendationsPanel({
    variant,
    companyId,
    selectedAdAccountId,
    connected,
    loading,
    data,
    campaigns,
    canManageMetaAds,
    capiEnabled = false,
    onRefresh,
    onMutated,
    onOpenCampaignDetail,
    onLaunchRelay,
    onApplyCreativeRecommendation,
    onOpenErroneousLeads,
    onOpenUncontactedLeads,
    onOpenCapi,
    onOpenAllTab,
    onOpenConnect,
}: MetaRecommendationsPanelProps) {
    const [filter, setFilter] = useState<RecFilter>('all');
    const [showDismissed, setShowDismissed] = useState(false);
    const [showAuditLog, setShowAuditLog] = useState(false);
    const [confirmRec, setConfirmRec] = useState<MetaRecommendationItem | null>(null);
    const [busyKey, setBusyKey] = useState<string | null>(null);

    const effectiveCanManage =
        typeof data?.can_manage_meta_ads === 'boolean' ? data.can_manage_meta_ads : canManageMetaAds;

    const allRecs = data?.recommendations || [];
    const activeRecs = useMemo(() => allRecs.filter((r) => !r.dismissed), [allRecs]);
    const dismissedRecs = useMemo(() => allRecs.filter((r) => r.dismissed), [allRecs]);
    const auditLog = data?.audit_log || [];
    const summary = data?.summary || {
        total: 0,
        active_count: 0,
        dismissed_count: 0,
        critical_count: 0,
        opportunity_count: 0,
        warning_count: 0,
        crm_quality_count: 0,
        meta_native_count: 0,
        live_actionable_count: 0,
        estimated_savings_usd: 0,
        opportunity_score: null,
        potential_score_lift: 0,
        potential_opportunity_score: null,
        analyzed_campaigns: campaigns.length,
        analyzed_adsets: 0,
        analyzed_ads: 0,
        generated_at: '',
    };

    const filteredRecs = useMemo(() => {
        const base = showDismissed ? allRecs : activeRecs;
        if (filter === 'all') return base;
        if (filter === 'meta_native') return base.filter((r) => r.source === 'meta_api');
        return base.filter((r) => r.category === filter);
    }, [allRecs, activeRecs, showDismissed, filter]);

    const findCampaign = (campaignId: string | null): MetaAdsCampaignPoint | null => {
        if (!campaignId) return null;
        return campaigns.find((c) => String(c.campaign_id) === String(campaignId)) || null;
    };

    const handleTriggerCta = (rec: MetaRecommendationItem) => {
        if (rec.action_type === 'configure_capi') {
            if (onOpenCapi) onOpenCapi();
            else toast('Abre el botón "CAPI CRM" para conectar tu Dataset de Meta.');
            return;
        }
        if (rec.is_live_meta_action) {
            if (!effectiveCanManage) {
                toast.error('Solo un administrador puede aplicar cambios directos en Meta Ads.');
                return;
            }
            setConfirmRec(rec);
            return;
        }
        if (rec.action_type === 'launch_relay') {
            onLaunchRelay(findCampaign(rec.campaign_id));
            return;
        }
        if (rec.action_type === 'open_detail') {
            const camp = findCampaign(rec.campaign_id);
            if (camp) onOpenCampaignDetail(camp);
            else toast('Abre la pestaña Campañas Meta para ver el detalle completo.');
            return;
        }
        if (rec.action_type === 'open_leads_erroneous') {
            if (onOpenErroneousLeads) onOpenErroneousLeads();
            else toast('Los datos personales de leads CRM están restringidos en Modo Agencia.');
            return;
        }
        if (rec.action_type === 'open_leads_uncontacted') {
            if (onOpenUncontactedLeads) onOpenUncontactedLeads();
            else toast('Los datos personales de leads CRM están restringidos en Modo Agencia.');
        }
    };

    const handleConfirmMetaAction = async () => {
        if (!confirmRec || !companyId) return;
        const rec = confirmRec;
        if (
            rec.action_type !== 'pause_entity' &&
            rec.action_type !== 'scale_budget' &&
            rec.action_type !== 'lower_budget' &&
            rec.action_type !== 'apply_meta_native'
        ) {
            setConfirmRec(null);
            return;
        }
        setBusyKey(rec.key);
        try {
            const res = await metaAdsService.applyRecommendation(companyId, {
                recommendation_key: rec.key,
                rule_code: rec.rule_code,
                action_type: rec.action_type,
                entity_type: rec.entity_type,
                entity_id: rec.entity_id,
                entity_name: rec.entity_name,
                target_daily_budget_usd: rec.target_daily_budget_usd,
                recommendation_signature: rec.meta_recommendation_signature || undefined,
                reason: rec.summary,
                metrics_snapshot: { why_numbers: rec.why_numbers, campaign_name: rec.campaign_name },
                ad_account_id: selectedAdAccountId || undefined,
            });
            const verifiedTxt =
                rec.action_type === 'apply_meta_native'
                    ? 'Recomendación oficial aplicada en Meta Ads'
                    : rec.action_type === 'pause_entity'
                      ? `Estado verificado en Meta: ${res.verified_meta_value?.status || 'PAUSADO'}`
                      : `Presupuesto verificado en Meta: ${fmtUsd(res.verified_meta_value?.daily_budget_usd || rec.target_daily_budget_usd || 0)}/día`;
            toast.success(`Aplicado en "${rec.entity_name}" · ${verifiedTxt}`);
            if (res.learning_reset_warning) {
                toast(res.learning_reset_warning, { icon: '⚠️', duration: 6000 });
            }
            setConfirmRec(null);
            onMutated();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo aplicar la recomendación en Meta');
            if (err?.needs_write_permission) onOpenConnect();
        } finally {
            setBusyKey(null);
        }
    };

    const handleDismiss = async (rec: MetaRecommendationItem) => {
        if (!companyId || !effectiveCanManage) {
            toast.error('Solo un administrador puede descartar recomendaciones.');
            return;
        }
        setBusyKey(rec.key);
        try {
            await metaAdsService.applyRecommendation(companyId, {
                recommendation_key: rec.key,
                rule_code: rec.rule_code,
                action_type: 'dismiss',
                entity_type: rec.entity_type,
                entity_id: rec.entity_id,
                entity_name: rec.entity_name,
                reason: `Descartada por 7 días (${rec.title})`,
                metrics_snapshot: { why_numbers: rec.why_numbers },
                ad_account_id: selectedAdAccountId || undefined,
            });
            toast.success('Recomendación ocultada por 7 días (puedes restaurarla cuando quieras)');
            onRefresh();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo descartar la recomendación');
        } finally {
            setBusyKey(null);
        }
    };

    const handleRestore = async (rec: MetaRecommendationItem) => {
        if (!companyId || !effectiveCanManage) return;
        setBusyKey(rec.key);
        try {
            await metaAdsService.restoreRecommendation(companyId, {
                recommendation_key: rec.key,
                ad_account_id: selectedAdAccountId || undefined,
            });
            toast.success('Recomendación restaurada');
            onRefresh();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo restaurar la recomendación');
        } finally {
            setBusyKey(null);
        }
    };

    // ── CONFIRMATION MODAL (Shared by full & compact modes) ──────────────────
    const confirmModal = confirmRec ? (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
            onClick={() => !busyKey && setConfirmRec(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar optimización en Meta Ads"
            data-testid="recommendation-confirm-modal"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            >
                <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                confirmRec.action_type === 'scale_budget'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-rose-100 text-rose-700'
                            }`}
                        >
                            {confirmRec.action_type === 'scale_budget' ? (
                                <TrendingUp className="w-4 h-4" />
                            ) : confirmRec.action_type === 'lower_budget' ? (
                                <TrendingDown className="w-4 h-4" />
                            ) : (
                                <Pause className="w-4 h-4" />
                            )}
                        </span>
                        <div>
                            <h4 className="text-sm font-extrabold text-slate-900">
                                Confirmar cambio directo en Meta Ads
                            </h4>
                            <p className="text-[11px] text-slate-500">
                                {confirmRec.entity_type === 'ad'
                                    ? 'Anuncio individual'
                                    : confirmRec.entity_type === 'adset'
                                      ? 'Conjunto de anuncios'
                                      : 'Campaña CBO'}
                                {confirmRec.campaign_name ? ` · ${confirmRec.campaign_name}` : ''}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => setConfirmRec(null)}
                        className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <div className="p-5 space-y-3.5 text-xs">
                    <div>
                        <div className="text-[11px] font-semibold text-slate-500">Elemento</div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">{confirmRec.entity_name}</div>
                    </div>

                    {confirmRec.current_value_label && confirmRec.target_value_label && (
                        <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
                            <div>
                                <div className="text-[10px] font-semibold uppercase text-slate-400">Actual en Meta</div>
                                <div className="text-xs font-bold text-slate-800 mt-0.5">
                                    {confirmRec.current_value_label}
                                </div>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[#0176D3] shrink-0" />
                            <div className="text-right">
                                <div className="text-[10px] font-semibold uppercase text-slate-400">Nuevo estado</div>
                                <div
                                    className={`text-xs font-extrabold mt-0.5 ${
                                        confirmRec.action_type === 'scale_budget'
                                            ? 'text-emerald-700'
                                            : 'text-rose-700'
                                    }`}
                                >
                                    {confirmRec.target_value_label}
                                </div>
                            </div>
                        </div>
                    )}

                    <p className="text-[11.5px] text-slate-600 leading-relaxed">{confirmRec.summary}</p>

                    <div className="flex flex-wrap gap-1.5">
                        {confirmRec.why_numbers.map((chip) => (
                            <span
                                key={chip}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10.5px] font-semibold tabular-nums"
                            >
                                {chip}
                            </span>
                        ))}
                    </div>

                    <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 flex items-start gap-2 text-[11px] text-emerald-900">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                            El CRM verificará el cambio leyendo de vuelta Meta API (<em>read-back</em>)
                            {confirmRec.action_type !== 'pause_entity'
                                ? ', sincronizará el monitor de 15 min'
                                : ''}
                            {' '}y guardará el registro en la bitácora.
                        </span>
                    </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => setConfirmRec(null)}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={handleConfirmMetaAction}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-60 ${
                            confirmRec.action_type === 'scale_budget'
                                ? 'bg-emerald-600 hover:bg-emerald-700'
                                : 'bg-rose-600 hover:bg-rose-700'
                        }`}
                    >
                        {busyKey === confirmRec.key ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Confirmar y aplicar en Meta
                    </button>
                </div>
            </div>
        </div>
    ) : null;

    // ── COMPACT MODE (Executive Strip inside "Resumen y ROI") ────────────────
    if (variant === 'compact') {
        if (!connected) return null;
        const topRecs = activeRecs.slice(0, 3);
        return (
            <>
                <div
                    className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden"
                    data-testid="recommendations-compact-strip"
                >
                    <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7]/80 text-[#0176D3] flex items-center justify-center shrink-0">
                                <Sparkles className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-sm font-extrabold text-slate-900">
                                        Recomendaciones automáticas (Meta + CRM)
                                    </h3>
                                    {!loading && summary.critical_count > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10.5px] font-bold">
                                            {summary.critical_count} urgente{summary.critical_count === 1 ? '' : 's'}
                                        </span>
                                    )}
                                    {!loading && summary.opportunity_count > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                                            {summary.opportunity_count} oportunidad{summary.opportunity_count === 1 ? '' : 'es'}
                                        </span>
                                    )}
                                    {!loading && summary.estimated_savings_usd > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10.5px] font-bold tabular-nums">
                                            Fuga detectable: {fmtUsd(summary.estimated_savings_usd)}
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    {loading
                                        ? 'Analizando anuncios, conjuntos y atribución CRM…'
                                        : `${summary.analyzed_campaigns} camp. · ${summary.analyzed_adsets} conjuntos · ${summary.analyzed_ads} anuncios auditados sin abrir Meta Ads Manager`}
                                </p>
                            </div>
                        </div>

                        {onOpenAllTab && (
                            <button
                                type="button"
                                onClick={onOpenAllTab}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0176D3] hover:text-[#032D60] hover:underline cursor-pointer shrink-0"
                            >
                                Ver centro ({summary.active_count}) <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {loading && topRecs.length === 0 ? (
                        <div className="px-5 py-5 flex items-center gap-2 text-xs text-slate-400">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Cruzando gasto de Meta por anuncio con leads y ventas reales del CRM…
                        </div>
                    ) : topRecs.length === 0 ? (
                        <div className="px-5 py-4 flex items-center justify-between gap-3 text-xs text-slate-600">
                            <div className="flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span>Sin fugas críticas ni alertas pendientes en el período seleccionado.</span>
                            </div>
                            {onOpenAllTab && (
                                <button
                                    type="button"
                                    onClick={onOpenAllTab}
                                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                                >
                                    Ver historial
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {topRecs.map((rec) => {
                                const cat = getCategoryMeta(rec.category);
                                return (
                                    <div
                                        key={rec.key}
                                        className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/55 transition-colors"
                                    >
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${cat.textClass}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${cat.dotClass}`} />
                                                    {cat.label}
                                                </span>
                                                <span className="text-slate-300 text-[10px]">·</span>
                                                <span className="text-[10.5px] font-medium text-slate-500">
                                                    {formatSourceLabel(rec.source)}
                                                </span>
                                                <span className="text-xs font-bold text-[#032D60] truncate max-w-[380px]">
                                                    {rec.title}
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500 tabular-nums">
                                                {rec.why_numbers.slice(0, 3).map((num) => (
                                                    <span
                                                        key={num}
                                                        className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200/70 text-slate-600 font-medium"
                                                    >
                                                        {num}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>

                                        {(() => {
                                            const creativeKind = classifyCreativeRecommendation(rec);
                                            const targetCamp = findCampaign(rec.campaign_id);
                                            if (
                                                creativeKind &&
                                                targetCamp &&
                                                effectiveCanManage &&
                                                onApplyCreativeRecommendation &&
                                                targetCamp.normalized_status !== 'completed'
                                            ) {
                                                return (
                                                    <button
                                                        type="button"
                                                        data-testid="compact-apply-rec-ai"
                                                        onClick={() => onApplyCreativeRecommendation(targetCamp, rec)}
                                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-bold cursor-pointer shrink-0 transition"
                                                    >
                                                        <Sparkles className="w-3 h-3" />
                                                        {getCreativeRecommendationActionLabel(creativeKind)}
                                                    </button>
                                                );
                                            }
                                            return rec.action_type !== 'none' ? (
                                                <button
                                                    type="button"
                                                    disabled={busyKey === rec.key}
                                                    onClick={() => handleTriggerCta(rec)}
                                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer shrink-0 transition disabled:opacity-60 ${
                                                        rec.action_type === 'pause_entity'
                                                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                                            : rec.action_type === 'scale_budget' || rec.action_type === 'launch_relay'
                                                              ? 'bg-[#032D60] hover:bg-[#022249] text-white'
                                                              : 'bg-white border border-slate-200/90 hover:border-[#0176D3] hover:bg-[#EEF5FC]/50 text-[#032D60]'
                                                    }`}
                                                >
                                                    {rec.action_label}
                                                    <ArrowUpRight className="w-3 h-3" />
                                                </button>
                                            ) : null;
                                        })()}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
                {confirmModal}
            </>
        );
    }

    // ── FULL MODE (Dedicated "Recomendaciones" Sub-Tab) ──────────────────────
    const metaNativeCount =
        typeof summary.meta_native_count === 'number'
            ? summary.meta_native_count
            : activeRecs.filter((r) => r.source === 'meta_api').length;
    const oppScore =
        typeof summary.opportunity_score === 'number' && Number.isFinite(summary.opportunity_score)
            ? summary.opportunity_score
            : null;
    const oppLift = Number(summary.potential_score_lift) || 0;

    const filterPills: Array<{ id: RecFilter; label: string; count: number }> = [
        { id: 'all', label: 'Todas', count: showDismissed ? allRecs.length : activeRecs.length },
        { id: 'meta_native', label: 'Meta oficial', count: metaNativeCount },
        { id: 'critical', label: 'Urgentes', count: summary.critical_count },
        { id: 'opportunity', label: 'Oportunidades', count: summary.opportunity_count },
        { id: 'crm_quality', label: 'Calidad CRM', count: summary.crm_quality_count },
        { id: 'warning', label: 'Fatiga / Aviso', count: summary.warning_count },
    ];

    return (
        <div className="space-y-4" data-testid="recommendations-full-view">
            {/* 0. META OFFICIAL OPPORTUNITY SCORE & CAPI STATUS BANNER */}
            {connected && (oppScore !== null || metaNativeCount > 0 || summary.meta_native_error || onOpenCapi) && (
                <div
                    data-testid="meta-opportunity-score-banner"
                    className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3"
                >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        {oppScore !== null ? (
                            <div
                                className={`w-11 h-11 rounded-xl border flex flex-col items-center justify-center shrink-0 tabular-nums ${
                                    oppScore >= 85
                                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                                        : oppScore >= 70
                                          ? 'border-[#C6DEF7] bg-[#EEF5FC] text-[#032D60]'
                                          : 'border-amber-200 bg-amber-50/70 text-amber-800'
                                }`}
                            >
                                <span className="text-[15px] font-black leading-none">{oppScore}</span>
                                <span className="text-[9px] font-semibold opacity-70">/100</span>
                            </div>
                        ) : (
                            <div className="w-10 h-10 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] text-[#0176D3] flex items-center justify-center shrink-0">
                                <Sparkles className="w-4.5 h-4.5" />
                            </div>
                        )}
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs sm:text-[13px] font-bold text-[#032D60]">
                                    {oppScore !== null
                                        ? `Puntuación de oportunidad Meta: ${oppScore}/100`
                                        : 'Recomendaciones oficiales de Meta Ads'}
                                </span>
                                {oppLift > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-[10.5px] font-semibold">
                                        +{oppLift} pts disponibles
                                    </span>
                                )}
                                {metaNativeCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-[#EEF5FC] border border-[#C6DEF7] text-[#0176D3] text-[10.5px] font-semibold">
                                        {metaNativeCount} {metaNativeCount === 1 ? 'recomendación' : 'recomendaciones'} de Meta
                                    </span>
                                )}
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                                {summary.meta_native_error
                                    ? `Meta API reportó: ${summary.meta_native_error}`
                                    : metaNativeCount > 0
                                      ? 'Sincronizado en vivo desde Meta Graph API para que revises y actúes sin salir del CRM.'
                                      : 'Consultado en vivo desde Meta Graph API (sin recomendaciones pendientes adicionales de Meta en este momento).'}
                            </p>
                        </div>
                    </div>

                    {onOpenCapi && (
                        <button
                            type="button"
                            onClick={onOpenCapi}
                            data-testid="banner-open-capi-btn"
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer shrink-0 transition border ${
                                capiEnabled
                                    ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70'
                                    : 'border-[#0176D3] bg-[#0176D3] hover:bg-[#0160AC] text-white'
                            }`}
                        >
                            <Radio className="w-3.5 h-3.5" />
                            {capiEnabled ? 'CAPI CRM: Activo' : 'Conectar CAPI para CRM'}
                        </button>
                    )}
                </div>
            )}

            {/* 1. EXECUTIVE SUMMARY STRIP — CALM ARIAS WHITE CARD */}
            <div className="rounded-2xl bg-white border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4 sm:p-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-slate-200/75">
                    <div className="lg:pr-5">
                        <div className="text-[11px] font-semibold text-slate-500">Recomendaciones activas</div>
                        <div className="flex items-baseline gap-2 mt-1">
                            <span className="text-2xl sm:text-[26px] font-black text-[#032D60] tracking-tight tabular-nums">
                                {loading ? '…' : summary.active_count}
                            </span>
                            {!loading && summary.critical_count > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200/70 text-rose-700 text-[10.5px] font-semibold">
                                    {summary.critical_count} urgente{summary.critical_count === 1 ? '' : 's'}
                                </span>
                            )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {summary.opportunity_count} oportunidad(es) · {summary.crm_quality_count} CRM
                        </div>
                    </div>

                    <div className="lg:px-5">
                        <div className="text-[11px] font-semibold text-slate-500">Fuga / ahorro detectable</div>
                        <div className="text-2xl sm:text-[26px] font-black text-rose-600 mt-1 tracking-tight tabular-nums">
                            {loading ? '…' : fmtUsd(summary.estimated_savings_usd)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            Sobrecosto por CPL caro o leads erróneos (sin duplicar)
                        </div>
                    </div>

                    <div className="lg:px-5">
                        <div className="text-[11px] font-semibold text-slate-500">Acciones 1 clic en Meta</div>
                        <div className="text-2xl sm:text-[26px] font-black text-[#0176D3] mt-1 tracking-tight tabular-nums">
                            {loading ? '…' : summary.live_actionable_count}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            Pausar / escalar +20% con verificación read-back
                        </div>
                    </div>

                    <div className="lg:pl-5 flex flex-col justify-between">
                        <div>
                            <div className="text-[11px] font-semibold text-slate-500">Cobertura auditada</div>
                            <div className="text-base sm:text-lg font-black text-[#032D60] mt-1 tabular-nums">
                                {loading
                                    ? '…'
                                    : `${summary.analyzed_campaigns} camp · ${summary.analyzed_adsets} conj · ${summary.analyzed_ads} ads`}
                            </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1">
                            <span className="text-[11px] text-slate-500 truncate">Motor Meta + CRM</span>
                            <button
                                type="button"
                                disabled={loading}
                                onClick={onRefresh}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0176D3] hover:text-[#032D60] hover:underline cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                                Re-analizar
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* 2. FILTER BAR + DISMISSED TOGGLE */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                    {filterPills.map((pill) => {
                        const active = filter === pill.id;
                        return (
                            <button
                                key={pill.id}
                                type="button"
                                onClick={() => setFilter(pill.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer border ${
                                    active
                                        ? 'bg-[#032D60] text-white border-[#032D60]'
                                        : 'bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:bg-slate-50'
                                }`}
                            >
                                {pill.label}{' '}
                                <span className={`text-[11px] ${active ? 'text-white/75' : 'text-slate-400'}`}>
                                    ({pill.count})
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center gap-2">
                    {dismissedRecs.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setShowDismissed((s) => !s)}
                            data-testid="toggle-dismissed-recs"
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                                showDismissed
                                    ? 'bg-[#032D60] text-white border-[#032D60]'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                        >
                            <EyeOff className="w-3.5 h-3.5" />
                            Descartadas ({dismissedRecs.length})
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setShowAuditLog((s) => !s)}
                        data-testid="toggle-audit-log"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                        <History className="w-3.5 h-3.5 text-slate-500" />
                        Bitácora ({auditLog.length})
                        {showAuditLog ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                </div>
            </div>

            {/* 3. RECOMMENDATIONS LIST — UNIFIED ARCHITECTURAL PANEL (ZERO AI RAINBOW BORDERS) */}
            {!connected ? (
                <div className="bg-white border border-slate-200/80 rounded-2xl px-6 py-12 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-700">
                        Conecta tu cuenta Meta Ads para activar el motor automático de recomendaciones
                    </p>
                    <button
                        type="button"
                        onClick={onOpenConnect}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold cursor-pointer"
                    >
                        Conectar Meta Ads
                    </button>
                </div>
            ) : loading && allRecs.length === 0 ? (
                <div className="bg-white border border-slate-200/80 rounded-2xl px-6 py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-[#0176D3]" />
                    Auditando campañas, conjuntos, anuncios y leads del CRM…
                </div>
            ) : filteredRecs.length === 0 ? (
                <div className="bg-white border border-slate-200/80 rounded-2xl px-6 py-10 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                    <p className="text-sm font-bold text-slate-800">
                        {activeRecs.length === 0
                            ? 'Todo limpio en este período'
                            : 'No hay recomendaciones en esta categoría'}
                    </p>
                    <p className="text-xs text-slate-500">
                        El motor evalúa CPL por anuncio, fatiga creativa, entrega en Meta, escalado seguro (+20%) y calidad de leads en el CRM.
                    </p>
                </div>
            ) : (
                <div className="bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    {filteredRecs.map((rec) => {
                        const cat = getCategoryMeta(rec.category);
                        const campStatusMeta = rec.campaign_status ? getStatusMeta(rec.campaign_status) : null;
                        const isBusy = busyKey === rec.key;
                        const isDirectAction =
                            rec.action_type === 'pause_entity' ||
                            rec.action_type === 'scale_budget' ||
                            rec.action_type === 'lower_budget' ||
                            rec.action_type === 'launch_relay' ||
                            rec.action_type === 'open_leads_uncontacted' ||
                            rec.action_type === 'open_leads_erroneous' ||
                            rec.action_type === 'configure_capi' ||
                            rec.action_type === 'apply_meta_native';
                        return (
                            <div
                                key={rec.key}
                                data-testid={`rec-card-${rec.rule_code}`}
                                className={`px-5 py-4 transition-colors ${
                                    rec.dismissed ? 'opacity-60 bg-slate-50/70' : 'hover:bg-slate-50/55'
                                }`}
                            >
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                                        {rec.entity_type !== 'account' ? (
                                            <CampaignThumbnail
                                                thumbnailUrl={rec.thumbnail_url}
                                                name={rec.entity_name}
                                                statusDotClass={campStatusMeta?.dotClass || 'bg-slate-400'}
                                                sizeClass="w-10 h-10"
                                            />
                                        ) : (
                                            <div className="w-10 h-10 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] text-[#0176D3] flex items-center justify-center shrink-0">
                                                <Users className="w-4.5 h-4.5" />
                                            </div>
                                        )}

                                        <div className="min-w-0 flex-1 space-y-1.5">
                                            {/* Quiet inline metadata row — zero noisy pill clutter */}
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                                                <span className={`inline-flex items-center gap-1.5 font-semibold ${cat.textClass}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${cat.dotClass}`} />
                                                    {cat.label}
                                                </span>
                                                <span className="text-slate-300">·</span>
                                                <span className="font-medium text-slate-500">
                                                    {formatSourceLabel(rec.source)}
                                                </span>
                                                {typeof rec.opportunity_score_lift === 'number' && rec.opportunity_score_lift > 0 && (
                                                    <>
                                                        <span className="text-slate-300">·</span>
                                                        <span className="font-semibold text-emerald-700 tabular-nums">
                                                            +{rec.opportunity_score_lift} pts
                                                        </span>
                                                    </>
                                                )}
                                                {campStatusMeta && (
                                                    <>
                                                        <span className="text-slate-300">·</span>
                                                        <span className="font-medium text-slate-500">
                                                            Campaña {campStatusMeta.label.toLowerCase()}
                                                        </span>
                                                    </>
                                                )}
                                                {rec.is_live_meta_action && (
                                                    <span className="px-2 py-0.5 rounded-md bg-[#EEF5FC] text-[#0176D3] text-[10px] font-semibold">
                                                        1 clic en Meta
                                                    </span>
                                                )}
                                                {rec.dismissed && (
                                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                                        Descartada (7d)
                                                    </span>
                                                )}
                                            </div>

                                            <div>
                                                <h4 className="text-[13.5px] font-bold text-[#032D60] leading-snug">
                                                    {rec.title}
                                                </h4>
                                                {rec.campaign_name && (
                                                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                                                        {rec.campaign_name}
                                                    </div>
                                                )}
                                                <p className="text-xs text-slate-600 mt-1 leading-relaxed max-w-3xl">
                                                    {rec.summary}
                                                </p>
                                            </div>

                                            {/* Quiet Numeric Proof Chips */}
                                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 tabular-nums">
                                                {rec.why_numbers.map((chip) => (
                                                    <span
                                                        key={chip}
                                                        className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200/75 text-[11px] font-medium text-slate-600"
                                                    >
                                                        {chip}
                                                    </span>
                                                ))}
                                                {rec.current_value_label && rec.target_value_label && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF5FC] border border-[#C6DEF7] text-[11px] font-semibold text-[#032D60]">
                                                        {rec.current_value_label}
                                                        <ArrowRight className="w-3 h-3 text-[#0176D3]" />
                                                        {rec.target_value_label}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right Action Column — Clear Primary vs Quiet Secondary Hierarchy */}
                                    <div className="flex flex-row md:flex-col items-center md:items-end justify-end gap-1.5 shrink-0">
                                        {(() => {
                                            const creativeKind = classifyCreativeRecommendation(rec);
                                            const targetCamp = findCampaign(rec.campaign_id);
                                            if (
                                                creativeKind &&
                                                targetCamp &&
                                                !rec.dismissed &&
                                                effectiveCanManage &&
                                                onApplyCreativeRecommendation &&
                                                targetCamp.normalized_status !== 'completed'
                                            ) {
                                                return (
                                                    <button
                                                        type="button"
                                                        data-testid="full-apply-rec-ai"
                                                        onClick={() => onApplyCreativeRecommendation(targetCamp, rec)}
                                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-bold cursor-pointer transition whitespace-nowrap shadow-xs"
                                                    >
                                                        <Sparkles className="w-3.5 h-3.5" />
                                                        {getCreativeRecommendationActionLabel(creativeKind)}
                                                    </button>
                                                );
                                            }
                                            return rec.action_type !== 'none' && !rec.dismissed ? (
                                                <button
                                                    type="button"
                                                    disabled={isBusy || (rec.is_live_meta_action && !effectiveCanManage)}
                                                    title={
                                                        rec.is_live_meta_action && !effectiveCanManage
                                                            ? 'Requiere rol administrador'
                                                            : rec.action_label
                                                    }
                                                    onClick={() => handleTriggerCta(rec)}
                                                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition whitespace-nowrap disabled:opacity-50 ${
                                                        rec.action_type === 'pause_entity'
                                                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                                            : rec.action_type === 'scale_budget' || rec.action_type === 'launch_relay'
                                                              ? 'bg-[#032D60] hover:bg-[#022249] text-white'
                                                              : rec.action_type === 'lower_budget'
                                                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                                                : isDirectAction
                                                                  ? 'bg-[#0176D3] hover:bg-[#0160AC] text-white'
                                                                  : 'bg-white border border-slate-200/90 hover:border-[#0176D3] hover:bg-[#EEF5FC]/50 text-[#032D60]'
                                                    }`}
                                                >
                                                    {isBusy ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : rec.action_type === 'pause_entity' ? (
                                                        <Pause className="w-3.5 h-3.5" />
                                                    ) : rec.action_type === 'scale_budget' ? (
                                                        <TrendingUp className="w-3.5 h-3.5" />
                                                    ) : rec.action_type === 'lower_budget' ? (
                                                        <TrendingDown className="w-3.5 h-3.5" />
                                                    ) : rec.action_type === 'configure_capi' ? (
                                                        <Radio className="w-3.5 h-3.5" />
                                                    ) : (
                                                        <ArrowUpRight className="w-3.5 h-3.5" />
                                                    )}
                                                    {rec.action_label}
                                                </button>
                                            ) : null;
                                        })()}

                                        <div className="flex items-center gap-2">
                                            {rec.meta_external_url && !rec.dismissed && (
                                                <a
                                                    href={rec.meta_external_url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-[#0176D3] hover:bg-slate-100/80 transition"
                                                >
                                                    Ver en Meta
                                                    <ExternalLink className="w-3 h-3" />
                                                </a>
                                            )}

                                            {effectiveCanManage && (
                                                rec.dismissed ? (
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => handleRestore(rec)}
                                                        data-testid="restore-rec-btn"
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer disabled:opacity-50"
                                                    >
                                                        <RotateCcw className="w-3 h-3" />
                                                        Restaurar
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => handleDismiss(rec)}
                                                        data-testid="dismiss-rec-btn"
                                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-400 hover:text-slate-700 hover:bg-slate-100/80 cursor-pointer disabled:opacity-50 transition"
                                                    >
                                                        <EyeOff className="w-3 h-3" />
                                                        Descartar 7d
                                                    </button>
                                                )
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* 4. AUDITABLE OPTIMIZATION LOG */}
            {showAuditLog && (
                <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden" data-testid="recommendations-audit-log">
                    <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
                        <div>
                            <h4 className="text-xs font-extrabold text-slate-900">
                                Bitácora auditable de optimizaciones aplicadas
                            </h4>
                            <p className="text-[11px] text-slate-500">
                                Cada pausa, escalado de presupuesto o descarte queda registrado con verificación read-back en Meta API
                            </p>
                        </div>
                        <span className="text-[11px] font-bold text-slate-500">{auditLog.length} registro(s)</span>
                    </div>

                    {auditLog.length === 0 ? (
                        <div className="px-5 py-6 text-center text-xs text-slate-400">
                            Aún no se han aplicado optimizaciones automáticas en esta cuenta publicitaria.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                                        <th className="py-2.5 px-4">Fecha</th>
                                        <th className="py-2.5 px-3">Elemento</th>
                                        <th className="py-2.5 px-3">Acción</th>
                                        <th className="py-2.5 px-3">Cambio (Antes → Después)</th>
                                        <th className="py-2.5 px-3">Verificación Meta</th>
                                        <th className="py-2.5 px-4 text-right">Ejecutado por</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {auditLog.map((row: MetaRecommendationAuditEntry) => (
                                        <tr key={row.id} className="hover:bg-slate-50/60">
                                            <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                                {formatAuditTimeEs(row.created_at)}
                                            </td>
                                            <td className="py-2.5 px-3">
                                                <div className="font-semibold text-slate-900 max-w-[220px] truncate" title={row.entity_name}>
                                                    {row.entity_name}
                                                </div>
                                                <div className="text-[10px] text-slate-400 uppercase">{row.entity_type}</div>
                                            </td>
                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                        row.status === 'applied'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : row.status === 'failed'
                                                              ? 'bg-rose-100 text-rose-800'
                                                              : 'bg-slate-100 text-slate-600'
                                                    }`}
                                                >
                                                    {row.action_type === 'pause_entity'
                                                        ? 'Pausado'
                                                        : row.action_type === 'scale_budget'
                                                          ? 'Escalado'
                                                          : row.action_type === 'lower_budget'
                                                            ? 'Reducido'
                                                            : row.action_type === 'apply_meta_native'
                                                              ? 'Meta oficial'
                                                              : row.action_type === 'dismiss'
                                                                ? 'Descartada 7d'
                                                                : row.action_type}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-3 text-[11px] text-slate-700 whitespace-nowrap tabular-nums">
                                                {row.action_type === 'dismiss'
                                                    ? 'Oculta 7 días'
                                                    : `${formatAuditValue(row.previous_value)} → ${formatAuditValue(row.new_value)}`}
                                            </td>
                                            <td className="py-2.5 px-3 text-[11px] whitespace-nowrap">
                                                {row.status === 'failed' ? (
                                                    <span className="text-rose-700 font-semibold" title={row.error_message || ''}>
                                                        Error Meta
                                                    </span>
                                                ) : row.verified_meta_value ? (
                                                    <span className="text-emerald-700 font-semibold">
                                                        OK · {formatAuditValue(row.verified_meta_value)}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-400">—</span>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-4 text-right text-[11px] text-slate-600 whitespace-nowrap">
                                                {row.actor_name || 'Admin'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {confirmModal}
        </div>
    );
}
