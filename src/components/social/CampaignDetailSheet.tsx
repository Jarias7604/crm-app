import { useCallback, useEffect, useState } from 'react';
import {
    AlertTriangle,
    Award,
    Check,
    Clock,
    ExternalLink,
    Loader2,
    Pause,
    Pencil,
    Play,
    Plus,
    ShieldCheck,
    Sparkles,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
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
    type MetaAdPerformance,
    type MetaAdSetPerformance,
    type MetaAdsCampaignPoint,
    type MetaCampaignDailyPoint,
    type MetaCampaignDetailResponse,
    type MetaRecommendationItem,
} from '../../services/social/metaAdsService';
import { MetaAdsIcon } from './SocialBrandKit';
import {
    fmtCompactMetric,
    fmtUsd,
    formatCampaignBudgetSummary,
    formatShortDateEs,
    getStatusMeta,
} from './campaignDisplayUtils';
import { MetaTargetingPicker, type MetaTargetingSelection } from './MetaTargetingPicker';
import { InfoHint } from '../InfoHint';
import { ModernSelect } from '../ui/ModernSelect';
import {
    classifyCreativeRecommendation,
    getCreativeRecommendationActionLabel,
} from './metaCreativeBridge';

interface CampaignDetailSheetProps {
    campaign: MetaAdsCampaignPoint | null;
    companyId: string;
    since: string;
    until: string;
    selectedAdAccountId?: string;
    preferredPageId?: string;
    canManageMetaAds?: boolean;
    agencyScoped?: boolean;
    maxDailyBudgetUsd?: number | null;
    recommendations?: MetaRecommendationItem[];
    onClose: () => void;
    onOpenLead?: (leadId: string) => void;
    onCampaignMutated?: () => void;
    onOpenConnect?: () => void;
    onAddAdToCampaign?: (campaign: MetaAdsCampaignPoint, adSetId?: string) => void;
    onAddAdSetWithAd?: (campaign: MetaAdsCampaignPoint) => void;
    onApplyRecommendationWithAi?: (
        campaign: MetaAdsCampaignPoint,
        recommendation: MetaRecommendationItem,
        adSetId?: string,
    ) => void;
}

const QUICK_BUDGET_PRESETS = [5, 8, 10, 15, 20];

function renderFrequencyValue(freq: number) {
    if (!freq || freq <= 0) return null;
    if (freq >= 3.0) {
        return (
            <span
                className="text-rose-700 font-bold"
                title="Fatiga creativa (≥ 3.0x): la misma persona ya vio este anuncio 3+ veces. Conviene rotar creativo ($0 extra)."
            >
                {freq}x · Fatiga
            </span>
        );
    }
    if (freq >= 2.5) {
        return (
            <span
                className="text-amber-700 font-bold"
                title="Alerta temprana (2.5x–3.0x): vigila el costo por lead y prepara un creativo nuevo."
            >
                {freq}x · Vigilar
            </span>
        );
    }
    return <span>{freq}x</span>;
}

