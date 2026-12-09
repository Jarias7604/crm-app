import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/queryClient';
import {
    AlertCircle,
    AlertTriangle,
    ArrowUpRight,
    Calendar,
    ChevronDown,
    ChevronUp,
    Copy,
    ExternalLink,
    Loader2,
    Pause,
    Play,
    Plus,
    Radio,
    RefreshCw,
    ShieldAlert,
    ShieldCheck,
    Sparkles,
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
    type MetaAdsCampaignPoint,
    type MetaAdsDatePreset,
    type MetaAdsInsightsResponse,
    type MetaAdsWonDealItem,
    type MetaRecommendationsResponse,
} from '../../services/social/metaAdsService';
import type { SocialAccount } from '../../services/social/socialPublishService';
import { CampaignDetailSheet, CampaignThumbnail } from './CampaignDetailSheet';
import { ModernSelect } from '../ui/ModernSelect';
import { MetaCampaignLauncherModal, type MetaLauncherInitialTarget } from './MetaCampaignLauncherModal';
import { MetaCampaignsView } from './MetaCampaignsView';
import { MetaCapiModal } from './MetaCapiModal';
import { MetaGuardrailModal } from './MetaGuardrailModal';
import { MetaRecommendationsPanel } from './MetaRecommendationsPanel';
import {
    classifyCreativeRecommendation,
    consumeCreativeMetaHandoff,
} from './metaCreativeBridge';
import {
    buildInvestmentBreakdown,
    buildToggleResultMessage,
    canManageMetaAdsRole,
    computeCampaignHealthAlerts,
    fmtCompactMetric,
    formatCampaignBudgetSummary,
    formatDeltaPill,
    formatMonitorHeartbeat,
    getStatusMeta,
} from './campaignDisplayUtils';
import { MetaAdsIcon } from './SocialBrandKit';
import { InfoHint } from '../InfoHint';
import { useAuth } from '../../auth/AuthProvider';

interface PlanningAnalyticsTabProps {
    companyId: string;
    metaAdsAccounts: SocialAccount[];
    selectedAdAccountId?: string;
    preferredPageId?: string;
    initialSubTab?: AnalyticsSubTab;
    agencyScoped?: boolean;
    maxDailyBudgetUsd?: number | null;
    onCampaignsLoaded?: (campaigns: MetaAdsCampaignPoint[]) => void;
    onOpenConnect: () => void;
}

