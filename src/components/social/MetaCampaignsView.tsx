import { useMemo, useState } from 'react';
import {
    AlertTriangle,
    ArrowDownUp,
    ArrowUpRight,
    ChevronRight,
    Clock,
    Loader2,
    Pause,
    Play,
    Plus,
    Radio,
    RefreshCw,
    Search,
    ShieldCheck,
    Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
    metaAdsService,
    type CampaignWinnerSummary,
    type LeadQualityBreakdown,
    type MetaAdsCampaignPoint,
    type MetaAdsComparisonSummary,
    type MetaAdsGuardrailRule,
    type MetaAdsInsightsResponse,
    type MetaAdsWonDealItem,
    type MetaCapiStatusSummary,
    type MetaRecommendationItem,
} from '../../services/social/metaAdsService';
import { InfoHint } from '../InfoHint';
import { ModernSelect } from '../ui/ModernSelect';
import { CampaignDetailSheet, CampaignThumbnail } from './CampaignDetailSheet';
import { MetaCampaignLauncherModal, type MetaLauncherInitialTarget } from './MetaCampaignLauncherModal';
import { classifyCreativeRecommendation } from './metaCreativeBridge';
import {
    buildToggleResultMessage,
    computeCampaignHealthAlerts,
    fmtCompactMetric,
    fmtUsd,
    formatCampaignBudgetSummary,
    formatDeltaPill,
    getStatusMeta,
    resolveCampaignsWithFallback,
} from './campaignDisplayUtils';

type StatusFilter = 'all' | 'active' | 'paused' | 'completed';
type SortMode = 'spend' | 'cost' | 'results' | 'sales';

interface MetaCampaignsViewProps {
    companyId: string;
    campaigns: MetaAdsCampaignPoint[];
    summary: MetaAdsInsightsResponse['summary'];
    winner?: CampaignWinnerSummary | null;
    unattributedCrm?: { leads: number; won_deals: number; won_amount: number };
    crmDirectCampaigns?: MetaAdsInsightsResponse['crm_direct_campaigns'];
    wonItems: MetaAdsWonDealItem[];
    metaQuality?: LeadQualityBreakdown;
    comparison?: MetaAdsComparisonSummary;
    connected: boolean;
    loading: boolean;
    since: string;
    until: string;
    accountName?: string | null;
    selectedAdAccountId?: string;
    preferredPageId?: string;
    onOpenConnect: () => void;
    onOpenLead?: (leadId: string) => void;
    onRefresh?: () => void;
    guardrailRule?: MetaAdsGuardrailRule | null;
    onOpenGuardrails?: () => void;
    capiStatus?: MetaCapiStatusSummary | null;
    onOpenCapi?: () => void;
    onOpenRecommendations?: () => void;
    canManageMetaAds?: boolean;
    agencyScoped?: boolean;
    maxDailyBudgetUsd?: number | null;
    recommendations?: MetaRecommendationItem[];
}

