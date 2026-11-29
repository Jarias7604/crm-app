import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertCircle,
    Calendar,
    ChevronDown,
    ExternalLink,
    Loader2,
    Plus,
    RefreshCw,
} from 'lucide-react';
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
import toast from 'react-hot-toast';
import {
    getMetaAdsPresetRange,
    metaAdsService,
    type MetaAdsDatePreset,
    type MetaAdsInsightsResponse,
    type MetaAdsWonDealItem,
} from '../../services/social/metaAdsService';
import type { SocialAccount } from '../../services/social/socialPublishService';
import { MetaCampaignsView } from './MetaCampaignsView';
import { MetaAdsIcon } from './SocialBrandKit';

interface PlanningAnalyticsTabProps {
    companyId: string;
    metaAdsAccounts: SocialAccount[];
    selectedAdAccountId?: string;
    onOpenConnect: () => void;
}

type AnalyticsSubTab = 'overview' | 'campaigns' | 'sales';
type SourceScope = 'all' | 'meta_social' | 'meta_ads' | 'other';
type CohortScope = 'all' | 'same_period' | 'previous_period';

const PRESET_OPTIONS: Array<{ id: MetaAdsDatePreset; label: string }> = [
    { id: 'mtd', label: 'Este mes' },
    { id: 'today', label: 'Hoy' },
    { id: '7d', label: '7d' },
    { id: '30d', label: '30d' },
    { id: 'last_month', label: 'Mes ant.' },
    { id: 'custom', label: 'Fechas' },
];

