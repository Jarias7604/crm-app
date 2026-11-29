import { useEffect, useState } from 'react';
import {
    AlertTriangle,
    Check,
    ChevronDown,
    ChevronRight,
    Copy,
    Image as ImageIcon,
    Loader2,
    ShieldCheck,
    Sparkles,
    Upload,
    Video,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
    metaAdsService,
    type AiCampaignProposal,
    type MetaAdsCampaignPoint,
    type MetaFlyerOption,
    type MetaLaunchPageOption,
    type MetaLeadFormOption,
} from '../../services/social/metaAdsService';
import { socialPlanningService } from '../../services/social/socialPlanningService';
import { InfoHint } from '../InfoHint';
import { initiateMetaAdsOAuth } from './SocialBrandKit';
import { buildStandardizedCampaignName } from './campaignDisplayUtils';

interface MetaCampaignLauncherModalProps {
    open: boolean;
    companyId: string;
    selectedAdAccountId?: string;
    relaySourceCampaign?: MetaAdsCampaignPoint | null;
    historicalCpl?: number | null;
    onClose: () => void;
    onCreated: () => void;
    onOpenConnect?: () => void;
}

type LauncherStep = 1 | 2 | 3;

export function MetaCampaignLauncherModal({
    open,
    companyId,
    selectedAdAccountId,
    relaySourceCampaign,
    historicalCpl,
    onClose,
    onCreated,
    onOpenConnect,
}: MetaCampaignLauncherModalProps) {
    const [step, setStep] = useState<LauncherStep>(1);
    const [loadingRes, setLoadingRes] = useState(false);
    const [hasWritePermission, setHasWritePermission] = useState(true);
    const [accountName, setAccountName] = useState('');
    const [pages, setPages] = useState<MetaLaunchPageOption[]>([]);
    const [leadForms, setLeadForms] = useState<MetaLeadFormOption[]>([]);
    const [flyers, setFlyers] = useState<MetaFlyerOption[]>([]);

    // Step 1: Strategy & Budget
    const [objective, setObjective] = useState<'OUTCOME_LEADS' | 'OUTCOME_ENGAGEMENT'>('OUTCOME_LEADS');
    const [strategyMode, setStrategyMode] = useState<'always_on' | 'scheduled_relay'>('always_on');
    const [campaignName, setCampaignName] = useState('CRM_LEADS_ALWAYS_ON_SV');
    const [dailyBudgetUsd, setDailyBudgetUsd] = useState('15');
    const [countryCode, setCountryCode] = useState('SV');
    const [ageMin, setAgeMin] = useState(24);
    const [ageMax, setAgeMax] = useState(60);
    const [pageId, setPageId] = useState('');
    const [leadFormId, setLeadFormId] = useState('');
    const [startDate, setStartDate] = useState('');
    const [stopDate, setStopDate] = useState('');

    // AI Assistant
    const [aiLoading, setAiLoading] = useState(false);
    const [proposal, setProposal] = useState<AiCampaignProposal | null>(null);
    const [selectedVariationIdx, setSelectedVariationIdx] = useState(0);
    const [showHeygenScript, setShowHeygenScript] = useState(false);

    // Step 2: Copy & Creative
    const [headline, setHeadline] = useState('Control total y facturación DTE en un solo lugar');
    const [primaryText, setPrimaryText] = useState(
        '¿Sigues cuadrando inventarios, compras y facturas DTE en hojas separadas?\n\nSolicita una demo gratuita de 30 minutos por Google Meet y mira el sistema funcionando para tu empresa.',
    );
    const [description, setDescription] = useState('Respuesta en minutos por WhatsApp');
    const [cta, setCta] = useState('LEARN_MORE');
    const [mediaUrl, setMediaUrl] = useState('');
    const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
    const [uploadingMedia, setUploadingMedia] = useState(false);

    // Step 3: Safe Publish
    const [publishStatus, setPublishStatus] = useState<'PAUSED' | 'ACTIVE'>('PAUSED');
    const [creating, setCreating] = useState(false);
    const [needsWriteUpgrade, setNeedsWriteUpgrade] = useState(false);

    useEffect(() => {
        if (!open || !companyId) return;
        setStep(1);
        setNeedsWriteUpgrade(false);

        if (relaySourceCampaign) {
            const isEng = String(relaySourceCampaign.objective || '').includes('ENGAGEMENT');
            setObjective(isEng ? 'OUTCOME_ENGAGEMENT' : 'OUTCOME_LEADS');
            setCampaignName(
                buildStandardizedCampaignName(
                    relaySourceCampaign.campaign_name.replace(/CAMPAÑA|NOVIEMBRE|OCTUBRE|2026/gi, '').trim() || 'CRM',
                    isEng ? 'OUTCOME_ENGAGEMENT' : 'OUTCOME_LEADS',
                    'always_on',
                    countryCode,
                ),
            );
            if ((relaySourceCampaign.daily_budget || 0) > 0) {
                setDailyBudgetUsd(String(Math.round(Number(relaySourceCampaign.daily_budget))));
            }
        } else {
            setCampaignName(buildStandardizedCampaignName('ERP', 'OUTCOME_LEADS', 'always_on', countryCode));
        }

        const load = async () => {
            setLoadingRes(true);
            try {
                const res = await metaAdsService.getLaunchResources(companyId, {
                    ad_account_id: selectedAdAccountId,
                });
                setHasWritePermission(Boolean(res.has_write_permission));
                setNeedsWriteUpgrade(!res.has_write_permission);
                setAccountName(res.ad_account?.account_name || '');
                setPages(res.pages || []);
                setLeadForms(res.lead_forms || []);
                setFlyers(res.flyers || []);
                if (res.pages?.[0]?.id) setPageId(res.pages[0].id);
                if (res.lead_forms?.[0]?.id) setLeadFormId(res.lead_forms[0].id);
                if (!mediaUrl && res.flyers?.[0]?.url) {
                    setMediaUrl(res.flyers[0].url);
                    setMediaType('image');
                }
            } catch (err: any) {
                toast.error(err?.message || 'No se pudieron cargar los recursos de Meta');
            } finally {
                setLoadingRes(false);
            }
        };
        load();
    }, [open, companyId, selectedAdAccountId, relaySourceCampaign]);

    const handlePageChange = async (nextPageId: string) => {
        setPageId(nextPageId);
        if (!nextPageId) return;
        try {
            const res = await metaAdsService.getLaunchResources(companyId, {
                ad_account_id: selectedAdAccountId,
                page_id: nextPageId,
            });
            setLeadForms(res.lead_forms || []);
            setLeadFormId(res.lead_forms?.[0]?.id || '');
        } catch {
            setLeadForms([]);
            setLeadFormId('');
        }
    };

    const handleSuggestWithAi = async () => {
        setAiLoading(true);
        try {
            const selectedPageName = pages.find((p) => p.id === pageId)?.name || null;
            const selectedFormName = leadForms.find((f) => f.id === leadFormId)?.name || null;
            const res = await metaAdsService.generateAiCampaignProposal(companyId, {
                objective,
                source_campaign_name: relaySourceCampaign?.campaign_name || null,
                ad_account_id: selectedAdAccountId || null,
                page_id: pageId || null,
                page_name: selectedPageName,
                country_code: countryCode,
                lead_form_name: selectedFormName,
            });
            const p = res.proposal;
            setProposal(p);
            if (p.campaign_name) setCampaignName(p.campaign_name);
            if (p.daily_budget_usd) setDailyBudgetUsd(String(p.daily_budget_usd));
            if (p.ad_variations?.[0]) {
                setSelectedVariationIdx(0);
                setHeadline(p.ad_variations[0].headline);
                setPrimaryText(p.ad_variations[0].primary_text);
                setDescription(p.ad_variations[0].description || '');
                setCta(p.ad_variations[0].cta || 'LEARN_MORE');
            }
            setShowHeygenScript(true);
            toast.success(
                res.ai_powered
                    ? 'Propuesta generada con la data real de tus leads CRM'
                    : 'Plantilla recomendada cargada desde tus métricas CRM',
            );
        } catch (err: any) {
            toast.error(err?.message || 'Error al generar sugerencia IA');
        } finally {
            setAiLoading(false);
        }
    };

    const handleUploadCreative = async (file: File | null) => {
        if (!file) return;
        setUploadingMedia(true);
        try {
            const { url, isVideo } = await socialPlanningService.uploadPlanningMedia(companyId, file);
            setMediaUrl(url);
            setMediaType(isVideo ? 'video' : 'image');
            toast.success(isVideo ? 'Video listo para el anuncio' : 'Imagen lista para el anuncio');
        } catch (err: any) {
            toast.error(err?.message || 'Error subiendo archivo');
        } finally {
            setUploadingMedia(false);
        }
    };

    const handleLaunch = async () => {
        if (!pageId) {
            toast.error('Selecciona una página de Facebook en el Paso 1');
            setStep(1);
            return;
        }
        if (objective === 'OUTCOME_LEADS' && !leadFormId) {
            toast.error('Selecciona un Formulario de Meta en el Paso 1');
            setStep(1);
            return;
        }
        if (!mediaUrl || !headline.trim() || !primaryText.trim()) {
            toast.error('Agrega un creativo (imagen o video) y textos en el Paso 2');
            setStep(2);
            return;
        }

        setCreating(true);
        try {
            const res = await metaAdsService.createMetaCampaign(companyId, {
                ad_account_id: selectedAdAccountId,
                page_id: pageId,
                campaign_name: campaignName.trim(),
                objective,
                daily_budget_usd: Math.max(2, Number(dailyBudgetUsd) || 10),
                countries: [countryCode],
                age_min: ageMin,
                age_max: ageMax,
                strategy_mode: strategyMode,
                ...(strategyMode === 'scheduled_relay' && startDate
                    ? { start_time: `${startDate}T06:00:00-06:00` }
                    : {}),
                ...(strategyMode === 'scheduled_relay' && stopDate
                    ? { stop_time: `${stopDate}T23:59:59-06:00` }
                    : {}),
                publish_status: publishStatus,
                ...(objective === 'OUTCOME_LEADS' ? { lead_form_id: leadFormId } : {}),
                headline: headline.trim(),
                primary_text: primaryText.trim(),
                description: description.trim(),
                cta,
                media_url: mediaUrl,
                media_type: mediaType,
            });

            toast.success(
                res.status === 'ACTIVE'
                    ? `Campaña "${res.campaign_name}" creada y activada en Meta`
                    : `Borrador "${res.campaign_name}" guardado en Meta (pausado y listo)`,
            );
            onCreated();
            onClose();
        } catch (err: any) {
            if (err?.needs_write_permission) {
                setNeedsWriteUpgrade(true);
            }
            toast.error(err?.message || 'No se pudo crear la campaña en Meta');
        } finally {
            setCreating(false);
        }
    };

    if (!open) return null;

    const monthlyEst = Math.round((Number(dailyBudgetUsd) || 0) * 30);
    const hasHistCpl = typeof historicalCpl === 'number' && Number.isFinite(historicalCpl) && historicalCpl > 0;
    const estLeadsLow =
        objective === 'OUTCOME_LEADS' && monthlyEst > 0
            ? Math.max(1, Math.round(hasHistCpl ? (monthlyEst / (historicalCpl as number)) * 0.85 : monthlyEst / 12))
            : 0;
    const estLeadsHigh =
        objective === 'OUTCOME_LEADS' && monthlyEst > 0
            ? Math.max(estLeadsLow + 1, Math.round(hasHistCpl ? (monthlyEst / (historicalCpl as number)) * 1.25 : monthlyEst / 6))
            : 0;
    const estimateBasis = hasHistCpl
        ? `tu costo real histórico ($${(historicalCpl as number).toFixed(2)}/lead)`
        : 'referencia B2B ($6–$12/lead)';
    const activeVariation = proposal?.ad_variations?.[selectedVariationIdx] || null;
    const activeVideoScript =
        String(activeVariation?.video_script || '').trim() || String(proposal?.video_script || '').trim();
    const activeWhyItWorks = String(activeVariation?.why_it_works || '').trim();

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
            <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
                {/* Clean Header */}
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                    <div>
                        <h3 className="text-base font-black text-slate-900">
                            {relaySourceCampaign ? 'Crear relevo de campaña' : 'Nueva campaña en Meta Ads'}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            {accountName || 'Cuenta publicitaria'} · Sin salir del CRM y con trazabilidad automática de ROI
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Minimalist 3-Step Strip */}
                <div className="px-6 py-2.5 bg-[#F8FAFC] border-b border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 sm:gap-5 text-xs">
                        {(
                            [
                                { id: 1 as LauncherStep, label: '1. Estrategia' },
                                { id: 2 as LauncherStep, label: '2. Anuncio' },
                                { id: 3 as LauncherStep, label: '3. Revisar' },
                            ] as const
                        ).map((s) => (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => setStep(s.id)}
                                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                                    step === s.id
                                        ? 'bg-[#EFF6FF] text-[#1D4ED8] font-bold'
                                        : 'text-slate-500 hover:text-slate-800 font-medium'
                                }`}
                            >
                                {s.label}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={handleSuggestWithAi}
                        disabled={aiLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                    >
                        {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                        Sugerir con IA
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs">
                    {/* Permission upgrade banner if only ads_read was connected previously */}
                    {needsWriteUpgrade && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <div className="text-[11px] text-amber-900 leading-relaxed">
                                    <strong>Permiso de escritura pendiente:</strong> tu conexión actual solo lee métricas (<code>ads_read</code>). Reconecta habilitando <code>ads_management</code> para publicar directo desde aquí.
                                </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => initiateMetaAdsOAuth(companyId)}
                                    className="px-3 py-1.5 rounded-lg bg-[#0081FB] hover:bg-[#006FE0] text-white text-[11px] font-semibold cursor-pointer"
                                >
                                    Habilitar OAuth
                                </button>
                                {onOpenConnect && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onClose();
                                            onOpenConnect();
                                        }}
                                        className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-[11px] font-semibold text-amber-900 cursor-pointer"
                                    >
                                        Token
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {proposal?.recommended_angle && (
                        <div className="rounded-xl bg-[#F4F7FC] border border-blue-100 px-4 py-3 text-[11.5px] text-slate-700 space-y-1">
                            <div>
                                <span className="font-bold text-[#1D4ED8]">
                                    Recomendación IA
                                    {proposal.analysis_summary?.page_name
                                        ? ` (${proposal.analysis_summary.page_name})`
                                        : ''}
                                    :
                                </span>{' '}
                                {proposal.recommended_angle}
                            </div>
                            {proposal.analysis_summary && (
                                <div className="text-[10.5px] text-slate-500">
                                    Analizó {proposal.analysis_summary.leads_analyzed} leads CRM ·{' '}
                                    {proposal.analysis_summary.won_deals} ventas ($
                                    {proposal.analysis_summary.won_revenue.toLocaleString()}) ·{' '}
                                    {proposal.analysis_summary.serious_leads} leads serios ·{' '}
                                    {proposal.analysis_summary.meta_ads_analyzed} anuncios Meta (90d)
                                </div>
                            )}
                            {proposal.analysis_summary?.serious_buyer_profile && (
                                <div className="text-[10.5px] text-slate-600">
                                    <strong className="text-slate-700">Perfil serio:</strong>{' '}
                                    {proposal.analysis_summary.serious_buyer_profile}
                                </div>
                            )}
                        </div>
                    )}

                    {/* STEP 1 */}
                    {step === 1 && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1.5">Objetivo</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { id: 'OUTCOME_LEADS' as const, label: 'Clientes Potenciales' },
                                            { id: 'OUTCOME_ENGAGEMENT' as const, label: 'Crecimiento' },
                                        ].map((o) => (
                                            <button
                                                key={o.id}
                                                type="button"
                                                onClick={() => setObjective(o.id)}
                                                className={`px-3 py-2 rounded-xl border text-left font-semibold transition cursor-pointer ${
                                                    objective === o.id
                                                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                                                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                                }`}
                                            >
                                                {o.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <div className="flex items-center gap-1 mb-1.5">
                                        <label className="font-semibold text-slate-700">Ritmo de campaña</label>
                                        <InfoHint
                                            align="right"
                                            text="Siempre activa (Always-On) evita que la campaña muera a fin de mes y conserve su aprendizaje en Meta; solo cambias el anuncio por dentro cuando sube de 2.5x."
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setStrategyMode('always_on')}
                                            className={`px-3 py-2 rounded-xl border text-left font-semibold transition cursor-pointer ${
                                                strategyMode === 'always_on'
                                                    ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                                                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                            }`}
                                        >
                                            Siempre activa
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setStrategyMode('scheduled_relay')}
                                            className={`px-3 py-2 rounded-xl border text-left font-semibold transition cursor-pointer ${
                                                strategyMode === 'scheduled_relay'
                                                    ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                                                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                            }`}
                                        >
                                            Con fecha fin
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {strategyMode === 'scheduled_relay' && (
                                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Inicio</label>
                                        <input
                                            type="date"
                                            value={startDate}
                                            onChange={(e) => setStartDate(e.target.value)}
                                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Fin programado</label>
                                        <input
                                            type="date"
                                            value={stopDate}
                                            onChange={(e) => setStopDate(e.target.value)}
                                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="sm:col-span-2">
                                    <div className="flex items-center gap-1 mb-1">
                                        <label className="font-semibold text-slate-700">Nombre estándar en Meta y CRM</label>
                                        <InfoHint
                                            align="left"
                                            text="Usamos un nombre limpio sin mes para que cada lead y cada venta cerrada se emparejen automáticamente en Rendimiento comercial."
                                        />
                                    </div>
                                    <input
                                        type="text"
                                        value={campaignName}
                                        onChange={(e) => setCampaignName(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-800"
                                    />
                                </div>

                                <div>
                                    <div className="flex items-center gap-1 mb-1">
                                        <label className="font-semibold text-slate-700">Presupuesto / día</label>
                                        <InfoHint
                                            align="right"
                                            text="Meta cobra por día dentro de este límite. Estimado mensual = presupuesto diario × 30 días."
                                        />
                                    </div>
                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">$</span>
                                        <input
                                            type="number"
                                            min={2}
                                            step={1}
                                            value={dailyBudgetUsd}
                                            onChange={(e) => setDailyBudgetUsd(e.target.value)}
                                            className="w-full pl-6 pr-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-900"
                                        />
                                    </div>
                                    <p className="text-[10.5px] text-slate-400 mt-1">~${monthlyEst.toLocaleString()} USD/mes</p>
                                    {objective === 'OUTCOME_LEADS' && monthlyEst > 0 && (
                                        <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8]">
                                            <span>Est. ~{estLeadsLow}–{estLeadsHigh} leads/mes</span>
                                            <InfoHint
                                                align="right"
                                                text={`Cálculo basado en ${estimateBasis}. Al renovar creatividades y bajar la fatiga, el costo por lead tiende a bajar y acercarse al rango alto.`}
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Página que anuncia</label>
                                    <select
                                        value={pageId}
                                        onChange={(e) => handlePageChange(e.target.value)}
                                        disabled={loadingRes}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                                    >
                                        {pages.length === 0 && <option value="">Sin páginas conectadas</option>}
                                        {pages.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">País</label>
                                    <select
                                        value={countryCode}
                                        onChange={(e) => setCountryCode(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                                    >
                                        <option value="SV">El Salvador (SV)</option>
                                        <option value="GT">Guatemala (GT)</option>
                                        <option value="HN">Honduras (HN)</option>
                                        <option value="CR">Costa Rica (CR)</option>
                                        <option value="US">Estados Unidos (US)</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Edad objetivo</label>
                                    <div className="flex items-center gap-1.5">
                                        <input
                                            type="number"
                                            min={18}
                                            max={65}
                                            value={ageMin}
                                            onChange={(e) => setAgeMin(Number(e.target.value) || 24)}
                                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-center font-medium"
                                        />
                                        <span className="text-slate-400">–</span>
                                        <input
                                            type="number"
                                            min={18}
                                            max={65}
                                            value={ageMax}
                                            onChange={(e) => setAgeMax(Number(e.target.value) || 60)}
                                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-center font-medium"
                                        />
                                    </div>
                                </div>
                            </div>

                            {objective === 'OUTCOME_LEADS' && (
                                <div className="space-y-1.5">
                                    <div className="flex items-center gap-1">
                                        <label className="font-semibold text-slate-700">Formulario Instantáneo (anti-erróneos)</label>
                                        <InfoHint
                                            align="left"
                                            text="Elige un formulario de Meta en modo Mayor Intención (con confirmación manual de WhatsApp) para reducir números falsos o erróneos."
                                        />
                                    </div>
                                    <select
                                        value={leadFormId}
                                        onChange={(e) => setLeadFormId(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                                    >
                                        {leadForms.length === 0 && (
                                            <option value="">No se encontraron formularios en esta página</option>
                                        )}
                                        {leadForms.map((f) => (
                                            <option key={f.id} value={f.id}>
                                                {f.name}
                                                {typeof f.leads_count === 'number' ? ` (${f.leads_count} leads)` : ''}
                                            </option>
                                        ))}
                                    </select>
                                    {leadForms.length > 0 &&
                                        leadForms.find((f) => f.id === leadFormId)?.source === 'ad_creative' && (
                                            <p className="text-[11px] text-slate-500">
                                                Formulario detectado automáticamente desde tus anuncios previos en Meta Ads.
                                            </p>
                                        )}
                                    {leadForms.length === 0 && (
                                        <input
                                            type="text"
                                            value={leadFormId}
                                            onChange={(e) => setLeadFormId(e.target.value)}
                                            placeholder="O pega manualmente el ID del formulario de Meta (opcional)"
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400"
                                        />
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* STEP 2 */}
                    {step === 2 && (
                        <div className="space-y-4">
                            {proposal?.ad_variations && proposal.ad_variations.length > 0 && (
                                <div className="space-y-1.5">
                                    <span className="text-[11px] font-semibold text-slate-500">
                                        Ángulos generados por IA (elige 1 para editar):
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {proposal.ad_variations.map((v, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => {
                                                    setSelectedVariationIdx(idx);
                                                    setHeadline(v.headline);
                                                    setPrimaryText(v.primary_text);
                                                    setDescription(v.description || '');
                                                    setCta(v.cta || 'LEARN_MORE');
                                                }}
                                                className={`px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer transition ${
                                                    selectedVariationIdx === idx
                                                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                                                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                                }`}
                                            >
                                                {v.label}
                                            </button>
                                        ))}
                                    </div>
                                    {activeWhyItWorks && (
                                        <p className="text-[11px] text-[#1D4ED8] bg-[#F4F7FC] border border-blue-100 rounded-lg px-2.5 py-1.5">
                                            <strong>Por qué funciona:</strong> {activeWhyItWorks}
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="sm:col-span-2">
                                    <label className="block font-semibold text-slate-700 mb-1">Título del anuncio</label>
                                    <input
                                        type="text"
                                        value={headline}
                                        onChange={(e) => setHeadline(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-800"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">Botón</label>
                                    <select
                                        value={cta}
                                        onChange={(e) => setCta(e.target.value)}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium"
                                    >
                                        <option value="LEARN_MORE">Más información</option>
                                        <option value="SIGN_UP">Registrarse</option>
                                        <option value="GET_QUOTE">Cotizar</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">Texto principal</label>
                                <textarea
                                    rows={4}
                                    value={primaryText}
                                    onChange={(e) => setPrimaryText(e.target.value)}
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-slate-800 leading-relaxed"
                                />
                            </div>

                            {activeVideoScript && (
                                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                                    <button
                                        type="button"
                                        onClick={() => setShowHeygenScript((s) => !s)}
                                        className="w-full px-3.5 py-2.5 flex items-center justify-between text-left font-semibold text-slate-800 cursor-pointer"
                                    >
                                        <span className="inline-flex items-center gap-1.5">
                                            <Video className="w-3.5 h-3.5 text-[#1D4ED8]" />
                                            Guión listo para video en HeyGen / ChatGPT (25s)
                                        </span>
                                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showHeygenScript ? 'rotate-180' : ''}`} />
                                    </button>
                                    {showHeygenScript && (
                                        <div className="px-3.5 pb-3 space-y-2 border-t border-slate-200/70 pt-2">
                                            <pre className="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                                                {activeVideoScript}
                                            </pre>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    navigator.clipboard.writeText(activeVideoScript);
                                                    toast.success('Guión copiado para pegarlo en ChatGPT + HeyGen');
                                                }}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                                            >
                                                <Copy className="w-3 h-3" /> Copiar guión
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Creative Picker: Upload OR Flyer Studio */}
                            <div className="space-y-2.5 pt-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-slate-700">
                                        Creativo del anuncio (video HeyGen o flyer)
                                    </span>
                                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] font-semibold text-[11px] cursor-pointer">
                                        {uploadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                        Subir video (.mp4) o imagen
                                        <input
                                            type="file"
                                            accept="image/*,video/mp4,video/quicktime,video/webm"
                                            className="hidden"
                                            disabled={uploadingMedia}
                                            onChange={(e) => handleUploadCreative(e.target.files?.[0] || null)}
                                        />
                                    </label>
                                </div>

                                {mediaUrl && (
                                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 flex items-center gap-3">
                                        {mediaType === 'video' ? (
                                            <video src={mediaUrl} className="w-20 h-14 object-cover rounded-lg bg-slate-900" controls />
                                        ) : (
                                            <img src={mediaUrl} alt="Creativo seleccionado" className="w-16 h-14 object-cover rounded-lg border border-slate-200" />
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
                                                <Check className="w-3.5 h-3.5" />
                                                {mediaType === 'video' ? 'Video seleccionado' : 'Imagen seleccionada'}
                                            </p>
                                            <p className="text-[10.5px] text-slate-500 truncate">{mediaUrl}</p>
                                        </div>
                                    </div>
                                )}

                                {flyers.length > 0 && (
                                    <div className="space-y-1.5">
                                        <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                                            <ImageIcon className="w-3 h-3" /> O elige un diseño reciente de Flyer Studio:
                                        </span>
                                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-32 overflow-y-auto pr-1">
                                            {flyers.map((f) => {
                                                const active = mediaUrl === f.url;
                                                return (
                                                    <button
                                                        key={f.id}
                                                        type="button"
                                                        onClick={() => {
                                                            setMediaUrl(f.url);
                                                            setMediaType('image');
                                                        }}
                                                        title={f.label}
                                                        className={`relative rounded-xl overflow-hidden border aspect-square cursor-pointer transition ${
                                                            active
                                                                ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/30'
                                                                : 'border-slate-200 hover:border-slate-400'
                                                        }`}
                                                    >
                                                        <img src={f.url} alt={f.label} className="w-full h-full object-cover" />
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* STEP 3 */}
                    {step === 3 && (
                        <div className="space-y-4">
                            <div className="rounded-2xl bg-[#F4F7FC] border border-slate-200/70 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div>
                                    <span className="text-[10.5px] text-slate-500">Campaña</span>
                                    <p className="font-bold text-slate-900 truncate mt-0.5">{campaignName}</p>
                                </div>
                                <div>
                                    <span className="text-[10.5px] text-slate-500">Presupuesto</span>
                                    <p className="font-bold text-[#1D4ED8] mt-0.5">${dailyBudgetUsd}/día (~${monthlyEst.toLocaleString()}/mes)</p>
                                    {objective === 'OUTCOME_LEADS' && monthlyEst > 0 && (
                                        <p className="text-[10.5px] font-medium text-slate-600 mt-0.5">
                                            Est. ~{estLeadsLow}–{estLeadsHigh} leads/mes
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <span className="text-[10.5px] text-slate-500">Ritmo</span>
                                    <p className="font-bold text-slate-900 mt-0.5">
                                        {strategyMode === 'always_on' ? 'Siempre activa' : `${startDate || 'Hoy'} → ${stopDate || 'Sin fin'}`}
                                    </p>
                                </div>
                                <div>
                                    <span className="text-[10.5px] text-slate-500">Público</span>
                                    <p className="font-bold text-slate-900 mt-0.5">{countryCode} · {ageMin}–{ageMax} años</p>
                                </div>
                            </div>

                            <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                                <div className="flex items-center gap-1.5">
                                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                                    <span className="font-bold text-slate-900">¿Cómo quieres enviarla a Meta Ads?</span>
                                    <InfoHint
                                        align="left"
                                        text="Borrador pausado crea toda la campaña lista en tu Meta Ads Manager sin gastar aún, para revisarla con calma antes de encenderla."
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setPublishStatus('PAUSED')}
                                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                                            publishStatus === 'PAUSED'
                                                ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                                                : 'border-slate-200 hover:bg-slate-50'
                                        }`}
                                    >
                                        <p className="font-bold text-slate-900">Guardar pausada en Meta (Recomendado)</p>
                                        <p className="text-[11px] text-slate-500 mt-0.5">$0 de gasto hasta que tú la actives</p>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPublishStatus('ACTIVE')}
                                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                                            publishStatus === 'ACTIVE'
                                                ? 'border-emerald-600 bg-emerald-50/70'
                                                : 'border-slate-200 hover:bg-slate-50'
                                        }`}
                                    >
                                        <p className="font-bold text-slate-900">Publicar y activar ahora</p>
                                        <p className="text-[11px] text-slate-500 mt-0.5">Meta inicia revisión y entrega de inmediato</p>
                                    </button>
                                </div>
                            </div>

                            {proposal?.anti_error_tips && proposal.anti_error_tips.length > 0 && (
                                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1">
                                    <p className="text-[11px] font-bold text-slate-700">Checklist anti-leads erróneos:</p>
                                    {proposal.anti_error_tips.map((tip, i) => (
                                        <p key={i} className="text-[11px] text-slate-600">• {tip}</p>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={() => (step === 1 ? onClose() : setStep((s) => (s - 1) as LauncherStep))}
                        className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                        {step === 1 ? 'Cancelar' : 'Atrás'}
                    </button>

                    {step < 3 ? (
                        <button
                            type="button"
                            onClick={() => setStep((s) => (s + 1) as LauncherStep)}
                            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold cursor-pointer"
                        >
                            Siguiente <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handleLaunch}
                            disabled={creating}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                            {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            {publishStatus === 'ACTIVE' ? 'Crear y activar en Meta' : 'Crear borrador en Meta'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