export function MetaCampaignsView({
    companyId,
    campaigns: rawCampaigns,
    summary,
    winner: backendWinner,
    unattributedCrm,
    crmDirectCampaigns,
    wonItems,
    metaQuality,
    comparison,
    connected,
    loading,
    since,
    until,
    accountName,
    selectedAdAccountId,
    preferredPageId,
    onOpenConnect,
    onOpenLead,
    onRefresh,
    guardrailRule,
    onOpenGuardrails,
    capiStatus,
    onOpenCapi,
    onOpenRecommendations,
    canManageMetaAds = true,
    agencyScoped = false,
    maxDailyBudgetUsd = null,
    recommendations = [],
}: MetaCampaignsViewProps) {
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [sortMode, setSortMode] = useState<SortMode>('spend');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCampaign, setSelectedCampaign] = useState<MetaAdsCampaignPoint | null>(null);
    const [launcherOpen, setLauncherOpen] = useState(false);
    const [launcherTarget, setLauncherTarget] = useState<MetaLauncherInitialTarget | null>(null);
    const [relaySource, setRelaySource] = useState<MetaAdsCampaignPoint | null>(null);
    const [togglingId, setTogglingId] = useState<string | null>(null);
    const [syncingDirect, setSyncingDirect] = useState(false);

    const crmDirectIds = useMemo(
        () => new Set((crmDirectCampaigns || []).map((r) => String(r.campaign_id))),
        [crmDirectCampaigns],
    );

    const handleSyncDirectLeads = async () => {
        if (!companyId || syncingDirect) return;
        setSyncingDirect(true);
        try {
            const res = await metaAdsService.syncCrmCampaignLeads(companyId, selectedAdAccountId);
            if (res.needs_leads_permission && res.created === 0) {
                toast.error(res.error_hint || 'Agrega leads_retrieval al Token de Meta Ads para sincronizar leads.');
            } else if (res.campaigns_checked === 0) {
                toast('Aún no tienes campañas creadas desde el CRM para sincronizar.');
            } else if (res.created > 0) {
                toast.success(`${res.created} lead(s) nuevos sincronizados directo a /leads`);
                onRefresh?.();
            } else {
                toast.success('Campañas directas del CRM al día (sin leads pendientes)');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error sincronizando leads directos del CRM');
        } finally {
            setSyncingDirect(false);
        }
    };

    const { campaigns } = useMemo(
        () => resolveCampaignsWithFallback(rawCampaigns, wonItems, backendWinner),
        [rawCampaigns, wonItems, backendWinner],
    );

    const healthAlerts = useMemo(
        () =>
            connected
                ? computeCampaignHealthAlerts(campaigns, {
                      maxCplUsd: guardrailRule?.max_cpl_usd ?? 18,
                      minSpendForCplUsd: guardrailRule?.min_spend_for_cpl_usd ?? 20,
                      dailyTolerancePct: guardrailRule?.daily_budget_tolerance_pct ?? 120,
                  })
                : [],
        [campaigns, connected, guardrailRule],
    );

    const handleToggleCampaignStatus = async (c: MetaAdsCampaignPoint, forceStatus?: 'ACTIVE' | 'PAUSED') => {
        if (!companyId || !/^\d+$/.test(c.campaign_id)) return;
        if (!canManageMetaAds) {
            toast.error('Solo un administrador puede pausar o activar campañas en Meta.');
            return;
        }
        const nextStatus = forceStatus || (c.normalized_status === 'active' ? 'PAUSED' : 'ACTIVE');
        setTogglingId(c.campaign_id);
        try {
            const res = await metaAdsService.toggleCampaignStatus(companyId, {
                campaign_id: c.campaign_id,
                status: nextStatus,
                ad_account_id: selectedAdAccountId,
            });
            const msg = buildToggleResultMessage(c.campaign_name, nextStatus, res);
            if (msg.warn) toast(msg.text, { icon: '⚠️', duration: 8000 });
            else toast.success(msg.text);
            onRefresh?.();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo cambiar el estado en Meta');
            if (err?.needs_write_permission) onOpenConnect();
        } finally {
            setTogglingId(null);
        }
    };

    const statusCounts = useMemo(() => {
        let active = 0;
        let paused = 0;
        let completed = 0;
        for (const c of campaigns) {
            if (c.normalized_status === 'active') active++;
            else if (c.normalized_status === 'paused') paused++;
            else if (c.normalized_status === 'completed') completed++;
        }
        return { all: campaigns.length, active, paused, completed };
    }, [campaigns]);

    const totalWonAttributed = useMemo(
        () => campaigns.reduce((acc, c) => acc + (Number(c.crm_won_amount) || 0), 0),
        [campaigns],
    );
    const totalCrmLeadsAttributed = useMemo(
        () => campaigns.reduce((acc, c) => acc + (Number(c.crm_leads) || 0), 0),
        [campaigns],
    );
    const totalCrmWonDealsAttributed = useMemo(
        () => campaigns.reduce((acc, c) => acc + (Number(c.crm_won_deals) || 0), 0),
        [campaigns],
    );
    const totalCrmErroneousAttributed = useMemo(
        () => campaigns.reduce((acc, c) => acc + (Number(c.crm_erroneous_leads) || 0), 0),
        [campaigns],
    );
    const overallRoas =
        summary.spend > 0 && totalWonAttributed > 0
            ? Number((totalWonAttributed / summary.spend).toFixed(2))
            : null;
    const leadCpl = summary.lead_campaigns_cpl || summary.cpl;
    const otherSpend = summary.other_campaigns_spend || 0;
    const hasBlendedDiff = otherSpend > 0 && summary.meta_leads > 0 && Math.abs(leadCpl - summary.cpl) >= 0.05;
    const cplDeltaPill = formatDeltaPill(comparison?.deltas?.lead_cpl_pct, { invertColor: true });

    const filteredCampaigns = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const list = campaigns.filter((c) => {
            if (statusFilter !== 'all' && c.normalized_status !== statusFilter) return false;
            if (q && !c.campaign_name.toLowerCase().includes(q)) return false;
            return true;
        });

        return [...list].sort((a, b) => {
            if (sortMode === 'cost') {
                const aCost = (a.results || 0) > 0 ? a.cost_per_result ?? Infinity : Infinity;
                const bCost = (b.results || 0) > 0 ? b.cost_per_result ?? Infinity : Infinity;
                return aCost - bCost || b.spend - a.spend;
            }
            if (sortMode === 'results') {
                return (b.results || 0) - (a.results || 0) || b.spend - a.spend;
            }
            if (sortMode === 'sales') {
                return (b.crm_won_amount || 0) - (a.crm_won_amount || 0) || (b.crm_leads || 0) - (a.crm_leads || 0);
            }
            return b.spend - a.spend;
        });
    }, [campaigns, statusFilter, searchQuery, sortMode]);

    const statusPills: Array<{ id: StatusFilter; label: string; count: number }> = [
        { id: 'all', label: 'Todas', count: statusCounts.all },
        { id: 'active', label: 'Activas', count: statusCounts.active },
        { id: 'paused', label: 'Pausadas', count: statusCounts.paused },
        { id: 'completed', label: 'Completadas', count: statusCounts.completed },
    ];

    return (
        <div className="space-y-4">
            {/* 1. FRANJA DE RESUMEN LIMPIA — ARIAS CRM BRAND MINIMALIST */}
            <div className="rounded-2xl bg-white border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4 sm:p-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-slate-200/75">
                    <div className="lg:pr-5">
                        <div className="text-[11px] font-semibold text-slate-500">Inversión Meta Ads</div>
                        <div className="text-2xl sm:text-[26px] font-black text-[#032D60] mt-1 tracking-tight tabular-nums">
                            {loading ? '…' : fmtUsd(summary.spend)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {campaigns.length} campaña(s) · {accountName || 'Arias Group'}
                        </div>
                    </div>

                    <div className="lg:px-5">
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                            <span>Campañas activas</span>
                            <InfoHint
                                align="left"
                                text="Cuántas campañas están gastando y mostrando anuncios hoy en Meta. Si llega a 0, el CRM te avisa arriba para crear o activar un relevo."
                            />
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                            <span
                                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                    statusCounts.active > 0 ? 'bg-emerald-500' : 'bg-amber-500'
                                }`}
                            />
                            <span className="text-2xl sm:text-[26px] font-black text-[#032D60] tracking-tight tabular-nums">
                                {loading ? '…' : statusCounts.active}
                            </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {statusCounts.paused} pausada(s) · {statusCounts.completed} completada(s)
                        </div>
                    </div>

                    <div className="lg:px-5">
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                            <span>Formularios Meta</span>
                            <InfoHint
                                align="center"
                                text="Cantidad total de formularios llenados en tus anuncios. Abajo ves los clics recibidos y el CTR (% que hizo clic tras ver el anuncio)."
                            />
                        </div>
                        <div className="text-2xl sm:text-[26px] font-black text-[#032D60] mt-1 tracking-tight tabular-nums">
                            {loading ? '…' : summary.meta_leads.toLocaleString('en-US')}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {summary.clicks.toLocaleString('en-US')} clics · CTR {summary.ctr}%
                        </div>
                    </div>

                    <div className="lg:pl-5">
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                            <span>{hasBlendedDiff ? 'Costo / lead (Leads)' : 'Costo promedio / lead'}</span>
                            <InfoHint
                                align="right"
                                text="Cuánto pagaste en Meta por cada formulario recibido. ROAS CRM = cuántas veces regresó en ventas lo invertido. CPL válido = costo real tras descontar números erróneos."
                            />
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2 mt-1">
                            <span className="text-2xl sm:text-[26px] font-black text-[#0176D3] tracking-tight tabular-nums">
                                {loading ? '…' : summary.meta_leads > 0 ? fmtUsd(leadCpl) : '—'}
                            </span>
                            {!loading && cplDeltaPill && (
                                <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${cplDeltaPill.className}`}>
                                    {cplDeltaPill.text}
                                </span>
                            )}
                            {overallRoas !== null && (
                                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800">
                                    {overallRoas}x ROAS CRM
                                </span>
                            )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 space-y-0.5">
                            <div>
                                {hasBlendedDiff ? `Global c/Crecimiento: ${fmtUsd(summary.cpl)}` : ''}
                                {hasBlendedDiff && totalWonAttributed > 0 ? ' · ' : ''}
                                {totalWonAttributed > 0
                                    ? `${fmtUsd(totalWonAttributed)} atribuidos en CRM`
                                    : !hasBlendedDiff
                                      ? `CPC prom. ${fmtUsd(summary.cpc)}`
                                      : ''}
                            </div>
                            {metaQuality && metaQuality.erroneous_leads > 0 && metaQuality.effective_valid_cpl && (
                                <div className="text-rose-700 font-medium">
                                    CPL válido: {fmtUsd(metaQuality.effective_valid_cpl)} ({metaQuality.erroneous_leads} erróneos)
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* 1B. SMART HEALTH & RELAY ALERTS ("La pantalla te habla") */}
            {!loading && healthAlerts.length > 0 && (
                <div className="space-y-2">
                    {healthAlerts.slice(0, 3).map((al) => {
                        const matchedCamp = campaigns.find((c) => c.campaign_id === al.campaign_id) || null;
                        const isCrit = al.severity === 'critical';
                        const isPauseAction =
                            (al.type === 'lifetime_end_rush' || al.type === 'daily_overspend' || al.type === 'high_cpl_spike') &&
                            matchedCamp?.normalized_status === 'active' &&
                            canManageMetaAds;
                        const isDetailAction =
                            (al.type === 'delivery_issue' || al.type === 'active_no_delivery') && Boolean(matchedCamp);
                        const isSpendAlertReadOnly =
                            (al.type === 'lifetime_end_rush' || al.type === 'daily_overspend' || al.type === 'high_cpl_spike') &&
                            !isPauseAction;
                        return (
                            <div
                                key={al.id}
                                className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                                    isCrit
                                        ? 'bg-rose-50/70 border-rose-200/90 text-rose-950'
                                        : 'bg-amber-50/75 border-amber-200/90 text-amber-950'
                                }`}
                            >
                                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                    <AlertTriangle
                                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                                            isCrit ? 'text-rose-600' : 'text-amber-600'
                                        }`}
                                    />
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold">{al.title}</p>
                                        <p className="text-[11px] opacity-85 mt-0.5">{al.description}</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={isPauseAction && togglingId === matchedCamp?.campaign_id}
                                    onClick={() => {
                                        if (isPauseAction && matchedCamp) {
                                            handleToggleCampaignStatus(matchedCamp, 'PAUSED');
                                        } else if (isDetailAction && matchedCamp) {
                                            setSelectedCampaign(matchedCamp);
                                        } else if (isSpendAlertReadOnly) {
                                            onOpenGuardrails?.();
                                        } else {
                                            setRelaySource(al.type === 'no_active_campaigns' ? null : matchedCamp);
                                            setLauncherOpen(true);
                                        }
                                    }}
                                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition disabled:opacity-60 ${
                                        isPauseAction
                                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                            : isCrit
                                              ? 'bg-[#0176D3] hover:bg-[#0160AC] text-white'
                                              : 'bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-950'
                                    }`}
                                >
                                    {isPauseAction ? (
                                        togglingId === matchedCamp?.campaign_id ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                            <Pause className="w-3.5 h-3.5" />
                                        )
                                    ) : isDetailAction ? (
                                        <ArrowUpRight className="w-3.5 h-3.5" />
                                    ) : (
                                        <Plus className="w-3.5 h-3.5" />
                                    )}
                                    {isSpendAlertReadOnly ? 'Ver reglas' : al.cta_label}
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* 2. CONTROLES: ESTADO + BÚSQUEDA + ORDEN + NUEVA CAMPAÑA */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/70 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-w-full">
                    {statusPills.map((pill) => {
                        const active = statusFilter === pill.id;
                        return (
                            <button
                                key={pill.id}
                                type="button"
                                onClick={() => setStatusFilter(pill.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition cursor-pointer ${
                                    active
                                        ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200/80'
                                        : 'text-slate-500 hover:text-slate-800'
                                }`}
                            >
                                {pill.label}{' '}
                                <span className={`text-[10.5px] ${active ? 'text-[#0176D3] font-bold' : 'text-slate-400'}`}>
                                    {pill.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-44 sm:w-48">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar campaña…"
                            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200/90 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#0176D3] focus:ring-2 focus:ring-[#0176D3]/15 transition"
                        />
                    </div>

                    <ModernSelect
                        value={sortMode}
                        onChange={(v) => setSortMode(v as SortMode)}
                        size="sm"
                        align="right"
                        ariaLabel="Ordenar campañas"
                        leadingIcon={<ArrowDownUp className="w-3.5 h-3.5" />}
                        className="w-[148px] shrink-0"
                        options={[
                            { value: 'spend', label: 'Mayor gasto' },
                            { value: 'cost', label: 'Mejor costo' },
                            { value: 'results', label: 'Más resultados' },
                            ...(!agencyScoped ? [{ value: 'sales', label: 'Más ventas CRM' }] : []),
                        ]}
                    />

                    {connected && (
                        <>
                            {!agencyScoped && onOpenGuardrails && (
                                <button
                                    type="button"
                                    onClick={onOpenGuardrails}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer shrink-0 transition ${
                                        guardrailRule?.enabled !== false
                                            ? 'border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-800'
                                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
                                    }`}
                                >
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    Protección
                                </button>
                            )}
                            {!agencyScoped && onOpenCapi && (
                                <button
                                    type="button"
                                    onClick={onOpenCapi}
                                    data-testid="campaigns-capi-btn"
                                    title="Configurar Meta Conversions API (CAPI) para enviar leads calificados y cierres del CRM a Meta"
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer shrink-0 transition ${
                                        capiStatus?.enabled
                                            ? 'border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-800'
                                            : 'border-[#C6DEF7] bg-[#EEF5FC]/80 hover:bg-[#D8EAFA] text-[#032D60]'
                                    }`}
                                >
                                    <Radio className="w-3.5 h-3.5" />
                                    {capiStatus?.enabled ? 'CAPI Activo' : 'CAPI CRM'}
                                </button>
                            )}
                            {!agencyScoped && crmDirectIds.size > 0 && (
                                <button
                                    type="button"
                                    onClick={handleSyncDirectLeads}
                                    disabled={syncingDirect}
                                    title="Sincronizar leads directos de campañas creadas en el CRM hacia /leads"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-800 text-xs font-semibold cursor-pointer shrink-0 transition disabled:opacity-60"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${syncingDirect ? 'animate-spin' : ''}`} />
                                    Sincronizar leads
                                    <InfoHint
                                        align="right"
                                        text="Trae de inmediato hacia /leads los formularios de campañas creadas en el CRM (sin pasar por Google Sheet). También corre en automático cada 5 min y por webhook en vivo."
                                    />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    setRelaySource(null);
                                    setLauncherTarget(null);
                                    setLauncherOpen(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold cursor-pointer shrink-0 transition shadow-2xs"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                Nueva campaña
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* EMPTY / UNCONNECTED STATE */}
            {!loading && filteredCampaigns.length === 0 ? (
                <div className="bg-white border border-slate-200/80 rounded-2xl px-6 py-12 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-700">
                        {!connected
                            ? agencyScoped
                                ? 'El administrador aún no ha conectado la cuenta publicitaria de Meta Ads'
                                : 'Conecta tu cuenta Meta Ads para consultar tus campañas'
                            : campaigns.length === 0
                              ? agencyScoped
                                  ? 'No tienes campañas asignadas o creadas en este rango de fechas'
                                  : 'No hubo campañas con gasto en este rango de fechas'
                              : 'Ninguna campaña coincide con el filtro actual'}
                    </p>
                    {!connected && !agencyScoped && (
                        <button
                            type="button"
                            onClick={onOpenConnect}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0081FB] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" />
                            Conectar Meta Ads
                        </button>
                    )}
                </div>
            ) : (
                <>
                    {/* 4A. VISTA MÓVIL (< md): TARJETAS ESTILO APP DE META ADS */}
                    <div className="md:hidden space-y-3">
                        {filteredCampaigns.map((c) => {
                            const statusMeta = getStatusMeta(c.normalized_status);
                            const resultsCount = c.results ?? c.meta_leads;
                            const resultLabel = c.result_label || 'Leads (Form)';
                            const costVal = c.cost_per_result ?? c.cpl;
                            const costLabel = c.cost_per_result_label || 'Costo / res.';
                            const budgetSummary = formatCampaignBudgetSummary(c);
                            const isLeadCamp = /LEAD/i.test(String(c.objective || '')) || c.result_type === 'leads';
                            const campNativeRecs = recommendations.filter(
                                (r) =>
                                    !r.dismissed &&
                                    r.source === 'meta_api' &&
                                    (String(r.campaign_id || '') === String(c.campaign_id) ||
                                        (!r.campaign_id &&
                                            r.action_type === 'configure_capi' &&
                                            !capiStatus?.enabled &&
                                            c.normalized_status === 'active' &&
                                            isLeadCamp)),
                            );
                            const campNativeLift = campNativeRecs.reduce(
                                (acc, r) => acc + (Number(r.opportunity_score_lift) > 0 ? Number(r.opportunity_score_lift) : 0),
                                0,
                            );

                            return (
                                <button
                                    key={c.campaign_id}
                                    type="button"
                                    onClick={() => setSelectedCampaign(c)}
                                    className="w-full text-left bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-2xs active:bg-slate-50 transition cursor-pointer"
                                >
                                    {/* Top status pills row (matching Fotos 1 & 3) */}
                                    {(c.days_left || c.meta_leads > 0 || budgetSummary.primary !== '—') && (
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {budgetSummary.primary !== '—' && (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#EEF5FC] text-[#0176D3]">
                                                        {budgetSummary.primary}
                                                    </span>
                                                )}
                                                {c.normalized_status === 'active' && typeof c.days_left === 'number' && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800">
                                                        <Clock className="w-3 h-3" />
                                                        {c.days_left}d restantes
                                                    </span>
                                                )}
                                                {c.meta_leads > 0 && (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                                                        Nuevos leads
                                                    </span>
                                                )}
                                                {campNativeRecs.length > 0 && (
                                                    <span
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (
                                                                campNativeRecs.every((r) => r.action_type === 'configure_capi') &&
                                                                onOpenCapi
                                                            ) {
                                                                onOpenCapi();
                                                            } else if (onOpenRecommendations) {
                                                                onOpenRecommendations();
                                                            }
                                                        }}
                                                        data-testid="campaign-meta-native-rec-badge-mobile"
                                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#EEF5FC] border border-[#C6DEF7] text-[#0176D3]"
                                                    >
                                                        <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                                        {campNativeRecs.length} rec. Meta
                                                        {campNativeLift > 0 ? ` (+${Math.round(campNativeLift)})` : ''}
                                                    </span>
                                                )}
                                            </div>
                                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                        </div>
                                    )}

                                    {/* Identity Row */}
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <CampaignThumbnail
                                                thumbnailUrl={c.thumbnail_url}
                                                name={c.campaign_name}
                                                statusDotClass={statusMeta.dotClass}
                                            />
                                            <div className="min-w-0">
                                                <div className="text-[13.5px] font-bold text-slate-900 leading-snug line-clamp-2">
                                                    {c.campaign_name}
                                                </div>
                                                <div className="text-[11.5px] mt-0.5 flex items-center gap-1 text-slate-500">
                                                    <span
                                                        className={`font-semibold ${
                                                            c.normalized_status === 'active'
                                                                ? 'text-emerald-700'
                                                                : 'text-slate-500'
                                                        }`}
                                                    >
                                                        {statusMeta.label}
                                                    </span>
                                                    <span>·</span>
                                                    <span className="truncate">{c.objective_label || 'Campaña Meta'}</span>
                                                    {crmDirectIds.has(String(c.campaign_id)) && (
                                                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9.5px] font-bold shrink-0">
                                                            Directo CRM
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        {!(c.days_left || c.meta_leads > 0) && (
                                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                        )}
                                    </div>

                                    {/* 3-Column Metrics Grid matching Meta Ads Mobile */}
                                    <div className="grid grid-cols-3 divide-x divide-slate-100 pt-1">
                                        <div className="pr-2">
                                            <div className="text-[15px] font-black text-slate-900 tabular-nums">
                                                {fmtCompactMetric(resultsCount)}
                                            </div>
                                            <div className="text-[10.5px] text-slate-500 leading-tight mt-0.5">
                                                {resultLabel}
                                            </div>
                                        </div>
                                        <div className="px-2.5">
                                            <div className="text-[15px] font-black text-slate-900 tabular-nums">
                                                {resultsCount > 0 ? fmtUsd(costVal) : '—'}
                                            </div>
                                            <div className="text-[10.5px] text-slate-500 leading-tight mt-0.5">
                                                {costLabel}
                                            </div>
                                        </div>
                                        <div className="pl-2.5">
                                            <div className="text-[15px] font-black text-slate-900 tabular-nums">
                                                {fmtUsd(c.spend)}
                                            </div>
                                            <div className="text-[10.5px] text-slate-500 leading-tight mt-0.5">
                                                Gastado
                                            </div>
                                        </div>
                                    </div>

                                    {/* CRM Attribution Strip */}
                                    {!agencyScoped && (c.crm_won_deals || 0) > 0 ? (
                                        <div className="rounded-xl bg-emerald-50/80 px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800">
                                            <span>
                                                {c.crm_leads || 0} CRM
                                                {(c.crm_erroneous_leads || 0) > 0 ? ` (${c.crm_erroneous_leads} erróneos)` : ''}
                                                {(c.crm_open_leads || 0) > 0 ? ` · ${c.crm_open_leads} abiertos` : ''}
                                                {' · '}
                                                {c.crm_won_deals} cierre(s) ({fmtUsd(c.crm_won_amount)})
                                            </span>
                                            {c.roas !== null && c.roas !== undefined && (
                                                <span className="font-extrabold shrink-0">ROAS {c.roas}x</span>
                                            )}
                                        </div>
                                    ) : (c.crm_leads || 0) > 0 ? (
                                        <div className="rounded-xl bg-[#EEF5FC] px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#032D60]">
                                            <span>
                                                {c.crm_leads} lead(s) CRM
                                                {(c.crm_erroneous_leads || 0) > 0 ? ` · ${c.crm_erroneous_leads} erróneos` : ''}
                                                {!agencyScoped ? ' · 0 cierres' : ''}
                                            </span>
                                            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                        </div>
                                    ) : c.insight_note ? (
                                        <div
                                            className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold ${
                                                c.performance_badge === 'attention'
                                                    ? 'bg-amber-50 text-amber-800'
                                                    : 'bg-[#EEF5FC] text-[#0176D3]'
                                            }`}
                                        >
                                            <span className="truncate">{c.insight_note}</span>
                                            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                        </div>
                                    ) : null}
                                </button>
                            );
                        })}
                    </div>

                    {/* 4B. VISTA DESKTOP / LAPTOP (>= md): TABLA LIMPIA ORDENABLE SIN SCROLL HORIZONTAL EN 1440px */}
                    <div className="hidden md:block bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Comparativa de Campañas (Meta Ads → CRM)
                                </h3>
                                <p className="text-[11.5px] text-slate-500 mt-0.5">
                                    Período {since} al {until} · Clic en cualquier campaña para abrir conjuntos, anuncios y embudo
                                </p>
                            </div>
                            <span className="text-xs font-semibold text-slate-500 tabular-nums">
                                {filteredCampaigns.length} campaña(s) · Total {fmtUsd(summary.spend)}
                            </span>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                                        <th className="py-2.5 pl-4 pr-2">Campaña</th>
                                        <th className="py-2.5 px-2">Estado</th>
                                        <th className="py-2.5 px-2 text-right">Presup.</th>
                                        <th className="py-2.5 px-2 text-right">Result.</th>
                                        <th className="py-2.5 px-2 text-right">
                                            <span className="inline-flex items-center justify-end gap-1">
                                                Costo
                                                <InfoHint
                                                    align="center"
                                                    text="Costo unitario por cada resultado principal (ej. costo por lead en Clientes Potenciales o por interacción en Crecimiento)."
                                                />
                                            </span>
                                        </th>
                                        <th className="py-2.5 px-2 text-right">Gastado</th>
                                        <th className="py-2.5 px-2 text-right">
                                            <span className="inline-flex items-center justify-end gap-1">
                                                Alcance · CTR
                                                <InfoHint
                                                    align="right"
                                                    text="Alcance = personas alcanzadas. CTR = % de clics sobre vistas. Frecuencia (ej. 2.55x) = cuántas veces vio el anuncio cada persona; arriba de 2.5x conviene rotar el anuncio."
                                                />
                                            </span>
                                        </th>
                                        <th className="py-2.5 px-2 text-right">
                                            <span className="inline-flex items-center justify-end gap-1">
                                                {agencyScoped ? 'Leads CRM' : 'CRM'}
                                                <InfoHint
                                                    align="right"
                                                    text={
                                                        agencyScoped
                                                            ? 'Conteo agregado de leads que entraron al CRM desde esta campaña y cuántos llegaron con datos erróneos (sin exponer datos personales ni montos de venta).'
                                                            : 'Cuántos leads reales entraron a tu CRM desde esa campaña, cuántos llegaron con número erróneo y cuántas ventas ($ USD) se cerraron.'
                                                    }
                                                />
                                            </span>
                                        </th>
                                        <th className="py-2.5 pl-2 pr-4 text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {filteredCampaigns.map((c) => {
                                        const statusMeta = getStatusMeta(c.normalized_status);
                                        const resultsCount = c.results ?? c.meta_leads;
                                        const resultLabel = c.result_label || 'Leads (Form)';
                                        const costVal = c.cost_per_result ?? c.cpl;
                                        const costLabel = c.cost_per_result_label || 'Costo / res.';
                                        const budgetSummary = formatCampaignBudgetSummary(c);
                                        const isLeadCamp = /LEAD/i.test(String(c.objective || '')) || c.result_type === 'leads';
                                        const campNativeRecs = recommendations.filter(
                                            (r) =>
                                                !r.dismissed &&
                                                r.source === 'meta_api' &&
                                                (String(r.campaign_id || '') === String(c.campaign_id) ||
                                                    (!r.campaign_id &&
                                                        r.action_type === 'configure_capi' &&
                                                        !capiStatus?.enabled &&
                                                        c.normalized_status === 'active' &&
                                                        isLeadCamp)),
                                        );
                                        const campNativeLift = campNativeRecs.reduce(
                                            (acc, r) => acc + (Number(r.opportunity_score_lift) > 0 ? Number(r.opportunity_score_lift) : 0),
                                            0,
                                        );

                                        return (
                                            <tr
                                                key={c.campaign_id}
                                                onClick={() => setSelectedCampaign(c)}
                                                className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                                            >
                                                <td className="py-3 pl-4 pr-2">
                                                    <div className="flex items-center gap-2.5 min-w-[205px] max-w-[260px]">
                                                        <CampaignThumbnail
                                                            thumbnailUrl={c.thumbnail_url}
                                                            name={c.campaign_name}
                                                            statusDotClass={statusMeta.dotClass}
                                                            sizeClass="w-9 h-9"
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="font-bold text-slate-900 truncate">
                                                                    {c.campaign_name}
                                                                </span>
                                                                {crmDirectIds.has(String(c.campaign_id)) && (
                                                                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9.5px] font-bold shrink-0">
                                                                        Directo CRM
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                                                {c.objective_label || 'Campaña Meta'}
                                                                {c.normalized_status === 'active' && typeof c.days_left === 'number'
                                                                    ? ` · ${c.days_left}d restantes`
                                                                    : ''}
                                                            </div>
                                                            {(c.delivery_issues?.length || 0) > 0 && (
                                                                <div
                                                                    className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                                                        c.delivery_issues!.some((i) => i.severity === 'critical')
                                                                            ? 'bg-rose-50 text-rose-700'
                                                                            : 'bg-amber-50 text-amber-800'
                                                                    }`}
                                                                    title={c.delivery_issues!.map((i) => `${i.name}: ${i.message}`).join('\n')}
                                                                >
                                                                    <AlertTriangle className="w-3 h-3" />
                                                                    {c.delivery_issues![0].message.split(' · ')[0]}
                                                                    {c.delivery_issues!.length > 1 ? ` (+${c.delivery_issues!.length - 1})` : ''}
                                                                </div>
                                                            )}
                                                            {(c.delivery_issues?.length || 0) === 0 &&
                                                                c.normalized_status === 'active' &&
                                                                c.spend === 0 && (
                                                                    <div className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800">
                                                                        Activa · $0 en el período
                                                                    </div>
                                                                )}
                                                            {campNativeRecs.length > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        if (
                                                                            campNativeRecs.every((r) => r.action_type === 'configure_capi') &&
                                                                            onOpenCapi
                                                                        ) {
                                                                            onOpenCapi();
                                                                        } else if (onOpenRecommendations) {
                                                                            onOpenRecommendations();
                                                                        }
                                                                    }}
                                                                    title={campNativeRecs.map((r) => r.title).join(' · ')}
                                                                    data-testid="campaign-meta-native-rec-badge"
                                                                    className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF5FC] hover:bg-[#E1EFFB] border border-[#C6DEF7] text-[#0176D3] text-[10px] font-semibold whitespace-nowrap cursor-pointer transition"
                                                                >
                                                                    <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                                                    <span>
                                                                        {campNativeRecs.length}{' '}
                                                                        {campNativeRecs.length === 1 ? 'mejora' : 'mejoras'} Meta
                                                                        {campNativeLift > 0 ? ` · +${Math.round(campNativeLift)} pts` : ''}
                                                                    </span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="py-3 px-2 whitespace-nowrap">
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${statusMeta.pillClass}`}
                                                    >
                                                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                                                        {statusMeta.label}
                                                    </span>
                                                </td>
                                                <td className="py-3 px-2 text-right whitespace-nowrap">
                                                    <div className="font-bold text-slate-900 tabular-nums">
                                                        {budgetSummary.primary}
                                                    </div>
                                                    {c.lifetime_rush_risk ? (
                                                        <div className="text-[10px] text-rose-600 font-bold">Riesgo último día</div>
                                                    ) : typeof c.lifetime_remaining_usd === 'number' && (c.lifetime_budget || 0) > 0 ? (
                                                        <div className="text-[10px] text-slate-500" title="Saldo real = presupuesto total − gasto acumulado histórico">
                                                            Quedan {fmtUsd(c.lifetime_remaining_usd)}
                                                        </div>
                                                    ) : (
                                                        budgetSummary.secondary && (
                                                            <div className="text-[10px] text-slate-400">{budgetSummary.secondary}</div>
                                                        )
                                                    )}
                                                </td>
                                                <td className="py-3 px-2 text-right whitespace-nowrap">
                                                    <div className="font-bold text-slate-900 tabular-nums">
                                                        {fmtCompactMetric(resultsCount)}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400">{resultLabel}</div>
                                                </td>
                                                <td className="py-3 px-2 text-right whitespace-nowrap">
                                                    <div className="font-bold text-[#0176D3] tabular-nums">
                                                        {resultsCount > 0 ? fmtUsd(costVal) : '—'}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400">{costLabel}</div>
                                                </td>
                                                <td className="py-3 px-2 text-right whitespace-nowrap">
                                                    <div className="font-bold text-slate-900 tabular-nums">
                                                        {fmtUsd(c.spend)}
                                                    </div>
                                                    {typeof c.today_spend === 'number' && c.today_spend > 0 && (
                                                        <div className="text-[10px] text-slate-500 tabular-nums">
                                                            Hoy {fmtUsd(c.today_spend)}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-3 px-2 text-right whitespace-nowrap">
                                                    <div className="font-semibold text-slate-700 tabular-nums">
                                                        {fmtCompactMetric(c.reach)}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400">
                                                        {c.ctr}%
                                                        {(c.frequency || 0) > 0 && (
                                                            <span
                                                                className={
                                                                    (c.frequency || 0) >= 2.5
                                                                        ? 'text-amber-700 font-semibold'
                                                                        : ''
                                                                }
                                                            >
                                                                {' · '}
                                                                {c.frequency}x
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="py-3 px-2 text-right whitespace-nowrap">
                                                    {!agencyScoped && (c.crm_won_deals || 0) > 0 ? (
                                                        <div>
                                                            <span className="font-bold text-emerald-700 tabular-nums">
                                                                {c.crm_won_deals} cierre{c.crm_won_deals === 1 ? '' : 's'} · {fmtUsd(c.crm_won_amount)}
                                                            </span>
                                                            <div className="text-[10.5px] text-slate-500">
                                                                {c.crm_leads || 0} CRM
                                                                {(c.crm_erroneous_leads || 0) > 0 && (
                                                                    <span className="text-rose-600 font-semibold">
                                                                        {' · '}
                                                                        {c.crm_erroneous_leads} erróneo{c.crm_erroneous_leads === 1 ? '' : 's'}
                                                                    </span>
                                                                )}
                                                                {(c.crm_open_leads || 0) > 0 ? ` · ${c.crm_open_leads} abiertos` : ''}
                                                                {c.roas ? ` · ROAS ${c.roas}x` : ''}
                                                            </div>
                                                        </div>
                                                    ) : (c.crm_leads || 0) > 0 ? (
                                                        <div>
                                                            <span className="font-semibold text-slate-800 tabular-nums">
                                                                {c.crm_leads} lead{c.crm_leads === 1 ? '' : 's'} CRM
                                                            </span>
                                                            <div className="text-[10.5px] text-slate-400">
                                                                {(c.crm_erroneous_leads || 0) > 0 ? (
                                                                    <span className="text-rose-600 font-semibold">
                                                                        {c.crm_erroneous_leads} erróneos{!agencyScoped ? ' · ' : ''}
                                                                    </span>
                                                                ) : null}
                                                                {!agencyScoped ? '0 cierres' : (c.crm_erroneous_leads || 0) === 0 ? 'Válidos' : ''}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-slate-400">—</span>
                                                    )}
                                                </td>
                                                <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                                                    <div className="inline-flex items-center justify-end gap-1.5">
                                                        {connected && canManageMetaAds && /^\d+$/.test(c.campaign_id) && c.normalized_status !== 'completed' && (
                                                            <button
                                                                type="button"
                                                                disabled={togglingId === c.campaign_id}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleToggleCampaignStatus(c);
                                                                }}
                                                                title={
                                                                    c.normalized_status === 'active'
                                                                        ? 'Pausar campaña en Meta'
                                                                        : 'Activar campaña en Meta'
                                                                }
                                                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-50"
                                                            >
                                                                {togglingId === c.campaign_id ? (
                                                                    <Loader2 className="w-3 h-3 animate-spin" />
                                                                ) : c.normalized_status === 'active' ? (
                                                                    <Pause className="w-3 h-3" />
                                                                ) : (
                                                                    <Play className="w-3 h-3 text-emerald-600" />
                                                                )}
                                                            </button>
                                                        )}
                                                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0176D3]">
                                                            Ver <ArrowUpRight className="w-3.5 h-3.5" />
                                                        </span>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr className="bg-slate-50/80 border-t border-slate-200 text-[11.5px] font-bold text-slate-900">
                                        <td className="py-3 pl-4 pr-2" colSpan={3}>
                                            Total del período ({campaigns.length} campaña{campaigns.length === 1 ? '' : 's'})
                                        </td>
                                        <td className="py-3 px-2 text-right text-slate-800 whitespace-nowrap">
                                            {summary.meta_leads.toLocaleString('en-US')} form.
                                        </td>
                                        <td className="py-3 px-2 text-right text-[#0176D3] whitespace-nowrap">
                                            {summary.meta_leads > 0 ? (
                                                <div>
                                                    <div>{fmtUsd(leadCpl)}/lead</div>
                                                    {hasBlendedDiff && (
                                                        <div className="text-[9.5px] font-medium text-slate-500">
                                                            Global {fmtUsd(summary.cpl)}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                '—'
                                            )}
                                        </td>
                                        <td className="py-3 px-2 text-right whitespace-nowrap">{fmtUsd(summary.spend)}</td>
                                        <td className="py-3 px-2 text-right text-slate-600 whitespace-nowrap">
                                            <div>{fmtCompactMetric(summary.reach)} · {summary.ctr}%</div>
                                            <div className="text-[9.5px] font-medium text-slate-400">Alcance cuenta</div>
                                        </td>
                                        <td className="py-3 px-2 text-right whitespace-nowrap">
                                            {agencyScoped ? (
                                                totalCrmLeadsAttributed > 0 ? (
                                                    <div>
                                                        <span className="text-slate-800">{totalCrmLeadsAttributed} CRM</span>
                                                        {totalCrmErroneousAttributed > 0 && (
                                                            <div className="text-[10.5px] font-semibold text-rose-600">
                                                                {totalCrmErroneousAttributed} erróneos
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-400">—</span>
                                                )
                                            ) : totalCrmLeadsAttributed > 0 || totalCrmWonDealsAttributed > 0 ? (
                                                <div>
                                                    <span className="text-emerald-700">
                                                        {totalCrmWonDealsAttributed} cierre{totalCrmWonDealsAttributed === 1 ? '' : 's'}
                                                        {totalWonAttributed > 0 ? ` · ${fmtUsd(totalWonAttributed)}` : ''}
                                                    </span>
                                                    <div className="text-[10.5px] font-medium text-slate-500">
                                                        {totalCrmLeadsAttributed} CRM
                                                        {totalCrmErroneousAttributed > 0 && (
                                                            <span className="text-rose-600 font-semibold">
                                                                {' · '}
                                                                {totalCrmErroneousAttributed} erróneos
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="text-slate-400">—</span>
                                            )}
                                        </td>
                                        <td className="py-3 px-6" />
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {/* Footnote for CRM leads/sales without campaign_label */}
            {!agencyScoped && unattributedCrm && (unattributedCrm.leads > 0 || unattributedCrm.won_deals > 0) && (
                <p className="text-[11px] text-slate-500 px-1">
                    <strong>Sin campaña en Sheet/Meta:</strong> {unattributedCrm.leads} lead(s) y{' '}
                    {unattributedCrm.won_deals} venta(s) ({fmtUsd(unattributedCrm.won_amount)}) de origen Meta/Redes no
                    incluyen nombre de campaña exacto para emparejarse automáticamente.
                </p>
            )}

            {/* Responsive Detail Drawer (Desktop) / Bottom Sheet (Mobile) */}
            <CampaignDetailSheet
                campaign={selectedCampaign}
                companyId={companyId}
                since={since}
                until={until}
                selectedAdAccountId={selectedAdAccountId}
                preferredPageId={preferredPageId}
                canManageMetaAds={canManageMetaAds}
                agencyScoped={agencyScoped}
                maxDailyBudgetUsd={maxDailyBudgetUsd}
                recommendations={
                    selectedCampaign
                        ? recommendations.filter((r) => !r.dismissed && r.campaign_id === selectedCampaign.campaign_id)
                        : []
                }
                onClose={() => setSelectedCampaign(null)}
                onOpenLead={onOpenLead}
                onCampaignMutated={onRefresh}
                onOpenConnect={onOpenConnect}
                onAddAdToCampaign={(camp, adSetId) => {
                    setSelectedCampaign(null);
                    setRelaySource(null);
                    setLauncherTarget({
                        mode: 'existing_budget',
                        campaignId: camp.campaign_id,
                        campaignName: camp.campaign_name,
                        adSetId,
                    });
                    setLauncherOpen(true);
                }}
                onAddAdSetWithAd={(camp) => {
                    setSelectedCampaign(null);
                    setRelaySource(null);
                    setLauncherTarget({
                        mode: 'new_adset_in_campaign',
                        campaignId: camp.campaign_id,
                        campaignName: camp.campaign_name,
                    });
                    setLauncherOpen(true);
                }}
                onApplyRecommendationWithAi={(camp, rec, adSetId) => {
                    const recKind = classifyCreativeRecommendation(rec) || 'reel_9_16';
                    setSelectedCampaign(null);
                    setRelaySource(null);
                    setLauncherTarget({
                        mode: 'existing_budget',
                        campaignId: camp.campaign_id,
                        campaignName: camp.campaign_name,
                        adSetId,
                        recommendationType: recKind,
                        recommendationTitle: rec.title,
                        autoSuggestWithAi: true,
                        startAtStep: 2,
                    });
                    setLauncherOpen(true);
                }}
            />

            {/* Minimalist SaaS 3-Step Meta Campaign Launcher */}
            <MetaCampaignLauncherModal
                open={launcherOpen}
                companyId={companyId}
                selectedAdAccountId={selectedAdAccountId}
                preferredPageId={preferredPageId}
                relaySourceCampaign={relaySource}
                initialTarget={launcherTarget}
                agencyScoped={agencyScoped}
                maxDailyBudgetUsd={maxDailyBudgetUsd}
                historicalCpl={leadCpl > 0 ? leadCpl : null}
                onClose={() => {
                    setLauncherOpen(false);
                    setRelaySource(null);
                    setLauncherTarget(null);
                }}
                onCreated={() => onRefresh?.()}
                onOpenConnect={onOpenConnect}
            />
        </div>
    );
}
