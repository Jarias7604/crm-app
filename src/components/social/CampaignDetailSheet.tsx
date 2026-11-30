import { useEffect, useState } from 'react';
import { AlertTriangle, Clock, ExternalLink, Loader2, X } from 'lucide-react';
import {
    Area,
    Bar,
    CartesianGrid,
    ComposedChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import {
    metaAdsService,
    type MetaAdsCampaignPoint,
    type MetaCampaignDailyPoint,
} from '../../services/social/metaAdsService';
import { MetaAdsIcon } from './SocialBrandKit';
import {
    fmtCompactMetric,
    fmtUsd,
    formatCampaignBudgetSummary,
    formatShortDateEs,
    getStatusMeta,
} from './campaignDisplayUtils';

interface CampaignDetailSheetProps {
    campaign: MetaAdsCampaignPoint | null;
    companyId: string;
    since: string;
    until: string;
    selectedAdAccountId?: string;
    onClose: () => void;
    onOpenLead: (leadId: string) => void;
}

export function CampaignThumbnail({
    thumbnailUrl,
    name,
    statusDotClass,
    sizeClass = 'w-11 h-11',
}: {
    thumbnailUrl?: string | null;
    name: string;
    statusDotClass: string;
    sizeClass?: string;
}) {
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        setImgError(false);
    }, [thumbnailUrl]);

    const initials = name
        .replace(/campa[nñ]a/gi, '')
        .trim()
        .split(/[\s\-_]+/)
        .filter((w) => /[a-z0-9]/i.test(w))
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || 'MA';

    return (
        <div className={`relative ${sizeClass} shrink-0`}>
            {thumbnailUrl && !imgError ? (
                <img
                    src={thumbnailUrl}
                    alt={name}
                    onError={() => setImgError(true)}
                    className="w-full h-full rounded-xl object-cover border border-slate-200/80 bg-slate-100"
                />
            ) : (
                <div className="w-full h-full rounded-xl bg-gradient-to-br from-slate-100 to-blue-50 border border-slate-200/80 flex items-center justify-center">
                    <span className="text-[11px] font-extrabold text-slate-600 tracking-tight">{initials}</span>
                </div>
            )}
            <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white ${statusDotClass}`}
            />
        </div>
    );
}

export function CampaignDetailSheet({
    campaign,
    companyId,
    since,
    until,
    selectedAdAccountId,
    onClose,
    onOpenLead,
}: CampaignDetailSheetProps) {
    const [daily, setDaily] = useState<MetaCampaignDailyPoint[]>([]);
    const [loadingDaily, setLoadingDaily] = useState(false);
    const [detailError, setDetailError] = useState<string | null>(null);
    const [leadStageFilter, setLeadStageFilter] = useState<'all' | 'won' | 'open' | 'erroneous'>('all');

    useEffect(() => {
        setLeadStageFilter('all');
    }, [campaign?.campaign_id]);

    useEffect(() => {
        if (!campaign) return;
        let cancelled = false;
        const canQueryMeta = /^\d+$/.test(campaign.campaign_id) && Boolean(companyId);
        if (!canQueryMeta) {
            setDaily([]);
            setDetailError(null);
            return;
        }
        setLoadingDaily(true);
        setDetailError(null);
        metaAdsService
            .getCampaignDetail(companyId, {
                campaign_id: campaign.campaign_id,
                since,
                until,
                objective: campaign.objective,
                ad_account_id: selectedAdAccountId || undefined,
            })
            .then((res) => {
                if (cancelled) return;
                setDaily(res.daily || []);
                if (res.meta_error) setDetailError(res.meta_error);
            })
            .catch((err: any) => {
                if (cancelled) return;
                setDetailError(err?.message || 'No se pudo cargar la serie diaria');
            })
            .finally(() => {
                if (!cancelled) setLoadingDaily(false);
            });
        return () => {
            cancelled = true;
        };
    }, [campaign, companyId, since, until, selectedAdAccountId]);

    useEffect(() => {
        if (!campaign) return;
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [campaign, onClose]);

    if (!campaign) return null;

    const statusMeta = getStatusMeta(campaign.normalized_status);
    const resultsCount = campaign.results ?? campaign.meta_leads;
    const resultLabel = campaign.result_label || 'Leads (Form)';
    const costPerResult = campaign.cost_per_result ?? campaign.cpl;
    const costPerResultLabel = campaign.cost_per_result_label || 'Costo / res.';
    const crmLeadsCount = campaign.crm_leads ?? 0;
    const crmValidLeads = campaign.crm_valid_leads ?? crmLeadsCount;
    const crmErroneousLeads = campaign.crm_erroneous_leads ?? 0;
    const crmOpenLeads = campaign.crm_open_leads ?? 0;
    const crmOpenAmount = campaign.crm_open_pipeline_amount ?? 0;
    const crmUncontacted = campaign.crm_uncontacted_leads ?? 0;
    const crmActivePipeline = campaign.crm_active_pipeline_leads ?? 0;
    const crmLostLeads = campaign.crm_lost_leads ?? 0;
    const crmWonDeals = campaign.crm_won_deals ?? 0;
    const crmWonAmount = campaign.crm_won_amount ?? 0;
    const crmSample = campaign.crm_leads_sample || [];
    const freq = campaign.frequency ?? 0;
    const cpm = campaign.cpm ?? 0;
    const budgetSummary = formatCampaignBudgetSummary(campaign);
    const adsetsList = campaign.adsets_summary || [];
    const clickToLeadPct = campaign.click_to_lead_pct ?? 0;

    const filteredCrmSample = crmSample.filter((lead) => {
        if (leadStageFilter === 'all') return true;
        if (leadStageFilter === 'won') return Boolean(lead.is_won || lead.stage_bucket === 'won');
        if (leadStageFilter === 'erroneous') return lead.stage_bucket === 'erroneous';
        return lead.stage_bucket === 'active_pipeline' || lead.stage_bucket === 'uncontacted';
    });

    const funnelSteps = [
        { label: 'Impresiones', value: campaign.impressions.toLocaleString('en-US'), active: false, tone: 'default' as const },
        { label: 'Alcance único', value: campaign.reach.toLocaleString('en-US'), active: false, tone: 'default' as const },
        { label: 'Clics', value: campaign.clicks.toLocaleString('en-US'), active: false, tone: 'default' as const },
        { label: resultLabel, value: resultsCount.toLocaleString('en-US'), active: false, tone: 'default' as const },
        { label: 'Leads en CRM', value: crmLeadsCount.toLocaleString('en-US'), active: false, tone: 'default' as const },
        ...(crmErroneousLeads > 0
            ? [
                  {
                      label: 'Erróneos (llegaron mal)',
                      value: `${crmErroneousLeads} (${campaign.crm_erroneous_rate_pct ?? 0}%)`,
                      active: false,
                      tone: 'rose' as const,
                  },
                  {
                      label: 'Leads válidos',
                      value: `${crmValidLeads}${campaign.effective_valid_cpl ? ` · CPL ${fmtUsd(campaign.effective_valid_cpl)}` : ''}`,
                      active: false,
                      tone: 'default' as const,
                  },
              ]
            : []),
        ...(crmOpenLeads > 0
            ? [
                  {
                      label: 'Pipeline abierto',
                      value: `${crmOpenLeads}${crmOpenAmount > 0 ? ` (${fmtUsd(crmOpenAmount)})` : ''}`,
                      active: false,
                      tone: 'default' as const,
                  },
              ]
            : []),
        {
            label: 'Ventas ganadas',
            value:
                crmWonDeals > 0
                    ? `${crmWonDeals} (${fmtUsd(crmWonAmount)})${
                          campaign.crm_close_rate_valid_pct ? ` · ${campaign.crm_close_rate_valid_pct}%` : ''
                      }`
                    : '0',
            active: crmWonDeals > 0,
            tone: 'default' as const,
        },
    ];

    return (
        <div
            className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-slate-900/40 backdrop-blur-[2px]"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label={`Detalle de ${campaign.campaign_name}`}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full md:max-w-[540px] max-h-[90vh] md:max-h-none md:h-full bg-white rounded-t-3xl md:rounded-none md:border-l border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            >
                {/* Mobile drag handle */}
                <div className="flex justify-center pt-2.5 pb-1 md:hidden">
                    <span className="w-10 h-1 rounded-full bg-slate-300" />
                </div>

                {/* Sticky Header */}
                <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-white">
                    <div className="flex items-start gap-3 min-w-0">
                        <CampaignThumbnail
                            thumbnailUrl={campaign.thumbnail_url}
                            name={campaign.campaign_name}
                            statusDotClass={statusMeta.dotClass}
                            sizeClass="w-12 h-12"
                        />
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusMeta.pillClass}`}
                                >
                                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                                    {statusMeta.label}
                                </span>
                                <span className="text-[11px] font-medium text-slate-500">
                                    · {campaign.objective_label || 'Campaña Meta'}
                                </span>
                                {campaign.normalized_status === 'active' && typeof campaign.days_left === 'number' && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800">
                                        <Clock className="w-3 h-3" />
                                        Quedan {campaign.days_left}d
                                    </span>
                                )}
                            </div>
                            <h3 className="text-base font-extrabold text-slate-900 leading-snug break-words">
                                {campaign.campaign_name}
                            </h3>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                                {campaign.start_time
                                    ? `Inicio ${formatShortDateEs(campaign.start_time)}${campaign.stop_time ? ` → Fin ${formatShortDateEs(campaign.stop_time)}` : ''}`
                                    : `Período consultado: ${since} → ${until}`}
                                {budgetSummary.primary !== '—' ? ` · Presupuesto ${budgetSummary.primary}` : ''}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar detalle"
                        className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 pb-28 md:pb-8">
                    {campaign.insight_note && (
                        <div
                            className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                                campaign.performance_badge === 'attention'
                                    ? 'bg-amber-50 text-amber-900 border border-amber-200/80'
                                    : 'bg-[#EFF6FF] text-[#1D4ED8] border border-blue-200/70'
                            }`}
                        >
                            <MetaAdsIcon className="w-4 h-4 shrink-0" />
                            <span>{campaign.insight_note}</span>
                        </div>
                    )}

                    {/* Foto 4 Soft Summary Band */}
                    <div className="rounded-2xl bg-[#F4F7FC] border border-slate-200/70 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                        <div>
                            <div className="text-[11px] font-medium text-slate-500">Gastado</div>
                            <div className="text-lg font-black text-slate-900 mt-0.5 tabular-nums">
                                {fmtUsd(campaign.spend)}
                            </div>
                            {typeof campaign.today_spend === 'number' && campaign.today_spend > 0 && (
                                <div className="text-[10.5px] font-semibold text-slate-500">
                                    Hoy: {fmtUsd(campaign.today_spend)}
                                </div>
                            )}
                        </div>
                        <div>
                            <div className="text-[11px] font-medium text-slate-500 truncate">Presupuesto</div>
                            <div className="text-base font-black text-slate-900 mt-0.5 tabular-nums">
                                {budgetSummary.primary}
                            </div>
                            {typeof campaign.lifetime_remaining_usd === 'number' && (campaign.lifetime_budget || 0) > 0 ? (
                                <div className="text-[10.5px] font-medium text-slate-500" title="Saldo real = presupuesto total − gasto acumulado histórico">
                                    Quedan {fmtUsd(campaign.lifetime_remaining_usd)}
                                    {typeof campaign.lifetime_spend_usd === 'number'
                                        ? ` · gastado total ${fmtUsd(campaign.lifetime_spend_usd)}`
                                        : ''}
                                </div>
                            ) : (
                                budgetSummary.secondary && (
                                    <div className="text-[10.5px] font-medium text-slate-500">
                                        {budgetSummary.secondary}
                                    </div>
                                )
                            )}
                        </div>
                        <div>
                            <div className="text-[11px] font-medium text-slate-500 truncate">{costPerResultLabel}</div>
                            <div className="text-lg font-black text-[#1D4ED8] mt-0.5 tabular-nums">
                                {resultsCount > 0 ? fmtUsd(costPerResult) : '—'}
                            </div>
                            <div className="text-[10.5px] font-medium text-slate-500">
                                {fmtCompactMetric(resultsCount)} {resultLabel}
                            </div>
                        </div>
                        <div>
                            <div className="text-[11px] font-medium text-slate-500">Ventas CRM</div>
                            <div className="text-lg font-black text-emerald-700 mt-0.5 tabular-nums">
                                {crmWonAmount > 0 ? fmtUsd(crmWonAmount) : `${crmWonDeals}`}
                            </div>
                            {campaign.roas !== null && campaign.roas !== undefined && (
                                <div className="text-[10.5px] font-bold text-emerald-700">
                                    ROAS {campaign.roas}x
                                </div>
                            )}
                        </div>
                    </div>

                    {(campaign.delivery_issues?.length || 0) > 0 && (
                        <div
                            data-testid="campaign-delivery-issues"
                            className="rounded-2xl border border-rose-200 bg-rose-50/60 overflow-hidden"
                        >
                            <div className="px-4 py-2.5 border-b border-rose-100 flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 text-rose-600" />
                                <h4 className="text-xs font-bold text-rose-950">
                                    Problemas de entrega en Meta ({campaign.delivery_issues!.length})
                                </h4>
                            </div>
                            <div className="divide-y divide-rose-100 text-[11px]">
                                {campaign.delivery_issues!.map((issue) => (
                                    <div key={`${issue.level}_${issue.id}`} className="px-4 py-2.5">
                                        <div className="flex items-center gap-1.5">
                                            <span
                                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                                    issue.severity === 'critical'
                                                        ? 'bg-rose-100 text-rose-800'
                                                        : 'bg-amber-100 text-amber-800'
                                                }`}
                                            >
                                                {issue.level === 'ad' ? 'Anuncio' : issue.level === 'adset' ? 'Conjunto' : 'Campaña'}
                                            </span>
                                            <span className="font-semibold text-slate-900 truncate">{issue.name}</span>
                                        </div>
                                        <div className="text-[10.5px] text-rose-900/90 mt-0.5">{issue.message}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {adsetsList.length > 0 && (
                        <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
                                <h4 className="text-xs font-bold text-slate-900">
                                    Conjuntos de anuncios y presupuestos ({adsetsList.length})
                                </h4>
                                {campaign.lifetime_rush_risk && (
                                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">
                                        Riesgo de quemado final
                                    </span>
                                )}
                            </div>
                            <div className="divide-y divide-slate-100 text-[11px]">
                                {adsetsList.map((as) => (
                                    <div key={as.id || as.name} className="px-4 py-2.5 flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="font-semibold text-slate-800 truncate">{as.name}</div>
                                            <div className="text-[10.5px] text-slate-400">
                                                {as.effective_status === 'ACTIVE' ? 'Activo' : as.effective_status}
                                                {as.end_time ? ` · Fin ${formatShortDateEs(as.end_time)}` : ' · Sin fecha fin'}
                                            </div>
                                        </div>
                                        <div className="font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                            {as.daily_budget && as.daily_budget > 0
                                                ? `${fmtUsd(as.daily_budget)}/día`
                                                : as.lifetime_budget && as.lifetime_budget > 0
                                                  ? `${fmtUsd(as.lifetime_budget)} total`
                                                  : 'Hereda CBO'}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Daily Spend vs Results Chart */}
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
                        <div className="flex items-center justify-between gap-2 mb-3">
                            <div>
                                <h4 className="text-xs font-bold text-slate-900">Inversión y resultados diarios</h4>
                                <p className="text-[11px] text-slate-400">
                                    {since} → {until}
                                </p>
                            </div>
                            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                                    {resultLabel}
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="w-3 h-0.5 bg-[#1D4ED8]" />
                                    Gasto ($)
                                </span>
                            </div>
                        </div>

                        {loadingDaily ? (
                            <div className="h-[190px] flex items-center justify-center text-xs text-slate-400 gap-2">
                                <Loader2 className="w-4 h-4 animate-spin" /> Cargando rendimiento diario…
                            </div>
                        ) : daily.length === 0 ? (
                            <div className="h-[150px] flex items-center justify-center text-xs text-slate-400 text-center px-4">
                                {detailError || 'Sin desglose diario disponible para este rango.'}
                            </div>
                        ) : (
                            <div className="h-[190px]">
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={daily} margin={{ top: 6, right: 6, left: -14, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="campDetailSpendGrad" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.18} />
                                                <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                        <XAxis
                                            dataKey="date"
                                            minTickGap={20}
                                            tick={{ fontSize: 10.5, fill: '#94a3b8' }}
                                            tickFormatter={(v) => String(v).slice(5)}
                                            axisLine={false}
                                            tickLine={false}
                                        />
                                        <YAxis
                                            yAxisId="left"
                                            tick={{ fontSize: 10.5, fill: '#94a3b8' }}
                                            tickFormatter={(v) => `$${v}`}
                                            axisLine={false}
                                            tickLine={false}
                                        />
                                        <YAxis
                                            yAxisId="right"
                                            orientation="right"
                                            tick={{ fontSize: 10.5, fill: '#94a3b8' }}
                                            axisLine={false}
                                            tickLine={false}
                                        />
                                        <Tooltip />
                                        <Bar
                                            yAxisId="right"
                                            dataKey="results"
                                            name={resultLabel}
                                            fill="#10B981"
                                            radius={[4, 4, 0, 0]}
                                            maxBarSize={18}
                                        />
                                        <Area
                                            yAxisId="left"
                                            type="monotone"
                                            dataKey="spend"
                                            name="Gasto ($)"
                                            stroke="#1D4ED8"
                                            fill="url(#campDetailSpendGrad)"
                                            strokeWidth={2}
                                        />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </div>

                    {/* Foto 4 Vertical Funnel Card + Secondary Metrics */}
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
                        <h4 className="text-xs font-bold text-slate-900 mb-3">De Meta Ads al CRM</h4>
                        <div className="relative space-y-2.5 pl-5">
                            <div className="absolute left-[6.5px] top-2 bottom-2 w-px bg-slate-200" />
                            {funnelSteps.map((step) => (
                                <div key={step.label} className="relative flex items-center justify-between gap-2 text-xs">
                                    <span
                                        className={`absolute -left-5 w-3.5 h-3.5 rounded-full border-2 bg-white ${
                                            step.active
                                                ? 'border-[#1D4ED8] bg-[#1D4ED8]'
                                                : step.tone === 'rose'
                                                  ? 'border-rose-500 bg-rose-500'
                                                  : 'border-slate-300'
                                        }`}
                                    />
                                    <span
                                        className={
                                            step.active
                                                ? 'font-bold text-[#1D4ED8]'
                                                : step.tone === 'rose'
                                                  ? 'font-semibold text-rose-700'
                                                  : 'text-slate-600 font-medium'
                                        }
                                    >
                                        {step.label}
                                    </span>
                                    <span
                                        className={`tabular-nums font-bold ${
                                            step.active
                                                ? 'text-[#1D4ED8]'
                                                : step.tone === 'rose'
                                                  ? 'text-rose-700'
                                                  : 'text-slate-900'
                                        }`}
                                    >
                                        {step.value}
                                    </span>
                                </div>
                            ))}
                        </div>

                        {crmLeadsCount > 0 && (
                            <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5">
                                <div className="flex items-center justify-between text-[10.5px] font-semibold text-slate-500">
                                    <span>Calidad y estado de leads CRM ({crmLeadsCount})</span>
                                    {crmErroneousLeads > 0 && (
                                        <span className="text-rose-700">
                                            ~{fmtUsd(campaign.estimated_erroneous_spend)} en erróneos
                                        </span>
                                    )}
                                </div>
                                <div className="h-2 w-full rounded-full overflow-hidden bg-slate-100 flex">
                                    {[
                                        { count: crmWonDeals, color: 'bg-emerald-500', label: 'Ganados' },
                                        { count: crmActivePipeline, color: 'bg-[#1D4ED8]', label: 'En gestión' },
                                        { count: crmUncontacted, color: 'bg-amber-400', label: 'Sin contactar' },
                                        { count: crmLostLeads, color: 'bg-slate-400', label: 'Perdidos' },
                                        { count: crmErroneousLeads, color: 'bg-rose-500', label: 'Erróneos' },
                                    ]
                                        .filter((seg) => seg.count > 0)
                                        .map((seg) => (
                                            <div
                                                key={seg.label}
                                                style={{ width: `${(seg.count / Math.max(1, crmLeadsCount)) * 100}%` }}
                                                className={`${seg.color} h-full`}
                                                title={`${seg.label}: ${seg.count}`}
                                            />
                                        ))}
                                </div>
                            </div>
                        )}

                        <div className="grid grid-cols-5 gap-2 mt-4 pt-3.5 border-t border-slate-100">
                            <div>
                                <div className="text-[10.5px] text-slate-400 font-medium">CTR</div>
                                <div className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                                    {campaign.ctr}%
                                </div>
                            </div>
                            <div>
                                <div className="text-[10.5px] text-slate-400 font-medium">Conv. Form</div>
                                <div className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                                    {clickToLeadPct > 0 ? `${clickToLeadPct}%` : '—'}
                                </div>
                            </div>
                            <div>
                                <div className="text-[10.5px] text-slate-400 font-medium">CPC</div>
                                <div className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                                    {fmtUsd(campaign.cpc)}
                                </div>
                            </div>
                            <div>
                                <div className="text-[10.5px] text-slate-400 font-medium">CPM</div>
                                <div className="text-xs font-bold text-slate-900 mt-0.5 tabular-nums">
                                    {fmtUsd(cpm)}
                                </div>
                            </div>
                            <div>
                                <div className="text-[10.5px] text-slate-400 font-medium">Frecuencia</div>
                                <div
                                    className={`text-xs font-bold mt-0.5 tabular-nums ${
                                        freq >= 3.0 ? 'text-amber-700' : 'text-slate-900'
                                    }`}
                                >
                                    {freq > 0 ? `${freq}x` : '—'}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Attributed CRM Leads & Sales */}
                    <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-100 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <h4 className="text-xs font-bold text-slate-900">Leads y ventas CRM atribuidas</h4>
                                    <p className="text-[11px] text-slate-400">
                                        Coincidencia por nombre de campaña desde Google Sheet / Meta
                                    </p>
                                </div>
                                <span className="text-[11px] font-bold text-slate-500">
                                    {crmLeadsCount} lead(s) · {crmWonDeals} venta(s)
                                </span>
                            </div>

                            {crmSample.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {[
                                        { id: 'all' as const, label: `Todos (${crmSample.length})` },
                                        { id: 'won' as const, label: `Ganados (${crmWonDeals})` },
                                        { id: 'open' as const, label: `Abiertos (${crmOpenLeads})` },
                                        { id: 'erroneous' as const, label: `Erróneos (${crmErroneousLeads})` },
                                    ].map((f) => {
                                        const active = leadStageFilter === f.id;
                                        return (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setLeadStageFilter(f.id)}
                                                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold transition cursor-pointer ${
                                                    active
                                                        ? f.id === 'erroneous'
                                                            ? 'bg-rose-600 text-white'
                                                            : 'bg-slate-900 text-white'
                                                        : f.id === 'erroneous' && crmErroneousLeads > 0
                                                          ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                                                }`}
                                            >
                                                {f.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {filteredCrmSample.length === 0 ? (
                            <div className="px-4 py-6 text-center text-xs text-slate-400">
                                {crmSample.length === 0
                                    ? 'Ningún lead o cierre del período tiene registrada esta campaña en su origen.'
                                    : 'No hay leads en esta categoría.'}
                            </div>
                        ) : (
                            <div className="divide-y divide-slate-100">
                                {filteredCrmSample.map((lead) => {
                                    const badgeCls =
                                        lead.is_won || lead.stage_bucket === 'won'
                                            ? 'bg-emerald-50 text-emerald-700'
                                            : lead.stage_bucket === 'erroneous'
                                              ? 'bg-rose-50 text-rose-700'
                                              : lead.stage_bucket === 'active_pipeline'
                                                ? 'bg-blue-50 text-[#1D4ED8]'
                                                : lead.stage_bucket === 'uncontacted'
                                                  ? 'bg-amber-50 text-amber-800'
                                                  : 'bg-slate-100 text-slate-600';
                                    return (
                                        <button
                                            key={lead.id}
                                            type="button"
                                            onClick={() => onOpenLead(lead.id)}
                                            className="w-full px-4 py-3 text-left hover:bg-slate-50/80 transition flex items-center justify-between gap-3 cursor-pointer"
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-semibold text-slate-900 truncate">
                                                    {lead.name}
                                                </div>
                                                <div className="text-[11px] text-slate-400 truncate">
                                                    {lead.company_name || lead.phone || 'Sin empresa'} · {lead.created_date || '—'}
                                                </div>
                                                {lead.stage_bucket === 'erroneous' && lead.lost_notes && (
                                                    <div className="text-[10.5px] text-rose-600 truncate mt-0.5">
                                                        {lead.lost_notes}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2.5 shrink-0">
                                                <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${badgeCls}`}>
                                                    {lead.status}
                                                    {lead.amount > 0 ? ` · ${fmtUsd(lead.amount)}` : ''}
                                                </span>
                                                <ExternalLink className="w-3.5 h-3.5 text-[#1D4ED8]" />
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