function InlineDailyBudgetEditor({
    currentUsd,
    saving,
    onSave,
    onCancel,
}: {
    currentUsd: number;
    saving: boolean;
    onSave: (nextUsd: number) => void;
    onCancel: () => void;
}) {
    const [val, setVal] = useState(String(Math.round(currentUsd) || 5));
    const num = Number(val);
    const valid = Number.isFinite(num) && num >= 2 && num <= 500;
    const pctJump = currentUsd > 0 && valid ? ((num - currentUsd) / currentUsd) * 100 : 0;

    return (
        <div
            onClick={(e) => e.stopPropagation()}
            className="mt-2 rounded-xl border border-blue-200 bg-blue-50/60 p-2.5 space-y-2"
            data-testid="inline-budget-editor"
        >
            <div className="flex flex-wrap items-center gap-1.5">
                <div className="relative w-24">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">$</span>
                    <input
                        type="number"
                        min={2}
                        max={500}
                        step={1}
                        value={val}
                        onChange={(e) => setVal(e.target.value)}
                        aria-label="Nuevo presupuesto diario USD"
                        className="w-full pl-5 pr-2 py-1 rounded-lg border border-blue-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#0176D3]"
                    />
                </div>
                <div className="flex items-center gap-1">
                    {QUICK_BUDGET_PRESETS.map((p) => (
                        <button
                            key={p}
                            type="button"
                            onClick={() => setVal(String(p))}
                            className={`px-2 py-1 rounded-md text-[10.5px] font-bold cursor-pointer transition ${
                                Number(val) === p
                                    ? 'bg-[#0176D3] text-white'
                                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                        >
                            ${p}
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-1 ml-auto">
                    <button
                        type="button"
                        disabled={!valid || saving}
                        onClick={() => valid && onSave(Number(num.toFixed(2)))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0176D3] hover:bg-[#0160AC] text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
                    >
                        {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                        Guardar
                    </button>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={onCancel}
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[10.5px] font-semibold text-slate-600 cursor-pointer"
                    >
                        Cancelar
                    </button>
                </div>
            </div>
            {pctJump > 30 && (
                <p className="text-[10px] text-amber-800 font-medium">
                    Aviso: subir +{Math.round(pctJump)}% de golpe puede reiniciar la fase de aprendizaje de Meta.
                </p>
            )}
            {!valid && (
                <p className="text-[10px] text-rose-700 font-medium">
                    Ingresa un presupuesto diario entre $2 y $500 USD.
                </p>
            )}
        </div>
    );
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
    preferredPageId,
    canManageMetaAds = true,
    agencyScoped = false,
    maxDailyBudgetUsd = null,
    recommendations = [],
    onClose,
    onOpenLead,
    onCampaignMutated,
    onOpenConnect,
    onAddAdToCampaign,
    onAddAdSetWithAd,
    onApplyRecommendationWithAi,
}: CampaignDetailSheetProps) {
    const [daily, setDaily] = useState<MetaCampaignDailyPoint[]>([]);
    const [detailData, setDetailData] = useState<MetaCampaignDetailResponse | null>(null);
    const [loadingDaily, setLoadingDaily] = useState(false);
    const [detailError, setDetailError] = useState<string | null>(null);
    const [leadStageFilter, setLeadStageFilter] = useState<'all' | 'won' | 'open' | 'erroneous'>('all');
    const [adStatusFilter, setAdStatusFilter] = useState<'all' | 'active' | 'paused'>('all');
    const [togglingEntityKey, setTogglingEntityKey] = useState<string | null>(null);
    const [editingBudgetKey, setEditingBudgetKey] = useState<string | null>(null);
    const [savingBudgetKey, setSavingBudgetKey] = useState<string | null>(null);

    // Inline "+ Nuevo conjunto (hijo)" creator inside existing campaign
    const [adSetCreatorOpen, setAdSetCreatorOpen] = useState(false);
    const [newAdSetName, setNewAdSetName] = useState('');
    const [newAdSetBudget, setNewAdSetBudget] = useState('5');
    const [newAdSetCountry, setNewAdSetCountry] = useState('SV');
    const [newAdSetAgeMin, setNewAdSetAgeMin] = useState(25);
    const [newAdSetAgeMax, setNewAdSetAgeMax] = useState(65);
    const [newAdSetEndDate, setNewAdSetEndDate] = useState('');
    const [newAdSetStatus, setNewAdSetStatus] = useState<'PAUSED' | 'ACTIVE'>('PAUSED');
    const [newAdSetPageId, setNewAdSetPageId] = useState('');
    const [availablePages, setAvailablePages] = useState<Array<{ id: string; name: string }>>([]);
    const [loadingPages, setLoadingPages] = useState(false);
    const [newAdSetTargeting, setNewAdSetTargeting] = useState<MetaTargetingSelection>({
        mode: 'open',
        advantageAudience: true,
        interests: [],
        workPositions: [],
        behaviors: [],
    });
    const [creatingAdSet, setCreatingAdSet] = useState(false);

    useEffect(() => {
        setLeadStageFilter('all');
        setAdStatusFilter('all');
        setEditingBudgetKey(null);
        setAdSetCreatorOpen(false);
    }, [campaign?.campaign_id]);

    useEffect(() => {
        if (!campaign?.campaign_id || !companyId) return;
        let cancelled = false;
        setLoadingPages(true);
        metaAdsService
            .getLaunchResources(companyId, {
                ad_account_id: selectedAdAccountId,
                ...(preferredPageId ? { page_id: preferredPageId } : {}),
            })
            .then((res) => {
                if (cancelled) return;
                const list = (res.pages || []).map((p) => ({ id: p.id, name: p.name }));
                setAvailablePages(list);
                setNewAdSetPageId((prev) => {
                    if (prev && list.some((p) => p.id === prev)) return prev;
                    const preferred = preferredPageId ? list.find((p) => p.id === preferredPageId) : undefined;
                    return preferred?.id || list[0]?.id || '';
                });
            })
            .catch(() => {
                if (!cancelled) setAvailablePages([]);
            })
            .finally(() => {
                if (!cancelled) setLoadingPages(false);
            });
        return () => {
            cancelled = true;
        };
    }, [campaign?.campaign_id, companyId, selectedAdAccountId, preferredPageId]);

    const fetchDetail = useCallback(async () => {
        if (!campaign) return;
        const canQueryMeta = /^\d+$/.test(campaign.campaign_id) && Boolean(companyId);
        if (!canQueryMeta) {
            setDaily([]);
            setDetailData(null);
            setDetailError(null);
            return;
        }
        setLoadingDaily(true);
        setDetailError(null);
        try {
            const res = await metaAdsService.getCampaignDetail(companyId, {
                campaign_id: campaign.campaign_id,
                since,
                until,
                objective: campaign.objective,
                ad_account_id: selectedAdAccountId || undefined,
            });
            setDaily(res.daily || []);
            setDetailData(res);
            if (res.meta_error) setDetailError(res.meta_error);
        } catch (err: any) {
            setDetailError(err?.message || 'No se pudo cargar el detalle de campaña');
        } finally {
            setLoadingDaily(false);
        }
    }, [campaign, companyId, since, until, selectedAdAccountId]);

    useEffect(() => {
        fetchDetail();
    }, [fetchDetail]);

    useEffect(() => {
        if (!campaign) return;
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, [campaign, onClose]);

    if (!campaign) return null;

    const effectiveCanManage =
        typeof detailData?.can_manage_meta_ads === 'boolean'
            ? detailData.can_manage_meta_ads
            : canManageMetaAds;

    const handleToggleEntity = async (
        entityType: 'adset' | 'ad',
        entityId: string,
        entityName: string,
        currentStatus: string,
    ) => {
        if (!companyId || !effectiveCanManage) {
            toast.error('Solo un administrador puede activar o pausar elementos en Meta.');
            return;
        }
        const nextStatus: 'ACTIVE' | 'PAUSED' = currentStatus === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
        const key = `${entityType}:${entityId}`;
        setTogglingEntityKey(key);
        try {
            const res = await metaAdsService.toggleEntityStatus(companyId, {
                entity_type: entityType,
                entity_id: entityId,
                status: nextStatus,
                ad_account_id: selectedAdAccountId || undefined,
            });
            const label = entityType === 'ad' ? 'Anuncio' : 'Conjunto';
            toast.success(
                `${label} "${entityName}" ${nextStatus === 'PAUSED' ? 'pausado' : 'activado'} y verificado en Meta (${res.verified_status || nextStatus})`,
            );
            await fetchDetail();
            onCampaignMutated?.();
        } catch (err: any) {
            toast.error(err?.message || 'Meta rechazó cambiar el estado');
            if (err?.needs_write_permission) onOpenConnect?.();
        } finally {
            setTogglingEntityKey(null);
        }
    };

    const handleSaveBudget = async (
        entityType: 'campaign' | 'adset',
        entityId: string,
        entityName: string,
        nextDailyUsd: number,
    ) => {
        if (!companyId || !effectiveCanManage) {
            toast.error('Solo un administrador puede editar presupuestos en Meta.');
            return;
        }
        const key = `${entityType}:${entityId}`;
        setSavingBudgetKey(key);
        try {
            const res = await metaAdsService.updateEntityBudget(companyId, {
                entity_type: entityType,
                entity_id: entityId,
                daily_budget_usd: nextDailyUsd,
                ad_account_id: selectedAdAccountId || undefined,
            });
            toast.success(
                `Presupuesto de "${entityName}" actualizado y verificado en Meta: $${res.verified_daily_budget_usd.toFixed(2)}/día`,
            );
            if (res.learning_reset_warning) {
                toast(res.learning_reset_warning, { icon: '⚠️', duration: 6000 });
            }
            setEditingBudgetKey(null);
            await fetchDetail();
            onCampaignMutated?.();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo actualizar el presupuesto en Meta');
            if (err?.needs_write_permission) onOpenConnect?.();
        } finally {
            setSavingBudgetKey(null);
        }
    };

    const handleCreateAdSet = async () => {
        if (!campaign || !companyId || !effectiveCanManage) return;
        const cleanName = newAdSetName.trim();
        if (!cleanName) {
            toast.error('Escribe un nombre para el nuevo conjunto (ej. ERP | audiencia intereses B2B)');
            return;
        }
        const resolvedPage = newAdSetPageId || preferredPageId || availablePages[0]?.id || '';
        if (!resolvedPage) {
            toast.error('Selecciona la página de Facebook del conjunto');
            return;
        }
        const isCbo = detailData?.budget_level === 'campaign';
        const parsedUsd = Number(newAdSetBudget);
        if (!isCbo) {
            if (!Number.isFinite(parsedUsd) || parsedUsd < 2 || parsedUsd > 500) {
                toast.error('El presupuesto diario debe estar entre $2 y $500 USD');
                return;
            }
            if (maxDailyBudgetUsd && parsedUsd > maxDailyBudgetUsd) {
                toast.error(`Tu límite de presupuesto como Agencia es de $${maxDailyBudgetUsd.toFixed(2)}/día`);
                return;
            }
        }
        setCreatingAdSet(true);
        try {
            const res = await metaAdsService.createMetaAdSet(companyId, {
                ad_account_id: selectedAdAccountId || undefined,
                campaign_id: campaign.campaign_id,
                adset_name: cleanName,
                page_id: resolvedPage,
                ...(!isCbo ? { daily_budget_usd: parsedUsd } : {}),
                countries: [newAdSetCountry],
                age_min: newAdSetAgeMin,
                age_max: newAdSetAgeMax,
                advantage_audience: newAdSetTargeting.advantageAudience,
                ...(newAdSetTargeting.mode === 'b2b'
                    ? {
                          targeting_interests: newAdSetTargeting.interests,
                          targeting_work_positions: newAdSetTargeting.workPositions,
                          targeting_behaviors: newAdSetTargeting.behaviors,
                      }
                    : {}),
                ...(newAdSetEndDate ? { stop_time: `${newAdSetEndDate}T23:59:59-06:00` } : {}),
                publish_status: newAdSetStatus,
                objective: campaign.objective === 'OUTCOME_ENGAGEMENT' ? 'OUTCOME_ENGAGEMENT' : 'OUTCOME_LEADS',
            });
            toast.success(
                `Conjunto "${res.adset.name}" creado en Meta (${res.adset.status === 'ACTIVE' ? 'activo' : 'pausado'}). Ahora agrega anuncios dentro.`,
            );
            setAdSetCreatorOpen(false);
            setNewAdSetName('');
            await fetchDetail();
            onCampaignMutated?.();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo crear el conjunto en Meta');
            if (err?.needs_write_permission) onOpenConnect?.();
        } finally {
            setCreatingAdSet(false);
        }
    };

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
    const fallbackAdSets = campaign.adsets_summary || [];
    const detailedAdSets: MetaAdSetPerformance[] = detailData?.adsets || [];
    const detailedAds: MetaAdPerformance[] = detailData?.ads || [];
    const adCounts = {
        all: detailedAds.length,
        active: detailedAds.filter((a) => a.status === 'ACTIVE').length,
        paused: detailedAds.filter((a) => a.status === 'PAUSED').length,
    };
    const filteredAds = detailedAds.filter((a) => {
        if (adStatusFilter === 'active') return a.status === 'ACTIVE';
        if (adStatusFilter === 'paused') return a.status === 'PAUSED';
        return true;
    });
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
        ...(!agencyScoped
            ? [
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
              ]
            : []),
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
                className="w-full md:max-w-[660px] max-h-[90vh] md:max-h-none md:h-full bg-white rounded-t-3xl md:rounded-none md:border-l border-slate-200 shadow-2xl flex flex-col overflow-hidden"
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
                                    : 'bg-[#EEF5FC] text-[#0176D3] border border-blue-200/70'
                            }`}
                        >
                            <MetaAdsIcon className="w-4 h-4 shrink-0" />
                            <span>{campaign.insight_note}</span>
                        </div>
                    )}

                    {/* Foto 4 Soft Summary Band */}
                    <div className="rounded-2xl bg-[#F4F7FC] border border-slate-200/70 p-4 space-y-2.5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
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
                                <div className="flex items-center justify-between gap-1">
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                        <span className="truncate">Presupuesto</span>
                                        <InfoHint
                                            align="left"
                                            text="Escala máximo +20% cada 3–4 días (ej. $10 → $12 → $15/día) para no reiniciar el aprendizaje de Meta. Evita crear 2 campañas del mismo producto en el mismo país."
                                        />
                                    </span>
                                    {effectiveCanManage && detailData?.can_edit_campaign_budget && (detailData.campaign_daily_budget || 0) > 0 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setEditingBudgetKey(
                                                    editingBudgetKey === `campaign:${campaign.campaign_id}`
                                                        ? null
                                                        : `campaign:${campaign.campaign_id}`,
                                                )
                                            }
                                            data-testid="edit-campaign-budget-btn"
                                            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                                        >
                                            <Pencil className="w-2.5 h-2.5" /> Editar
                                        </button>
                                    )}
                                </div>
                                <div className="text-base font-black text-slate-900 mt-0.5 tabular-nums">
                                    {detailData?.campaign_daily_budget && detailData.campaign_daily_budget > 0
                                        ? `${fmtUsd(detailData.campaign_daily_budget)}/día`
                                        : budgetSummary.primary}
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
                                <div className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                    <span className="truncate">{costPerResultLabel}</span>
                                    <InfoHint
                                        align="center"
                                        text="Cuánto pagas por cada formulario en Meta. En software B2B (ERP/CRM), $3.50–$5.50 es saludable; para bajarlo, pausa anuncios caros y rota Reels/Flyers nuevos cada 10–14 días."
                                    />
                                </div>
                                <div className="text-lg font-black text-[#0176D3] mt-0.5 tabular-nums">
                                    {resultsCount > 0 ? fmtUsd(costPerResult) : '—'}
                                </div>
                                <div className="text-[10.5px] font-medium text-slate-500">
                                    {fmtCompactMetric(resultsCount)} {resultLabel}
                                </div>
                            </div>
                            <div>
                                {agencyScoped ? (
                                    <>
                                        <div className="text-[11px] font-medium text-slate-500">Leads CRM</div>
                                        <div className="text-lg font-black text-emerald-700 mt-0.5 tabular-nums">
                                            {crmLeadsCount}
                                        </div>
                                        <div className="text-[10.5px] font-semibold text-slate-500">
                                            {crmValidLeads} válidos{crmErroneousLeads > 0 ? ` · ${crmErroneousLeads} err.` : ''}
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="text-[11px] font-medium text-slate-500">Ventas CRM</div>
                                        <div className="text-lg font-black text-emerald-700 mt-0.5 tabular-nums">
                                            {crmWonAmount > 0 ? fmtUsd(crmWonAmount) : `${crmWonDeals}`}
                                        </div>
                                        {campaign.roas !== null && campaign.roas !== undefined && (
                                            <div className="text-[10.5px] font-bold text-emerald-700">
                                                ROAS {campaign.roas}x
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                        {editingBudgetKey === `campaign:${campaign.campaign_id}` && (detailData?.campaign_daily_budget || 0) > 0 && (
                            <InlineDailyBudgetEditor
                                currentUsd={detailData!.campaign_daily_budget!}
                                saving={savingBudgetKey === `campaign:${campaign.campaign_id}`}
                                onSave={(nextUsd) =>
                                    handleSaveBudget('campaign', campaign.campaign_id, campaign.campaign_name, nextUsd)
                                }
                                onCancel={() => setEditingBudgetKey(null)}
                            />
                        )}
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

                    {recommendations.length > 0 && (
                        <div
                            data-testid="campaign-drawer-recommendations"
                            className="rounded-2xl border border-blue-200/80 bg-[#F4F7FC] overflow-hidden"
                        >
                            <div className="px-4 py-2.5 border-b border-blue-100 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-[#0176D3]" />
                                    <h4 className="text-xs font-bold text-slate-900">
                                        Recomendaciones para esta campaña ({recommendations.length})
                                    </h4>
                                </div>
                                <span className="text-[10px] font-semibold text-slate-500">Motor Meta + CRM</span>
                            </div>
                            <div className="divide-y divide-blue-100/80 text-[11px] bg-white">
                                {recommendations.slice(0, 4).map((rec) => {
                                    const creativeKind = classifyCreativeRecommendation(rec);
                                    const activeAdSetId =
                                        detailedAdSets.find((a) => a.status === 'ACTIVE')?.id || detailedAdSets[0]?.id;
                                    return (
                                        <div key={rec.key} className="px-4 py-2.5 space-y-1.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="space-y-1 min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span
                                                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                                                rec.category === 'critical'
                                                                    ? 'bg-rose-100 text-rose-800'
                                                                    : rec.category === 'opportunity'
                                                                      ? 'bg-emerald-100 text-emerald-800'
                                                                      : 'bg-amber-100 text-amber-900'
                                                            }`}
                                                        >
                                                            {rec.category === 'critical'
                                                                ? 'Urgente'
                                                                : rec.category === 'opportunity'
                                                                  ? 'Ganador'
                                                                  : 'Atención'}
                                                        </span>
                                                        <span className="font-bold text-slate-900">{rec.title}</span>
                                                    </div>
                                                    <p className="text-[10.5px] text-slate-600">{rec.summary}</p>
                                                </div>
                                                {creativeKind &&
                                                    effectiveCanManage &&
                                                    onApplyRecommendationWithAi &&
                                                    campaign.normalized_status !== 'completed' && (
                                                        <button
                                                            type="button"
                                                            data-testid="btn-apply-rec-ai"
                                                            onClick={() =>
                                                                onApplyRecommendationWithAi(campaign, rec, activeAdSetId)
                                                            }
                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0176D3] hover:bg-[#0160AC] text-white text-[10.5px] font-bold shrink-0 cursor-pointer shadow-xs transition"
                                                        >
                                                            <Sparkles className="w-3 h-3" />
                                                            {getCreativeRecommendationActionLabel(creativeKind)}
                                                        </button>
                                                    )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Conjuntos de anuncios (AdSets) con métricas reales, edición $/día y pausa/activación */}
                    {(detailedAdSets.length > 0 || fallbackAdSets.length > 0) && (
                        <div
                            data-testid="campaign-adsets-section"
                            className="rounded-2xl border border-slate-200/80 bg-white overflow-visible"
                        >
                            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60 rounded-t-2xl">
                                <div>
                                    <h4 className="text-xs font-bold text-slate-900 inline-flex items-center gap-1">
                                        <span>
                                            Conjuntos de anuncios y presupuestos ({detailedAdSets.length || fallbackAdSets.length})
                                        </span>
                                        <InfoHint
                                            align="left"
                                            text="Cada conjunto es un público con su presupuesto diario. Usa '+ Anuncio' para meter fotos o Reels nuevos compartiendo el mismo presupuesto ($0 extra). Usa '+ Nuevo conjunto' solo para otro público o producto."
                                        />
                                    </h4>
                                    <p className="text-[10.5px] text-slate-400">
                                        {detailData?.budget_level === 'campaign'
                                            ? 'Presupuesto compartido a nivel campaña (CBO) · Control individual de conjuntos'
                                            : 'Edita presupuesto diario ($/día) o pausa conjuntos sin abrir Meta'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    {campaign.lifetime_rush_risk && (
                                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold shrink-0">
                                            Riesgo de quemado final
                                        </span>
                                    )}
                                    {effectiveCanManage && /^\d+$/.test(campaign.campaign_id) && campaign.normalized_status !== 'completed' && (
                                        <button
                                            type="button"
                                            data-testid="btn-add-child-adset"
                                            onClick={() => setAdSetCreatorOpen((v) => !v)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0176D3] hover:bg-[#0160AC] text-white text-[10.5px] font-bold transition cursor-pointer"
                                        >
                                            <Plus className="w-3 h-3" />
                                            {adSetCreatorOpen ? 'Cerrar' : 'Nuevo conjunto'}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {adSetCreatorOpen && (
                                <div
                                    data-testid="inline-adset-creator"
                                    className="px-4 py-3.5 border-b border-slate-200 bg-[#F8FAFC] space-y-3 text-xs"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <div className="text-[11.5px] font-bold text-slate-900">
                                                Crear conjunto hijo en esta campaña
                                            </div>
                                            <p className="text-[10.5px] text-slate-500">
                                                Divide tu presupuesto por producto o audiencia (ej. ERP B2B vs SIPLE Abierta), igual que en Meta Ads Manager.
                                            </p>
                                        </div>
                                        {onAddAdSetWithAd && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAdSetCreatorOpen(false);
                                                    onAddAdSetWithAd(campaign);
                                                }}
                                                className="text-[10.5px] font-bold text-[#0176D3] hover:underline shrink-0 cursor-pointer"
                                            >
                                                Crear conjunto + primer anuncio →
                                            </button>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                                                Nombre del conjunto
                                            </label>
                                            <input
                                                type="text"
                                                value={newAdSetName}
                                                onChange={(e) => setNewAdSetName(e.target.value)}
                                                placeholder="Ej. ERP | Clientes potenciales | audiencia B2B"
                                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                                                {detailData?.budget_level === 'campaign'
                                                    ? 'Presupuesto'
                                                    : `Presupuesto diario (USD${maxDailyBudgetUsd ? ` · máx $${maxDailyBudgetUsd}` : ''})`}
                                            </label>
                                            {detailData?.budget_level === 'campaign' ? (
                                                <div className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-[11px] font-semibold text-slate-600">
                                                    Hereda presupuesto compartido (CBO)
                                                </div>
                                            ) : (
                                                <div className="relative">
                                                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                                                    <input
                                                        type="number"
                                                        min={2}
                                                        max={maxDailyBudgetUsd || 500}
                                                        step={1}
                                                        value={newAdSetBudget}
                                                        onChange={(e) => setNewAdSetBudget(e.target.value)}
                                                        className="w-full pl-6 pr-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                        <div>
                                            <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">Página</label>
                                            <ModernSelect
                                                value={newAdSetPageId}
                                                onChange={setNewAdSetPageId}
                                                size="sm"
                                                loading={loadingPages}
                                                placeholder="Seleccionar página"
                                                options={availablePages.map((p) => ({
                                                    value: p.id,
                                                    label: p.name,
                                                    dotClass: 'bg-blue-500',
                                                }))}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">País</label>
                                            <ModernSelect
                                                value={newAdSetCountry}
                                                onChange={setNewAdSetCountry}
                                                size="sm"
                                                options={[
                                                    { value: 'SV', label: 'El Salvador (SV)' },
                                                    { value: 'GT', label: 'Guatemala (GT)' },
                                                    { value: 'HN', label: 'Honduras (HN)' },
                                                    { value: 'CR', label: 'Costa Rica (CR)' },
                                                    { value: 'US', label: 'Estados Unidos (US)' },
                                                ]}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-semibold text-slate-600 mb-1">Edad</label>
                                            <div className="flex items-center gap-1">
                                                <input
                                                    type="number"
                                                    min={18}
                                                    max={65}
                                                    value={newAdSetAgeMin}
                                                    onChange={(e) => setNewAdSetAgeMin(Number(e.target.value) || 25)}
                                                    className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 bg-white text-center text-[11px]"
                                                />
                                                <span className="text-slate-400">–</span>
                                                <input
                                                    type="number"
                                                    min={newAdSetAgeMin}
                                                    max={65}
                                                    value={newAdSetAgeMax}
                                                    onChange={(e) => setNewAdSetAgeMax(Number(e.target.value) || 65)}
                                                    className="w-full px-1.5 py-1.5 rounded-lg border border-slate-200 bg-white text-center text-[11px]"
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-semibold text-slate-600 mb-1">Fin (opcional)</label>
                                            <input
                                                type="date"
                                                value={newAdSetEndDate}
                                                onChange={(e) => setNewAdSetEndDate(e.target.value)}
                                                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                                            />
                                        </div>
                                    </div>

                                    <MetaTargetingPicker
                                        companyId={companyId}
                                        adAccountId={selectedAdAccountId}
                                        value={newAdSetTargeting}
                                        onChange={setNewAdSetTargeting}
                                        compact
                                    />

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px] font-semibold">
                                            <button
                                                type="button"
                                                onClick={() => setNewAdSetStatus('PAUSED')}
                                                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                                                    newAdSetStatus === 'PAUSED' ? 'bg-slate-900 text-white' : 'text-slate-500'
                                                }`}
                                            >
                                                Crear pausado (recomendado)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setNewAdSetStatus('ACTIVE')}
                                                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                                                    newAdSetStatus === 'ACTIVE' ? 'bg-emerald-600 text-white' : 'text-slate-500'
                                                }`}
                                            >
                                                Crear activo
                                            </button>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setAdSetCreatorOpen(false)}
                                                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 cursor-pointer"
                                            >
                                                Cancelar
                                            </button>
                                            <button
                                                type="button"
                                                disabled={creatingAdSet}
                                                onClick={handleCreateAdSet}
                                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#032D60] hover:bg-[#022249] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                            >
                                                {creatingAdSet ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                                                Guardar conjunto en Meta
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {detailedAdSets.length > 0 ? (
                                <div className="divide-y divide-slate-100 text-[11px]">
                                    {detailedAdSets.map((as) => {
                                        const asStatus = getStatusMeta(as.normalized_status);
                                        const editKey = `adset:${as.id}`;
                                        const isEditing = editingBudgetKey === editKey;
                                        const isToggling = togglingEntityKey === editKey;
                                        const canToggle = effectiveCanManage && /^\d+$/.test(as.id) && as.normalized_status !== 'completed';
                                        const isOn = as.status === 'ACTIVE';

                                        return (
                                            <div key={as.id} className="px-4 py-3 space-y-1.5">
                                                <div className="flex items-start justify-between gap-2.5">
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="font-bold text-slate-900 truncate">{as.name}</span>
                                                            <span
                                                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold ${asStatus.pillClass}`}
                                                            >
                                                                <span className={`w-1.5 h-1.5 rounded-full ${asStatus.dotClass}`} />
                                                                {asStatus.label}
                                                            </span>
                                                        </div>
                                                        <div className="text-[10px] text-slate-400 mt-0.5">
                                                            {as.ads_count > 0 ? `${as.ads_active_count}/${as.ads_count} anuncios activos` : 'Sin anuncios'}
                                                            {as.end_time ? ` · Fin ${formatShortDateEs(as.end_time)}` : ' · Sin fecha fin'}
                                                        </div>
                                                        {as.delivery_issue && (
                                                            <div className="text-[10px] text-rose-700 font-semibold mt-0.5">
                                                                {as.delivery_issue}
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <div className="text-right">
                                                            <div className="font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                                                {as.daily_budget && as.daily_budget > 0
                                                                    ? `${fmtUsd(as.daily_budget)}/día`
                                                                    : as.lifetime_budget && as.lifetime_budget > 0
                                                                      ? `${fmtUsd(as.lifetime_budget)} total`
                                                                      : 'Hereda CBO'}
                                                            </div>
                                                            {effectiveCanManage && as.can_edit_daily_budget && (as.daily_budget || 0) > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setEditingBudgetKey(isEditing ? null : editKey)}
                                                                    data-testid={`edit-adset-budget-${as.id}`}
                                                                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                                                                >
                                                                    <Pencil className="w-2.5 h-2.5" /> Editar $/día
                                                                </button>
                                                            )}
                                                            {!as.can_edit_daily_budget && (as.lifetime_budget || 0) > 0 && (
                                                                <div className="text-[9.5px] text-slate-400">Lifetime</div>
                                                            )}
                                                        </div>
                                                        {effectiveCanManage && onAddAdToCampaign && campaign.normalized_status !== 'completed' && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onAddAdToCampaign(campaign, as.id)}
                                                                title="Agregar un anuncio creativo dentro de este conjunto"
                                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 text-[#0176D3] text-[10px] font-bold cursor-pointer"
                                                            >
                                                                <Plus className="w-2.5 h-2.5" /> Anuncio
                                                            </button>
                                                        )}
                                                        {canToggle && (
                                                            <button
                                                                type="button"
                                                                disabled={isToggling}
                                                                onClick={() => handleToggleEntity('adset', as.id, as.name, as.status)}
                                                                title={isOn ? 'Pausar conjunto en Meta' : 'Activar conjunto en Meta'}
                                                                data-testid={`toggle-adset-${as.id}`}
                                                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-50"
                                                            >
                                                                {isToggling ? (
                                                                    <Loader2 className="w-3 h-3 animate-spin" />
                                                                ) : isOn ? (
                                                                    <Pause className="w-3 h-3" />
                                                                ) : (
                                                                    <Play className="w-3 h-3 text-emerald-600" />
                                                                )}
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-4 gap-2 pt-1 text-[10.5px] bg-slate-50/70 rounded-lg px-2.5 py-1.5 tabular-nums">
                                                    <div>
                                                        <span className="text-slate-400 block text-[9.5px]">Gastado</span>
                                                        <span className="font-bold text-slate-900">{fmtUsd(as.spend)}</span>
                                                        {as.today_spend > 0 && (
                                                            <span className="text-[9.5px] text-slate-500"> · Hoy {fmtUsd(as.today_spend)}</span>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <span className="text-slate-400 block text-[9.5px]">{as.result_label}</span>
                                                        <span className="font-bold text-slate-900">{fmtCompactMetric(as.results)}</span>
                                                    </div>
                                                    <div>
                                                        <span className="text-slate-400 block text-[9.5px]">Costo / res.</span>
                                                        <span className="font-bold text-[#0176D3]">
                                                            {as.results > 0 ? fmtUsd(as.cost_per_result) : '—'}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="inline-flex items-center gap-1 text-slate-400 text-[9.5px]">
                                                            <span>CTR · Frec.</span>
                                                            <InfoHint
                                                                align="right"
                                                                text="Frecuencia = veces que la misma persona vio tu anuncio. Menos de 2.5x: sano · 2.5x–3.0x: vigilar · 3.0x o más: fatiga creativa (toca rotar anuncio con $0 extra). El CRM te alerta automáticamente al pasar de 2.5x–3.0x. CTR ≥ 1.5% es muy bueno en B2B."
                                                            />
                                                        </span>
                                                        <span className="font-semibold text-slate-700 block">
                                                            {as.ctr}%
                                                            {as.frequency > 0 && (
                                                                <>
                                                                    {' · '}
                                                                    {renderFrequencyValue(as.frequency)}
                                                                </>
                                                            )}
                                                        </span>
                                                    </div>
                                                </div>

                                                {isEditing && (as.daily_budget || 0) > 0 && (
                                                    <InlineDailyBudgetEditor
                                                        currentUsd={as.daily_budget!}
                                                        saving={savingBudgetKey === editKey}
                                                        onSave={(nextUsd) => handleSaveBudget('adset', as.id, as.name, nextUsd)}
                                                        onCancel={() => setEditingBudgetKey(null)}
                                                    />
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-100 text-[11px]">
                                    {fallbackAdSets.map((as) => (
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
                            )}
                        </div>
                    )}

                    {/* Rendimiento por Anuncio (creativos ganadores vs perdedores + pausa/activación individual) */}
                    {(loadingDaily || detailedAds.length > 0) && (
                        <div
                            data-testid="campaign-ads-section"
                            className="rounded-2xl border border-slate-200/80 bg-white overflow-visible"
                        >
                            <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/60 rounded-t-2xl space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-xs font-bold text-slate-900 inline-flex items-center gap-1">
                                            <span>Rendimiento por Anuncio ({detailedAds.length})</span>
                                            <InfoHint
                                                align="left"
                                                text="Rota creativos cada 10–14 días sin subir presupuesto: cuando un anuncio pase de 2.5x–3.0x de frecuencia o suba su costo por lead, crea 1–2 piezas nuevas en Creative Agent con otro dolor, súbelas con '+ Agregar anuncio' ($0 extra) y pausa aquí los perdedores."
                                            />
                                        </h4>
                                        <p className="text-[10.5px] text-slate-400">
                                            Identifica qué creativo trae leads baratos y ventas CRM, y pausa perdedores en 1 clic
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {loadingDaily && detailedAds.length === 0 && (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />
                                        )}
                                        {effectiveCanManage && onAddAdToCampaign && campaign.normalized_status !== 'completed' && (
                                            <button
                                                type="button"
                                                data-testid="btn-add-ad-to-campaign"
                                                onClick={() => onAddAdToCampaign(campaign, detailedAdSets[0]?.id)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10.5px] font-bold transition cursor-pointer"
                                            >
                                                <Plus className="w-3 h-3" /> Agregar anuncio
                                            </button>
                                        )}
                                    </div>
                                </div>
                                {detailedAds.length > 1 && (
                                    <div className="flex items-center gap-1.5">
                                        {[
                                            { id: 'all' as const, label: `Todos (${adCounts.all})` },
                                            { id: 'active' as const, label: `Activos (${adCounts.active})` },
                                            { id: 'paused' as const, label: `Pausados (${adCounts.paused})` },
                                        ].map((f) => (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setAdStatusFilter(f.id)}
                                                className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer transition ${
                                                    adStatusFilter === f.id
                                                        ? 'bg-slate-900 text-white'
                                                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                                                }`}
                                            >
                                                {f.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {loadingDaily && detailedAds.length === 0 ? (
                                <div className="px-4 py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando anuncios y creativos…
                                </div>
                            ) : filteredAds.length === 0 ? (
                                <div className="px-4 py-5 text-center text-xs text-slate-400">
                                    No hay anuncios en este filtro.
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-100 text-[11px]">
                                    {filteredAds.map((ad: MetaAdPerformance) => {
                                        const adStatus = getStatusMeta(ad.normalized_status);
                                        const key = `ad:${ad.id}`;
                                        const isToggling = togglingEntityKey === key;
                                        const isOn = ad.status === 'ACTIVE';
                                        const canToggle = effectiveCanManage && /^\d+$/.test(ad.id) && campaign.normalized_status !== 'completed';

                                        return (
                                            <div key={ad.id} className="px-4 py-3 space-y-2">
                                                <div className="flex items-start justify-between gap-2.5">
                                                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                                        <CampaignThumbnail
                                                            thumbnailUrl={ad.thumbnail_url}
                                                            name={ad.name}
                                                            statusDotClass={adStatus.dotClass}
                                                            sizeClass="w-10 h-10"
                                                        />
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="font-bold text-slate-900 truncate max-w-[270px]" title={ad.name}>
                                                                    {ad.name}
                                                                </span>
                                                                {ad.performance_tag === 'winner' && (
                                                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9.5px] font-bold">
                                                                        <Award className="w-2.5 h-2.5" /> Ganador
                                                                    </span>
                                                                )}
                                                                {ad.performance_tag === 'loser' && (
                                                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[9.5px] font-bold">
                                                                        <AlertTriangle className="w-2.5 h-2.5" /> Revisar
                                                                    </span>
                                                                )}
                                                                {ad.performance_tag === 'issue' && (
                                                                    (() => {
                                                                        const eff = String(ad.effective_status || '').toUpperCase();
                                                                        const isPending = eff === 'PENDING_REVIEW' || eff === 'IN_PROCESS';
                                                                        return isPending ? (
                                                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9.5px] font-bold">
                                                                                {eff === 'IN_PROCESS' ? 'En proceso' : 'En revisión'}
                                                                            </span>
                                                                        ) : (
                                                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9.5px] font-bold">
                                                                                Error Meta
                                                                            </span>
                                                                        );
                                                                    })()
                                                                )}
                                                                {ad.performance_tag === 'paused' && (
                                                                    <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[9.5px] font-semibold">
                                                                        Pausado
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                                                {ad.adset_name ? `Conjunto: ${ad.adset_name}` : adStatus.label}
                                                            </div>
                                                            {ad.performance_reason && (
                                                                <div
                                                                    className={`text-[10px] font-semibold mt-0.5 ${
                                                                        ad.performance_tag === 'winner'
                                                                            ? 'text-emerald-700'
                                                                            : ad.performance_tag === 'issue' &&
                                                                                ['PENDING_REVIEW', 'IN_PROCESS'].includes(String(ad.effective_status || '').toUpperCase())
                                                                              ? 'text-amber-700'
                                                                              : ad.performance_tag === 'loser' || ad.performance_tag === 'issue'
                                                                                ? 'text-rose-700'
                                                                                : 'text-slate-500'
                                                                    }`}
                                                                >
                                                                    {ad.performance_reason}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {canToggle && (
                                                        <button
                                                            type="button"
                                                            disabled={isToggling}
                                                            onClick={() => handleToggleEntity('ad', ad.id, ad.name, ad.status)}
                                                            title={isOn ? 'Pausar solo este anuncio en Meta' : 'Activar solo este anuncio en Meta'}
                                                            data-testid={`toggle-ad-${ad.id}`}
                                                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold shrink-0 cursor-pointer transition disabled:opacity-50 ${
                                                                isOn && ad.performance_tag === 'loser'
                                                                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                                                    : isOn
                                                                      ? 'border border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                                                                      : 'border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                                                            }`}
                                                        >
                                                            {isToggling ? (
                                                                <Loader2 className="w-3 h-3 animate-spin" />
                                                            ) : isOn ? (
                                                                <Pause className="w-3 h-3" />
                                                            ) : (
                                                                <Play className="w-3 h-3" />
                                                            )}
                                                            {isOn ? 'Pausar' : 'Activar'}
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px] bg-slate-50/70 rounded-lg px-2.5 py-1.5 tabular-nums">
                                                    <div>
                                                        <span className="text-slate-400 block text-[9.5px]">Gastado</span>
                                                        <span className="font-bold text-slate-900">{fmtUsd(ad.spend)}</span>
                                                        {ad.today_spend > 0 && (
                                                            <span className="text-[9.5px] text-slate-500"> · Hoy {fmtUsd(ad.today_spend)}</span>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <span className="text-slate-400 block text-[9.5px]">{ad.result_label}</span>
                                                        <span className="font-bold text-[#0176D3]">
                                                            {ad.results > 0 ? `${fmtCompactMetric(ad.results)} · ${fmtUsd(ad.cost_per_result)}` : '0'}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="inline-flex items-center gap-1 text-slate-400 text-[9.5px]">
                                                            <span>CTR · Conv · Frec</span>
                                                            <InfoHint
                                                                align="right"
                                                                text="CTR = % que hace clic · Conv = % que llena formulario · Frec = veces que la misma persona vio este anuncio (< 2.5x sano · 2.5x–3.0x vigilar · ≥ 3.0x fatiga, toca refrescar creativo). El CRM avisa automáticamente en Recomendaciones y Radar."
                                                            />
                                                        </span>
                                                        <span className="font-semibold text-slate-700 block">
                                                            {ad.ctr}%
                                                            {ad.click_to_lead_pct > 0 ? ` · ${ad.click_to_lead_pct}%` : ''}
                                                            {ad.frequency > 0 && (
                                                                <>
                                                                    {' · '}
                                                                    {renderFrequencyValue(ad.frequency)}
                                                                </>
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="text-slate-400 block text-[9.5px]">CRM / Ventas</span>
                                                        {ad.crm_won_deals > 0 ? (
                                                            <span className="font-bold text-emerald-700">
                                                                {ad.crm_won_deals} vta · {fmtUsd(ad.crm_won_amount)}
                                                                {ad.roas ? ` (${ad.roas}x)` : ''}
                                                            </span>
                                                        ) : ad.crm_leads > 0 ? (
                                                            <span className="font-semibold text-slate-800">
                                                                {ad.crm_leads} CRM
                                                                {ad.crm_erroneous_leads > 0 && (
                                                                    <span className="text-rose-600"> · {ad.crm_erroneous_leads} err.</span>
                                                                )}
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-400">—</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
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
                                    <span className="w-3 h-0.5 bg-[#0176D3]" />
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
                                                <stop offset="5%" stopColor="#0176D3" stopOpacity={0.18} />
                                                <stop offset="95%" stopColor="#0176D3" stopOpacity={0} />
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
                                            stroke="#0176D3"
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
                                                ? 'border-[#0176D3] bg-[#0176D3]'
                                                : step.tone === 'rose'
                                                  ? 'border-rose-500 bg-rose-500'
                                                  : 'border-slate-300'
                                        }`}
                                    />
                                    <span
                                        className={
                                            step.active
                                                ? 'font-bold text-[#0176D3]'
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
                                                ? 'text-[#0176D3]'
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
                                        { count: crmActivePipeline, color: 'bg-[#0176D3]', label: 'En gestión' },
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

                    {/* Attributed CRM Leads & Sales (hidden PII in Agency Mode) */}
                    {agencyScoped ? (
                        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3.5 flex items-start gap-2.5">
                            <ShieldCheck className="w-4 h-4 text-[#0176D3] shrink-0 mt-0.5" />
                            <div className="text-[11px] text-slate-600 leading-relaxed">
                                <strong className="text-slate-900">Privacidad de clientes (Modo Agencia):</strong>{' '}
                                Ves el conteo agregado ({crmLeadsCount} leads en CRM · {crmValidLeads} válidos · {crmErroneousLeads} erróneos) para optimizar tus anuncios. Los nombres, teléfonos y montos de venta son visibles únicamente para el Administrador de la empresa.
                            </div>
                        </div>
                    ) : (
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
                                                ? 'bg-blue-50 text-[#0176D3]'
                                                : lead.stage_bucket === 'uncontacted'
                                                  ? 'bg-amber-50 text-amber-800'
                                                  : 'bg-slate-100 text-slate-600';
                                    return (
                                        <button
                                            key={lead.id}
                                            type="button"
                                            onClick={() => onOpenLead?.(lead.id)}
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
                                                <ExternalLink className="w-3.5 h-3.5 text-[#0176D3]" />
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    )}
                </div>
            </div>
        </div>
    );
}