type AnalyticsSubTab = 'overview' | 'campaigns' | 'recommendations' | 'sales';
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
    preferredPageId,
    initialSubTab,
    agencyScoped = false,
    maxDailyBudgetUsd = null,
    onCampaignsLoaded,
    onOpenConnect,
}: PlanningAnalyticsTabProps) {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { profile } = useAuth();
    const queryClient = useQueryClient();
    const initialRange = useMemo(() => getMetaAdsPresetRange('mtd'), []);

    const [subTab, setSubTab] = useState<AnalyticsSubTab>(
        agencyScoped
            ? initialSubTab === 'recommendations'
                ? 'recommendations'
                : 'campaigns'
            : initialSubTab || 'overview',
    );

    useEffect(() => {
        if (agencyScoped) {
            if (initialSubTab === 'recommendations' || initialSubTab === 'campaigns') {
                setSubTab(initialSubTab);
            } else {
                setSubTab('campaigns');
            }
            return;
        }
        if (initialSubTab) setSubTab(initialSubTab);
    }, [initialSubTab, agencyScoped]);
    const [preset, setPreset] = useState<MetaAdsDatePreset>('mtd');
    const [since, setSince] = useState(initialRange.since);
    const [until, setUntil] = useState(initialRange.until);
    const [draftSince, setDraftSince] = useState(initialRange.since);
    const [draftUntil, setDraftUntil] = useState(initialRange.until);
    const [sourceScope, setSourceScope] = useState<SourceScope>('meta_ads');
    const [cohortScope, setCohortScope] = useState<CohortScope>('all');
    const [expandedQualityPanel, setExpandedQualityPanel] = useState<'none' | 'uncontacted' | 'erroneous'>('none');
    const [dateMenuOpen, setDateMenuOpen] = useState(false);
    const dateMenuRef = useRef<HTMLDivElement>(null);
    const [guardrailModalOpen, setGuardrailModalOpen] = useState(false);
    const [capiModalOpen, setCapiModalOpen] = useState(false);
    const [overviewSelectedCampaignId, setOverviewSelectedCampaignId] = useState<string | null>(null);
    const [overviewTogglingId, setOverviewTogglingId] = useState<string | null>(null);
    const [relayModalOpen, setRelayModalOpen] = useState(false);
    const [relaySourceCampaign, setRelaySourceCampaign] = useState<MetaAdsCampaignPoint | null>(null);
    const [launcherTarget, setLauncherTarget] = useState<MetaLauncherInitialTarget | null>(null);

    const handleOpenCreativeRecommendationLauncher = useCallback(
        (camp: MetaAdsCampaignPoint, rec: { title: string; rule_code?: string; meta_recommendation_type?: string | null; summary?: string; action_type?: string }, adSetId?: string) => {
            const recKind = classifyCreativeRecommendation(rec) || 'reel_9_16';
            setOverviewSelectedCampaignId(null);
            setRelaySourceCampaign(null);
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
            setRelayModalOpen(true);
        },
        [],
    );

    // Consume 1-click Creative Agent → Meta Ads ($0 extra) handoff when arriving from /creative-agent
    useEffect(() => {
        if (!companyId) return;
        const fromCreativeId = searchParams.get('from_creative');
        if (!fromCreativeId) return;
        const handoff = consumeCreativeMetaHandoff(companyId, fromCreativeId);
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('from_creative');
        setSearchParams(nextParams, { replace: true });
        if (!handoff) return;

        setSubTab('campaigns');
        setRelaySourceCampaign(null);
        setLauncherTarget({
            mode: 'existing_budget',
            campaignId: handoff.sourceCampaignId || '',
            campaignName: handoff.sourceCampaignName || '',
            fromCreativeAgent: true,
            creativeJobId: handoff.creativeJobId,
            headline: handoff.headline || undefined,
            primaryText: handoff.primaryText || undefined,
            cta: handoff.cta,
            mediaUrl: handoff.carouselUrls && handoff.carouselUrls.length >= 2 ? undefined : handoff.mediaUrl,
            mediaType: handoff.mediaType,
            mediaLabel: handoff.mediaLabel,
            carouselUrls: handoff.carouselUrls,
        });
        setRelayModalOpen(true);
    }, [companyId, searchParams, setSearchParams]);

    useEffect(() => {
        if (!dateMenuOpen) return;
        setDraftSince(since);
        setDraftUntil(until);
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
    }, [dateMenuOpen, since, until]);

    const handleSelectPreset = (next: MetaAdsDatePreset) => {
        setPreset(next);
        if (next !== 'custom') {
            const range = getMetaAdsPresetRange(next);
            setSince(range.since);
            setUntil(range.until);
            setDraftSince(range.since);
            setDraftUntil(range.until);
            setDateMenuOpen(false);
        }
    };

    const adAccCacheKey = selectedAdAccountId || 'default';
    const forceRefreshNextRef = useRef(false);
    const insightsQuery = useQuery<MetaAdsInsightsResponse>({
        queryKey: queryKeys.marketing.metaInsights(companyId, adAccCacheKey, since, until),
        enabled: Boolean(companyId && since && until),
        staleTime: 2 * 60 * 1000,
        queryFn: () => {
            const force = forceRefreshNextRef.current;
            forceRefreshNextRef.current = false;
            return metaAdsService.getInsights(companyId, {
                since,
                until,
                ad_account_id: selectedAdAccountId || undefined,
                force_refresh: force,
            });
        },
    });

    const data = insightsQuery.data ?? null;
    const loading = insightsQuery.isLoading || insightsQuery.isFetching;

    useEffect(() => {
        if (insightsQuery.isError) {
            toast.error((insightsQuery.error as any)?.message || 'Error al cargar Estadísticas & Ads');
        }
    }, [insightsQuery.isError, insightsQuery.error]);

    const recsQuery = useQuery<MetaRecommendationsResponse>({
        queryKey: queryKeys.marketing.metaRecommendations(companyId, adAccCacheKey, since, until),
        enabled: Boolean(companyId && since && until && (metaAdsAccounts.length > 0 || data?.connected)),
        staleTime: 2 * 60 * 1000,
        queryFn: () =>
            metaAdsService.getRecommendations(companyId, {
                since,
                until,
                ad_account_id: selectedAdAccountId || undefined,
            }),
    });

    const recsData = recsQuery.data ?? null;
    const recsLoading = recsQuery.isLoading || recsQuery.isFetching;

    const loadInsights = useCallback(async () => {
        if (!companyId) return;
        forceRefreshNextRef.current = true;
        await queryClient.invalidateQueries({
            queryKey: queryKeys.marketing.metaInsights(companyId, adAccCacheKey, since, until),
        });
    }, [companyId, adAccCacheKey, since, until, queryClient]);

    const loadRecommendations = useCallback(async () => {
        if (!companyId) return;
        await queryClient.invalidateQueries({
            queryKey: queryKeys.marketing.metaRecommendations(companyId, adAccCacheKey, since, until),
        });
    }, [companyId, adAccCacheKey, since, until, queryClient]);

    const refreshAll = useCallback(() => {
        loadInsights();
        loadRecommendations();
    }, [loadInsights, loadRecommendations]);

    const summary = data?.summary || {
        spend: 0,
        impressions: 0,
        reach: 0,
        frequency: 0,
        clicks: 0,
        link_clicks: 0,
        meta_leads: 0,
        ctr: 0,
        cpc: 0,
        cpm: 0,
        cpl: 0,
        lead_campaigns_spend: 0,
        lead_campaigns_cpl: 0,
        other_campaigns_spend: 0,
    };

    const crm = data?.crm || {
        total_leads: 0,
        meta_sheet_leads: 0,
        meta_ads_leads: 0,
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

    const metaQuality = useMemo(
        () =>
            crm.meta_lead_quality || {
                total_leads: crm.meta_ads_leads || crm.meta_sheet_leads || 0,
                valid_leads: crm.meta_ads_leads || crm.meta_sheet_leads || 0,
                erroneous_leads: 0,
                erroneous_rate_pct: 0,
                uncontacted_leads: 0,
                active_pipeline_leads: 0,
                open_leads: 0,
                open_pipeline_amount: 0,
                active_pipeline_amount: 0,
                lost_leads: 0,
                won_leads: 0,
                won_amount: 0,
                close_rate_total_pct: 0,
                close_rate_valid_pct: 0,
                effective_valid_cpl: null,
                estimated_erroneous_spend: 0,
                erroneous_items: [],
                status_counts: {},
                bucket_lead_ids: {
                    active_pipeline: [],
                    uncontacted: [],
                    erroneous: [],
                    lost: [],
                    won: [],
                },
                uncontacted_items: [],
                uncontacted_by_advisor: [],
            },
        [crm.meta_lead_quality, crm.meta_ads_leads, crm.meta_sheet_leads],
    );

    const rawDaily = data?.daily || [];
    const campaigns = data?.campaigns || [];
    const connected = Boolean(data?.connected || metaAdsAccounts.length > 0);
    const allWonItems = crm.won_items || [];
    const effectiveAgencyScoped = Boolean(agencyScoped || data?.agency_scoped);
    const effectiveMaxDailyBudgetUsd =
        typeof data?.agency_scope?.max_daily_budget_usd === 'number'
            ? data.agency_scope.max_daily_budget_usd
            : maxDailyBudgetUsd;

    useEffect(() => {
        if (effectiveAgencyScoped && (subTab === 'overview' || subTab === 'sales')) {
            setSubTab('campaigns');
        }
    }, [effectiveAgencyScoped, subTab]);

    useEffect(() => {
        if (onCampaignsLoaded && campaigns.length > 0) {
            onCampaignsLoaded(campaigns);
        }
    }, [campaigns, onCampaignsLoaded]);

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

    const scopedCohortSummary = useMemo(() => {
        if (sourceScope === 'all') {
            return {
                same_period_deals: cohortSummary.same_period_deals,
                same_period_amount: cohortSummary.same_period_amount,
                previous_period_deals: cohortSummary.previous_period_deals,
                previous_period_amount: cohortSummary.previous_period_amount,
            };
        }
        let sameDeals = 0;
        let sameAmt = 0;
        let prevDeals = 0;
        let prevAmt = 0;
        for (const item of allWonItems) {
            if (!matchesSourceScope(item, sourceScope)) continue;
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
        }
        return {
            same_period_deals: sameDeals,
            same_period_amount: Number(sameAmt.toFixed(2)),
            previous_period_deals: prevDeals,
            previous_period_amount: Number(prevAmt.toFixed(2)),
        };
    }, [sourceScope, cohortSummary, allWonItems, since]);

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

    const openLeadBucketInCrm = (leadIds: string[] | undefined, label: string) => {
        if (!leadIds || leadIds.length === 0) return;
        navigate('/leads', {
            state: {
                leadIds,
                marketingFilterLabel: `${label} · ${formatRangeLabelEs(since, until)}`,
                _t: Date.now(),
            },
        });
    };

    const copyUncontactedPressureSummary = async () => {
        const total = metaQuality.total_leads || 0;
        const count = metaQuality.uncontacted_leads || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const lines = [
            `⚠️ Meta Ads (${formatRangeLabelEs(since, until)}): ${count} leads SIN CONTACTAR (${pct}% de ${total}).`,
        ];
        const advisors = metaQuality.uncontacted_by_advisor || [];
        if (advisors.length > 0) {
            lines.push('Pendientes por asesor:');
            for (const adv of advisors) {
                lines.push(`• ${adv.advisor_name}: ${adv.count} lead${adv.count === 1 ? '' : 's'}`);
            }
        }
        try {
            await navigator.clipboard.writeText(lines.join('\n'));
            toast.success('Resumen copiado para enviar por WhatsApp al equipo');
        } catch {
            toast.error('No se pudo copiar al portapapeles');
        }
    };

    const overviewSourcePills: Array<{ id: SourceScope; label: string }> = [
        { id: 'meta_ads', label: 'Solo Meta Ads' },
        { id: 'meta_social', label: 'Meta y Redes Sociales' },
        { id: 'all', label: 'Todas las ventas CRM' },
    ];

    const cohortPills: Array<{ id: CohortScope; label: string }> = [
        { id: 'all', label: 'Todos' },
        { id: 'same_period', label: 'Mismo período' },
        { id: 'previous_period', label: 'Período anterior' },
    ];

    const crmMetaEnteredCount = metaQuality.total_leads || crm.meta_ads_leads || crm.meta_sheet_leads;
    const leadCampaignSpend = summary.lead_campaigns_spend || summary.spend;
    const otherCampaignSpend = summary.other_campaigns_spend || 0;
    const leadCpl = summary.lead_campaigns_cpl || summary.cpl;

    // In "De Meta Ads al CRM", never count "Otros" CRM deals inside the ad funnel.
    const metaFunnelWonDeals =
        sourceScope === 'meta_social' ? cohortSummary.meta_ads_deals + cohortSummary.social_deals : cohortSummary.meta_ads_deals;
    const metaFunnelCloseRatePct =
        metaQuality.valid_leads > 0
            ? Number(((metaFunnelWonDeals / metaQuality.valid_leads) * 100).toFixed(1))
            : crmMetaEnteredCount > 0
              ? Number(((metaFunnelWonDeals / crmMetaEnteredCount) * 100).toFixed(1))
              : 0;
    const outsideMetaDeals = Math.max(0, roiMetrics.deals - metaFunnelWonDeals);

    const comp = data?.comparison;
    const wonDeltaPct =
        sourceScope === 'meta_ads'
            ? comp?.deltas?.won_amount_meta_ads_pct
            : sourceScope === 'meta_social'
              ? comp?.deltas?.won_amount_meta_social_pct
              : comp?.deltas?.won_amount_all_pct;
    const wonDeltaPill = cohortScope === 'all' ? formatDeltaPill(wonDeltaPct) : null;
    const spendDeltaPill = formatDeltaPill(comp?.deltas?.spend_pct, { invertColor: true });
    const leadsDeltaPill = formatDeltaPill(comp?.deltas?.meta_leads_pct);
    const prevRangeShort = comp?.since && comp?.until ? formatRangeLabelEs(comp.since, comp.until) : null;
    const dateAnomalyCount = filteredWonItems.filter((i) => i.has_date_anomaly).length;
    const metaCac =
        cohortSummary.meta_ads_deals > 0
            ? Number((totalInvestment / cohortSummary.meta_ads_deals).toFixed(2))
            : null;

    const guardrailRule = data?.guardrail_rule || null;
    const guardrailEvents = useMemo(() => data?.guardrail_events || [], [data?.guardrail_events]);
    const unackedGuardrailEvents = useMemo(
        () => guardrailEvents.filter((e) => !e.acknowledged_at),
        [guardrailEvents],
    );
    const overviewSelectedCampaign = useMemo(
        () =>
            overviewSelectedCampaignId
                ? campaigns.find((c) => c.campaign_id === overviewSelectedCampaignId) ?? null
                : null,
        [campaigns, overviewSelectedCampaignId],
    );
    const setOverviewSelectedCampaign = useCallback(
        (c: MetaAdsCampaignPoint | null) => setOverviewSelectedCampaignId(c?.campaign_id ?? null),
        [],
    );
    const canManageMetaAds =
        typeof data?.can_manage_meta_ads === 'boolean'
            ? data.can_manage_meta_ads
            : canManageMetaAdsRole(profile?.role, profile?.is_platform_owner);

    // Avoid re-rendering the entire 2,600-line analytics tree + Recharts charts every 60s
    const monitorStatus = formatMonitorHeartbeat(data?.monitor_heartbeat, Date.now());
    const investmentBreakdown = buildInvestmentBreakdown({
        totalInvestment,
        metaSpend: summary.spend,
        leadSpend: summary.lead_campaigns_spend || summary.spend,
        otherSpend: summary.other_campaigns_spend || 0,
        aiCost: crm.ai_cost_usd,
    });
    const overviewHealthAlerts = useMemo(
        () =>
            connected
                ? computeCampaignHealthAlerts(campaigns, {
                      maxCplUsd: guardrailRule?.max_cpl_usd ?? 18,
                      minSpendForCplUsd: guardrailRule?.min_spend_for_cpl_usd ?? 20,
                      dailyTolerancePct: guardrailRule?.daily_budget_tolerance_pct ?? 120,
                  }).filter(
                      (a) =>
                          a.type === 'lifetime_end_rush' ||
                          a.type === 'daily_overspend' ||
                          a.type === 'high_cpl_spike' ||
                          a.type === 'delivery_issue' ||
                          a.type === 'active_no_delivery',
                  )
                : [],
        [campaigns, connected, guardrailRule],
    );

    const clickToLeadPct = useMemo(() => {
        const denom = summary.link_clicks > 0 ? summary.link_clicks : summary.clicks;
        return denom > 0 && summary.meta_leads > 0
            ? Number(((summary.meta_leads / denom) * 100).toFixed(2))
            : 0;
    }, [summary.link_clicks, summary.clicks, summary.meta_leads]);

    const handleOverviewToggleCampaign = async (
        c: MetaAdsCampaignPoint,
        forceStatus?: 'ACTIVE' | 'PAUSED',
    ) => {
        if (!companyId || !/^\d+$/.test(c.campaign_id)) return;
        if (!canManageMetaAds) {
            toast.error('Solo un administrador puede pausar o activar campañas en Meta.');
            return;
        }
        const nextStatus = forceStatus || (c.normalized_status === 'active' ? 'PAUSED' : 'ACTIVE');
        const actionVerb = nextStatus === 'PAUSED' ? 'pausar' : 'activar';
        if (!window.confirm(`¿Seguro que deseas ${actionVerb} la campaña "${c.campaign_name}" en Meta Ads?`)) {
            return;
        }
        setOverviewTogglingId(c.campaign_id);
        try {
            const res = await metaAdsService.toggleCampaignStatus(companyId, {
                campaign_id: c.campaign_id,
                status: nextStatus,
                ad_account_id: selectedAdAccountId,
            });
            const msg = buildToggleResultMessage(c.campaign_name, nextStatus, res);
            if (msg.warn) toast(msg.text, { icon: '⚠️', duration: 8000 });
            else toast.success(msg.text);
            refreshAll();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo cambiar el estado en Meta');
            if (err?.needs_write_permission) onOpenConnect();
        } finally {
            setOverviewTogglingId(null);
        }
    };

    return (
        <div className="space-y-5 pb-24 md:pb-4">
            {/* TOP FOTO-4 HEADER: RENDIMIENTO COMERCIAL + DATE POPOVER */}
            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl sm:text-[22px] font-black tracking-tight text-[#032D60]">
                            {effectiveAgencyScoped ? 'Campañas Meta Ads' : 'Rendimiento comercial'}
                        </h2>
                        {effectiveAgencyScoped && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEF5FC] border border-[#C6DEF7] text-[#032D60] text-[11px] font-semibold">
                                <ShieldCheck className="w-3.5 h-3.5 text-[#0176D3]" />
                                {typeof effectiveMaxDailyBudgetUsd === 'number'
                                    ? `Tope diario: $${effectiveMaxDailyBudgetUsd}/día`
                                    : 'Espacio aislado'}
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 relative" ref={dateMenuRef}>
                        {connected && typeof recsData?.summary?.opportunity_score === 'number' && (
                            <button
                                type="button"
                                onClick={() => setSubTab('recommendations')}
                                title="Puntuación de oportunidad oficial de Meta Ads — clic para ver recomendaciones"
                                data-testid="header-meta-opportunity-score"
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-2xs cursor-pointer transition tabular-nums ${
                                    recsData.summary.opportunity_score >= 85
                                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/70'
                                        : recsData.summary.opportunity_score >= 70
                                          ? 'border-[#C6DEF7] bg-[#EEF5FC] text-[#0176D3] hover:bg-[#E1EFFB]'
                                          : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100/70'
                                }`}
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Score Meta: {recsData.summary.opportunity_score}/100</span>
                                {(recsData.summary.potential_score_lift || 0) > 0 && (
                                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">
                                        +{Math.round(recsData.summary.potential_score_lift || 0)}
                                    </span>
                                )}
                            </button>
                        )}
                        {!effectiveAgencyScoped && connected && (
                            <button
                                type="button"
                                onClick={() => setCapiModalOpen(true)}
                                title="Meta Conversions API (CAPI) para CRM — envía leads calificados y cierres de regreso a Meta"
                                data-testid="header-capi-status-chip"
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-2xs cursor-pointer transition ${
                                    data?.capi_status?.enabled
                                        ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/70'
                                        : 'border-[#C6DEF7] bg-[#EEF5FC]/80 text-[#032D60] hover:bg-[#D8EAFA]'
                                }`}
                            >
                                <Radio className="w-3.5 h-3.5" />
                                <span>
                                    {data?.capi_status?.enabled
                                        ? data.capi_status.is_test_mode
                                            ? 'CAPI: Prueba'
                                            : 'CAPI: Activo'
                                        : 'CAPI CRM'}
                                </span>
                            </button>
                        )}
                        {!effectiveAgencyScoped && connected && (
                            <button
                                type="button"
                                onClick={() => setGuardrailModalOpen(true)}
                                title="Configurar monitor automático de presupuesto y CPL máximo"
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-2xs cursor-pointer transition ${
                                    guardrailRule?.enabled === false
                                        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100/70'
                                        : 'border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/70'
                                }`}
                            >
                                {guardrailRule?.enabled === false ? (
                                    <ShieldAlert className="w-3.5 h-3.5" />
                                ) : (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                )}
                                <span>
                                    {guardrailRule?.enabled === false
                                        ? 'Protección pausada'
                                        : `Protección: CPL ≤ $${guardrailRule?.max_cpl_usd ?? 18}`}
                                </span>
                                {unackedGuardrailEvents.length > 0 && (
                                    <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                                        {unackedGuardrailEvents.length}
                                    </span>
                                )}
                            </button>
                        )}
                        {!effectiveAgencyScoped && connected && guardrailRule?.enabled !== false && (
                            <button
                                type="button"
                                onClick={() => setGuardrailModalOpen(true)}
                                title={monitorStatus.detail}
                                data-testid="monitor-heartbeat-chip"
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-[11px] font-semibold shadow-2xs cursor-pointer transition ${
                                    monitorStatus.tone === 'ok'
                                        ? 'border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50'
                                        : monitorStatus.tone === 'late'
                                          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100/70'
                                          : 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100/70'
                                }`}
                            >
                                <span
                                    className={`w-2 h-2 rounded-full ${
                                        monitorStatus.tone === 'ok'
                                            ? 'bg-emerald-500 animate-pulse'
                                            : monitorStatus.tone === 'late'
                                              ? 'bg-amber-500'
                                              : 'bg-rose-600'
                                    }`}
                                />
                                <span>{monitorStatus.label}</span>
                            </button>
                        )}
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
                            onClick={refreshAll}
                            disabled={loading || recsLoading}
                            title="Actualizar datos y recomendaciones"
                            className="p-2 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-slate-600 shadow-2xs cursor-pointer transition"
                        >
                            <RefreshCw className={`w-4 h-4 ${loading || recsLoading ? 'animate-spin' : ''}`} />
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
                                                        ? 'bg-[#EEF5FC] text-[#0176D3] ring-1 ring-blue-200'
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
                                            value={draftSince}
                                            onChange={(e) => setDraftSince(e.target.value)}
                                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                                        />
                                    </label>
                                    <label className="block space-y-1">
                                        <span className="text-[10.5px] font-semibold text-slate-500">Hasta</span>
                                        <input
                                            type="date"
                                            value={draftUntil}
                                            onChange={(e) => setDraftUntil(e.target.value)}
                                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                                        />
                                    </label>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!draftSince || !draftUntil) {
                                            toast.error('Selecciona fechas Desde y Hasta.');
                                            return;
                                        }
                                        if (draftSince > draftUntil) {
                                            toast.error('La fecha "Desde" no puede ser mayor que "Hasta".');
                                            return;
                                        }
                                        setPreset('custom');
                                        setSince(draftSince);
                                        setUntil(draftUntil);
                                        setDateMenuOpen(false);
                                    }}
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
                        ...(!effectiveAgencyScoped
                            ? [{ id: 'overview' as AnalyticsSubTab, label: 'Resumen y ROI' }]
                            : []),
                        { id: 'campaigns' as AnalyticsSubTab, label: 'Campañas Meta', count: campaigns.length },
                        {
                            id: 'recommendations' as AnalyticsSubTab,
                            label: 'Recomendaciones',
                            count: recsData?.summary?.active_count || 0,
                            urgent: (recsData?.summary?.critical_count || 0) > 0,
                        },
                        ...(!effectiveAgencyScoped
                            ? [{ id: 'sales' as AnalyticsSubTab, label: 'Ventas y cohortes', count: crm.won_deals }]
                            : []),
                    ].map((tab) => {
                        const active = subTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setSubTab(tab.id)}
                                data-testid={`analytics-subtab-${tab.id}`}
                                className={`pb-2.5 text-[13px] whitespace-nowrap border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
                                    active
                                        ? 'text-[#032D60] border-[#0176D3] font-bold'
                                        : 'text-slate-500 hover:text-[#032D60] border-transparent font-medium'
                                }`}
                            >
                                <span>{tab.label}</span>
                                {typeof tab.count === 'number' && tab.count > 0 && (
                                    <span
                                        className={`text-[11px] font-semibold ${
                                            tab.urgent && !active
                                                ? 'px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700 font-bold'
                                                : active
                                                  ? 'text-[#0176D3]/80'
                                                  : 'text-slate-400'
                                        }`}
                                    >
                                        {tab.urgent && !active ? tab.count : `(${tab.count})`}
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
                    {!effectiveAgencyScoped && (
                        <button
                            type="button"
                            onClick={onOpenConnect}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0081FB] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer shrink-0"
                        >
                            <Plus className="w-3.5 h-3.5" />
                            Conectar Meta Ads
                        </button>
                    )}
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
                    {!effectiveAgencyScoped && (
                        <button
                            type="button"
                            onClick={onOpenConnect}
                            className="text-xs font-bold underline hover:text-amber-950 shrink-0"
                        >
                            Reconectar
                        </button>
                    )}
                </div>
            )}

            {/* ══ SUB-VIEW 1: RESUMEN Y ROI (EXACT FOTO 4) ═══════════════════════════ */}
            {!effectiveAgencyScoped && subTab === 'overview' && (
                <div className="space-y-4">
                    {/* GUARDRAIL & BUDGET SPIKE ALERTS RIGHT INSIDE RESUMEN Y ROI */}
                    {!loading && (overviewHealthAlerts.length > 0 || unackedGuardrailEvents.length > 0) && (
                        <div className="space-y-2">
                            {overviewHealthAlerts.slice(0, 3).map((al) => {
                                const matchedCamp = campaigns.find((c) => c.campaign_id === al.campaign_id) || null;
                                const isSpendAlert =
                                    al.type === 'lifetime_end_rush' || al.type === 'daily_overspend' || al.type === 'high_cpl_spike';
                                const isCritical = al.severity === 'critical';
                                return (
                                    <div
                                        key={al.id}
                                        className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                                            isCritical
                                                ? 'border-rose-200 bg-rose-50/80 text-rose-950'
                                                : 'border-amber-200 bg-amber-50/80 text-amber-950'
                                        }`}
                                    >
                                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                            <AlertTriangle
                                                className={`w-4 h-4 shrink-0 mt-0.5 ${isCritical ? 'text-rose-600' : 'text-amber-600'}`}
                                            />
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold">{al.title}</p>
                                                <p className="text-[11px] opacity-85 mt-0.5">{al.description}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            {!isSpendAlert && matchedCamp && (
                                                <button
                                                    type="button"
                                                    onClick={() => setOverviewSelectedCampaign(matchedCamp)}
                                                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                                                >
                                                    Ver detalle
                                                </button>
                                            )}
                                            {matchedCamp && matchedCamp.normalized_status === 'active' && canManageMetaAds && (
                                                <button
                                                    type="button"
                                                    disabled={overviewTogglingId === matchedCamp.campaign_id}
                                                    onClick={() => handleOverviewToggleCampaign(matchedCamp, 'PAUSED')}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                                                >
                                                    {overviewTogglingId === matchedCamp.campaign_id ? (
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    ) : (
                                                        <Pause className="w-3.5 h-3.5" />
                                                    )}
                                                    Pausar campaña
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setGuardrailModalOpen(true)}
                                                className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 hover:bg-rose-100/60 text-xs font-semibold text-rose-900 cursor-pointer"
                                            >
                                                Ver reglas
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                            {overviewHealthAlerts.length === 0 && unackedGuardrailEvents.slice(0, 1).map((ev) => (
                                <div
                                    key={ev.id}
                                    className="rounded-2xl border border-amber-200 bg-amber-50/85 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-amber-950"
                                >
                                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                        <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold">
                                                Protección automática ejecutada: {ev.campaign_name}
                                            </p>
                                            <p className="text-[11px] opacity-90 mt-0.5">
                                                {ev.details?.reason || `Hoy ${fmtUsd(ev.today_spend_usd)}`} · Estado Meta: {ev.verified_meta_status || ev.action_taken}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setGuardrailModalOpen(true)}
                                        className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 hover:bg-amber-100/70 text-xs font-semibold text-amber-950 cursor-pointer"
                                    >
                                        Ver bitácora
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* FILTER STRIP: ORIGEN DROPDOWN + COHORTE PILLS */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <span className="text-xs font-medium text-slate-500">Origen:</span>
                            <ModernSelect
                                value={sourceScope}
                                onChange={(val) => setSourceScope(val as SourceScope)}
                                size="sm"
                                className="min-w-[180px]"
                                options={overviewSourcePills.map((opt) => ({
                                    value: opt.id,
                                    label: opt.label,
                                }))}
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                Cohorte:
                                <InfoHint
                                    align="right"
                                    text="Distingue si la venta vino de un lead que entró en este mismo período (Mismo período) o de un prospecto que entró antes y se cerró ahora (Período anterior)."
                                />
                            </span>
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
                                                    ? 'bg-[#EEF5FC] text-[#0176D3] font-semibold ring-1 ring-inset ring-blue-200/80'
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
                                <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                                    <span>Resultado después de inversión</span>
                                    <InfoHint
                                        align="left"
                                        text="Dinero que queda tras restar lo invertido en anuncios. ROI (%) = ganancia neta sobre inversión. ROAS = cuántas veces regresa cada dólar invertido (ej. 1.75x = $1.75 por cada $1). CAC = costo promedio para cerrar 1 venta."
                                    />
                                </div>
                                <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
                                    <span
                                        className={`text-3xl font-black tracking-tight tabular-nums ${
                                            roiMetrics.roiPct === null
                                                ? 'text-slate-800'
                                                : roiMetrics.netProfit >= 0
                                                  ? 'text-[#0176D3]'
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
                                                  ? 'bg-[#D8EAFA] text-[#0176D3]'
                                                  : 'bg-rose-100 text-rose-700'
                                        }`}
                                    >
                                        {roiMetrics.roiPct === null
                                            ? 'Sin gasto'
                                            : `${roiMetrics.roiPct >= 0 ? '+' : ''}${roiMetrics.roiPct}% ROI`}
                                    </span>
                                </div>
                                {!loading && (
                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                                        {roiMetrics.roas !== null && (
                                            <span className="font-semibold text-slate-700">
                                                ROAS {roiMetrics.roas}x
                                            </span>
                                        )}
                                        {roiMetrics.cac !== null && <span>· CAC {fmtUsd(roiMetrics.cac)}</span>}
                                        {sourceScope === 'meta_ads' && crm.won_amount > cohortSummary.meta_ads_amount && (
                                            <button
                                                type="button"
                                                onClick={() => setSourceScope('all')}
                                                className="text-[#0176D3] hover:underline font-medium cursor-pointer"
                                            >
                                                · CRM total: {fmtUsd(crm.won_amount)} ({crm.won_deals})
                                            </button>
                                        )}
                                        {sourceScope === 'all' && cohortSummary.other_deals + cohortSummary.social_deals > 0 && (
                                            <span className="text-amber-700 font-medium">
                                                · Incluye Redes/Otros (Meta Ads puro: {fmtUsd(cohortSummary.meta_ads_amount)})
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="lg:px-6">
                                <div className="text-xs font-medium text-slate-600">Ventas ganadas</div>
                                <div className="flex flex-wrap items-baseline gap-2 mt-1.5">
                                    <span className="text-3xl font-black text-slate-900 tracking-tight tabular-nums">
                                        {loading ? '…' : fmtUsd(roiMetrics.revenue)}
                                    </span>
                                    <span className="text-xs font-medium text-slate-500">
                                        {roiMetrics.deals} cierre{roiMetrics.deals === 1 ? '' : 's'}
                                    </span>
                                    {!loading && wonDeltaPill && (
                                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${wonDeltaPill.className}`}>
                                            {wonDeltaPill.text}
                                        </span>
                                    )}
                                </div>
                                {!loading && prevRangeShort && (
                                    <div className="text-[11px] text-slate-500 mt-1.5">
                                        vs {prevRangeShort} (
                                        {fmtUsd(
                                            sourceScope === 'meta_ads'
                                                ? comp?.won_amount_meta_ads || 0
                                                : sourceScope === 'meta_social'
                                                  ? comp?.won_amount_meta_social || 0
                                                  : comp?.won_amount_all || 0,
                                        )}
                                        )
                                    </div>
                                )}
                            </div>

                            <div className="lg:px-6">
                                <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                                    <span>Inversión total</span>
                                    <InfoHint
                                        align="center"
                                        text="Suma real cobrada por Meta Ads en el rango seleccionado (separa campañas de Leads y de Crecimiento/Interacción) más el costo de IA del CRM. El desglose de abajo siempre suma el total."
                                    />
                                </div>
                                <div className="flex flex-wrap items-baseline gap-2 mt-1.5">
                                    <span className="text-3xl font-black text-slate-900 tracking-tight tabular-nums">
                                        {loading ? '…' : fmtUsd(totalInvestment)}
                                    </span>
                                    {!loading && spendDeltaPill && (
                                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${spendDeltaPill.className}`}>
                                            {spendDeltaPill.text}
                                        </span>
                                    )}
                                </div>
                                {!loading && summary.spend > 0 && (
                                    <div className="text-[11px] text-slate-500 mt-1.5" data-testid="investment-breakdown">
                                        {investmentBreakdown}
                                    </div>
                                )}
                            </div>

                            <div className="lg:pl-6">
                                <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                                    <span>Formularios Meta</span>
                                    <InfoHint
                                        align="right"
                                        text="Personas que completaron el formulario del anuncio en Facebook o Instagram. CPL = costo promedio pagado por cada formulario recibido."
                                    />
                                </div>
                                <div className="flex flex-wrap items-baseline gap-2 mt-1.5">
                                    <span className="text-3xl font-black text-slate-900 tracking-tight tabular-nums">
                                        {loading ? '…' : summary.meta_leads.toLocaleString('en-US')}
                                    </span>
                                    {!loading && leadsDeltaPill && (
                                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${leadsDeltaPill.className}`}>
                                            {leadsDeltaPill.text}
                                        </span>
                                    )}
                                </div>
                                {!loading && summary.meta_leads > 0 && (
                                    <div className="text-[11px] text-slate-500 mt-1.5">
                                        CPL Leads <strong className="text-slate-700">{fmtUsd(leadCpl)}</strong>
                                        {otherCampaignSpend > 0 && Math.abs(leadCpl - summary.cpl) >= 0.05
                                            ? ` · Global ${fmtUsd(summary.cpl)}`
                                            : ''}
                                    </div>
                                )}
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
                                            <span className="w-4 h-0.5 bg-[#0176D3] rounded-full" />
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
                                                        <stop offset="5%" stopColor="#0176D3" stopOpacity={0.14} />
                                                        <stop offset="95%" stopColor="#0176D3" stopOpacity={0} />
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
                                                    stroke="#0176D3"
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
                                <div className="flex items-center justify-between gap-2 mb-2">
                                    <h4 className="text-sm font-extrabold text-slate-900">Origen de los cierres</h4>
                                    <span className="text-[11px] font-medium text-slate-400">
                                        {sourceScope === 'meta_ads'
                                            ? 'Solo Meta Ads'
                                            : sourceScope === 'meta_social'
                                              ? 'Meta y Redes'
                                              : 'Todo el CRM'}
                                    </span>
                                </div>
                                <div className="space-y-1">
                                    {[
                                        {
                                            id: 'same_period' as CohortScope,
                                            label: 'Mismo período',
                                            amount: scopedCohortSummary.same_period_amount,
                                            deals: scopedCohortSummary.same_period_deals,
                                        },
                                        {
                                            id: 'previous_period' as CohortScope,
                                            label: 'Período anterior',
                                            amount: scopedCohortSummary.previous_period_amount,
                                            deals: scopedCohortSummary.previous_period_deals,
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
                                                        ? 'bg-[#EEF5FC] text-[#0176D3]'
                                                        : 'hover:bg-slate-50 text-slate-700'
                                                }`}
                                            >
                                                <span className={`col-span-5 text-xs ${active ? 'font-bold' : 'font-medium'}`}>
                                                    {row.label}
                                                </span>
                                                <span
                                                    className={`col-span-4 text-right text-sm font-extrabold tabular-nums ${
                                                        active ? 'text-[#0176D3]' : 'text-slate-900'
                                                    }`}
                                                >
                                                    {fmtUsd(row.amount)}
                                                </span>
                                                <span
                                                    className={`col-span-3 text-right text-xs ${
                                                        active ? 'text-[#0176D3] font-semibold' : 'text-slate-400'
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

                                <div className="relative pl-7 space-y-3">
                                    <div className="absolute left-[7px] top-2.5 bottom-3 w-px bg-slate-300/90" />

                                    {[
                                        {
                                            label: 'Impresiones',
                                            value: summary.impressions,
                                            highlight: false,
                                            badge: null as { text: string; cls: string } | null,
                                            subRight: null as string | null,
                                            onClick: undefined as (() => void) | undefined,
                                        },
                                        {
                                            label: 'Clics en enlace',
                                            value: summary.link_clicks > 0 ? summary.link_clicks : summary.clicks,
                                            highlight: false,
                                            badge:
                                                clickToLeadPct > 0
                                                    ? {
                                                          text: `${clickToLeadPct}% → form.`,
                                                          cls:
                                                              clickToLeadPct >= 3
                                                                  ? 'bg-emerald-50 text-emerald-700'
                                                                  : 'bg-amber-50 text-amber-800',
                                                      }
                                                    : null,
                                            subRight:
                                                summary.clicks > 0 && summary.link_clicks > 0 && summary.clicks !== summary.link_clicks
                                                    ? `${summary.clicks.toLocaleString('en-US')} clics tot.`
                                                    : null,
                                            onClick: undefined,
                                        },
                                        {
                                            label: 'Formularios Meta',
                                            value: summary.meta_leads,
                                            highlight: false,
                                            badge: null,
                                            subRight: null,
                                            onClick: undefined,
                                        },
                                        {
                                            label: 'Ingresaron al CRM (Meta)',
                                            value: crmMetaEnteredCount,
                                            highlight: false,
                                            badge:
                                                metaQuality.erroneous_leads > 0
                                                    ? {
                                                          text: `${metaQuality.erroneous_leads} erróneo${metaQuality.erroneous_leads === 1 ? '' : 's'} (${metaQuality.erroneous_rate_pct}%)`,
                                                          cls: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80',
                                                      }
                                                    : null,
                                            subRight: null,
                                            onClick:
                                                metaQuality.erroneous_leads > 0
                                                    ? () => setExpandedQualityPanel('erroneous')
                                                    : undefined,
                                        },
                                        {
                                            label: 'Leads válidos (contactables)',
                                            value: metaQuality.valid_leads,
                                            highlight: false,
                                            badge: null,
                                            subRight:
                                                metaQuality.erroneous_leads > 0 && metaQuality.effective_valid_cpl
                                                    ? `CPL válido ${fmtUsd(metaQuality.effective_valid_cpl)}`
                                                    : null,
                                            onClick: undefined,
                                        },
                                        {
                                            label:
                                                sourceScope === 'meta_social'
                                                    ? 'Ventas ganadas (Meta y Redes)'
                                                    : 'Ventas ganadas (Meta Ads)',
                                            value: metaFunnelWonDeals,
                                            highlight: true,
                                            badge:
                                                crmMetaEnteredCount > 0
                                                    ? {
                                                          text: `${metaFunnelCloseRatePct}% cierre`,
                                                          cls: 'bg-[#EEF5FC] text-[#0176D3]',
                                                      }
                                                    : null,
                                            subRight: null,
                                            onClick: () => setSubTab('sales'),
                                        },
                                    ].map((step, idx, arr) => (
                                        <div
                                            key={step.label}
                                            onClick={step.onClick}
                                            className={`relative flex items-center justify-between gap-2 ${
                                                idx < arr.length - 1 ? 'pb-2.5 border-b border-slate-100' : 'pt-0.5'
                                            } ${step.onClick ? 'cursor-pointer hover:opacity-85 transition' : ''}`}
                                        >
                                            <span
                                                className={`absolute -left-7 w-3.5 h-3.5 rounded-full border-2 ${
                                                    step.highlight
                                                        ? 'bg-[#0176D3] border-[#0176D3]'
                                                        : 'bg-white border-slate-400/80'
                                                }`}
                                            />
                                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                                <span
                                                    className={`text-[13px] ${
                                                        step.highlight
                                                            ? 'font-bold text-[#0176D3]'
                                                            : 'font-medium text-slate-700'
                                                    }`}
                                                >
                                                    {step.label}
                                                </span>
                                                {step.badge && (
                                                    <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${step.badge.cls}`}>
                                                        {step.badge.text}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-right shrink-0">
                                                <span
                                                    className={`text-sm tabular-nums ${
                                                        step.highlight
                                                            ? 'font-black text-[#0176D3]'
                                                            : 'font-extrabold text-slate-900'
                                                    }`}
                                                >
                                                    {step.value.toLocaleString('en-US')}
                                                </span>
                                                {step.subRight && (
                                                    <div className="text-[10px] font-medium text-slate-500">
                                                        {step.subRight}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {sourceScope === 'all' && outsideMetaDeals > 0 && (
                                    <p className="text-[11px] text-slate-500 mt-3 pl-7">
                                        +{outsideMetaDeals} cierre(s) adicionales de Redes/Otros CRM no atribuidos a Meta Ads.
                                    </p>
                                )}
                            </div>

                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 pt-4 border-t border-slate-100">
                                <div>
                                    <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                        <span>Alcance único</span>
                                        <InfoHint
                                            align="left"
                                            text="Personas distintas que vieron tu anuncio al menos una vez (a diferencia de Impresiones, que cuenta cuántas veces totales se mostró)."
                                        />
                                    </div>
                                    <div className="text-lg font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                                        {summary.reach.toLocaleString('en-US')}
                                    </div>
                                </div>
                                <div className="pl-3 border-l border-slate-100">
                                    <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                        <span>CTR</span>
                                        <InfoHint
                                            align="center"
                                            text="Porcentaje de personas que hicieron clic después de ver el anuncio. Arriba de 1.5% indica un anuncio atractivo en B2B."
                                        />
                                    </div>
                                    <div className="text-lg font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                                        {summary.ctr}%
                                    </div>
                                </div>
                                <div className="pl-3 border-l border-slate-100">
                                    <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                        <span>Frecuencia</span>
                                        <InfoHint
                                            align="right"
                                            text="Cuántas veces promedio vio el mismo anuncio cada persona (ej. 2.5x = dos veces y media). Si pasa de 2.5x el público se cansa y conviene cambiar la imagen o video."
                                        />
                                    </div>
                                    <div
                                        className={`text-lg font-black mt-1 tracking-tight tabular-nums ${
                                            (summary.frequency || 0) >= 2.5 ? 'text-amber-700' : 'text-slate-900'
                                        }`}
                                    >
                                        {(summary.frequency || 0) > 0 ? `${summary.frequency}x` : '—'}
                                    </div>
                                </div>
                                <div className="pl-0 sm:pl-3 sm:border-l border-slate-100">
                                    <div className="text-xs font-medium text-slate-500">CPM</div>
                                    <div className="text-lg font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                                        {summary.impressions > 0 ? fmtUsd(summary.cpm) : '—'}
                                    </div>
                                </div>
                                <div className="pl-3 border-l border-slate-100">
                                    <div className="text-xs font-medium text-slate-500">CPC</div>
                                    <div className="text-lg font-black text-slate-900 mt-1 tracking-tight tabular-nums">
                                        {summary.clicks > 0 ? fmtUsd(summary.cpc) : '—'}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* PASO 3: EXECUTIVE RECOMMENDATIONS STRIP DIRECTLY IN RESUMEN Y ROI */}
                    <MetaRecommendationsPanel
                        variant="compact"
                        companyId={companyId}
                        selectedAdAccountId={selectedAdAccountId}
                        connected={connected}
                        loading={recsLoading}
                        data={recsData}
                        campaigns={campaigns}
                        canManageMetaAds={canManageMetaAds}
                        capiEnabled={Boolean(data?.capi_status?.enabled)}
                        onRefresh={loadRecommendations}
                        onMutated={refreshAll}
                        onOpenCapi={() => setCapiModalOpen(true)}
                        onOpenCampaignDetail={(c) => setOverviewSelectedCampaign(c)}
                        onLaunchRelay={(src) => {
                            setLauncherTarget(null);
                            setRelaySourceCampaign(src);
                            setRelayModalOpen(true);
                        }}
                        onApplyCreativeRecommendation={(camp, rec) =>
                            handleOpenCreativeRecommendationLauncher(camp, rec)
                        }
                        onOpenErroneousLeads={() =>
                            openLeadBucketInCrm(
                                metaQuality.bucket_lead_ids?.erroneous,
                                'Meta Ads · Erróneos (llegaron mal)',
                            )
                        }
                        onOpenUncontactedLeads={() =>
                            openLeadBucketInCrm(
                                metaQuality.bucket_lead_ids?.uncontacted,
                                'Meta Ads · Sin contactar',
                            )
                        }
                        onOpenAllTab={() => setSubTab('recommendations')}
                        onOpenConnect={onOpenConnect}
                    />

                    {/* CAMPAIGN SPEND & BUDGET VISIBILITY DIRECTLY IN RESUMEN Y ROI */}
                    {!loading && campaigns.length > 0 && (
                        <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
                            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-sm font-extrabold text-slate-900">
                                        Desglose por campaña y presupuesto real (Meta Ads)
                                    </h3>
                                    <p className="text-[11px] text-slate-500">
                                        Presupuesto real leído desde Meta (Campaña y Conjuntos/AdSets) · Gasto de hoy y control en 1 clic
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSubTab('campaigns')}
                                    className="text-xs font-bold text-[#0176D3] hover:underline cursor-pointer"
                                >
                                    Ver tabla completa →
                                </button>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-slate-50/70 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                                            <th className="py-2.5 px-5">Campaña</th>
                                            <th className="py-2.5 px-3">Estado</th>
                                            <th className="py-2.5 px-3 text-right">Presupuesto</th>
                                            <th className="py-2.5 px-3 text-right">Hoy</th>
                                            <th className="py-2.5 px-3 text-right">Período</th>
                                            <th className="py-2.5 px-3 text-right">Res. / Costo</th>
                                            <th className="py-2.5 px-5 text-right">Control</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {campaigns.map((c) => {
                                            const st = getStatusMeta(c.normalized_status);
                                            const bud = formatCampaignBudgetSummary(c);
                                            const resCount = c.results ?? c.meta_leads;
                                            const resCost = c.cost_per_result ?? c.cpl;
                                            return (
                                                <tr
                                                    key={c.campaign_id}
                                                    onClick={() => setOverviewSelectedCampaign(c)}
                                                    className="hover:bg-slate-50/70 cursor-pointer transition-colors"
                                                >
                                                    <td className="py-3 px-5">
                                                        <div className="flex items-center gap-2.5 min-w-[200px] max-w-[280px]">
                                                            <CampaignThumbnail
                                                                thumbnailUrl={c.thumbnail_url}
                                                                name={c.campaign_name}
                                                                statusDotClass={st.dotClass}
                                                                sizeClass="w-8 h-8"
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="font-bold text-slate-900 truncate">
                                                                    {c.campaign_name}
                                                                </div>
                                                                <div className="text-[10.5px] text-slate-400 truncate">
                                                                    {c.objective_label || 'Meta Ads'}
                                                                    {c.normalized_status === 'active' && typeof c.days_left === 'number'
                                                                        ? ` · ${c.days_left}d restantes`
                                                                        : ''}
                                                                </div>
                                                                {(c.delivery_issues?.length || 0) > 0 && (
                                                                    <div
                                                                        className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                                                            c.delivery_issues!.some((i) => i.severity === 'critical')
                                                                                ? 'bg-rose-50 text-rose-700'
                                                                                : 'bg-amber-50 text-amber-800'
                                                                        }`}
                                                                        title={c.delivery_issues!.map((i) => `${i.name}: ${i.message}`).join('\n')}
                                                                    >
                                                                        <AlertTriangle className="w-3 h-3" />
                                                                        {c.delivery_issues!.length} problema(s) en Meta
                                                                    </div>
                                                                )}
                                                                {(c.delivery_issues?.length || 0) === 0 &&
                                                                    c.normalized_status === 'active' &&
                                                                    c.spend === 0 && (
                                                                        <div className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800">
                                                                            Activa · $0 en el período
                                                                        </div>
                                                                    )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-3 px-3 whitespace-nowrap">
                                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${st.pillClass}`}>
                                                            <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                                                            {st.label}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 px-3 text-right whitespace-nowrap">
                                                        <div className="font-bold text-slate-900 tabular-nums">{bud.primary}</div>
                                                        {c.lifetime_rush_risk ? (
                                                            <div className="text-[10px] text-rose-600 font-bold">Riesgo último día</div>
                                                        ) : typeof c.lifetime_remaining_usd === 'number' && (c.lifetime_budget || 0) > 0 ? (
                                                            <div className="text-[10px] text-slate-500" title="Saldo real = presupuesto total − gasto acumulado histórico">
                                                                Quedan {fmtUsd(c.lifetime_remaining_usd)}
                                                                {typeof c.lifetime_spend_usd === 'number' ? ` · gastado ${fmtUsd(c.lifetime_spend_usd)}` : ''}
                                                            </div>
                                                        ) : (
                                                            bud.secondary && <div className="text-[10px] text-slate-400">{bud.secondary}</div>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                                                        <span className="font-semibold text-slate-800">
                                                            {typeof c.today_spend === 'number' ? fmtUsd(c.today_spend) : '—'}
                                                        </span>
                                                        {typeof c.today_leads === 'number' && c.today_leads > 0 && (
                                                            <div className="text-[10px] text-slate-400">
                                                                {c.today_leads} lead(s)
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-3 text-right font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                                        {fmtUsd(c.spend)}
                                                    </td>
                                                    <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                                                        <div className="font-bold text-[#0176D3]">
                                                            {resCount > 0 ? fmtUsd(resCost) : '—'}
                                                        </div>
                                                        <div className="text-[10px] text-slate-400">
                                                            {fmtCompactMetric(resCount)} {c.result_label || 'res.'}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 px-5 text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center gap-1.5">
                                                            {connected && canManageMetaAds && /^\d+$/.test(c.campaign_id) && c.normalized_status !== 'completed' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={overviewTogglingId === c.campaign_id}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleOverviewToggleCampaign(c);
                                                                    }}
                                                                    title={c.normalized_status === 'active' ? 'Pausar en Meta' : 'Activar en Meta'}
                                                                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-50"
                                                                >
                                                                    {overviewTogglingId === c.campaign_id ? (
                                                                        <Loader2 className="w-3 h-3 animate-spin" />
                                                                    ) : c.normalized_status === 'active' ? (
                                                                        <Pause className="w-3 h-3" />
                                                                    ) : (
                                                                        <Play className="w-3 h-3 text-emerald-600" />
                                                                    )}
                                                                </button>
                                                            )}
                                                            <span className="text-[11px] font-semibold text-[#0176D3]">
                                                                Detalle
                                                            </span>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* OPERATIONAL QUALITY & OPEN PIPELINE CARD ("ERRÓNEOS" + PIPELINE + CLOSE RATE) */}
                    {!loading && (crmMetaEnteredCount > 0 || metaQuality.erroneous_leads > 0) && (
                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                                        Salud operativa de leads Meta Ads (Pipeline y Calidad)
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Estado real de los {metaQuality.total_leads} leads Meta ingresados en este período
                                        {prevRangeShort && comp
                                            ? ` · Período ant.: ${comp.crm_meta_leads} leads (${comp.crm_erroneous_leads} erróneos, ${comp.crm_erroneous_rate_pct}%)`
                                            : ''}
                                    </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EEF5FC] text-[#0176D3]">
                                        Cierre cohorte: {metaQuality.close_rate_total_pct}% ({metaQuality.close_rate_valid_pct}% s/válidos)
                                        <InfoHint
                                            align="right"
                                            text="Porcentaje de leads de este período que ya cerraron venta. 's/válidos' descuenta los números falsos/erróneos para medir la efectividad real del equipo."
                                        />
                                    </span>
                                    {metaCac !== null && (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                                            CAC Meta: {fmtUsd(metaCac)}
                                            <InfoHint
                                                align="right"
                                                text="Costo promedio de pauta necesario para ganar 1 cliente nuevo (Inversión Meta ÷ ventas cerradas de Meta)."
                                            />
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Proportional Pipeline & Quality Bar */}
                            {metaQuality.total_leads > 0 && (
                                <div className="space-y-1.5">
                                    <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-100 flex">
                                        {[
                                            { count: metaQuality.won_leads, color: 'bg-emerald-500', label: 'Ganados' },
                                            { count: metaQuality.active_pipeline_leads, color: 'bg-[#0176D3]', label: 'En gestión' },
                                            { count: metaQuality.uncontacted_leads, color: 'bg-amber-400', label: 'Sin contactar' },
                                            { count: metaQuality.lost_leads, color: 'bg-slate-400', label: 'Perdidos' },
                                            { count: metaQuality.erroneous_leads, color: 'bg-rose-500', label: 'Erróneos' },
                                        ]
                                            .filter((seg) => seg.count > 0)
                                            .map((seg) => (
                                                <div
                                                    key={seg.label}
                                                    style={{ width: `${(seg.count / metaQuality.total_leads) * 100}%` }}
                                                    className={`${seg.color} h-full transition-all`}
                                                    title={`${seg.label}: ${seg.count}`}
                                                />
                                            ))}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                            Ganados ({metaQuality.won_leads})
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-[#0176D3]" />
                                            En gestión ({metaQuality.active_pipeline_leads})
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-amber-400" />
                                            Sin contactar ({metaQuality.uncontacted_leads})
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                                            Perdidos ({metaQuality.lost_leads})
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                                            <span className="w-2 h-2 rounded-full bg-rose-500" />
                                            Erróneos — llegaron mal ({metaQuality.erroneous_leads})
                                        </span>
                                    </div>
                                </div>
                            )}

                            {/* 5 Compact Operational KPI Tiles (all actionable -> 1-click redirect to /leads) */}
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                {/* Tile 1: Pipeline abierto */}
                                <div
                                    role={metaQuality.bucket_lead_ids?.active_pipeline?.length ? 'button' : undefined}
                                    tabIndex={metaQuality.bucket_lead_ids?.active_pipeline?.length ? 0 : undefined}
                                    onClick={() =>
                                        openLeadBucketInCrm(
                                            metaQuality.bucket_lead_ids?.active_pipeline,
                                            'Meta Ads · Pipeline abierto',
                                        )
                                    }
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            openLeadBucketInCrm(
                                                metaQuality.bucket_lead_ids?.active_pipeline,
                                                'Meta Ads · Pipeline abierto',
                                            );
                                        }
                                    }}
                                    className={`rounded-xl bg-[#F4F7FC] border border-slate-200/70 p-3.5 transition text-left ${
                                        metaQuality.bucket_lead_ids?.active_pipeline?.length
                                            ? 'cursor-pointer hover:border-blue-300 hover:bg-blue-50/50'
                                            : ''
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="text-[11px] font-medium text-slate-600">Pipeline abierto</span>
                                        {Boolean(metaQuality.bucket_lead_ids?.active_pipeline?.length) && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#0176D3] shrink-0">
                                                CRM <ArrowUpRight className="w-3 h-3" />
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
                                        {metaQuality.active_pipeline_leads}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                        {metaQuality.open_pipeline_amount > 0
                                            ? `${fmtUsd(metaQuality.open_pipeline_amount)} potencial`
                                            : 'Cotizado / seguimiento'}
                                    </div>
                                </div>

                                {/* Tile 2: Sin contactar (PRIORITY TEAM PRESSURE) */}
                                <div
                                    role={metaQuality.bucket_lead_ids?.uncontacted?.length ? 'button' : undefined}
                                    tabIndex={metaQuality.bucket_lead_ids?.uncontacted?.length ? 0 : undefined}
                                    onClick={() =>
                                        openLeadBucketInCrm(
                                            metaQuality.bucket_lead_ids?.uncontacted,
                                            'Meta Ads · Sin contactar',
                                        )
                                    }
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            openLeadBucketInCrm(
                                                metaQuality.bucket_lead_ids?.uncontacted,
                                                'Meta Ads · Sin contactar',
                                            );
                                        }
                                    }}
                                    className={`rounded-xl border p-3.5 transition text-left ${
                                        metaQuality.uncontacted_leads > 0
                                            ? 'bg-amber-50/80 border-amber-300/80 hover:border-amber-400 hover:bg-amber-100/60 cursor-pointer'
                                            : 'bg-[#F4F7FC] border-slate-200/70'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="text-[11px] font-semibold text-amber-900">Sin contactar</span>
                                        {Boolean(metaQuality.bucket_lead_ids?.uncontacted?.length) && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                                                Ir a CRM <ArrowUpRight className="w-3 h-3" />
                                            </span>
                                        )}
                                    </div>
                                    <div
                                        className={`text-xl font-black mt-1 tabular-nums ${
                                            metaQuality.uncontacted_leads > 0 ? 'text-amber-800' : 'text-slate-900'
                                        }`}
                                    >
                                        {metaQuality.uncontacted_leads}
                                    </div>
                                    <div className="text-[11px] text-slate-600 mt-0.5">
                                        {metaQuality.total_leads > 0
                                            ? `${Math.round((metaQuality.uncontacted_leads / metaQuality.total_leads) * 100)}% etapa inicial`
                                            : '0% etapa inicial'}
                                    </div>
                                    {metaQuality.uncontacted_leads > 0 && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setExpandedQualityPanel((p) =>
                                                    p === 'uncontacted' ? 'none' : 'uncontacted',
                                                );
                                            }}
                                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 hover:text-amber-950 cursor-pointer"
                                        >
                                            {expandedQualityPanel === 'uncontacted' ? (
                                                <>
                                                    Ocultar asesores <ChevronUp className="w-3.5 h-3.5" />
                                                </>
                                            ) : (
                                                <>
                                                    Ver por asesor <ChevronDown className="w-3.5 h-3.5" />
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>

                                {/* Tile 3: Erróneos (llegaron mal) */}
                                <div
                                    role={metaQuality.bucket_lead_ids?.erroneous?.length ? 'button' : undefined}
                                    tabIndex={metaQuality.bucket_lead_ids?.erroneous?.length ? 0 : undefined}
                                    onClick={() =>
                                        openLeadBucketInCrm(
                                            metaQuality.bucket_lead_ids?.erroneous,
                                            'Meta Ads · Erróneos (llegaron mal)',
                                        )
                                    }
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            openLeadBucketInCrm(
                                                metaQuality.bucket_lead_ids?.erroneous,
                                                'Meta Ads · Erróneos (llegaron mal)',
                                            );
                                        }
                                    }}
                                    className={`rounded-xl border p-3.5 transition text-left ${
                                        metaQuality.erroneous_leads > 0
                                            ? 'bg-rose-50/80 border-rose-200/90 hover:border-rose-300 hover:bg-rose-100/50 cursor-pointer'
                                            : 'bg-[#F4F7FC] border-slate-200/70'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-800">
                                            Erróneos (llegaron mal)
                                            <InfoHint
                                                align="left"
                                                text="Leads cuyo teléfono no tiene WhatsApp o llegaron mal escritos. Abajo ves cuánto costó cada lead válido real tras descontar ese desperdicio."
                                            />
                                        </span>
                                        {Boolean(metaQuality.bucket_lead_ids?.erroneous?.length) && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700 shrink-0">
                                                CRM <ArrowUpRight className="w-3 h-3" />
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-baseline gap-2 mt-1">
                                        <span
                                            className={`text-xl font-black tabular-nums ${
                                                metaQuality.erroneous_leads > 0 ? 'text-rose-700' : 'text-slate-900'
                                            }`}
                                        >
                                            {metaQuality.erroneous_leads}
                                        </span>
                                        {metaQuality.erroneous_leads > 0 && (
                                            <span className="text-[11px] font-bold text-rose-700">
                                                ({metaQuality.erroneous_rate_pct}%)
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-[11px] text-slate-600 mt-0.5">
                                        {metaQuality.erroneous_leads > 0
                                            ? `~${fmtUsd(metaQuality.estimated_erroneous_spend)} pauta${
                                                  metaQuality.effective_valid_cpl
                                                      ? ` · CPL válido ${fmtUsd(metaQuality.effective_valid_cpl)}`
                                                      : ''
                                              }`
                                            : 'Sin leads erróneos'}
                                    </div>
                                    {metaQuality.erroneous_leads > 0 && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setExpandedQualityPanel((p) =>
                                                    p === 'erroneous' ? 'none' : 'erroneous',
                                                );
                                            }}
                                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:text-rose-900 cursor-pointer"
                                        >
                                            {expandedQualityPanel === 'erroneous' ? (
                                                <>
                                                    Ocultar listado <ChevronUp className="w-3.5 h-3.5" />
                                                </>
                                            ) : (
                                                <>
                                                    Ver {metaQuality.erroneous_leads} erróneos <ChevronDown className="w-3.5 h-3.5" />
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>

                                {/* Tile 4: Perdidos */}
                                <div
                                    role={metaQuality.bucket_lead_ids?.lost?.length ? 'button' : undefined}
                                    tabIndex={metaQuality.bucket_lead_ids?.lost?.length ? 0 : undefined}
                                    onClick={() =>
                                        openLeadBucketInCrm(
                                            metaQuality.bucket_lead_ids?.lost,
                                            'Meta Ads · Perdidos',
                                        )
                                    }
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            openLeadBucketInCrm(
                                                metaQuality.bucket_lead_ids?.lost,
                                                'Meta Ads · Perdidos',
                                            );
                                        }
                                    }}
                                    className={`rounded-xl bg-[#F4F7FC] border border-slate-200/70 p-3.5 transition text-left ${
                                        metaQuality.bucket_lead_ids?.lost?.length
                                            ? 'cursor-pointer hover:border-slate-300 hover:bg-slate-100/70'
                                            : ''
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="text-[11px] font-medium text-slate-600">Perdidos</span>
                                        {Boolean(metaQuality.bucket_lead_ids?.lost?.length) && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-600 shrink-0">
                                                CRM <ArrowUpRight className="w-3 h-3" />
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
                                        {metaQuality.lost_leads}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                        {metaQuality.total_leads > 0
                                            ? `${Math.round((metaQuality.lost_leads / metaQuality.total_leads) * 100)}% descartados`
                                            : '0% descartados'}
                                    </div>
                                </div>

                                {/* Tile 5: Cerrados (cohorte) */}
                                <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => {
                                        if (metaQuality.bucket_lead_ids?.won?.length) {
                                            openLeadBucketInCrm(
                                                metaQuality.bucket_lead_ids.won,
                                                'Meta Ads · Cerrados (cohorte)',
                                            );
                                        } else {
                                            setSubTab('sales');
                                        }
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            if (metaQuality.bucket_lead_ids?.won?.length) {
                                                openLeadBucketInCrm(
                                                    metaQuality.bucket_lead_ids.won,
                                                    'Meta Ads · Cerrados (cohorte)',
                                                );
                                            } else {
                                                setSubTab('sales');
                                            }
                                        }
                                    }}
                                    className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 hover:border-emerald-300 hover:bg-emerald-100/50 transition p-3.5 col-span-2 sm:col-span-1 text-left cursor-pointer"
                                >
                                    <div className="flex items-center justify-between gap-1">
                                        <span className="text-[11px] font-medium text-emerald-800">Cerrados (cohorte)</span>
                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 shrink-0">
                                            CRM <ArrowUpRight className="w-3 h-3" />
                                        </span>
                                    </div>
                                    <div className="text-xl font-black text-emerald-700 mt-1 tabular-nums">
                                        {metaQuality.won_leads}
                                    </div>
                                    <div className="text-[11px] text-emerald-700/90 mt-0.5">
                                        {metaQuality.close_rate_valid_pct}% sobre válidos
                                    </div>
                                </div>
                            </div>

                            {/* Expandable Team-Pressure List: Leads SIN CONTACTAR */}
                            {expandedQualityPanel === 'uncontacted' &&
                                (metaQuality.uncontacted_items?.length || 0) > 0 && (
                                    <div className="rounded-xl border border-amber-300/80 bg-amber-50/30 overflow-hidden">
                                        <div className="px-4 py-3 bg-amber-50/90 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2.5">
                                            <div>
                                                <div className="text-xs font-extrabold text-amber-950">
                                                    Leads Meta Ads SIN CONTACTAR ({metaQuality.uncontacted_leads})
                                                </div>
                                                <div className="text-[11px] text-amber-800">
                                                    Ordenados por mayor tiempo de espera · Haz clic en un asesor o lead para ir directo al CRM
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={copyUncontactedPressureSummary}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100/60 border border-amber-300 text-[11px] font-bold text-amber-900 transition cursor-pointer"
                                                >
                                                    <Copy className="w-3.5 h-3.5" />
                                                    Copiar aviso WhatsApp
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        openLeadBucketInCrm(
                                                            metaQuality.bucket_lead_ids?.uncontacted,
                                                            'Meta Ads · Sin contactar',
                                                        )
                                                    }
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold transition cursor-pointer"
                                                >
                                                    Abrir todos en CRM ({metaQuality.uncontacted_leads})
                                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Advisor Accountability Chips */}
                                        {(metaQuality.uncontacted_by_advisor?.length || 0) > 0 && (
                                            <div className="px-4 py-2.5 bg-white/80 border-b border-amber-100 flex flex-wrap items-center gap-2">
                                                <span className="text-[11px] font-bold text-slate-500 mr-1">
                                                    Por asesor:
                                                </span>
                                                {metaQuality.uncontacted_by_advisor!.map((adv) => (
                                                    <button
                                                        key={adv.advisor_id || adv.advisor_name}
                                                        type="button"
                                                        onClick={() =>
                                                            openLeadBucketInCrm(
                                                                adv.lead_ids,
                                                                `Sin contactar · ${adv.advisor_name}`,
                                                            )
                                                        }
                                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer border ${
                                                            adv.advisor_id === null
                                                                ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                                                                : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                                                        }`}
                                                    >
                                                        <span>{adv.advisor_name}</span>
                                                        <span className="px-1.5 py-0.2 rounded-full bg-white/90 text-[10px] font-black">
                                                            {adv.count}
                                                        </span>
                                                        <ArrowUpRight className="w-3 h-3" />
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                                            <table className="w-full text-left border-collapse text-xs">
                                                <thead>
                                                    <tr className="border-b border-amber-100 text-[10.5px] font-bold uppercase tracking-wider text-amber-900/80 bg-white/90 sticky top-0">
                                                        <th className="py-2 px-4">Lead / Teléfono</th>
                                                        <th className="py-2 px-3">Asesor</th>
                                                        <th className="py-2 px-3">Esperando</th>
                                                        <th className="py-2 px-3">Estado</th>
                                                        <th className="py-2 px-3">Anuncio / Campaña</th>
                                                        <th className="py-2 px-4 text-right">Ficha</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-amber-100/70 bg-white">
                                                    {metaQuality.uncontacted_items!.map((item) => {
                                                        const waitCls =
                                                            item.days_waiting >= 4
                                                                ? 'bg-rose-100 text-rose-800'
                                                                : item.days_waiting >= 2
                                                                  ? 'bg-amber-100 text-amber-900'
                                                                  : 'bg-slate-100 text-slate-700';
                                                        return (
                                                            <tr
                                                                key={item.id}
                                                                onClick={() => openLeadInCrm(item.id)}
                                                                className="hover:bg-amber-50/40 cursor-pointer transition-colors"
                                                            >
                                                                <td className="py-2.5 px-4">
                                                                    <div className="font-semibold text-slate-900">{item.name}</div>
                                                                    <div className="text-[11px] text-slate-500 font-mono">
                                                                        {item.phone || 'Sin teléfono'}
                                                                        {item.company_name ? ` · ${item.company_name}` : ''}
                                                                    </div>
                                                                </td>
                                                                <td className="py-2.5 px-3 text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                                                                    {item.advisor_name || (
                                                                        <span className="text-rose-700">Sin asignar</span>
                                                                    )}
                                                                </td>
                                                                <td className="py-2.5 px-3 whitespace-nowrap">
                                                                    <span
                                                                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-bold tabular-nums ${waitCls}`}
                                                                    >
                                                                        {item.days_waiting === 0
                                                                            ? 'Hoy'
                                                                            : `${item.days_waiting}d`}
                                                                    </span>
                                                                    <span className="text-[10.5px] text-slate-400 font-mono ml-1.5">
                                                                        {item.created_date}
                                                                    </span>
                                                                </td>
                                                                <td className="py-2.5 px-3 whitespace-nowrap">
                                                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10.5px] font-semibold">
                                                                        {item.status}
                                                                    </span>
                                                                </td>
                                                                <td
                                                                    className="py-2.5 px-3 text-[11px] text-slate-600 max-w-[220px] truncate"
                                                                    title={item.campaign_label || ''}
                                                                >
                                                                    {item.campaign_label || 'Meta Ads'}
                                                                </td>
                                                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0176D3]">
                                                                        Abrir <ExternalLink className="w-3 h-3" />
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                            {/* Expandable Auditable List of Erroneous Leads */}
                            {expandedQualityPanel === 'erroneous' && metaQuality.erroneous_items.length > 0 && (
                                <div className="rounded-xl border border-rose-200/80 bg-rose-50/30 overflow-hidden">
                                    <div className="px-4 py-2.5 bg-rose-50/90 border-b border-rose-200/70 flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <span className="text-xs font-bold text-rose-900">
                                                Detalle de leads que llegaron erróneos ({metaQuality.erroneous_items.length})
                                            </span>
                                            <span className="text-[11px] text-rose-700 ml-2 hidden sm:inline">
                                                Número inexistente / WhatsApp inválido / datos incorrectos
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                openLeadBucketInCrm(
                                                    metaQuality.bucket_lead_ids?.erroneous,
                                                    'Meta Ads · Erróneos (llegaron mal)',
                                                )
                                            }
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold transition cursor-pointer"
                                        >
                                            Abrir todos en CRM ({metaQuality.erroneous_leads})
                                            <ArrowUpRight className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left border-collapse text-xs">
                                            <thead>
                                                <tr className="border-b border-rose-100 text-[10.5px] font-bold uppercase tracking-wider text-rose-800/80 bg-white/70">
                                                    <th className="py-2 px-4">Lead / Teléfono</th>
                                                    <th className="py-2 px-3">Ingreso</th>
                                                    <th className="py-2 px-3">Anuncio / Campaña</th>
                                                    <th className="py-2 px-3">Motivo / Nota</th>
                                                    <th className="py-2 px-4 text-right">Ficha</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-rose-100/80 bg-white">
                                                {metaQuality.erroneous_items.map((errLead) => (
                                                    <tr
                                                        key={errLead.id}
                                                        onClick={() => openLeadInCrm(errLead.id)}
                                                        className="hover:bg-rose-50/40 cursor-pointer transition-colors"
                                                    >
                                                        <td className="py-2.5 px-4">
                                                            <div className="font-semibold text-slate-900">{errLead.name}</div>
                                                            <div className="text-[11px] text-slate-500 font-mono">
                                                                {errLead.phone || 'Sin teléfono'}
                                                                {errLead.company_name ? ` · ${errLead.company_name}` : ''}
                                                            </div>
                                                        </td>
                                                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                                            {errLead.created_date || '—'}
                                                        </td>
                                                        <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-[240px] truncate" title={errLead.campaign_label || ''}>
                                                            {errLead.campaign_label || 'Meta Ads'}
                                                        </td>
                                                        <td className="py-2.5 px-3 text-[11px] text-rose-700 max-w-[220px] truncate" title={errLead.lost_notes || errLead.status}>
                                                            {errLead.lost_notes || errLead.status}
                                                        </td>
                                                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0176D3]">
                                                                Abrir <ExternalLink className="w-3 h-3" />
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ══ SUB-VIEW 2: CAMPAÑAS META ══════════════════════════════════════════ */}
            {subTab === 'campaigns' && (
                <MetaCampaignsView
                    companyId={companyId}
                    campaigns={campaigns}
                    summary={summary}
                    winner={data?.campaign_winner}
                    unattributedCrm={effectiveAgencyScoped ? undefined : data?.unattributed_crm}
                    crmDirectCampaigns={data?.crm_direct_campaigns}
                    wonItems={effectiveAgencyScoped ? [] : allWonItems}
                    metaQuality={metaQuality}
                    comparison={comp}
                    connected={connected}
                    loading={loading}
                    since={since}
                    until={until}
                    accountName={data?.active_account?.account_name}
                    selectedAdAccountId={selectedAdAccountId}
                    preferredPageId={preferredPageId}
                    onOpenConnect={onOpenConnect}
                    onOpenLead={effectiveAgencyScoped ? undefined : openLeadInCrm}
                    onRefresh={refreshAll}
                    guardrailRule={effectiveAgencyScoped ? null : guardrailRule}
                    onOpenGuardrails={effectiveAgencyScoped ? undefined : () => setGuardrailModalOpen(true)}
                    capiStatus={effectiveAgencyScoped ? null : data?.capi_status || null}
                    onOpenCapi={effectiveAgencyScoped ? undefined : () => setCapiModalOpen(true)}
                    onOpenRecommendations={() => setSubTab('recommendations')}
                    canManageMetaAds={canManageMetaAds}
                    agencyScoped={effectiveAgencyScoped}
                    maxDailyBudgetUsd={effectiveMaxDailyBudgetUsd}
                    recommendations={recsData?.recommendations || []}
                />
            )}

            {/* ══ SUB-VIEW 2B: MOTOR DE RECOMENDACIONES (PASO 3) ═══════════════════ */}
            {subTab === 'recommendations' && (
                <MetaRecommendationsPanel
                    variant="full"
                    companyId={companyId}
                    selectedAdAccountId={selectedAdAccountId}
                    connected={connected}
                    loading={recsLoading}
                    data={recsData}
                    campaigns={campaigns}
                    canManageMetaAds={canManageMetaAds}
                    capiEnabled={Boolean(data?.capi_status?.enabled)}
                    onRefresh={loadRecommendations}
                    onMutated={refreshAll}
                    onOpenCapi={effectiveAgencyScoped ? undefined : () => setCapiModalOpen(true)}
                    onOpenCampaignDetail={(c) => setOverviewSelectedCampaign(c)}
                    onLaunchRelay={(src) => {
                        setLauncherTarget(null);
                        setRelaySourceCampaign(src);
                        setRelayModalOpen(true);
                    }}
                    onApplyCreativeRecommendation={(camp, rec) =>
                        handleOpenCreativeRecommendationLauncher(camp, rec)
                    }
                    onOpenErroneousLeads={
                        effectiveAgencyScoped
                            ? undefined
                            : () =>
                                  openLeadBucketInCrm(
                                      metaQuality.bucket_lead_ids?.erroneous,
                                      'Meta Ads · Erróneos (llegaron mal)',
                                  )
                    }
                    onOpenUncontactedLeads={
                        effectiveAgencyScoped
                            ? undefined
                            : () =>
                                  openLeadBucketInCrm(
                                      metaQuality.bucket_lead_ids?.uncontacted,
                                      'Meta Ads · Sin contactar',
                                  )
                    }
                    onOpenConnect={onOpenConnect}
                />
            )}

            {/* ══ SUB-VIEW 3: VENTAS Y COHORTES CRM ════════════════════════════════ */}
            {!effectiveAgencyScoped && subTab === 'sales' && (
                <div className="space-y-5">
                    {/* UNIFIED SOFT FOTO-4 COHORT STRIP */}
                    <div className="rounded-2xl bg-[#F4F7FC] border border-slate-200/70 px-5 sm:px-6 py-5">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-0 md:divide-x md:divide-slate-200/80">
                            <div className="md:pr-6">
                                <div className="text-xs font-medium text-slate-600">
                                    Ingresaron y cerraron en este período
                                </div>
                                <div className="flex items-baseline gap-2.5 mt-1.5">
                                    <span className="text-3xl font-black text-[#0176D3] tracking-tight tabular-nums">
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
                            {dateAnomalyCount > 0 && (
                                <div className="mx-6 mt-3 mb-1 rounded-xl bg-amber-50 border border-amber-200/80 px-3.5 py-2 flex items-center gap-2 text-xs text-amber-900">
                                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                                    <span>
                                        Detectamos <strong>{dateAnomalyCount} cierre(s)</strong> con fecha de cierre
                                        anterior al ingreso al CRM — haz clic en la fila para revisar y corregir.
                                    </span>
                                </div>
                            )}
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
                                                        <div>{item.won_date || '—'}</div>
                                                        {item.has_date_anomaly && (
                                                            <span
                                                                title={`Fecha de cierre (${item.won_date}) anterior al ingreso CRM (${item.created_date})`}
                                                                className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-sans text-[10px] font-semibold"
                                                            >
                                                                <AlertTriangle className="w-2.5 h-2.5" />
                                                                Revisar fechas
                                                            </span>
                                                        )}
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

            <CampaignDetailSheet
                campaign={overviewSelectedCampaign}
                companyId={companyId}
                since={since}
                until={until}
                selectedAdAccountId={selectedAdAccountId}
                preferredPageId={preferredPageId}
                canManageMetaAds={canManageMetaAds}
                agencyScoped={effectiveAgencyScoped}
                maxDailyBudgetUsd={effectiveMaxDailyBudgetUsd}
                recommendations={
                    overviewSelectedCampaign
                        ? (recsData?.recommendations || []).filter(
                              (r) => !r.dismissed && r.campaign_id === overviewSelectedCampaign.campaign_id,
                          )
                        : []
                }
                onClose={() => setOverviewSelectedCampaign(null)}
                onOpenLead={effectiveAgencyScoped ? undefined : openLeadInCrm}
                onCampaignMutated={refreshAll}
                onOpenConnect={onOpenConnect}
                onAddAdToCampaign={(camp, adSetId) => {
                    setOverviewSelectedCampaign(null);
                    setRelaySourceCampaign(null);
                    setLauncherTarget({
                        mode: 'existing_budget',
                        campaignId: camp.campaign_id,
                        campaignName: camp.campaign_name,
                        adSetId,
                    });
                    setRelayModalOpen(true);
                }}
                onAddAdSetWithAd={(camp) => {
                    setOverviewSelectedCampaign(null);
                    setRelaySourceCampaign(null);
                    setLauncherTarget({
                        mode: 'new_adset_in_campaign',
                        campaignId: camp.campaign_id,
                        campaignName: camp.campaign_name,
                    });
                    setRelayModalOpen(true);
                }}
                onApplyRecommendationWithAi={(camp, rec, adSetId) =>
                    handleOpenCreativeRecommendationLauncher(camp, rec, adSetId)
                }
            />

            <MetaCampaignLauncherModal
                open={relayModalOpen}
                companyId={companyId}
                selectedAdAccountId={selectedAdAccountId}
                preferredPageId={preferredPageId}
                relaySourceCampaign={relaySourceCampaign}
                initialTarget={launcherTarget}
                agencyScoped={effectiveAgencyScoped}
                maxDailyBudgetUsd={effectiveMaxDailyBudgetUsd}
                historicalCpl={leadCpl > 0 ? leadCpl : null}
                onClose={() => {
                    setRelayModalOpen(false);
                    setRelaySourceCampaign(null);
                    setLauncherTarget(null);
                }}
                onCreated={() => {
                    setRelayModalOpen(false);
                    setRelaySourceCampaign(null);
                    setLauncherTarget(null);
                    refreshAll();
                }}
                onOpenConnect={onOpenConnect}
            />

            {!effectiveAgencyScoped && (
                <>
                    <MetaGuardrailModal
                        open={guardrailModalOpen}
                        companyId={companyId}
                        selectedAdAccountId={selectedAdAccountId}
                        initialRule={guardrailRule}
                        initialEvents={guardrailEvents}
                        initialHeartbeat={data?.monitor_heartbeat || null}
                        canManage={canManageMetaAds}
                        onClose={() => setGuardrailModalOpen(false)}
                        onUpdated={refreshAll}
                    />

                    <MetaCapiModal
                        open={capiModalOpen}
                        companyId={companyId}
                        selectedAdAccountId={selectedAdAccountId}
                        canManage={canManageMetaAds}
                        onClose={() => setCapiModalOpen(false)}
                        onUpdated={refreshAll}
                    />
                </>
            )}
        </div>
    );
}