function fmtUsd(n: number, decimals = 2): string {
    const val = Number(n) || 0;
    if (val > 0 && val < 0.01) return `$${val.toFixed(4)}`;
    return `$${val.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

const SHORT_MONTHS_ES = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sep.', 'oct.', 'nov.', 'dic.'];
const AXIS_MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function formatRangeLabelEs(since: string, until: string): string {
    const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(since);
    const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(until);
    if (!m1 || !m2) return `${since} → ${until}`;
    const [y1, mo1, d1] = [Number(m1[1]), Number(m1[2]), Number(m1[3])];
    const [y2, mo2, d2] = [Number(m2[1]), Number(m2[2]), Number(m2[3])];
    const mon1 = SHORT_MONTHS_ES[mo1 - 1] || '';
    const mon2 = SHORT_MONTHS_ES[mo2 - 1] || '';
    if (y1 === y2 && mo1 === mo2) {
        return d1 === d2 ? `${d1} ${mon1} ${y1}` : `${d1}–${d2} ${mon1} ${y1}`;
    }
    if (y1 === y2) {
        return `${d1} ${mon1}–${d2} ${mon2} ${y1}`;
    }
    return `${d1} ${mon1} ${y1}–${d2} ${mon2} ${y2}`;
}

function formatShortAxisDateEs(ymd: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').slice(0, 10));
    if (!m) return String(ymd || '').slice(5);
    const mon = AXIS_MONTHS_ES[Number(m[2]) - 1] || m[2];
    return `${m[3]} ${mon}`;
}

function matchesSourceScope(item: MetaAdsWonDealItem, scope: SourceScope): boolean {
    if (scope === 'all') return true;
    const isMetaAds = item.origin_bucket ? item.origin_bucket === 'meta_ads' : Boolean(item.is_meta_ads);
    const isMetaOrSocial = item.origin_bucket
        ? item.origin_bucket === 'meta_ads' || item.origin_bucket === 'social'
        : Boolean(item.is_meta_source);

    if (scope === 'meta_ads') return isMetaAds;
    if (scope === 'meta_social') return isMetaOrSocial;
    return !isMetaOrSocial;
}

function matchesCohortScope(item: MetaAdsWonDealItem, scope: CohortScope, since: string): boolean {
    if (scope === 'all') return true;
    const itemCohort =
        item.cohort ||
        (item.created_date && since && item.created_date >= since ? 'same_period' : 'previous_period');
    return itemCohort === scope;
}

function OriginBadge({ item }: { item: MetaAdsWonDealItem }) {
    const bucket = item.origin_bucket || (item.is_meta_ads ? 'meta_ads' : item.is_meta_source ? 'social' : 'other');
    const label = item.source_label || item.source || 'Otros';

    if (bucket === 'meta_ads') {
        return (
            <div className="space-y-0.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-50 text-[#0081FB]">
                    Meta Ads · {label}
                </span>
                {item.campaign_label && (
                    <div className="text-[11px] text-slate-400 truncate max-w-[190px]" title={item.campaign_label}>
                        {item.campaign_label}
                    </div>
                )}
            </div>
        );
    }

    if (bucket === 'social') {
        return (
            <div className="space-y-0.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-violet-50 text-violet-700">
                    {label}
                </span>
                {item.campaign_label && (
                    <div className="text-[11px] text-slate-400 truncate max-w-[190px]" title={item.campaign_label}>
                        {item.campaign_label}
                    </div>
                )}
            </div>
        );
    }

    return <span className="text-xs text-slate-600 font-medium">{label}</span>;
}

export function PlanningAnalyticsTab({
    companyId,
    metaAdsAccounts,
    selectedAdAccountId,
    onOpenConnect,
}: PlanningAnalyticsTabProps) {
    const navigate = useNavigate();
    const initialRange = getMetaAdsPresetRange('mtd');

    const [subTab, setSubTab] = useState<AnalyticsSubTab>('overview');
    const [preset, setPreset] = useState<MetaAdsDatePreset>('mtd');
    const [since, setSince] = useState(initialRange.since);
    const [until, setUntil] = useState(initialRange.until);
    const [sourceScope, setSourceScope] = useState<SourceScope>('all');
    const [cohortScope, setCohortScope] = useState<CohortScope>('all');
    const [dateMenuOpen, setDateMenuOpen] = useState(false);
    const dateMenuRef = useRef<HTMLDivElement>(null);
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState<MetaAdsInsightsResponse | null>(null);

    useEffect(() => {
        if (!dateMenuOpen) return;
        const onClick = (e: MouseEvent) => {
            if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) {
                setDateMenuOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setDateMenuOpen(false);
        };
        window.addEventListener('mousedown', onClick);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('mousedown', onClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [dateMenuOpen]);

    const handleSelectPreset = (next: MetaAdsDatePreset) => {
        setPreset(next);
        if (next !== 'custom') {
            const range = getMetaAdsPresetRange(next);
            setSince(range.since);
            setUntil(range.until);
            setDateMenuOpen(false);
        }
    };

    const loadInsights = useCallback(async () => {
        if (!companyId || !since || !until) return;
        setLoading(true);
        try {
            const res = await metaAdsService.getInsights(companyId, {
                since,
                until,
                ad_account_id: selectedAdAccountId || undefined,
            });
            setData(res);
        } catch (err: any) {
            toast.error(err?.message || 'Error al cargar Estadísticas & Ads');
        } finally {
            setLoading(false);
        }
    }, [companyId, since, until, selectedAdAccountId]);

    useEffect(() => {
        loadInsights();
    }, [loadInsights]);

    const summary = data?.summary || {
        spend: 0,
        impressions: 0,
        reach: 0,
        clicks: 0,
        link_clicks: 0,
        meta_leads: 0,
        ctr: 0,
        cpc: 0,
        cpm: 0,
        cpl: 0,
    };

    const crm = data?.crm || {
        total_leads: 0,
        meta_sheet_leads: 0,
        won_deals: 0,
        won_closed_count: 0,
        won_client_count: 0,
        won_amount: 0,
        won_potential: 0,
        won_meta_deals: 0,
        won_meta_amount: 0,
        won_items: [],
        ai_cost_usd: 0,
        ai_calls: 0,
    };

    const rawDaily = data?.daily || [];
    const campaigns = data?.campaigns || [];
    const connected = Boolean(data?.connected || metaAdsAccounts.length > 0);
    const allWonItems = crm.won_items || [];

    const cohortSummary = useMemo(() => {
        if (crm.cohort_summary) return crm.cohort_summary;
        let sameDeals = 0;
        let sameAmt = 0;
        let prevDeals = 0;
        let prevAmt = 0;
        let metaAdsDeals = 0;
        let metaAdsAmt = 0;
        let socialDeals = 0;
        let socialAmt = 0;
        let otherDeals = 0;
        let otherAmt = 0;
        for (const item of allWonItems) {
            const isSame = item.cohort
                ? item.cohort === 'same_period'
                : Boolean(item.created_date && item.created_date >= since);
            if (isSame) {
                sameDeals++;
                sameAmt += item.amount || 0;
            } else {
                prevDeals++;
                prevAmt += item.amount || 0;
            }
            const bucket = item.origin_bucket || (item.is_meta_ads ? 'meta_ads' : item.is_meta_source ? 'social' : 'other');
            if (bucket === 'meta_ads') {
                metaAdsDeals++;
                metaAdsAmt += item.amount || 0;
            } else if (bucket === 'social') {
                socialDeals++;
                socialAmt += item.amount || 0;
            } else {
                otherDeals++;
                otherAmt += item.amount || 0;
            }
        }
        return {
            same_period_deals: sameDeals,
            same_period_amount: Number(sameAmt.toFixed(2)),
            previous_period_deals: prevDeals,
            previous_period_amount: Number(prevAmt.toFixed(2)),
            meta_ads_deals: metaAdsDeals,
            meta_ads_amount: Number(metaAdsAmt.toFixed(2)),
            social_deals: socialDeals,
            social_amount: Number(socialAmt.toFixed(2)),
            other_deals: otherDeals,
            other_amount: Number(otherAmt.toFixed(2)),
        };
    }, [crm.cohort_summary, allWonItems, since]);

    const filteredWonItems = useMemo(
        () =>
            allWonItems.filter(
                (item) => matchesSourceScope(item, sourceScope) && matchesCohortScope(item, cohortScope, since),
            ),
        [allWonItems, sourceScope, cohortScope, since],
    );

    const isFiltered = sourceScope !== 'all' || cohortScope !== 'all';
    const totalInvestment = Number((summary.spend + crm.ai_cost_usd).toFixed(2));

    const roiMetrics = useMemo(() => {
        if (!isFiltered && data?.roi) {
            return {
                revenue: data.roi.won_revenue,
                deals: data.roi.won_deals,
                closedCount: crm.won_closed_count ?? 0,
                clientCount: crm.won_client_count ?? 0,
                netProfit: data.roi.net_profit,
                roiPct: data.roi.roi_pct,
                roas: data.roi.roas,
                cac: data.roi.cac,
            };
        }
        const revenue = Number(filteredWonItems.reduce((acc, i) => acc + (Number(i.amount) || 0), 0).toFixed(2));
        const deals = filteredWonItems.length;
        const closedCount = filteredWonItems.filter((i) => i.status === 'Cerrado').length;
        const clientCount = filteredWonItems.filter((i) => i.status === 'Cliente').length;
        const netProfit = Number((revenue - totalInvestment).toFixed(2));
        const roiPct =
            totalInvestment > 0 ? Number((((revenue - totalInvestment) / totalInvestment) * 100).toFixed(1)) : null;
        const roas = summary.spend > 0 ? Number((revenue / summary.spend).toFixed(2)) : null;
        const cac = deals > 0 ? Number((totalInvestment / deals).toFixed(2)) : null;
        return { revenue, deals, closedCount, clientCount, netProfit, roiPct, roas, cac };
    }, [isFiltered, data?.roi, crm.won_closed_count, crm.won_client_count, filteredWonItems, totalInvestment, summary.spend]);

    // Sync daily chart bars with active source & cohort filter
    const dailyChartData = useMemo(() => {
        if (!isFiltered) return rawDaily;
        const wonByDay = new Map<string, { amount: number; count: number }>();
        for (const item of filteredWonItems) {
            const key = item.won_date;
            if (!key) continue;
            const prev = wonByDay.get(key) || { amount: 0, count: 0 };
            prev.amount = Number((prev.amount + (Number(item.amount) || 0)).toFixed(2));
            prev.count += 1;
            wonByDay.set(key, prev);
        }
        return rawDaily.map((pt) => {
            const match = wonByDay.get(pt.date);
            return {
                ...pt,
                won_amount: match ? match.amount : 0,
                won_deals: match ? match.count : 0,
            };
        });
    }, [isFiltered, rawDaily, filteredWonItems]);

    const openLeadInCrm = (leadId: string) => {
        navigate('/leads', { state: { leadId } });
    };

    const overviewSourcePills: Array<{ id: SourceScope; label: string }> = [
        { id: 'all', label: 'Todas las ventas CRM' },
        { id: 'meta_social', label: 'Meta y Redes Sociales' },
        { id: 'meta_ads', label: 'Solo Meta Ads' },
    ];

    const cohortPills: Array<{ id: CohortScope; label: string }> = [
        { id: 'all', label: 'Todos' },
        { id: 'same_period', label: 'Mismo período' },
        { id: 'previous_period', label: 'Período anterior' },
    ];

    const crmEnteredCount = crm.meta_sheet_leads || crm.total_leads;

    return (
        <div className="space-y-5 pb-24 md:pb-4">
            {/* TOP FOTO-4 HEADER: RENDIMIENTO COMERCIAL + DATE POPOVER */}
            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl sm:text-[22px] font-black tracking-tight text-slate-900">
                        Rendimiento comercial
                    </h2>

                    <div className="flex items-center gap-2 relative" ref={dateMenuRef}>
                        <button
                            type="button"
                            onClick={() => setDateMenuOpen((o) => !o)}
                            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs cursor-pointer transition"
                        >
                            <Calendar className="w-4 h-4 text-slate-500" />
                            <span>{formatRangeLabelEs(since, until)}</span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        </button>

                        <button
                            type="button"
                            onClick={loadInsights}
                            disabled={loading}
                            title="Actualizar datos"
                            className="p-2 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-600 shadow-2xs cursor-pointer transition"
                        >
                            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        </button>

                        {dateMenuOpen && (
                            <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-30 space-y-3">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Rango de fechas
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {PRESET_OPTIONS.map((opt) => {
                                        const active = preset === opt.id;
                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => handleSelectPreset(opt.id)}
                                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                                    active
                                                        ? 'bg-[#EFF6FF] text-[#1D4ED8] ring-1 ring-blue-200'
                                                        : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/60'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                                    <label className="block space-y-1">
                                        <span className="text-[10.5px] font-semibold text-slate-500">Desde</span>
                                        <input
                                            type="date"
                                            value={since}
                                            onChange={(e) => {
                                                setPreset('custom');
                                                setSince(e.target.value);
                                            }}
                                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                                        />
                                    </label>
                                    <label className="block space-y-1">
                                        <span className="text-[10.5px] font-semibold text-slate-500">Hasta</span>
                                        <input
                                            type="date"
                                            value={until}
                                            onChange={(e) => {
                                                setPreset('custom');
                                                setUntil(e.target.value);
                                            }}
                                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                                        />
                                    </label>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setDateMenuOpen(false)}
                                    className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition"
                                >
                                    Aplicar período
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* CLEAN FOTO-4 SUB-TAB BAR */}
                <div className="border-b border-slate-200/80 flex items-center gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {[
                        { id: 'overview' as AnalyticsSubTab, label: 'Resumen y ROI' },
                        { id: 'campaigns' as AnalyticsSubTab, label: 'Campañas Meta', count: campaigns.length },
                        { id: 'sales' as AnalyticsSubTab, label: 'Ventas y cohortes', count: crm.won_deals },
                    ].map((tab) => {
                        const active = subTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setSubTab(tab.id)}
                                className={`pb-2.5 text-[13px] whitespace-nowrap border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
                                    active
                                        ? 'text-[#1D4ED8] border-[#1D4ED8] font-bold'
                                        : 'text-slate-500 hover:text-slate-800 border-transparent font-medium'
                                }`}
                            >
                                <span>{tab.label}</span>
                                {typeof tab.count === 'number' && tab.count > 0 && (
                                    <span
                                        className={`text-[11px] font-semibold ${
                                            active ? 'text-[#1D4ED8]/80' : 'text-slate-400'
                                        }`}
                                    >
                                        ({tab.count})
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* UNCONNECTED BANNER */}
            {!loading && !connected && (
                <div className="bg-sky-50/70 border border-sky-200/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <MetaAdsIcon className="w-7 h-7 shrink-0" />
                        <div>
                            <p className="text-xs font-bold text-slate-900">
                                Conecta tu cuenta publicitaria Meta Ads para cruzar inversión con tus ventas cerradas
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                                Tus conexiones actuales y Metricool no se ven afectados. Mostrando datos CRM para {since} → {until}.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onOpenConnect}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0081FB] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Conectar Meta Ads
                    </button>
                </div>
            )}

            {/* META API WARNING */}
            {data?.meta_error && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900">
                    <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                            <strong>Meta API:</strong> {data.meta_error}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={onOpenConnect}
                        className="text-xs font-bold underline hover:text-amber-950 shrink-0"
                    >
                        Reconectar
                    </button>
                </div>
            )}

            {/* ══ SUB-VIEW 1: RESUMEN Y ROI (EXACT FOTO 4) ═══════════════════════════ */}
            {subTab === 'overview' && (
                <div className="space-y-4">
                    {/* FILTER STRIP: ORIGEN DROPDOWN + COHORTE PILLS */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <label htmlFor="overview-source-select" className="text-xs font-medium text-slate-500">
                                Origen:
                            </label>
                            <div className="relative">
                                <select
                                    id="overview-source-select"
                                    value={sourceScope}
                                    onChange={(e) => setSourceScope(e.target.value as SourceScope)}
                                    className="appearance-none pl-3.5 pr-8 py-1.5 rounded-xl border border-slate-200/90 bg-white text-xs font-semibold text-slate-800 shadow-2xs focus:outline-none focus:border-blue-400 cursor-pointer"
                                >
                                    {overviewSourcePills.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-xs font-medium text-slate-500">Cohorte:</span>
                            <div className="inline-flex items-center rounded-xl border border-slate-200/90 bg-white p-0.5 shadow-2xs overflow-x-auto max-w-full">
                                {cohortPills.map((opt) => {
                                    const active = cohortScope === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setCohortScope(opt.id)}
                                            className={`px-3 py-1 rounded-lg text-xs whitespace-nowrap transition cursor-pointer ${
                                                active
                                                    ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold ring-1 ring-inset ring-blue-200/80'
                                                    : 'text-slate-600 hover:text-slate-900 font-medium'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* UNIFIED SOFT FOTO-4 KPI STRIP */}
                    <div className="rounded-2xl bg-[#F4F7FC] border border-slate-200/70 px-5 sm:px-6 py-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x lg:divide-slate-200/80">
                            <div className="lg:pr-6">
                                <div className="text-xs font-medium text-slate-600">
                                    Resultado después de inversión
                                </div>
                                <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
                                    <span
                                        className={`text-3xl font-black tracking-tight tabular-nums ${
                                            roiMetrics.roiPct === null
                                                ? 'text-slate-800'
                                                : roiMetrics.netProfit >= 0
                                                  ? 'text-[#1D4ED8]'
                                                  : 'text-rose-600'
                                        }`}
                                    >
                                        {loading
                                            ? '…'
                                            : `${roiMetrics.netProfit >= 0 ? '+' : '-'}${fmtUsd(Math.abs(roiMetrics.netProfit))}`}
                                    </span>
                                    <span
                                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                                            roiMetrics.roiPct === null
                                                ? 'bg-slate-200/80 text-slate-700'
                                                : roiMetrics.netProfit >= 0
                                                  ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                                                  : 'bg-rose-100 text-rose-700'
                                        }`}
                                    >
                                        {roiMetrics.roiPct === null
                                            ? 'Sin gasto'
                                            : `${roiMetrics.roiPct >= 0 ? '+' : ''}${roiMetrics.roiPct}% ROI`}
                                    </span>
                                </div>
                            </div>

                            <div className="lg:px-6">
                                <div className="text-xs font-medium text-slate-600">Ventas ganadas</div>
                                <div className="flex items-baseline gap-2.5 mt-1.5">
                                    <span className="text-3xl font-black text-slate-900 tracking-tight tabular-nums">
                                        {loading ? '…' : fmtUsd(roiMetrics.revenue)}
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">
                                        {roiMetrics.deals} cierre{roiMetrics.deals === 1 ? '' : 's'}
                                    </span>
                                </div>
                            </div>

                            <div className="lg:px-6">
                                <div className="text-xs font-medium text-slate-600">Inversión total</div>
                                <div className="text-3xl font-black text-slate-900 tracking-tight tabular-nums mt-1.5">
                                    {loading ? '…' : fmtUsd(totalInvestment)}
                                </div>
                            </div>

                            <div className="lg:pl-6">
                                <div className="text-xs font-medium text-slate-600">Formularios Meta</div>
                                <div className="text-3xl font-black text-slate-900 tracking-tight tabular-nums mt-1.5">
                                    {loading ? '…' : summary.meta_leads.toLocaleString('en-US')}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 2-COLUMN FOTO-4 EXECUTIVE ROW: CHART + ORIGEN DE CIERRES | DE META ADS AL CRM */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                        {/* LEFT CARD: CHART + ORIGEN DE LOS CIERRES */}
                        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                                    <h3 className="text-base font-extrabold text-slate-900">
                                        Inversión y ventas ganadas
                                    </h3>

                                    <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-3 h-3 rounded-xs bg-[#22C55E]" />
                                            Ventas ganadas
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-4 h-0.5 bg-[#1D4ED8] rounded-full" />
                                            Inversión Meta Ads
                                        </span>
                                    </div>
                                </div>

                                {loading ? (
                                    <div className="h-[225px] flex items-center justify-center text-xs text-slate-400 gap-2">
                                        <Loader2 className="w-4 h-4 animate-spin" /> Cargando serie diaria…
                                    </div>
                                ) : dailyChartData.length === 0 ? (
                                    <div className="h-[225px] flex items-center justify-center text-xs text-slate-400">
                                        Sin actividad registrada entre {since} y {until}.
                                    </div>
                                ) : (
                                    <div className="h-[225px]">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <ComposedChart
                                                data={dailyChartData}
                                                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                                            >
                                                <defs>
                                                    <linearGradient id="spendCalmGrad" x1="0" y1="0" x2="0" y2="1">
                                                        <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.14} />
                                                        <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0} />
                                                    </linearGradient>
                                                </defs>
                                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f6" />
                                                <XAxis
                                                    dataKey="date"
                                                    minTickGap={22}
                                                    tick={{ fontSize: 11, fill: '#64748b' }}
                                                    tickFormatter={formatShortAxisDateEs}
                                                    axisLine={false}
                                                    tickLine={false}
                                                />
                                                <YAxis
                                                    tick={{ fontSize: 11, fill: '#64748b' }}
                                                    tickFormatter={(v) => `$${v}`}
                                                    axisLine={false}
                                                    tickLine={false}
                                                />
                                                <Tooltip
                                                    formatter={(value: any, name: any) => [
                                                        fmtUsd(Number(value) || 0),
                                                        name,
                                                    ]}
                                                />
                                                <Bar
                                                    dataKey="won_amount"
                                                    name="Ventas ganadas"
                                                    fill="#22C55E"
                                                    radius={[5, 5, 0, 0]}
                                                    maxBarSize={22}
                                                />
                                                <Area
                                                    type="monotone"
                                                    dataKey="spend"
                                                    name="Inversión Meta Ads"
                                                    stroke="#1D4ED8"
                                                    fill="url(#spendCalmGrad)"
                                                    strokeWidth={2}
                                                />
                                            </ComposedChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}
                            </div>

                            {/* ORIGEN DE LOS CIERRES */}
                            <div className="pt-4 border-t border-slate-100">
                                <h4 className="text-sm font-extrabold text-slate-900 mb-2">Origen de los cierres</h4>
                                <div className="space-y-1">
                                    {[
                                        {
                                            id: 'same_period' as CohortScope,
                                            label: 'Mismo período',
                                            amount: cohortSummary.same_period_amount,
                                            deals: cohortSummary.same_period_deals,
                                        },
                                        {
                                            id: 'previous_period' as CohortScope,
                                            label: 'Período anterior',
                                            amount: cohortSummary.previous_period_amount,
                                            deals: cohortSummary.previous_period_deals,
                                        },
                                    ].map((row) => {
                                        const active = cohortScope === row.id;
                                        return (
                                            <button
                                                key={row.id}
                                                type="button"
                                                onClick={() => setCohortScope(active ? 'all' : row.id)}
                                                className={`w-full px-3.5 py-2.5 rounded-xl grid grid-cols-12 items-center gap-2 text-left transition cursor-pointer ${
                                                    active
                                                        ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                                                        : 'hover:bg-slate-50 text-slate-700'
                                                }`}
                                            >
                                                <span className={`col-span-5 text-xs ${active ? 'font-bold' : 'font-medium'}`}>
                                                    {row.label}
                                                </span>
                                                <span
                                                    className={`col-span-4 text-right text-sm font-extrabold tabular-nums ${
                                                        active ? 'text-[#1D4ED8]' : 'text-slate-900'
                                                    }`}
                                                >
                                                    {fmtUsd(row.amount)}
                                                </span>
                                                <span
                                                    className={`col-span-3 text-right text-xs ${
                                                        active ? 'text-[#1D4ED8] font-semibold' : 'text-slate-400'
                                                    }`}
                                                >
                                                    {row.deals} cierre{row.deals === 1 ? '' : 's'}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* RIGHT CARD: DE META ADS AL CRM */}
                        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
                            <div>
                                <h3 className="text-base font-extrabold text-slate-900 mb-5">De Meta Ads al CRM</h3>

                                <div className="relative pl-7 space-y-3.5">
                                    <div className="absolute left-[7px] top-2.5 bottom-3 w-px bg-slate-300/90" />

                                    {[
                                        { label: 'Impresiones', value: summary.impressions, highlight: false },
                                        { label: 'Clics', value: summary.clicks, highlight: false },
                                        { label: 'Formularios', value: summary.meta_leads, highlight: false },
                                        { label: 'Leads ingresados al CRM', value: crmEnteredCount, highlight: false },
                                        { label: 'Ventas ganadas', value: roiMetrics.deals, highlight: true },
                                    ].map((step, idx, arr) => (
                                        <div
                                            key={step.label}
                                            onClick={step.highlight ? () => setSubTab('sales') : undefined}
                                            className={`relative flex items-center justify-between gap-3 ${
                                                idx < arr.length - 1 ? 'pb-3 border-b border-slate-100' : 'pt-0.5'
                                            } ${step.highlight ? 'cursor-pointer hover:opacity-85 transition' : ''}`}
                                        >
                                            <span
                                                className={`absolute -left-7 w-3.5 h-3.5 rounded-full border-2 ${
                                                    step.highlight
                                                        ? 'bg-[#1D4ED8] border-[#1D4ED8]'
                                                        : 'bg-white border-slate-400/80'
                                                }`}
                                            />
                                            <span
                                                className={`text-[13px] ${
                                                    step.highlight
                                                        ? 'font-bold text-[#1D4ED8]'
                                                        : 'font-medium text-slate-700'
                                                }`}
                                            >
                                                {step.label}
                                            </span>
                                            <span
                                                className={`text-sm tabular-nums ${
                                                    step.highlight
                                                        ? 'font-black text-[#1D4ED8]'
                                                        : 'font-extrabold text-slate-900'
                                                }`}
                                            >
                                                {step.value.toLocaleString('en-US')}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                                <div>
                                    <div className="text-xs font-medium text-slate-500">Alcance único</div>
                                    <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                                        {summary.reach.toLocaleString('en-US')}
                                    </div>
                                </div>
                                <div className="pl-4 border-l border-slate-100">
                                    <div className="text-xs font-medium text-slate-500">CTR</div>
                                    <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                                        {summary.ctr}%
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ══ SUB-VIEW 2: CAMPAÑAS META ══════════════════════════════════════════ */}
            {subTab === 'campaigns' && (
                <MetaCampaignsView
                    companyId={companyId}
                    campaigns={campaigns}
                    summary={summary}
                    winner={data?.campaign_winner}
                    unattributedCrm={data?.unattributed_crm}
                    wonItems={allWonItems}
                    connected={connected}
                    loading={loading}
                    since={since}
                    until={until}
                    accountName={data?.active_account?.account_name}
                    selectedAdAccountId={selectedAdAccountId}
                    onOpenConnect={onOpenConnect}
                    onOpenLead={openLeadInCrm}
                />
            )}

            {/* ══ SUB-VIEW 3: VENTAS Y COHORTES CRM ════════════════════════════════ */}
            {subTab === 'sales' && (
                <div className="space-y-5">
                    {/* UNIFIED SOFT FOTO-4 COHORT STRIP */}
                    <div className="rounded-2xl bg-[#F4F7FC] border border-slate-200/70 px-5 sm:px-6 py-5">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-0 md:divide-x md:divide-slate-200/80">
                            <div className="md:pr-6">
                                <div className="text-xs font-medium text-slate-600">
                                    Ingresaron y cerraron en este período
                                </div>
                                <div className="flex items-baseline gap-2.5 mt-1.5">
                                    <span className="text-3xl font-black text-[#1D4ED8] tracking-tight tabular-nums">
                                        {fmtUsd(cohortSummary.same_period_amount)}
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">
                                        {cohortSummary.same_period_deals} cierre(s)
                                    </span>
                                </div>
                            </div>

                            <div className="md:px-6">
                                <div className="text-xs font-medium text-slate-600">
                                    De período anterior · cerrados aquí
                                </div>
                                <div className="flex items-baseline gap-2.5 mt-1.5">
                                    <span className="text-3xl font-black text-slate-900 tracking-tight tabular-nums">
                                        {fmtUsd(cohortSummary.previous_period_amount)}
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">
                                        {cohortSummary.previous_period_deals} cierre(s)
                                    </span>
                                </div>
                            </div>

                            <div className="md:pl-6">
                                <div className="text-xs font-medium text-slate-600">
                                    Atribución Meta Ads y Redes
                                </div>
                                <div className="text-3xl font-black text-slate-900 tracking-tight tabular-nums mt-1.5">
                                    {fmtUsd(cohortSummary.meta_ads_amount + cohortSummary.social_amount)}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                    Meta Ads: {cohortSummary.meta_ads_deals} · Redes: {cohortSummary.social_deals} · Otros: {cohortSummary.other_deals}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* AUDIT FILTERS + PRECISION TABLE */}
                    <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
                        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Auditoría Exacta de Ventas Ganadas (Cerrado / Cliente)
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Fecha de ingreso real al CRM, fecha de cierre, días de maduración y origen exacto · Clic en un lead para abrirlo
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100">
                                    {[
                                        { id: 'all' as SourceScope, label: 'Todos' },
                                        { id: 'meta_social' as SourceScope, label: 'Meta y Redes' },
                                        { id: 'meta_ads' as SourceScope, label: 'Solo Meta Ads' },
                                        { id: 'other' as SourceScope, label: 'Otros CRM' },
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setSourceScope(opt.id)}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                                                sourceScope === opt.id
                                                    ? 'bg-white text-slate-900 shadow-2xs'
                                                    : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100">
                                    {cohortPills.map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setCohortScope(opt.id)}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                                                cohortScope === opt.id
                                                    ? 'bg-white text-slate-900 shadow-2xs'
                                                    : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                        <th className="py-3 px-6">Lead / Empresa</th>
                                        <th className="py-3 px-4">Ingreso CRM</th>
                                        <th className="py-3 px-4">Fecha Cierre</th>
                                        <th className="py-3 px-4">Cohorte / Ciclo</th>
                                        <th className="py-3 px-4">Origen Exacto</th>
                                        <th className="py-3 px-4">Estado</th>
                                        <th className="py-3 px-4 text-right">Cierre Real</th>
                                        <th className="py-3 px-6 text-right">Ficha</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs">
                                    {filteredWonItems.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="py-12 text-center text-slate-400">
                                                No hay ventas ganadas que coincidan con este filtro de origen o cohorte.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredWonItems.map((item) => {
                                            const isSamePeriod = item.cohort
                                                ? item.cohort === 'same_period'
                                                : Boolean(item.created_date && item.created_date >= since);
                                            return (
                                                <tr
                                                    key={item.id}
                                                    onClick={() => openLeadInCrm(item.id)}
                                                    className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                                                >
                                                    <td className="py-3.5 px-6">
                                                        <div className="font-semibold text-slate-900">{item.name}</div>
                                                        <div className="text-[11px] text-slate-500">
                                                            {item.company_name || 'Sin empresa'}
                                                            {item.advisor_name ? ` · ${item.advisor_name}` : ''}
                                                        </div>
                                                    </td>
                                                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                                        {item.created_date || '—'}
                                                    </td>
                                                    <td className="py-3.5 px-4 font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                                                        {item.won_date || '—'}
                                                    </td>
                                                    <td className="py-3.5 px-4 whitespace-nowrap">
                                                        <span
                                                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                                                isSamePeriod
                                                                    ? 'bg-emerald-50 text-emerald-700'
                                                                    : 'bg-amber-50 text-amber-800'
                                                            }`}
                                                        >
                                                            {isSamePeriod ? 'Mismo período' : 'Mes anterior'}
                                                            {typeof item.days_to_close === 'number'
                                                                ? ` · ${item.days_to_close}d`
                                                                : ''}
                                                        </span>
                                                    </td>
                                                    <td className="py-3.5 px-4">
                                                        <OriginBadge item={item} />
                                                    </td>
                                                    <td className="py-3.5 px-4">
                                                        <span
                                                            className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                                                item.status === 'Cliente'
                                                                    ? 'bg-emerald-50 text-emerald-700'
                                                                    : 'bg-teal-50 text-teal-700'
                                                            }`}
                                                        >
                                                            {item.status}
                                                        </span>
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-bold text-emerald-700 whitespace-nowrap">
                                                        {fmtUsd(item.amount)}
                                                    </td>
                                                    <td className="py-3.5 px-6 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                openLeadInCrm(item.id);
                                                            }}
                                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4449AA] hover:underline"
                                                        >
                                                            Abrir <ExternalLink className="w-3 h-3" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                                {filteredWonItems.length > 0 && (
                                    <tfoot>
                                        <tr className="bg-slate-50/80 border-t border-slate-200 text-xs font-bold text-slate-900">
                                            <td className="py-3 px-6" colSpan={6}>
                                                Total filtrado ({filteredWonItems.length} cierre{filteredWonItems.length === 1 ? '' : 's'})
                                            </td>
                                            <td className="py-3 px-4 text-right text-emerald-700">
                                                {fmtUsd(roiMetrics.revenue)}
                                            </td>
                                            <td className="py-3 px-6" />
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
