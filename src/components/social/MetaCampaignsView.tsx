import { useMemo, useState } from 'react';
import {
    ArrowDownUp,
    ArrowUpRight,
    ChevronRight,
    Clock,
    Plus,
    Search,
} from 'lucide-react';
import type {
    CampaignWinnerSummary,
    LeadQualityBreakdown,
    MetaAdsCampaignPoint,
    MetaAdsComparisonSummary,
    MetaAdsInsightsResponse,
    MetaAdsWonDealItem,
} from '../../services/social/metaAdsService';
import { CampaignDetailSheet, CampaignThumbnail } from './CampaignDetailSheet';
import {
    fmtCompactMetric,
    fmtUsd,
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
    wonItems: MetaAdsWonDealItem[];
    metaQuality?: LeadQualityBreakdown;
    comparison?: MetaAdsComparisonSummary;
    connected: boolean;
    loading: boolean;
    since: string;
    until: string;
    accountName?: string | null;
    selectedAdAccountId?: string;
    onOpenConnect: () => void;
    onOpenLead: (leadId: string) => void;
}

export function MetaCampaignsView({
    companyId,
    campaigns: rawCampaigns,
    summary,
    winner: backendWinner,
    unattributedCrm,
    wonItems,
    metaQuality,
    comparison,
    connected,
    loading,
    since,
    until,
    accountName,
    selectedAdAccountId,
    onOpenConnect,
    onOpenLead,
}: MetaCampaignsViewProps) {
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [sortMode, setSortMode] = useState<SortMode>('spend');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCampaign, setSelectedCampaign] = useState<MetaAdsCampaignPoint | null>(null);

    const { campaigns } = useMemo(
        () => resolveCampaignsWithFallback(rawCampaigns, wonItems, backendWinner),
        [rawCampaigns, wonItems, backendWinner],
    );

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
            {/* 1. FRANJA DE RESUMEN LIMPIA ESTILO FOTO 4 */}
            <div className="rounded-2xl bg-[#F4F7FC] border border-slate-200/70 p-4 sm:p-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-slate-200/80">
                    <div className="lg:pr-5">
                        <div className="text-[11px] font-semibold text-slate-500">Inversión Meta Ads</div>
                        <div className="text-2xl sm:text-[26px] font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                            {loading ? '…' : fmtUsd(summary.spend)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {campaigns.length} campaña(s) · {accountName || 'Arias Group'}
                        </div>
                    </div>

                    <div className="lg:px-5">
                        <div className="text-[11px] font-semibold text-slate-500">Campañas activas</div>
                        <div className="flex items-center gap-2 mt-1">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                            <span className="text-2xl sm:text-[26px] font-black text-slate-900 tracking-tight tabular-nums">
                                {loading ? '…' : statusCounts.active}
                            </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {statusCounts.paused} pausada(s) · {statusCounts.completed} completada(s)
                        </div>
                    </div>

                    <div className="lg:px-5">
                        <div className="text-[11px] font-semibold text-slate-500">Formularios Meta</div>
                        <div className="text-2xl sm:text-[26px] font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                            {loading ? '…' : summary.meta_leads.toLocaleString('en-US')}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                            {summary.clicks.toLocaleString('en-US')} clics · CTR {summary.ctr}%
                        </div>
                    </div>

                    <div className="lg:pl-5">
                        <div className="text-[11px] font-semibold text-slate-500">
                            {hasBlendedDiff ? 'Costo / lead (Leads)' : 'Costo promedio / lead'}
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2 mt-1">
                            <span className="text-2xl sm:text-[26px] font-black text-[#1D4ED8] tracking-tight tabular-nums">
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

            {/* 2. CONTROLES: ESTADO + BÚSQUEDA + ORDEN */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                    {statusPills.map((pill) => {
                        const active = statusFilter === pill.id;
                        return (
                            <button
                                key={pill.id}
                                type="button"
                                onClick={() => setStatusFilter(pill.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer border ${
                                    active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50'
                                }`}
                            >
                                {pill.label}{' '}
                                <span className={`text-[11px] ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                                    ({pill.count})
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center gap-2">
                    <div className="relative flex-1 md:w-52">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar campaña…"
                            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400"
                        />
                    </div>

                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 shrink-0">
                        <ArrowDownUp className="w-3.5 h-3.5 text-slate-400" />
                        <select
                            value={sortMode}
                            onChange={(e) => setSortMode(e.target.value as SortMode)}
                            aria-label="Ordenar campañas"
                            className="text-xs font-semibold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
                        >
                            <option value="spend">Mayor gasto</option>
                            <option value="cost">Mejor costo</option>
                            <option value="results">Más resultados</option>
                            <option value="sales">Más ventas CRM</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* EMPTY / UNCONNECTED STATE */}
            {!loading && filteredCampaigns.length === 0 ? (
                <div className="bg-white border border-slate-200/80 rounded-2xl px-6 py-12 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-700">
                        {!connected
                            ? 'Conecta tu cuenta Meta Ads para consultar tus campañas'
                            : campaigns.length === 0
                              ? 'No hubo campañas con gasto en este rango de fechas'
                              : 'Ninguna campaña coincide con el filtro actual'}
                    </p>
                    {!connected && (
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

                            return (
                                <button
                                    key={c.campaign_id}
                                    type="button"
                                    onClick={() => setSelectedCampaign(c)}
                                    className="w-full text-left bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-2xs active:bg-slate-50 transition cursor-pointer"
                                >
                                    {/* Top status pills row (matching Fotos 1 & 3) */}
                                    {(c.days_left || c.meta_leads > 0) && (
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-1.5">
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
                                    {(c.crm_won_deals || 0) > 0 ? (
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
                                        <div className="rounded-xl bg-[#EFF6FF] px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#1D4ED8]">
                                            <span>
                                                {c.crm_leads} lead(s) CRM
                                                {(c.crm_erroneous_leads || 0) > 0 ? ` · ${c.crm_erroneous_leads} erróneos` : ''}
                                                {' · 0 cierres'}
                                            </span>
                                            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                        </div>
                                    ) : c.insight_note ? (
                                        <div
                                            className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold ${
                                                c.performance_badge === 'attention'
                                                    ? 'bg-amber-50 text-amber-800'
                                                    : 'bg-[#EFF6FF] text-[#1D4ED8]'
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

                    {/* 4B. VISTA DESKTOP / LAPTOP (>= md): TABLA LIMPIA ORDENABLE ESTILO FOTO 4 */}
                    <div className="hidden md:block bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
                        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Comparativa de Campañas (Meta Ads → CRM)
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Período {since} al {until} · Clic en cualquier campaña para abrir su embudo y leads
                                </p>
                            </div>
                            <span className="text-xs font-semibold text-slate-500">
                                {filteredCampaigns.length} campaña(s) · Total {fmtUsd(summary.spend)}
                            </span>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                        <th className="py-3 px-6">Campaña</th>
                                        <th className="py-3 px-4">Estado</th>
                                        <th className="py-3 px-4 text-right">Resultado</th>
                                        <th className="py-3 px-4 text-right">Costo / Res.</th>
                                        <th className="py-3 px-4 text-right">Gastado</th>
                                        <th className="py-3 px-4 text-right">Alcance · CTR</th>
                                        <th className="py-3 px-4 text-right">CRM (Leads · Cierres)</th>
                                        <th className="py-3 px-6 text-right">Detalle</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {filteredCampaigns.map((c) => {
                                        const statusMeta = getStatusMeta(c.normalized_status);
                                        const resultsCount = c.results ?? c.meta_leads;
                                        const resultLabel = c.result_label || 'Leads (Form)';
                                        const costVal = c.cost_per_result ?? c.cpl;
                                        const costLabel = c.cost_per_result_label || 'Costo / res.';

                                        return (
                                            <tr
                                                key={c.campaign_id}
                                                onClick={() => setSelectedCampaign(c)}
                                                className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                                            >
                                                <td className="py-3.5 px-6">
                                                    <div className="flex items-center gap-3 min-w-[220px] max-w-[320px]">
                                                        <CampaignThumbnail
                                                            thumbnailUrl={c.thumbnail_url}
                                                            name={c.campaign_name}
                                                            statusDotClass={statusMeta.dotClass}
                                                            sizeClass="w-10 h-10"
                                                        />
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="font-bold text-slate-900 truncate">
                                                                    {c.campaign_name}
                                                                </span>
                                                            </div>
                                                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                                                {c.objective_label || 'Campaña Meta'}
                                                                {c.normalized_status === 'active' && typeof c.days_left === 'number'
                                                                    ? ` · ${c.days_left}d restantes`
                                                                    : ''}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-4 whitespace-nowrap">
                                                    <span
                                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusMeta.pillClass}`}
                                                    >
                                                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                                                        {statusMeta.label}
                                                    </span>
                                                </td>
                                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                    <div className="font-bold text-slate-900 tabular-nums">
                                                        {fmtCompactMetric(resultsCount)}
                                                    </div>
                                                    <div className="text-[10.5px] text-slate-400">{resultLabel}</div>
                                                </td>
                                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                    <div className="font-bold text-[#1D4ED8] tabular-nums">
                                                        {resultsCount > 0 ? fmtUsd(costVal) : '—'}
                                                    </div>
                                                    <div className="text-[10.5px] text-slate-400">{costLabel}</div>
                                                </td>
                                                <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                                    {fmtUsd(c.spend)}
                                                </td>
                                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                    <div className="font-semibold text-slate-700 tabular-nums">
                                                        {fmtCompactMetric(c.reach)}
                                                    </div>
                                                    <div className="text-[10.5px] text-slate-400">
                                                        CTR {c.ctr}%{(c.frequency || 0) > 0 ? ` · ${c.frequency}x` : ''}
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                                    {(c.crm_won_deals || 0) > 0 ? (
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
                                                                        {c.crm_erroneous_leads} erróneos ·{' '}
                                                                    </span>
                                                                ) : null}
                                                                0 cierres
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-slate-400">—</span>
                                                    )}
                                                </td>
                                                <td className="py-3.5 px-6 text-right whitespace-nowrap">
                                                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                                                        Ver <ArrowUpRight className="w-3.5 h-3.5" />
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr className="bg-slate-50/80 border-t border-slate-200 text-xs font-bold text-slate-900">
                                        <td className="py-3 px-6" colSpan={2}>
                                            Total del período ({campaigns.length} campaña{campaigns.length === 1 ? '' : 's'})
                                        </td>
                                        <td className="py-3 px-4 text-right text-slate-800">
                                            {summary.meta_leads.toLocaleString('en-US')} form.
                                        </td>
                                        <td className="py-3 px-4 text-right text-[#1D4ED8]">
                                            {summary.meta_leads > 0 ? (
                                                <div>
                                                    <div>{fmtUsd(leadCpl)} / lead</div>
                                                    {hasBlendedDiff && (
                                                        <div className="text-[10px] font-medium text-slate-500">
                                                            Global {fmtUsd(summary.cpl)}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                '—'
                                            )}
                                        </td>
                                        <td className="py-3 px-4 text-right">{fmtUsd(summary.spend)}</td>
                                        <td className="py-3 px-4 text-right text-slate-600">
                                            <div>{fmtCompactMetric(summary.reach)} · {summary.ctr}%</div>
                                            <div className="text-[10px] font-medium text-slate-400">Alcance cuenta</div>
                                        </td>
                                        <td className="py-3 px-4 text-right">
                                            {totalCrmLeadsAttributed > 0 || totalCrmWonDealsAttributed > 0 ? (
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
            {unattributedCrm && (unattributedCrm.leads > 0 || unattributedCrm.won_deals > 0) && (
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
                onClose={() => setSelectedCampaign(null)}
                onOpenLead={onOpenLead}
            />
        </div>
    );
}
