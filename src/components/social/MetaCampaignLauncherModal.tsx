import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertTriangle,
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Copy,
    ExternalLink,
    Eye,
    Image as ImageIcon,
    Layers,
    Link2,
    Loader2,
    Play,
    Plus,
    RotateCcw,
    ShieldCheck,
    Sparkles,
    Upload,
    Video,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../../services/supabase';
import {
    metaAdsService,
    type AiCampaignProposal,
    type MetaAdsCampaignPoint,
    type MetaExistingCampaignOption,
    type MetaFlyerOption,
    type MetaLaunchPageOption,
    type MetaLeadFormOption,
} from '../../services/social/metaAdsService';
import { socialPlanningService } from '../../services/social/socialPlanningService';
import { InfoHint } from '../InfoHint';
import { ModernSelect } from '../ui/ModernSelect';
import { MetaLeadFormBuilderModal } from './MetaLeadFormBuilderModal';
import { MetaTargetingPicker, type MetaTargetingSelection } from './MetaTargetingPicker';
import { initiateMetaAdsOAuth } from './SocialBrandKit';
import { buildStandardizedCampaignName } from './campaignDisplayUtils';
import {
    mapCreativeJobsToMetaLibrary,
    mergeMetaCreativeLibrary,
    pickRecommendedCreativeAsset,
    type CreativeJobLibraryInput,
    type CreativeRecommendationKind,
} from './metaCreativeBridge';

export interface MetaLauncherInitialTarget {
    mode: 'existing_budget' | 'new_adset_in_campaign';
    campaignId: string;
    campaignName: string;
    adSetId?: string;
    fromCreativeAgent?: boolean;
    creativeJobId?: string;
    headline?: string;
    primaryText?: string;
    cta?: string;
    mediaUrl?: string;
    mediaType?: 'image' | 'video';
    mediaLabel?: string;
    carouselUrls?: string[];
    recommendationType?: CreativeRecommendationKind;
    recommendationTitle?: string;
    autoSuggestWithAi?: boolean;
    startAtStep?: 1 | 2 | 3;
}

interface MetaCampaignLauncherModalProps {
    open: boolean;
    companyId: string;
    selectedAdAccountId?: string;
    preferredPageId?: string;
    relaySourceCampaign?: MetaAdsCampaignPoint | null;
    initialTarget?: MetaLauncherInitialTarget | null;
    agencyScoped?: boolean;
    maxDailyBudgetUsd?: number | null;
    historicalCpl?: number | null;
    onClose: () => void;
    onCreated: () => void;
    onOpenConnect?: () => void;
}

const DEFAULT_HEADLINE = 'Ordena tus ventas, inventarios y facturación';
const DEFAULT_PRIMARY_TEXT =
    '¿Sigues cuadrando inventarios, compras y facturas DTE en hojas separadas?\n\nSolicita una demostración de 30 minutos por Google Meet y míralo funcionando para tu empresa.';
const DEFAULT_DESCRIPTION = 'Respuesta en minutos por WhatsApp';

const getDraftStorageKey = (companyId: string) => `arias_meta_launcher_draft_${companyId}`;
/** v2: budget is only restored from drafts saved by this version (legacy drafts restored $15). */
const LAUNCHER_DRAFT_VERSION = 2;
const LAUNCHER_DRAFT_MAX_AGE_MS = 72 * 3600_000;

const CTA_LABELS: Record<string, string> = {
    LEARN_MORE: 'Más información',
    SIGN_UP: 'Registrarse',
    GET_QUOTE: 'Cotizar',
};

type LauncherStep = 1 | 2 | 3;

export function MetaCampaignLauncherModal({
    open,
    companyId,
    selectedAdAccountId,
    preferredPageId,
    relaySourceCampaign,
    initialTarget = null,
    agencyScoped = false,
    maxDailyBudgetUsd = null,
    historicalCpl,
    onClose,
    onCreated,
    onOpenConnect,
}: MetaCampaignLauncherModalProps) {
    const [step, setStep] = useState<LauncherStep>(1);
    const [loadingRes, setLoadingRes] = useState(false);
    const [hasWritePermission, setHasWritePermission] = useState(true);
    const [hasLeadsPermission, setHasLeadsPermission] = useState(true);
    const [accountName, setAccountName] = useState('');
    const [pages, setPages] = useState<MetaLaunchPageOption[]>([]);
    const [leadForms, setLeadForms] = useState<MetaLeadFormOption[]>([]);
    const [flyers, setFlyers] = useState<MetaFlyerOption[]>([]);
    const [formBuilderOpen, setFormBuilderOpen] = useState(false);

    // Step 1: Strategy & Budget
    const [launchMode, setLaunchMode] = useState<'existing_budget' | 'new_adset_in_campaign' | 'new_campaign'>('new_campaign');
    const [existingCampaigns, setExistingCampaigns] = useState<MetaExistingCampaignOption[]>([]);
    const [existingCampaignId, setExistingCampaignId] = useState('');
    const [existingAdSetId, setExistingAdSetId] = useState('');
    const [objective, setObjective] = useState<'OUTCOME_LEADS' | 'OUTCOME_ENGAGEMENT'>('OUTCOME_LEADS');
    const [strategyMode, setStrategyMode] = useState<'always_on' | 'scheduled_relay'>('always_on');
    const [campaignName, setCampaignName] = useState('CRM_LEADS_ALWAYS_ON_SV');
    const [adSetName, setAdSetName] = useState('');
    const [adName, setAdName] = useState('');
    const [dailyBudgetUsd, setDailyBudgetUsd] = useState('5');
    const [countryCode, setCountryCode] = useState('SV');
    const [ageMin, setAgeMin] = useState(25);
    const [ageMax, setAgeMax] = useState(65);
    const [targeting, setTargeting] = useState<MetaTargetingSelection>({
        mode: 'open',
        advantageAudience: true,
        interests: [],
        workPositions: [],
        behaviors: [],
    });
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
    const [headline, setHeadline] = useState(DEFAULT_HEADLINE);
    const [primaryText, setPrimaryText] = useState(DEFAULT_PRIMARY_TEXT);
    const [description, setDescription] = useState(DEFAULT_DESCRIPTION);
    const [cta, setCta] = useState('LEARN_MORE');
    const [creativeMode, setCreativeMode] = useState<'single' | 'carousel'>('single');
    const [mediaUrl, setMediaUrl] = useState('');
    const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
    const [mediaLabel, setMediaLabel] = useState('');
    const [carouselItems, setCarouselItems] = useState<Array<{ url: string; label: string }>>([]);
    const [carouselPreviewIdx, setCarouselPreviewIdx] = useState(0);
    const [galleryFilter, setGalleryFilter] = useState<'all' | 'creative_agent' | 'chatgpt' | 'video'>('all');
    const [zoomMedia, setZoomMedia] = useState<{ url: string; mediaType: 'image' | 'video'; label: string } | null>(null);
    const [showUrlInput, setShowUrlInput] = useState(false);
    const [urlInput, setUrlInput] = useState('');
    const [uploadingMedia, setUploadingMedia] = useState(false);
    const [autoAppliedNote, setAutoAppliedNote] = useState<string | null>(null);
    const creativeAgentFlyersRef = useRef<MetaFlyerOption[]>([]);
    const userEditedCopyRef = useRef(false);

    // Step 3: Safe Publish
    const [publishStatus, setPublishStatus] = useState<'PAUSED' | 'ACTIVE'>('PAUSED');
    const [creating, setCreating] = useState(false);
    const [needsWriteUpgrade, setNeedsWriteUpgrade] = useState(false);
    const [needsLeadgenTos, setNeedsLeadgenTos] = useState(false);
    const [checkingTos, setCheckingTos] = useState(false);

    const resetDraft = () => {
        if (companyId) {
            try {
                localStorage.removeItem(getDraftStorageKey(companyId));
            } catch {
                // ignore storage errors
            }
        }
        setStep(1);
        setObjective('OUTCOME_LEADS');
        setStrategyMode('always_on');
        setCampaignName(buildStandardizedCampaignName(pages[0]?.name || 'CRM', 'OUTCOME_LEADS', 'always_on', 'SV'));
        setDailyBudgetUsd('5');
        setCountryCode('SV');
        setAgeMin(24);
        setAgeMax(60);
        setStartDate('');
        setStopDate('');
        setProposal(null);
        setSelectedVariationIdx(0);
        setShowHeygenScript(false);
        setHeadline(DEFAULT_HEADLINE);
        setPrimaryText(DEFAULT_PRIMARY_TEXT);
        setDescription(DEFAULT_DESCRIPTION);
        setCta('LEARN_MORE');
        setCreativeMode('single');
        setMediaUrl('');
        setMediaType('image');
        setMediaLabel('');
        setCarouselItems([]);
        setCarouselPreviewIdx(0);
        setShowUrlInput(false);
        setUrlInput('');
        setPublishStatus('PAUSED');
        toast.success('Borrador reiniciado');
    };

    useEffect(() => {
        if (!open || !companyId) return;
        let cancelled = false;
        setNeedsWriteUpgrade(false);
        setAutoAppliedNote(null);
        userEditedCopyRef.current = false;

        let restoredPageId = '';
        let restoredFormId = '';
        let restoredLaunchMode: 'existing_budget' | 'new_campaign' | null = null;
        let restoredExtCampId = '';
        let restoredExtAdSetId = '';

        if (initialTarget) {
            setStep(1);
            setLaunchMode(initialTarget.mode);
            setExistingCampaignId(initialTarget.campaignId || '');
            setExistingAdSetId(initialTarget.adSetId || '');
            if (initialTarget.campaignName) setCampaignName(initialTarget.campaignName);
            setAdSetName('');
            setAdName('');

            if (initialTarget.headline) setHeadline(initialTarget.headline);
            if (initialTarget.primaryText) setPrimaryText(initialTarget.primaryText);
            if (initialTarget.cta) setCta(initialTarget.cta);

            if (Array.isArray(initialTarget.carouselUrls) && initialTarget.carouselUrls.length >= 2) {
                setCreativeMode('carousel');
                setCarouselItems(
                    initialTarget.carouselUrls.slice(0, 5).map((url, idx) => ({
                        url,
                        label: `${initialTarget.mediaLabel || 'Lámina'} #${idx + 1}`,
                    })),
                );
                setMediaUrl('');
                setMediaLabel('');
            } else if (initialTarget.mediaUrl) {
                setCreativeMode('single');
                setMediaUrl(initialTarget.mediaUrl);
                setMediaType(initialTarget.mediaType === 'video' ? 'video' : 'image');
                setMediaLabel(initialTarget.mediaLabel || (initialTarget.mediaType === 'video' ? 'Reel Creative Agent' : 'Flyer Creative Agent'));
                setCarouselItems([]);
            } else if (initialTarget.recommendationType) {
                setMediaUrl('');
                setMediaLabel('');
                setCarouselItems([]);
            }
        } else if (relaySourceCampaign) {
            setStep(1);
            setLaunchMode('new_campaign');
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
            setMediaUrl('');
            setMediaLabel('');
        } else {
            let parsedDraft: Record<string, any> | null = null;
            try {
                const raw = localStorage.getItem(getDraftStorageKey(companyId));
                if (raw) parsedDraft = JSON.parse(raw);
                // Current-version drafts older than 72 h are discarded entirely (stale budgets/creatives).
                // Legacy drafts keep their creative work but their budget is ignored (see restore below).
                const savedAtMs = parsedDraft?.savedAt ? Date.parse(String(parsedDraft.savedAt)) : NaN;
                if (
                    parsedDraft?.v === LAUNCHER_DRAFT_VERSION &&
                    (!Number.isFinite(savedAtMs) || Date.now() - savedAtMs > LAUNCHER_DRAFT_MAX_AGE_MS)
                ) {
                    localStorage.removeItem(getDraftStorageKey(companyId));
                    parsedDraft = null;
                }
            } catch {
                parsedDraft = null;
            }
            if (parsedDraft && typeof parsedDraft === 'object') {
                if (parsedDraft.step === 1 || parsedDraft.step === 2 || parsedDraft.step === 3) {
                    setStep(parsedDraft.step);
                } else {
                    setStep(1);
                }
                if (parsedDraft.objective === 'OUTCOME_ENGAGEMENT' || parsedDraft.objective === 'OUTCOME_LEADS') {
                    setObjective(parsedDraft.objective);
                }
                if (parsedDraft.launchMode === 'existing_budget' || parsedDraft.launchMode === 'new_campaign') {
                    restoredLaunchMode = parsedDraft.launchMode;
                    setLaunchMode(parsedDraft.launchMode);
                }
                if (typeof parsedDraft.existingCampaignId === 'string') {
                    restoredExtCampId = parsedDraft.existingCampaignId;
                    setExistingCampaignId(parsedDraft.existingCampaignId);
                }
                if (typeof parsedDraft.existingAdSetId === 'string') {
                    restoredExtAdSetId = parsedDraft.existingAdSetId;
                    setExistingAdSetId(parsedDraft.existingAdSetId);
                }
                if (parsedDraft.strategyMode === 'scheduled_relay' || parsedDraft.strategyMode === 'always_on') {
                    setStrategyMode(parsedDraft.strategyMode);
                }
                if (typeof parsedDraft.campaignName === 'string' && parsedDraft.campaignName.trim()) {
                    setCampaignName(parsedDraft.campaignName);
                }
                if (
                    parsedDraft.v === LAUNCHER_DRAFT_VERSION &&
                    typeof parsedDraft.dailyBudgetUsd === 'string' &&
                    parsedDraft.dailyBudgetUsd.trim()
                ) {
                    // Only budgets the user typed in a current-version draft are restored; legacy drafts ($15) never.
                    setDailyBudgetUsd(parsedDraft.dailyBudgetUsd);
                }
                if (typeof parsedDraft.countryCode === 'string' && parsedDraft.countryCode) {
                    setCountryCode(parsedDraft.countryCode);
                }
                if (typeof parsedDraft.ageMin === 'number') setAgeMin(parsedDraft.ageMin);
                if (typeof parsedDraft.ageMax === 'number') setAgeMax(parsedDraft.ageMax);
                if (typeof parsedDraft.pageId === 'string') {
                    restoredPageId = parsedDraft.pageId;
                    setPageId(parsedDraft.pageId);
                }
                if (typeof parsedDraft.leadFormId === 'string') {
                    restoredFormId = parsedDraft.leadFormId;
                    setLeadFormId(parsedDraft.leadFormId);
                }
                if (typeof parsedDraft.startDate === 'string') setStartDate(parsedDraft.startDate);
                if (typeof parsedDraft.stopDate === 'string') setStopDate(parsedDraft.stopDate);
                if (typeof parsedDraft.headline === 'string' && parsedDraft.headline) setHeadline(parsedDraft.headline);
                if (typeof parsedDraft.primaryText === 'string' && parsedDraft.primaryText) {
                    setPrimaryText(parsedDraft.primaryText);
                }
                if (typeof parsedDraft.description === 'string') setDescription(parsedDraft.description);
                if (typeof parsedDraft.cta === 'string' && parsedDraft.cta) setCta(parsedDraft.cta);
                if (typeof parsedDraft.mediaUrl === 'string' && !parsedDraft.mediaUrl.startsWith('data:')) {
                    setMediaUrl(parsedDraft.mediaUrl);
                }
                if (parsedDraft.creativeMode === 'carousel' || parsedDraft.creativeMode === 'single') {
                    setCreativeMode(parsedDraft.creativeMode);
                }
                if (Array.isArray(parsedDraft.carouselItems)) {
                    setCarouselItems(
                        parsedDraft.carouselItems
                            .filter((c: any) => c?.url && !String(c.url).startsWith('data:'))
                            .slice(0, 5),
                    );
                }
                if (parsedDraft.mediaType === 'video' || parsedDraft.mediaType === 'image') {
                    setMediaType(parsedDraft.mediaType);
                }
                if (typeof parsedDraft.mediaLabel === 'string') setMediaLabel(parsedDraft.mediaLabel);
                if (parsedDraft.publishStatus === 'ACTIVE' || parsedDraft.publishStatus === 'PAUSED') {
                    setPublishStatus(parsedDraft.publishStatus);
                }
                if (parsedDraft.proposal && typeof parsedDraft.proposal === 'object') {
                    setProposal(parsedDraft.proposal);
                    setShowHeygenScript(true);
                }
                if (typeof parsedDraft.selectedVariationIdx === 'number') {
                    setSelectedVariationIdx(parsedDraft.selectedVariationIdx);
                }
            } else {
                setStep(1);
                setCampaignName(buildStandardizedCampaignName('ERP', 'OUTCOME_LEADS', 'always_on', countryCode));
            }
        }

        const load = async () => {
            setLoadingRes(true);
            try {
                const targetInitialPageId = preferredPageId || restoredPageId;
                const [res, caResult] = await Promise.all([
                    metaAdsService.getLaunchResources(companyId, {
                        ad_account_id: selectedAdAccountId,
                        ...(targetInitialPageId ? { page_id: targetInitialPageId } : {}),
                    }),
                    Promise.resolve(
                        supabase
                            .from('creative_agent_jobs')
                            .select(
                                'id, format, status, title, brief_payload, output_urls, thumbnail_url, source_campaign_id, source_campaign_name, created_at',
                            )
                            .eq('company_id', companyId)
                            .in('status', ['ready', 'published', 'completed'])
                            .order('created_at', { ascending: false })
                            .limit(24),
                    ).catch(() => ({ data: [] as CreativeJobLibraryInput[], error: null })),
                ]);
                if (cancelled) return;

                const caJobs = Array.isArray((caResult as any)?.data)
                    ? ((caResult as any).data as CreativeJobLibraryInput[])
                    : [];
                const caLibraryItems = mapCreativeJobsToMetaLibrary(caJobs);
                creativeAgentFlyersRef.current = caLibraryItems;
                const mergedLibrary = mergeMetaCreativeLibrary(res.flyers || [], caLibraryItems);

                setHasWritePermission(Boolean(res.has_write_permission));
                setHasLeadsPermission(res.has_leads_permission !== false);
                setNeedsWriteUpgrade(!res.has_write_permission);
                setNeedsLeadgenTos(res.leadgen_tos_accepted === false);
                setAccountName(res.ad_account?.account_name || '');
                setPages(res.pages || []);
                setLeadForms(res.lead_forms || []);
                setFlyers(mergedLibrary);
                setGalleryFilter('all');

                const extCamps = res.existing_campaigns || [];
                setExistingCampaigns(extCamps);

                let resolvedCampaign: MetaExistingCampaignOption | null = null;
                let resolvedAdSetId = '';
                let resolvedObjective: 'OUTCOME_LEADS' | 'OUTCOME_ENGAGEMENT' = 'OUTCOME_LEADS';

                if (initialTarget) {
                    const safeActiveCamps = extCamps.filter(
                        (c) => !c.is_risky_shared && c.effective_status === 'ACTIVE',
                    );
                    const matchedTarget =
                        (initialTarget.campaignId
                            ? extCamps.find((c) => c.id === initialTarget.campaignId)
                            : null) ||
                        safeActiveCamps.find((c) => c.objective === 'OUTCOME_LEADS') ||
                        safeActiveCamps[0] ||
                        extCamps.find((c) => !c.is_risky_shared) ||
                        null;

                    resolvedCampaign = matchedTarget;
                    if (matchedTarget) {
                        setLaunchMode(initialTarget.mode);
                        setExistingCampaignId(matchedTarget.id);
                        setCampaignName(matchedTarget.name);
                        if (
                            matchedTarget.objective === 'OUTCOME_ENGAGEMENT' ||
                            matchedTarget.objective === 'OUTCOME_LEADS'
                        ) {
                            resolvedObjective = matchedTarget.objective;
                            setObjective(matchedTarget.objective);
                        }
                        if (initialTarget.mode === 'existing_budget') {
                            const asHit =
                                (initialTarget.adSetId &&
                                    matchedTarget.adsets.find((a) => a.id === initialTarget.adSetId)) ||
                                matchedTarget.adsets.find((a) => a.status === 'ACTIVE') ||
                                matchedTarget.adsets[0];
                            resolvedAdSetId = asHit?.id || initialTarget.adSetId || '';
                            setExistingAdSetId(resolvedAdSetId);
                        }
                    } else if (initialTarget.fromCreativeAgent) {
                        setLaunchMode('new_campaign');
                        setExistingCampaignId('');
                        setExistingAdSetId('');
                    } else {
                        setLaunchMode(initialTarget.mode);
                        setExistingCampaignId(initialTarget.campaignId);
                    }
                } else if (!relaySourceCampaign) {
                    const safeExtCamps = extCamps.filter((c) => !c.is_risky_shared && c.effective_status === 'ACTIVE');
                    if (safeExtCamps.length === 0) {
                        setLaunchMode('new_campaign');
                        setExistingCampaignId('');
                        setExistingAdSetId('');
                    } else {
                        const restoredMatched = extCamps.find((c) => c.id === restoredExtCampId);
                        const canRestoreExisting =
                            restoredLaunchMode === 'existing_budget' &&
                            restoredMatched &&
                            !restoredMatched.is_risky_shared &&
                            restoredMatched.effective_status === 'ACTIVE';
                        setLaunchMode(
                            restoredLaunchMode === 'new_campaign'
                                ? 'new_campaign'
                                : canRestoreExisting
                                  ? 'existing_budget'
                                  : 'new_campaign',
                        );
                        const matchedCamp =
                            (canRestoreExisting ? restoredMatched : null) ||
                            safeExtCamps.find(
                                (c) => c.effective_status === 'ACTIVE' && c.objective === 'OUTCOME_LEADS',
                            ) ||
                            safeExtCamps[0];
                        if (matchedCamp) {
                            resolvedCampaign = matchedCamp;
                            setExistingCampaignId(matchedCamp.id);
                            if (matchedCamp.objective === 'OUTCOME_ENGAGEMENT' || matchedCamp.objective === 'OUTCOME_LEADS') {
                                resolvedObjective = matchedCamp.objective;
                                setObjective(matchedCamp.objective);
                            }
                            const matchedAdSet =
                                matchedCamp.adsets.find((a) => a.id === restoredExtAdSetId) ||
                                matchedCamp.adsets.find((a) => a.status === 'ACTIVE') ||
                                matchedCamp.adsets[0];
                            resolvedAdSetId = matchedAdSet?.id || '';
                            setExistingAdSetId(resolvedAdSetId);
                        }
                    }
                }

                let resolvedPageId = '';
                let resolvedPageName: string | null = null;
                let resolvedFormId = '';
                let resolvedFormName: string | null = null;

                const matchedPreferred = preferredPageId && res.pages?.find((p) => p.id === preferredPageId);
                const hasRestoredPage = restoredPageId && res.pages?.some((p) => p.id === restoredPageId);
                if (matchedPreferred) {
                    resolvedPageId = matchedPreferred.id;
                    resolvedPageName = matchedPreferred.name;
                    setPageId(matchedPreferred.id);
                    if (restoredPageId && restoredPageId !== matchedPreferred.id && !initialTarget) {
                        setMediaUrl('');
                        setMediaLabel('');
                        setCarouselItems([]);
                        setLeadFormId(res.lead_forms?.[0]?.id || '');
                        return;
                    }
                } else if (hasRestoredPage) {
                    resolvedPageId = restoredPageId;
                    resolvedPageName = res.pages?.find((p) => p.id === restoredPageId)?.name || null;
                } else if (res.pages?.[0]?.id) {
                    resolvedPageId = res.pages[0].id;
                    resolvedPageName = res.pages[0].name;
                    setPageId(res.pages[0].id);
                }

                const hasRestoredForm = restoredFormId && res.lead_forms?.some((f) => f.id === restoredFormId);
                if (hasRestoredForm) {
                    resolvedFormId = restoredFormId;
                    resolvedFormName = res.lead_forms?.find((f) => f.id === restoredFormId)?.name || null;
                } else if (res.lead_forms?.[0]?.id) {
                    resolvedFormId = res.lead_forms[0].id;
                    resolvedFormName = res.lead_forms[0].name;
                    setLeadFormId(res.lead_forms[0].id);
                }

                // Studio Agency v3.2: Auto-select matching Reel / Carousel / Flyer for Meta Recommendations
                if (initialTarget?.recommendationType && !initialTarget.mediaUrl && !initialTarget.carouselUrls?.length) {
                    const picked = pickRecommendedCreativeAsset(
                        initialTarget.recommendationType,
                        mergedLibrary,
                        resolvedCampaign?.name || initialTarget.campaignName,
                    );
                    if (picked) {
                        if (picked.mode === 'carousel') {
                            setCreativeMode('carousel');
                            setCarouselItems(picked.carouselItems);
                            setMediaUrl('');
                            setMediaLabel('');
                            setGalleryFilter(picked.matchedFromCreativeAgent ? 'creative_agent' : 'all');
                            setAutoAppliedNote(
                                `Carrusel preseleccionado (${picked.carouselItems.length} láminas${picked.matchedFromCreativeAgent ? ' desde Creative Agent' : ''}). Puedes cambiar cualquier lámina abajo.`,
                            );
                        } else if (picked.item) {
                            setCreativeMode('single');
                            setMediaUrl(picked.item.url);
                            setMediaType(picked.item.media_type === 'video' ? 'video' : 'image');
                            setMediaLabel(picked.item.label);
                            setCarouselItems([]);
                            setGalleryFilter(
                                initialTarget.recommendationType === 'reel_9_16'
                                    ? 'video'
                                    : picked.matchedFromCreativeAgent
                                      ? 'creative_agent'
                                      : 'all',
                            );
                            if (picked.item.headline && !userEditedCopyRef.current) {
                                setHeadline(picked.item.headline);
                            }
                            if (picked.item.primary_text && !userEditedCopyRef.current) {
                                setPrimaryText(picked.item.primary_text);
                            }
                            if (picked.item.cta && !userEditedCopyRef.current) {
                                setCta(picked.item.cta);
                            }
                            setAutoAppliedNote(
                                `${picked.item.media_type === 'video' ? 'Reel 9:16' : 'Creativo'} preseleccionado${picked.matchedFromCreativeAgent ? ' desde Creative Agent' : ''}: "${picked.item.label}". Puedes elegir otro abajo en 1 clic.`,
                            );
                        }
                    } else if (initialTarget.recommendationType === 'reel_9_16') {
                        setGalleryFilter('video');
                        setAutoAppliedNote(
                            'No encontramos un video .mp4 listo todavía: sube tu Reel o créalo en 1 clic en Creative Agent.',
                        );
                    }
                } else if (initialTarget?.fromCreativeAgent) {
                    setGalleryFilter(initialTarget.mediaType === 'video' ? 'video' : 'creative_agent');
                    setAutoAppliedNote(
                        'Pieza y textos cargados desde Creative Agent — puedes editar título, texto o cambiar creativo libremente.',
                    );
                }

                // Smart landing step: jump directly to Step 2 when destination is unambiguous and valid
                const step1Ready = Boolean(
                    resolvedCampaign &&
                        !resolvedCampaign.is_risky_shared &&
                        (initialTarget?.mode !== 'existing_budget' || resolvedAdSetId) &&
                        resolvedPageId &&
                        (resolvedObjective !== 'OUTCOME_LEADS' || resolvedFormId),
                );
                const safeActiveCount = extCamps.filter(
                    (c) => !c.is_risky_shared && c.effective_status === 'ACTIVE',
                ).length;

                if (initialTarget?.startAtStep === 2 && step1Ready) {
                    setStep(2);
                } else if (
                    initialTarget?.fromCreativeAgent &&
                    step1Ready &&
                    (Boolean(initialTarget.campaignId) || safeActiveCount <= 1)
                ) {
                    setStep(2);
                }

                // Auto-run AI winning copy when triggered from a Meta Recommendation ("Aplicar con IA")
                if (initialTarget?.autoSuggestWithAi && !cancelled) {
                    setAiLoading(true);
                    metaAdsService
                        .generateAiCampaignProposal(companyId, {
                            objective: resolvedObjective,
                            source_campaign_name: resolvedCampaign?.name || initialTarget.campaignName || null,
                            ad_account_id: selectedAdAccountId || null,
                            page_id: resolvedPageId || null,
                            page_name: resolvedPageName,
                            country_code: countryCode,
                            lead_form_name: resolvedFormName,
                        })
                        .then((aiRes) => {
                            if (cancelled) return;
                            const p = aiRes.proposal;
                            setProposal(p);
                            if (p.ad_variations?.[0] && !userEditedCopyRef.current) {
                                setSelectedVariationIdx(0);
                                setHeadline(p.ad_variations[0].headline);
                                setPrimaryText(p.ad_variations[0].primary_text);
                                setDescription(p.ad_variations[0].description || '');
                                setCta(p.ad_variations[0].cta || 'LEARN_MORE');
                            }
                            setShowHeygenScript(false);
                        })
                        .catch(() => {
                            // Keep prefilled/default copy silently if AI endpoint is busy
                        })
                        .finally(() => {
                            if (!cancelled) setAiLoading(false);
                        });
                }
            } catch (err: any) {
                if (!cancelled) toast.error(err?.message || 'No se pudieron cargar los recursos de Meta');
            } finally {
                if (!cancelled) setLoadingRes(false);
            }
        };
        load();
        return () => {
            cancelled = true;
        };
    }, [open, companyId, selectedAdAccountId, relaySourceCampaign, initialTarget, preferredPageId]);

    // Auto-save draft (debounced 500ms) so typing never blocks the main thread
    useEffect(() => {
        if (!open || !companyId || relaySourceCampaign) return;
        const timer = window.setTimeout(() => {
            try {
                const payload = {
                    v: LAUNCHER_DRAFT_VERSION,
                    savedAt: new Date().toISOString(),
                    step,
                    launchMode,
                    existingCampaignId,
                    existingAdSetId,
                    objective,
                    strategyMode,
                    campaignName,
                    dailyBudgetUsd,
                    countryCode,
                    ageMin,
                    ageMax,
                    pageId,
                    leadFormId,
                    startDate,
                    stopDate,
                    headline,
                    primaryText,
                    description,
                    cta,
                    creativeMode,
                    carouselItems,
                    mediaUrl: mediaUrl.startsWith('data:') ? '' : mediaUrl,
                    mediaType,
                    mediaLabel,
                    publishStatus,
                    proposal,
                    selectedVariationIdx,
                };
                localStorage.setItem(getDraftStorageKey(companyId), JSON.stringify(payload));
            } catch {
                // ignore storage quota errors
            }
        }, 500);
        return () => window.clearTimeout(timer);
    }, [
        open,
        companyId,
        relaySourceCampaign,
        step,
        launchMode,
        existingCampaignId,
        existingAdSetId,
        objective,
        strategyMode,
        campaignName,
        dailyBudgetUsd,
        countryCode,
        ageMin,
        ageMax,
        pageId,
        leadFormId,
        startDate,
        stopDate,
        headline,
        primaryText,
        description,
        cta,
        creativeMode,
        carouselItems,
        mediaUrl,
        mediaType,
        mediaLabel,
        publishStatus,
        proposal,
        selectedVariationIdx,
    ]);

    const handlePageChange = async (nextPageId: string) => {
        setPageId(nextPageId);
        if (!nextPageId) return;
        try {
            const res = await metaAdsService.getLaunchResources(companyId, {
                ad_account_id: selectedAdAccountId,
                page_id: nextPageId,
            });
            const nextFlyers = mergeMetaCreativeLibrary(res.flyers || [], creativeAgentFlyersRef.current);
            const nextUrls = new Set(nextFlyers.map((f) => f.url));
            setFlyers(nextFlyers);
            setGalleryFilter('all');
            setNeedsLeadgenTos(res.leadgen_tos_accepted === false);
            setLeadForms(res.lead_forms || []);
            setLeadFormId(res.lead_forms?.[0]?.id || '');
            if (mediaUrl && !nextUrls.has(mediaUrl) && !initialTarget?.mediaUrl) {
                setMediaUrl('');
                setMediaLabel('');
            }
            setCarouselItems((prev) => prev.filter((item) => nextUrls.has(item.url)));
        } catch {
            setLeadForms([]);
            setLeadFormId('');
            setFlyers(creativeAgentFlyersRef.current);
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
            // The AI never changes the budget: the user's $/día (default $5) is the only source of truth.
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
            if (creativeMode === 'carousel' && !isVideo) {
                setCarouselItems((prev) => {
                    if (prev.some((p) => p.url === url)) return prev;
                    if (prev.length >= 5) {
                        toast.error('Un carrusel admite hasta 5 imágenes');
                        return prev;
                    }
                    return [...prev, { url, label: file.name }];
                });
                toast.success('Imagen agregada al carrusel');
            } else {
                if (isVideo) setCreativeMode('single');
                setMediaUrl(url);
                setMediaType(isVideo ? 'video' : 'image');
                setMediaLabel(file.name);
                toast.success(isVideo ? 'Video listo para el anuncio' : 'Imagen lista para el anuncio');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error subiendo archivo');
        } finally {
            setUploadingMedia(false);
        }
    };

    const handleApplyMediaUrl = () => {
        const trimmed = urlInput.trim();
        if (!/^https?:\/\//i.test(trimmed)) {
            toast.error('Pega una URL válida que comience con https://');
            return;
        }
        const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(trimmed) || /heygen|video/i.test(trimmed);
        if (creativeMode === 'carousel' && !isVideo) {
            setCarouselItems((prev) => {
                if (prev.some((p) => p.url === trimmed)) return prev;
                if (prev.length >= 5) {
                    toast.error('Un carrusel admite hasta 5 imágenes');
                    return prev;
                }
                return [...prev, { url: trimmed, label: 'Imagen desde URL' }];
            });
            toast.success('Imagen agregada al carrusel');
        } else {
            if (isVideo) setCreativeMode('single');
            setMediaUrl(trimmed);
            setMediaType(isVideo ? 'video' : 'image');
            setMediaLabel(isVideo ? 'Video desde URL' : 'Imagen desde URL');
            toast.success(isVideo ? 'Video enlazado al anuncio' : 'Imagen enlazada al anuncio');
        }
        setShowUrlInput(false);
        setUrlInput('');
    };

    const toggleLibraryItem = (f: MetaFlyerOption) => {
        const isVid = f.media_type === 'video';
        // If user clicks a Creative Agent 4-slide Carousel card, load all its slides smoothly
        if (Array.isArray(f.carousel_urls) && f.carousel_urls.length >= 2) {
            setCreativeMode('carousel');
            setCarouselItems(
                f.carousel_urls.slice(0, 5).map((url, idx) => ({
                    url,
                    label: `${f.label} #${idx + 1}`,
                })),
            );
            setMediaUrl('');
            setMediaLabel('');
            return;
        }
        if (creativeMode === 'carousel') {
            if (isVid) {
                toast.error('El carrusel es de 2 a 5 fotos; para video cambia a "1 foto o video"');
                return;
            }
            setCarouselItems((prev) => {
                const exists = prev.some((c) => c.url === f.url);
                if (exists) return prev.filter((c) => c.url !== f.url);
                if (prev.length >= 5) {
                    toast.error('Máximo 5 imágenes en el carrusel');
                    return prev;
                }
                return [...prev, { url: f.url, label: f.label }];
            });
            return;
        }
        setMediaUrl(f.url);
        setMediaType(isVid ? 'video' : 'image');
        setMediaLabel(f.label);
    };

    const validateStep = (fromStep: LauncherStep): boolean => {
        if (fromStep === 1) {
            if (launchMode === 'existing_budget') {
                if (!existingCampaignId || !existingAdSetId) {
                    toast.error('Selecciona la campaña activa y el conjunto de anuncios donde quieres agregar este anuncio');
                    return false;
                }
                const pickedCamp = existingCampaigns.find((c) => c.id === existingCampaignId);
                if (pickedCamp?.is_risky_shared) {
                    toast.error(
                        `No se permite compartir presupuesto en "${pickedCamp.name}": ${pickedCamp.shared_budget_warning || 'riesgo de sobregasto'}. Usa "Campaña nueva" ($5/día).`,
                    );
                    return false;
                }
            } else if (launchMode === 'new_adset_in_campaign') {
                if (!existingCampaignId) {
                    toast.error('Selecciona la campaña donde quieres crear este nuevo conjunto');
                    return false;
                }
                const parsedBudget = Number(dailyBudgetUsd);
                if (!Number.isFinite(parsedBudget) || parsedBudget < 2 || parsedBudget > 500) {
                    toast.error('El presupuesto diario debe estar entre $2 y $500 USD');
                    return false;
                }
                if (maxDailyBudgetUsd && parsedBudget > maxDailyBudgetUsd) {
                    toast.error(`Tu tope diario de Agencia es de $${maxDailyBudgetUsd.toFixed(2)} USD/día`);
                    return false;
                }
            } else {
                if (!campaignName.trim()) {
                    toast.error('Escribe el nombre de la campaña');
                    return false;
                }
                const parsedBudget = Number(dailyBudgetUsd);
                if (!Number.isFinite(parsedBudget) || parsedBudget < 2 || parsedBudget > 500) {
                    toast.error('El presupuesto diario debe estar entre $2 y $500 USD');
                    return false;
                }
                if (maxDailyBudgetUsd && parsedBudget > maxDailyBudgetUsd) {
                    toast.error(`Tu tope diario de Agencia es de $${maxDailyBudgetUsd.toFixed(2)} USD/día`);
                    return false;
                }
            }
            if (!pageId) {
                toast.error('Selecciona la página de Facebook que anuncia');
                return false;
            }
            if (objective === 'OUTCOME_LEADS' && !leadFormId.trim()) {
                toast.error('Selecciona un Formulario Instantáneo en el Paso 1');
                return false;
            }
            return true;
        }
        if (fromStep === 2) {
            if (!headline.trim()) {
                toast.error('Escribe el título del anuncio');
                return false;
            }
            if (!primaryText.trim()) {
                toast.error('Escribe el texto principal del anuncio');
                return false;
            }
            if (creativeMode === 'carousel') {
                if (carouselItems.length < 2) {
                    toast.error('Selecciona entre 2 y 5 imágenes para armar tu carrusel');
                    return false;
                }
            } else if (!mediaUrl.trim()) {
                toast.error('Sube o selecciona una imagen o video de HeyGen para tu anuncio');
                return false;
            }
            return true;
        }
        return true;
    };

    const handleNextStep = () => {
        if (!validateStep(step)) return;
        setStep((s) => Math.min(3, s + 1) as LauncherStep);
    };

    const handleStepTabClick = (target: LauncherStep) => {
        if (target <= step) {
            setStep(target);
            return;
        }
        for (let s = step; s < target; s++) {
            if (!validateStep(s as LauncherStep)) return;
        }
        setStep(target);
    };

    const handleLaunch = async () => {
        if (!validateStep(1)) {
            setStep(1);
            return;
        }
        if (!validateStep(2)) {
            setStep(2);
            return;
        }

        setCreating(true);
        setNeedsLeadgenTos(false);
        try {
            const isCarousel = creativeMode === 'carousel';
            const selectedExisting = existingCampaigns.find((c) => c.id === existingCampaignId) || null;
            const res = await metaAdsService.createMetaCampaign(companyId, {
                ad_account_id: selectedAdAccountId,
                launch_mode: launchMode,
                ...(launchMode === 'existing_budget'
                    ? {
                          existing_campaign_id: existingCampaignId,
                          existing_adset_id: existingAdSetId,
                          existing_campaign_name: selectedExisting?.name || campaignName.trim(),
                      }
                    : launchMode === 'new_adset_in_campaign'
                      ? {
                            existing_campaign_id: existingCampaignId,
                            existing_campaign_name: selectedExisting?.name || campaignName.trim(),
                        }
                      : {}),
                page_id: pageId,
                campaign_name: campaignName.trim() || headline.trim(),
                ...(adSetName.trim() ? { adset_name: adSetName.trim() } : {}),
                ...(adName.trim() ? { ad_name: adName.trim() } : {}),
                objective,
                ...(launchMode === 'existing_budget'
                    ? {}
                    : { daily_budget_usd: Math.max(2, Number(dailyBudgetUsd) || 5) }),
                countries: [countryCode],
                age_min: ageMin,
                age_max: ageMax,
                advantage_audience: targeting.advantageAudience,
                ...(targeting.mode === 'b2b'
                    ? {
                          targeting_interests: targeting.interests,
                          targeting_work_positions: targeting.workPositions,
                          targeting_behaviors: targeting.behaviors,
                      }
                    : {}),
                strategy_mode: strategyMode,
                ...(strategyMode === 'scheduled_relay' && startDate
                    ? { start_time: `${startDate}T06:00:00-06:00` }
                    : {}),
                ...(strategyMode === 'scheduled_relay' && stopDate
                    ? { stop_time: `${stopDate}T23:59:59-06:00` }
                    : {}),
                publish_status: publishStatus,
                ...(objective === 'OUTCOME_LEADS'
                    ? { lead_form_id: leadFormId, ...(selectedFormName ? { lead_form_name: selectedFormName } : {}) }
                    : {}),
                headline: headline.trim(),
                primary_text: primaryText.trim(),
                description: description.trim(),
                cta,
                media_url: isCarousel ? carouselItems[0].url : mediaUrl,
                media_type: isCarousel ? 'carousel' : mediaType,
                ...(isCarousel ? { carousel_urls: carouselItems.map((c) => c.url) } : {}),
            });

            try {
                localStorage.removeItem(getDraftStorageKey(companyId));
            } catch {
                // ignore
            }
            toast.success(
                res.shared_budget
                    ? `Anuncio agregado al presupuesto compartido de "${res.campaign_name}" (${res.status === 'ACTIVE' ? 'activo' : 'pausado'})`
                    : res.status === 'ACTIVE'
                    ? `Campaña "${res.campaign_name}" creada y activada en Meta`
                    : `Borrador "${res.campaign_name}" guardado en Meta (pausado y listo)`,
            );
            onCreated();
            onClose();
        } catch (err: any) {
            if (err?.needs_write_permission) {
                setNeedsWriteUpgrade(true);
            }
            if (err?.needs_leadgen_tos) {
                setNeedsLeadgenTos(true);
            }
            if (err?.expired_adset) {
                setExistingCampaigns((prev) =>
                    prev
                        .map((c) => ({
                            ...c,
                            adsets: c.adsets.filter((a) => a.id !== existingAdSetId),
                        }))
                        .filter((c) => c.adsets.length > 0),
                );
                setExistingAdSetId('');
                setLaunchMode('new_campaign');
                setStep(1);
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
    const selectedPageName = pages.find((p) => p.id === pageId)?.name || 'Tu Página';
    const selectedLeadForm = leadForms.find((f) => f.id === leadFormId) || null;
    const selectedFormName = selectedLeadForm?.name || (leadFormId ? `ID ${leadFormId}` : '');
    const selectedFormQuestions = selectedLeadForm?.questions || [];
    const selectedStdQuestions = selectedFormQuestions.filter((q) => q.kind === 'standard');
    const selectedCustomQuestions = selectedFormQuestions.filter((q) => q.kind === 'custom');
    const pageInitials = selectedPageName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || 'AR';

    const selectedExistingCampaign = existingCampaigns.find((c) => c.id === existingCampaignId) || null;
    const selectedExistingAdSet = selectedExistingCampaign?.adsets.find((a) => a.id === existingAdSetId) || null;

    const step1Complete =
        launchMode === 'existing_budget'
            ? Boolean(
                  existingCampaignId &&
                      existingAdSetId &&
                      !selectedExistingCampaign?.is_risky_shared &&
                      pageId &&
                      (objective !== 'OUTCOME_LEADS' || leadFormId.trim()),
              )
            : Boolean(
                  campaignName.trim() &&
                      Number(dailyBudgetUsd) >= 2 &&
                      Number(dailyBudgetUsd) <= 500 &&
                      pageId &&
                      (objective !== 'OUTCOME_LEADS' || leadFormId.trim()),
              );
    const step2Complete = Boolean(
        headline.trim() &&
            primaryText.trim() &&
            (creativeMode === 'carousel' ? carouselItems.length >= 2 : Boolean(mediaUrl.trim())),
    );
    const stepDoneMap: Record<LauncherStep, boolean> = {
        1: step1Complete,
        2: step2Complete,
        3: step1Complete && step2Complete && step === 3,
    };

    const safeCarouselIdx = carouselItems.length > 0 ? carouselPreviewIdx % carouselItems.length : 0;
    const creativeAgentCount = flyers.filter((f) => f.source === 'creative_agent').length;
    const videoLibraryCount = flyers.filter((f) => f.media_type === 'video').length;
    const selectedLibraryItem = flyers.find((f) => f.url === mediaUrl) || null;
    const filteredLibrary = flyers.filter((f) => {
        if (galleryFilter === 'creative_agent') return f.source === 'creative_agent';
        if (galleryFilter === 'chatgpt') return f.source === 'chatgpt';
        if (galleryFilter === 'video') return f.media_type === 'video';
        return true;
    });

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[95vh] flex flex-col overflow-hidden">
                {/* Clean Header */}
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                    <div>
                        <h3 className="text-base font-black text-slate-900">
                            {relaySourceCampaign
                                ? 'Crear relevo de campaña'
                                : launchMode === 'existing_budget'
                                  ? 'Agregar anuncio en Meta Ads ($0 extra)'
                                  : 'Nueva campaña en Meta Ads'}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            {accountName.trim() && accountName.trim().toLowerCase() !== selectedPageName.trim().toLowerCase()
                                ? `${selectedPageName} · Cuenta ${accountName}`
                                : selectedPageName}{' '}
                            · Sin salir del CRM y con trazabilidad automática de ROI
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        {(proposal || mediaUrl || carouselItems.length > 0 || step > 1) && (
                            <button
                                type="button"
                                onClick={resetDraft}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                                title="Limpiar borrador y empezar de cero"
                            >
                                <RotateCcw className="w-3 h-3" /> Reiniciar
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                {/* Friendly 3-Step Strip with Green Checkmarks */}
                <div className="px-6 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 sm:gap-4 text-xs">
                        {(
                            [
                                { id: 1 as LauncherStep, label: 'Estrategia' },
                                { id: 2 as LauncherStep, label: 'Anuncio' },
                                { id: 3 as LauncherStep, label: 'Revisar' },
                            ] as const
                        ).map((s) => {
                            const isActive = step === s.id;
                            const isDone = stepDoneMap[s.id];
                            return (
                                <button
                                    key={s.id}
                                    type="button"
                                    onClick={() => handleStepTabClick(s.id)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition cursor-pointer ${
                                        isActive
                                            ? 'bg-[#EEF5FC] text-[#0176D3] font-bold'
                                            : isDone
                                            ? 'bg-emerald-50/80 text-emerald-700 font-semibold hover:bg-emerald-100/70'
                                            : 'text-slate-500 hover:text-slate-800 font-medium'
                                    }`}
                                >
                                    <span
                                        className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                            isActive
                                                ? isDone
                                                    ? 'bg-emerald-600 text-white'
                                                    : 'bg-[#0176D3] text-white'
                                                : isDone
                                                ? 'bg-emerald-600 text-white'
                                                : 'bg-slate-200 text-slate-600'
                                        }`}
                                    >
                                        {isDone ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : s.id}
                                    </span>
                                    <span>{s.label}</span>
                                </button>
                            );
                        })}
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
                <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-6 py-5 space-y-4 text-xs">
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

                    {objective === 'OUTCOME_LEADS' && needsLeadgenTos && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 space-y-2.5">
                            <div className="flex items-start gap-2.5">
                                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <div className="text-[11px] text-amber-950 leading-relaxed">
                                    <p className="font-bold">
                                        Falta aceptar condiciones de Meta para {selectedPageName}
                                    </p>
                                    <p className="mt-0.5 text-amber-900">
                                        No se creó ninguna campaña ni se gastó $0. Meta exige aceptar 1 sola vez las Condiciones de Clientes Potenciales en Facebook (y si usas Token Permanente, asignar la página <strong>{selectedPageName}</strong> al Usuario del Sistema en Business Manager → Usuarios del sistema → Agregar activos).
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pl-6">
                                <a
                                    href="https://www.facebook.com/legal/leadgen/tos/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0081FB] hover:bg-[#006FE0] text-white text-[11px] font-semibold"
                                >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    Aceptar condiciones en Facebook
                                </a>
                                <button
                                    type="button"
                                    disabled={checkingTos}
                                    onClick={async () => {
                                        if (!pageId) return;
                                        setCheckingTos(true);
                                        try {
                                            const res = await metaAdsService.getLaunchResources(companyId, {
                                                ad_account_id: selectedAdAccountId,
                                                page_id: pageId,
                                            });
                                            const stillBlocked = res.leadgen_tos_accepted === false;
                                            setNeedsLeadgenTos(stillBlocked);
                                            if (stillBlocked) {
                                                toast.error(`Meta sigue reportando condiciones pendientes para ${selectedPageName}.`);
                                            } else {
                                                toast.success('Verificado. Ya puedes hacer clic en el botón de publicar.');
                                            }
                                        } catch (err: any) {
                                            toast.error(err?.message || 'No se pudo verificar el estado en Meta');
                                        } finally {
                                            setCheckingTos(false);
                                        }
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 text-amber-950 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                                >
                                    {checkingTos && <Loader2 className="w-3 h-3 animate-spin" />}
                                    Ya lo acepté, verificar
                                </button>
                            </div>
                        </div>
                    )}

                    {proposal?.recommended_angle && (
                        <div className="rounded-xl bg-[#F4F7FC] border border-blue-100 px-4 py-3 text-[11.5px] text-slate-700 space-y-1">
                            <div>
                                <span className="font-bold text-[#0176D3]">
                                    Recomendación IA
                                    {proposal.analysis_summary?.page_name
                                        ? ` (${proposal.analysis_summary.page_name})`
                                        : ''}
                                    :
                                </span>{' '}
                                {proposal.recommended_angle}
                            </div>
                            {!agencyScoped && proposal.analysis_summary && (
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

                    {/* STEP 1 — Calm Swiss-minimalist cards matching Estadísticas & Ads */}
                    {step === 1 && (
                        <div className="space-y-4">
                            {initialTarget?.fromCreativeAgent && (
                                <div
                                    data-testid="creative-agent-handoff-step1-banner"
                                    className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-950"
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                                        <span>
                                            <strong>Pieza y texto de Creative Agent listos en el Paso 2:</strong> solo
                                            confirma abajo en cuál de tus campañas y conjunto agregarlo (<strong>$0 extra</strong>) y presiona <strong>Siguiente</strong>.
                                        </span>
                                    </div>
                                </div>
                            )}
                            {/* Card 1 · Presupuesto y campaña */}
                            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-slate-900">1. Presupuesto y destino</span>
                                        <InfoHint
                                            align="left"
                                            text="Recomendado: mete tu anuncio dentro de una campaña ya activa para usar exactamente el mismo presupuesto ($0 extra). Si eliges Campaña nueva, creas un presupuesto diario aparte."
                                        />
                                    </div>
                                    {existingCampaigns.length > 0 && (
                                        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-0.5 border border-slate-200/60">
                                            <button
                                                type="button"
                                                onClick={() => setLaunchMode('new_campaign')}
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                                    launchMode === 'new_campaign'
                                                        ? 'bg-white text-[#0176D3] shadow-2xs'
                                                        : 'text-slate-500 hover:text-[#032D60]'
                                                }`}
                                            >
                                                <span>Campaña nueva</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setLaunchMode('new_adset_in_campaign');
                                                    if (!existingCampaignId && existingCampaigns[0]) {
                                                        setExistingCampaignId(existingCampaigns[0].id);
                                                    }
                                                }}
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                                    launchMode === 'new_adset_in_campaign'
                                                        ? 'bg-white text-[#0176D3] shadow-2xs'
                                                        : 'text-slate-500 hover:text-[#032D60]'
                                                }`}
                                            >
                                                <span>Nuevo conjunto (hijo)</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const safeFirst = existingCampaigns.find((c) => !c.is_risky_shared);
                                                    if (!safeFirst) {
                                                        toast.error('No hay campañas activas seguras para compartir presupuesto. Usa "Campaña nueva".');
                                                        return;
                                                    }
                                                    setLaunchMode('existing_budget');
                                                    if (!existingCampaignId || selectedExistingCampaign?.is_risky_shared) {
                                                        setExistingCampaignId(safeFirst.id);
                                                        const as =
                                                            safeFirst.adsets.find((a) => a.status === 'ACTIVE') ||
                                                            safeFirst.adsets[0];
                                                        setExistingAdSetId(as?.id || '');
                                                    }
                                                }}
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                                    launchMode === 'existing_budget'
                                                        ? 'bg-white text-slate-900 shadow-2xs'
                                                        : 'text-slate-500 hover:text-slate-800'
                                                }`}
                                            >
                                                <span>Agregar anuncio ($0 extra)</span>
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {/* Clear visual hierarchy indicator (Campaña → Conjunto → Anuncio) */}
                                <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50/90 border border-slate-200/70 text-[10.5px]">
                                    <span className="font-semibold text-slate-400 mr-1">Qué se crea en Meta:</span>
                                    <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                                            launchMode === 'new_campaign'
                                                ? 'bg-[#EEF5FC] text-[#0176D3] border border-[#C6DEF7]'
                                                : 'bg-white text-slate-500 border border-slate-200'
                                        }`}
                                    >
                                        {launchMode === 'new_campaign' ? '+ Campaña nueva' : 'Campaña existente'}
                                    </span>
                                    <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                                    <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                                            launchMode === 'new_campaign' || launchMode === 'new_adset_in_campaign'
                                                ? 'bg-[#EEF5FC] text-[#0176D3] border border-[#C6DEF7]'
                                                : 'bg-white text-slate-500 border border-slate-200'
                                        }`}
                                    >
                                        {launchMode === 'existing_budget' ? 'Conjunto existente' : '+ Conjunto (audiencia)'}
                                    </span>
                                    <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold bg-[#EEF5FC] text-[#0176D3] border border-[#C6DEF7]">
                                        + Anuncio nuevo
                                    </span>
                                </div>

                                {launchMode === 'existing_budget' && loadingRes && existingCampaigns.length === 0 ? (
                                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                                        <Loader2 className="w-4 h-4 animate-spin text-[#0176D3]" />
                                        <span>Cargando campaña activa y conjunto ($0 extra)…</span>
                                    </div>
                                ) : launchMode === 'existing_budget' && existingCampaigns.length > 0 ? (
                                    <div className="space-y-2.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <div className="flex items-center gap-1 mb-1">
                                                    <label className="font-semibold text-slate-700">Campaña activa / existente</label>
                                                    <InfoHint
                                                        align="left"
                                                        text="Tu anuncio entrará aquí compartiendo el mismo presupuesto que ya corre en Meta, sin gastar ni un dólar adicional."
                                                    />
                                                </div>
                                                <ModernSelect
                                                    value={existingCampaignId}
                                                    onChange={(nextId) => {
                                                        setExistingCampaignId(nextId);
                                                        const camp = existingCampaigns.find((c) => c.id === nextId);
                                                        if (camp) {
                                                            const bestAdSet =
                                                                camp.adsets.find((a) => a.status === 'ACTIVE') ||
                                                                camp.adsets[0];
                                                            setExistingAdSetId(bestAdSet?.id || '');
                                                            if (
                                                                camp.objective === 'OUTCOME_ENGAGEMENT' ||
                                                                camp.objective === 'OUTCOME_LEADS'
                                                            ) {
                                                                setObjective(camp.objective);
                                                            }
                                                        } else {
                                                            setExistingAdSetId('');
                                                        }
                                                    }}
                                                    placeholder="Elegir campaña…"
                                                    options={existingCampaigns.map((c) => {
                                                        const stLabel = c.is_risky_shared
                                                            ? 'Bloqueada'
                                                            : c.effective_status === 'ACTIVE'
                                                              ? 'Activa'
                                                              : 'Pausada';
                                                        const budgetStr =
                                                            c.daily_budget_usd > 0
                                                                ? `$${c.daily_budget_usd}/día`
                                                                : c.lifetime_budget_usd > 0
                                                                ? `$${c.lifetime_budget_usd} total`
                                                                : undefined;
                                                        return {
                                                            value: c.id,
                                                            label: c.name,
                                                            subtitle: [budgetStr, `${c.adsets.length} conj.`].filter(Boolean).join(' · '),
                                                            badge: stLabel,
                                                            badgeTone: c.is_risky_shared
                                                                ? 'rose'
                                                                : c.effective_status === 'ACTIVE'
                                                                  ? 'emerald'
                                                                  : 'slate',
                                                            dotClass: c.effective_status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400',
                                                            disabled: Boolean(c.is_risky_shared),
                                                        };
                                                    })}
                                                />
                                            </div>

                                            <div>
                                                <div className="flex items-center gap-1 mb-1">
                                                    <label className="font-semibold text-slate-700">Público / Conjunto</label>
                                                    <InfoHint
                                                        align="right"
                                                        text="Es el segmento donde competirá tu anuncio (ej. audiencia intereses B2B). Meta le da más entrega al anuncio ganador."
                                                    />
                                                </div>
                                                <ModernSelect
                                                    value={existingAdSetId}
                                                    onChange={setExistingAdSetId}
                                                    placeholder="Elegir conjunto…"
                                                    options={(selectedExistingCampaign?.adsets || []).map((as) => {
                                                        const isAct = as.status === 'ACTIVE';
                                                        const asBudget =
                                                            as.daily_budget_usd > 0
                                                                ? `$${as.daily_budget_usd}/día`
                                                                : as.lifetime_budget_usd > 0
                                                                ? `$${as.lifetime_budget_usd} total`
                                                                : undefined;
                                                        return {
                                                            value: as.id,
                                                            label: as.name,
                                                            subtitle: asBudget,
                                                            badge: isAct ? 'Activo' : 'Pausado',
                                                            badgeTone: isAct ? 'emerald' : 'slate',
                                                            dotClass: isAct ? 'bg-emerald-500' : 'bg-slate-400',
                                                        };
                                                    })}
                                                />
                                            </div>
                                        </div>
                                        <p className="text-[11px] text-slate-500">
                                            Comparte presupuesto ($0 extra) y aísla por anuncio: solo los leads de <strong className="text-slate-700">tu nuevo anuncio</strong> entran directo a <code>/leads</code>; los de la agencia externa siguen en su Google Sheet.
                                        </p>
                                        {selectedExistingCampaign?.is_risky_shared && (
                                            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-900">
                                                <span>
                                                    <strong>Bloqueado por seguridad:</strong>{' '}
                                                    {selectedExistingCampaign.shared_budget_warning ||
                                                        'Esta campaña está pausada o usa presupuesto total por vencer.'}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setLaunchMode('new_campaign')}
                                                    className="px-2.5 py-1 rounded-lg bg-[#0176D3] text-white font-bold cursor-pointer"
                                                >
                                                    Cambiar a Campaña nueva ($5/día)
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {launchMode === 'new_adset_in_campaign' && existingCampaigns.length > 0 && (
                                            <div className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-3 space-y-1.5">
                                                <label className="block text-[11px] font-bold text-[#0176D3]">
                                                    Campaña padre donde se creará este nuevo conjunto (hijo)
                                                </label>
                                                <ModernSelect
                                                    value={existingCampaignId}
                                                    onChange={(nextId) => {
                                                        setExistingCampaignId(nextId);
                                                        const hit = existingCampaigns.find((c) => c.id === nextId);
                                                        if (hit) {
                                                            setCampaignName(hit.name);
                                                            if (hit.objective === 'OUTCOME_ENGAGEMENT' || hit.objective === 'OUTCOME_LEADS') {
                                                                setObjective(hit.objective);
                                                            }
                                                        }
                                                    }}
                                                    placeholder="Elegir campaña padre…"
                                                    options={existingCampaigns.map((c) => ({
                                                        value: c.id,
                                                        label: c.name,
                                                        badge: `${c.adsets.length} conj.`,
                                                        badgeTone: 'blue',
                                                        dotClass: c.effective_status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400',
                                                    }))}
                                                />
                                            </div>
                                        )}
                                        {agencyScoped && maxDailyBudgetUsd && (
                                            <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                                                <strong>Límite diario de Agencia:</strong> máximo <strong>${maxDailyBudgetUsd.toFixed(2)} USD/día</strong> por conjunto.
                                            </div>
                                        )}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <div className="flex items-center gap-1 mb-1.5">
                                                    <label className="font-semibold text-slate-700">Objetivo</label>
                                                    <InfoHint
                                                        align="left"
                                                        text="Clientes Potenciales abre un formulario rápido para que te dejen nombre y WhatsApp. Crecimiento sirve para visitas y seguidores."
                                                    />
                                                </div>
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
                                                                    ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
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
                                                        text="Siempre activa conserva el aprendizaje en Meta sin reiniciar cada mes."
                                                    />
                                                </div>
                                                <div className="grid grid-cols-2 gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setStrategyMode('always_on')}
                                                        className={`px-3 py-2 rounded-xl border text-left font-semibold transition cursor-pointer ${
                                                            strategyMode === 'always_on'
                                                                ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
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
                                                                ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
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
                                            <div>
                                                <div className="flex items-center gap-1 mb-1">
                                                    <label className="font-semibold text-slate-700">Presupuesto / día</label>
                                                    <InfoHint
                                                        align="left"
                                                        text="Límite diario en Meta. Estimado mensual = presupuesto diario × 30 días."
                                                    />
                                                </div>
                                                <div className="relative">
                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-semibold">$</span>
                                                    <input
                                                        type="number"
                                                        min={2}
                                                        max={500}
                                                        step={1}
                                                        value={dailyBudgetUsd}
                                                        onChange={(e) => setDailyBudgetUsd(e.target.value)}
                                                        className="w-full pl-6 pr-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-900"
                                                    />
                                                </div>
                                                <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                                    {['5', '10', '15', '20'].map((presetUsd) => (
                                                        <button
                                                            key={presetUsd}
                                                            type="button"
                                                            onClick={() => setDailyBudgetUsd(presetUsd)}
                                                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition ${
                                                                String(dailyBudgetUsd) === presetUsd
                                                                    ? 'bg-[#0176D3] text-white'
                                                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                                            }`}
                                                        >
                                                            ${presetUsd}/día
                                                        </button>
                                                    ))}
                                                </div>
                                                <p className="text-[10.5px] text-slate-400 mt-1">
                                                    ~${monthlyEst.toLocaleString()}/mes
                                                    {objective === 'OUTCOME_LEADS' && monthlyEst > 0
                                                        ? ` · Est. ${estLeadsLow}–${estLeadsHigh} leads`
                                                        : ''}
                                                </p>
                                            </div>

                                            <div>
                                                <div className="flex items-center gap-1 mb-1">
                                                    <label className="font-semibold text-slate-700">País</label>
                                                    <InfoHint
                                                        align="center"
                                                        text="País donde se mostrará la campaña."
                                                    />
                                                </div>
                                                <ModernSelect
                                                    value={countryCode}
                                                    onChange={setCountryCode}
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
                                                <div className="flex items-center gap-1 mb-1">
                                                    <label className="font-semibold text-slate-700">Edad objetivo</label>
                                                    <InfoHint
                                                        align="right"
                                                        text="Rango de edad recomendado (24 a 60 años para gerentes y dueños)."
                                                    />
                                                </div>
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
                                                        min={ageMin}
                                                        max={65}
                                                        value={ageMax}
                                                        onChange={(e) => setAgeMax(Number(e.target.value) || 60)}
                                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-center font-medium"
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        <MetaTargetingPicker
                                            companyId={companyId}
                                            adAccountId={selectedAdAccountId}
                                            value={targeting}
                                            onChange={setTargeting}
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Card 2 · Identidad del anuncio */}
                            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3">
                                <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-slate-900">2. Identidad del anuncio</span>
                                    <InfoHint
                                        align="left"
                                        text="Define el nombre interno de seguimiento en el CRM y la página de Facebook / Instagram que respalda tu anuncio."
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {launchMode !== 'new_adset_in_campaign' && (
                                        <div>
                                            <div className="flex items-center gap-1 mb-1">
                                                <label className="font-semibold text-slate-700">
                                                    {launchMode === 'existing_budget' ? 'Nombre de tu anuncio' : 'Nombre de campaña en Meta y CRM'}
                                                </label>
                                                <InfoHint
                                                    align="left"
                                                    text="Sirve para identificar este anuncio exacto y cruzar cada lead en Rendimiento comercial."
                                                />
                                            </div>
                                            <input
                                                type="text"
                                                value={launchMode === 'existing_budget' ? (adName || campaignName) : campaignName}
                                                onChange={(e) => {
                                                    if (launchMode === 'existing_budget') setAdName(e.target.value);
                                                    else setCampaignName(e.target.value);
                                                }}
                                                placeholder={launchMode === 'existing_budget' ? 'Ej. Estatico ERP - Comisiones claras' : 'Ej. CAMPAÑA CLIENTES POTENCIALES'}
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-800"
                                            />
                                        </div>
                                    )}
                                    {launchMode !== 'existing_budget' && (
                                        <div>
                                            <div className="flex items-center gap-1 mb-1">
                                                <label className="font-semibold text-slate-700">Nombre del conjunto (audiencia)</label>
                                                <InfoHint
                                                    align="left"
                                                    text="Identifica el segmento o producto de este conjunto hijo (ej. ERP | audiencia intereses B2B)."
                                                />
                                            </div>
                                            <input
                                                type="text"
                                                value={adSetName}
                                                onChange={(e) => setAdSetName(e.target.value)}
                                                placeholder="Ej. ERP | Clientes potenciales | audiencia B2B"
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold text-slate-800"
                                            />
                                        </div>
                                    )}
                                    {launchMode !== 'existing_budget' && (
                                        <div>
                                            <div className="flex items-center gap-1 mb-1">
                                                <label className="font-semibold text-slate-700">Nombre del anuncio (opcional)</label>
                                            </div>
                                            <input
                                                type="text"
                                                value={adName}
                                                onChange={(e) => setAdName(e.target.value)}
                                                placeholder="Ej. Estatico ERP - Comisiones claras"
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium text-slate-800"
                                            />
                                        </div>
                                    )}
                                    <div>
                                        <div className="flex items-center gap-1 mb-1">
                                            <label className="font-semibold text-slate-700">Página que anuncia</label>
                                            <InfoHint
                                                align="right"
                                                text="Página de Facebook (e Instagram vinculado) que verán tus clientes y desde donde entran los leads."
                                            />
                                        </div>
                                        <ModernSelect
                                            value={pageId}
                                            onChange={handlePageChange}
                                            disabled={loadingRes}
                                            loading={loadingRes}
                                            placeholder="Sin páginas conectadas"
                                            options={pages.map((p) => ({
                                                value: p.id,
                                                label: p.name,
                                                dotClass: 'bg-blue-500',
                                            }))}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Card 3 · Formulario de captura */}
                            {objective === 'OUTCOME_LEADS' && (
                                <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5">
                                            <span className="font-bold text-slate-900">3. Formulario de captura</span>
                                            <InfoHint
                                                align="left"
                                                text="Elige un formulario existente o diseña uno nuevo activando con un switch los campos exactos que quieres en tu CRM."
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setFormBuilderOpen(true)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF5FC] hover:bg-blue-100 text-[#0176D3] text-[11px] font-semibold cursor-pointer"
                                        >
                                            <Plus className="w-3.5 h-3.5" />
                                            Crear formulario a medida
                                        </button>
                                    </div>

                                    <ModernSelect
                                        value={leadFormId}
                                        onChange={setLeadFormId}
                                        placeholder="No se encontraron formularios en esta página"
                                        options={leadForms.map((f) => ({
                                            value: f.id,
                                            label: f.name,
                                            subtitle:
                                                typeof f.leads_count === 'number'
                                                    ? `${f.leads_count} lead(s) registrados`
                                                    : undefined,
                                            badge:
                                                /directo\s*crm|crm[\s_-]*direct/i.test(f.name) || f.origin === 'crm_created'
                                                    ? 'Directo CRM'
                                                    : 'Meta',
                                            badgeTone:
                                                /directo\s*crm|crm[\s_-]*direct/i.test(f.name) || f.origin === 'crm_created'
                                                    ? 'emerald'
                                                    : 'slate',
                                        }))}
                                    />

                                    {leadForms.length === 0 && (
                                        <input
                                            type="text"
                                            value={leadFormId}
                                            onChange={(e) => setLeadFormId(e.target.value)}
                                            placeholder="O pega manualmente el ID del formulario de Meta (opcional)"
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400"
                                        />
                                    )}

                                    {selectedLeadForm && (
                                        <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span
                                                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                                                            selectedLeadForm.origin === 'crm_created'
                                                                ? 'bg-[#EEF5FC] border-blue-200 text-[#0176D3]'
                                                                : 'bg-white border-slate-200 text-slate-700'
                                                        }`}
                                                    >
                                                        {selectedLeadForm.origin === 'crm_created'
                                                            ? 'Creado desde CRM'
                                                            : 'Existente en Meta'}
                                                    </span>
                                                    {selectedFormQuestions.length > 0 && (
                                                        <span className="text-[11px] font-semibold text-slate-700">
                                                            {selectedFormQuestions.length} campos · {selectedStdQuestions.length} contacto +{' '}
                                                            {selectedCustomQuestions.length} calificación
                                                        </span>
                                                    )}
                                                </div>
                                                <InfoHint
                                                    align="right"
                                                    text="Estos son los datos exactos que verá y llenará el cliente en Meta antes de entrar a /leads. Aunque uses un formulario existente en Meta, el CRM aísla por tu anuncio nuevo sin duplicar la hoja de tu agencia."
                                                />
                                            </div>

                                            {selectedFormQuestions.length > 0 ? (
                                                <div className="space-y-2">
                                                    {selectedStdQuestions.length > 0 && (
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            {selectedStdQuestions.map((q, idx) => (
                                                                <span
                                                                    key={`${q.key}-${idx}`}
                                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-slate-200/90 text-[10.5px] font-medium text-slate-700"
                                                                >
                                                                    <span>{q.label}</span>
                                                                    <span className="text-[9.5px] text-slate-400">→ {q.crm_target}</span>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}

                                                    {selectedCustomQuestions.length > 0 && (
                                                        <div className="rounded-lg bg-white border border-slate-200/80 divide-y divide-slate-100">
                                                            {selectedCustomQuestions.map((q, idx) => (
                                                                <div
                                                                    key={`${q.key}-${idx}`}
                                                                    className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px]"
                                                                    title={q.options?.length ? q.options.join(' · ') : undefined}
                                                                >
                                                                    <span className="text-slate-700 font-medium truncate">
                                                                        {idx + 1}. {q.label}
                                                                    </span>
                                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                                        {q.options && q.options.length > 0 && (
                                                                            <span className="text-[9.5px] text-slate-400">
                                                                                {q.options.length} opc.
                                                                            </span>
                                                                        )}
                                                                        <span className="px-1.5 py-0.5 rounded bg-[#EEF5FC] text-[#0176D3] text-[9.5px] font-semibold">
                                                                            → {q.crm_target}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <p className="text-[10.5px] text-slate-500">
                                                    Vista previa de preguntas no disponible para este formulario histórico; al sincronizar o recibir un lead se guardarán todas sus respuestas completas en <code>/leads</code>.
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {/* Single calm status footer */}
                                    {hasLeadsPermission ? (
                                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 pt-0.5">
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                                <span>
                                                    Entrada directa a <strong>/leads</strong> + Calificador IA (sin Google Sheet)
                                                </span>
                                            </span>
                                            <InfoHint
                                                align="right"
                                                text="Los leads de este anuncio entran directo a /leads con todos sus campos y activan al instante el Calificador IA, sin tocar la hoja externa de tu agencia."
                                            />
                                        </div>
                                    ) : (
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px] text-amber-800">
                                            <div className="inline-flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                                <span>Autoriza permisos de formularios para crear y recibir leads directo</span>
                                                <InfoHint
                                                    align="left"
                                                    text="Haz clic en Autorizar con Facebook para conceder pages_manage_ads y leads_retrieval en 1 clic sin entrar a Business Manager."
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => initiateMetaAdsOAuth(companyId)}
                                                className="px-3 py-1 rounded-lg bg-[#0081FB] hover:bg-[#006FE0] text-white text-[11px] font-semibold cursor-pointer shrink-0"
                                            >
                                                Autorizar con Facebook
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* STEP 2 */}
                    {step === 2 && (
                        <div className="space-y-4">
                            {(initialTarget?.recommendationType || initialTarget?.fromCreativeAgent || autoAppliedNote) && (
                                <div
                                    data-testid="meta-launcher-autoapply-banner"
                                    className="rounded-2xl border border-[#C6DEF7] bg-[#EEF5FC]/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-[11px]"
                                >
                                    <div className="space-y-0.5 min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-1.5 font-bold text-[#032D60]">
                                            <Sparkles className="w-3.5 h-3.5 text-[#0176D3] shrink-0" />
                                            <span>
                                                {initialTarget?.recommendationTitle
                                                    ? `Recomendación Meta lista ($0 extra): ${initialTarget.recommendationTitle}`
                                                    : 'Pieza precargada desde Creative Agent ($0 extra)'}
                                            </span>
                                            {aiLoading && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#0176D3] text-[10px] font-semibold border border-[#C6DEF7]">
                                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                                    IA afinando título y texto…
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[10.5px] text-slate-600">
                                            {launchMode === 'existing_budget' && selectedExistingCampaign ? (
                                                <>
                                                    Destino:{' '}
                                                    <strong className="text-slate-800">{selectedExistingCampaign.name}</strong>
                                                    {' → '}
                                                    <strong className="text-slate-800">
                                                        {selectedExistingAdSet?.name || 'Conjunto activo'}
                                                    </strong>
                                                    {' · '}
                                                </>
                                            ) : null}
                                            {autoAppliedNote || 'Todo llega preseleccionado; puedes editar textos o cambiar de video/flyer abajo.'}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setStep(1)}
                                        className="px-2.5 py-1 rounded-lg border border-[#C6DEF7] bg-white hover:bg-[#F5F9FE] text-[#0176D3] text-[10.5px] font-bold cursor-pointer shrink-0"
                                    >
                                        Cambiar destino
                                    </button>
                                </div>
                            )}

                            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-4">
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
                                                            ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
                                                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                                    }`}
                                                >
                                                    {v.label}
                                                </button>
                                            ))}
                                        </div>
                                        {activeWhyItWorks && (
                                            <p className="text-[11px] text-[#0176D3] bg-[#F4F7FC] border border-blue-100 rounded-lg px-2.5 py-1.5">
                                                <strong>Por qué funciona:</strong> {activeWhyItWorks}
                                            </p>
                                        )}
                                    </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="sm:col-span-2">
                                        <div className="flex items-center gap-1 mb-1">
                                            <label className="font-semibold text-slate-700">Título del anuncio</label>
                                            <InfoHint
                                                align="left"
                                                text="Frase corta en negrita que aparece debajo de la foto o video, justo al lado del botón de acción."
                                            />
                                        </div>
                                        <input
                                            type="text"
                                            value={headline}
                                            onChange={(e) => {
                                                userEditedCopyRef.current = true;
                                                setHeadline(e.target.value);
                                            }}
                                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
                                        />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-1 mb-1">
                                            <label className="font-semibold text-slate-700">Botón</label>
                                            <InfoHint
                                                align="right"
                                                text="Texto del botón que toca el cliente para abrir el formulario y dejar sus datos."
                                            />
                                        </div>
                                        <ModernSelect
                                            value={cta}
                                            onChange={setCta}
                                            options={[
                                                { value: 'LEARN_MORE', label: 'Más información' },
                                                { value: 'SIGN_UP', label: 'Registrarse' },
                                                { value: 'GET_QUOTE', label: 'Cotizar' },
                                            ]}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <div className="flex items-center gap-1 mb-1">
                                        <label className="font-semibold text-slate-700">Texto principal</label>
                                        <InfoHint
                                            align="left"
                                            text="El texto que aparece arriba de tu imagen o video en Facebook e Instagram. Las primeras 2 líneas son las que enganchan."
                                        />
                                    </div>
                                    <textarea
                                        rows={4}
                                        value={primaryText}
                                        onChange={(e) => {
                                            userEditedCopyRef.current = true;
                                            setPrimaryText(e.target.value);
                                        }}
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 leading-relaxed"
                                    />
                                </div>
                            </div>

                            {activeVideoScript && (
                                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                                    <button
                                        type="button"
                                        onClick={() => setShowHeygenScript((s) => !s)}
                                        className="w-full px-3.5 py-2.5 flex items-center justify-between text-left font-semibold text-slate-800 cursor-pointer"
                                    >
                                        <span className="inline-flex items-center gap-1.5">
                                            <Video className="w-3.5 h-3.5 text-[#0176D3]" />
                                            Guión listo para video en HeyGen / ChatGPT (25s)
                                            <InfoHint
                                                align="left"
                                                text="Texto dividido en Gancho, Solución y Cierre de 25 segundos para que tú o tu avatar en HeyGen lo lean tal cual."
                                            />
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

                            {/* Creative Picker: Single Photo/Video OR Carousel (2-5 Photos) */}
                            <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                            Creativo del anuncio
                                            <InfoHint
                                                align="left"
                                                text="Elige 1 foto, 1 video de HeyGen (.mp4) o un Carrusel deslizante de 2 a 5 fotos para mostrar varios beneficios."
                                            />
                                        </span>
                                        <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200/70">
                                            <button
                                                type="button"
                                                onClick={() => setCreativeMode('single')}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                                    creativeMode === 'single'
                                                        ? 'bg-white text-slate-900 shadow-2xs'
                                                        : 'text-slate-500 hover:text-slate-800'
                                                }`}
                                            >
                                                1 foto o video
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setCreativeMode('carousel')}
                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                                    creativeMode === 'carousel'
                                                        ? 'bg-white text-[#0176D3] shadow-2xs'
                                                        : 'text-slate-500 hover:text-slate-800'
                                                }`}
                                            >
                                                <Layers className="w-3 h-3" />
                                                Carrusel ({carouselItems.length}/5)
                                            </button>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF5FC] hover:bg-blue-100 text-[#0176D3] font-semibold text-[11px] cursor-pointer">
                                            {uploadingMedia ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                            Subir video (.mp4) o imagen
                                            <input
                                                type="file"
                                                accept={creativeMode === 'carousel' ? 'image/*' : 'image/*,video/mp4,video/quicktime,video/webm'}
                                                className="hidden"
                                                disabled={uploadingMedia}
                                                onChange={(e) => handleUploadCreative(e.target.files?.[0] || null)}
                                            />
                                        </label>
                                        <button
                                            type="button"
                                            onClick={() => setShowUrlInput((v) => !v)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold text-[11px] cursor-pointer"
                                        >
                                            <Link2 className="w-3.5 h-3.5" />
                                            Pegar URL
                                        </button>
                                    </div>
                                </div>

                                {showUrlInput && (
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="url"
                                            value={urlInput}
                                            onChange={(e) => setUrlInput(e.target.value)}
                                            placeholder="Pega enlace directo de video (.mp4) o imagen https://..."
                                            className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-800"
                                        />
                                        <button
                                            type="button"
                                            onClick={handleApplyMediaUrl}
                                            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                                        >
                                            Usar URL
                                        </button>
                                    </div>
                                )}

                                {creativeMode === 'carousel' ? (
                                    <div className="rounded-xl border border-blue-200/80 bg-[#F4F7FC] p-3 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-semibold text-slate-700">
                                                Carrusel seleccionado ({carouselItems.length} de 5 fotos · mínimo 2):
                                            </span>
                                            {carouselItems.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setCarouselItems([])}
                                                    className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                                                >
                                                    Vaciar carrusel
                                                </button>
                                            )}
                                        </div>
                                        {carouselItems.length > 0 ? (
                                            <div className="flex flex-wrap gap-2.5">
                                                {carouselItems.map((item, idx) => (
                                                    <div
                                                        key={item.url}
                                                        className="relative w-20 h-20 rounded-xl overflow-hidden border border-blue-300 bg-white shrink-0"
                                                    >
                                                        <img src={item.url} alt={item.label} className="w-full h-full object-contain" />
                                                        <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-[#0176D3] text-white text-[9.5px] font-bold flex items-center justify-center">
                                                            {idx + 1}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setCarouselItems((prev) => prev.filter((c) => c.url !== item.url))
                                                            }
                                                            className="absolute top-1 right-1 w-4 h-4 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                                                            title="Quitar del carrusel"
                                                        >
                                                            <X className="w-2.5 h-2.5" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <p className="text-[11px] text-slate-500">
                                                Haz clic abajo en 2 a 5 diseños para armar tu carrusel deslizante en Meta Ads.
                                            </p>
                                        )}
                                    </div>
                                ) : (
                                    mediaUrl && (
                                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 flex items-center gap-3">
                                            {mediaType === 'video' ? (
                                                <video src={mediaUrl} className="w-24 h-16 object-contain rounded-lg bg-slate-900 shrink-0" controls />
                                            ) : (
                                                <img src={mediaUrl} alt="Creativo seleccionado" className="w-20 h-16 object-contain rounded-lg border border-slate-200 bg-white shrink-0" />
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1 truncate">
                                                    <Check className="w-3.5 h-3.5 shrink-0" />
                                                    <span className="truncate">
                                                        {mediaLabel || (mediaType === 'video' ? 'Video seleccionado (.mp4)' : 'Imagen seleccionada')}
                                                    </span>
                                                </p>
                                                <p className="text-[10.5px] text-slate-500">
                                                    {mediaType === 'video' ? 'Video listo para publicar en Meta' : 'Imagen lista para publicar en Meta'}
                                                </p>
                                            </div>
                                            {selectedLibraryItem?.source === 'creative_agent' &&
                                                (selectedLibraryItem.headline || selectedLibraryItem.primary_text) &&
                                                (selectedLibraryItem.headline !== headline ||
                                                    selectedLibraryItem.primary_text !== primaryText) && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            userEditedCopyRef.current = true;
                                                            if (selectedLibraryItem.headline) {
                                                                setHeadline(selectedLibraryItem.headline);
                                                            }
                                                            if (selectedLibraryItem.primary_text) {
                                                                setPrimaryText(selectedLibraryItem.primary_text);
                                                            }
                                                            if (selectedLibraryItem.cta) {
                                                                setCta(selectedLibraryItem.cta);
                                                            }
                                                            toast.success('Texto de la pieza de Creative Agent aplicado');
                                                        }}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#C6DEF7] bg-[#EEF5FC] hover:bg-[#DCEBFA] text-[11px] font-bold text-[#0176D3] cursor-pointer shrink-0"
                                                    >
                                                        <Sparkles className="w-3 h-3" /> Usar su copy
                                                    </button>
                                                )}
                                            <button
                                                type="button"
                                                onClick={() => setZoomMedia({ url: mediaUrl, mediaType, label: mediaLabel || 'Creativo seleccionado' })}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0"
                                            >
                                                <Eye className="w-3 h-3" /> Ver grande
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setMediaUrl('');
                                                    setMediaLabel('');
                                                }}
                                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer shrink-0"
                                            >
                                                Quitar
                                            </button>
                                        </div>
                                    )
                                )}

                                {flyers.length > 0 ? (
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-[11px] font-medium text-slate-500 inline-flex items-center gap-1.5">
                                                <ImageIcon className="w-3.5 h-3.5" />
                                                <span>Biblioteca de {selectedPageName}:</span>
                                                <span className="px-1.5 py-0.5 rounded bg-[#EEF5FC] text-[#0176D3] text-[10px] font-bold">
                                                    Solo {selectedPageName}
                                                </span>
                                            </span>
                                            <div className="flex flex-wrap items-center gap-1">
                                                {(
                                                    [
                                                        { id: 'all' as const, label: `Todos (${flyers.length})` },
                                                        ...(creativeAgentCount > 0
                                                            ? [
                                                                  {
                                                                      id: 'creative_agent' as const,
                                                                      label: `Creative Agent (${creativeAgentCount})`,
                                                                  },
                                                              ]
                                                            : []),
                                                        { id: 'video' as const, label: `Videos (${videoLibraryCount})` },
                                                        { id: 'chatgpt' as const, label: 'ChatGPT' },
                                                    ] as const
                                                ).map((gf) => (
                                                    <button
                                                        key={gf.id}
                                                        type="button"
                                                        onClick={() => setGalleryFilter(gf.id)}
                                                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold cursor-pointer transition ${
                                                            galleryFilter === gf.id
                                                                ? 'bg-slate-900 text-white'
                                                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                                        }`}
                                                    >
                                                        {gf.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-h-80 overflow-y-auto pr-1">
                                            {filteredLibrary.map((f) => {
                                                const isVid = f.media_type === 'video';
                                                const carouselIdx = carouselItems.findIndex((c) => c.url === f.url);
                                                const active =
                                                    creativeMode === 'carousel' ? carouselIdx >= 0 : mediaUrl === f.url;
                                                return (
                                                    <div
                                                        key={f.id}
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={() => toggleLibraryItem(f)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                e.preventDefault();
                                                                toggleLibraryItem(f);
                                                            }
                                                        }}
                                                        title={f.label}
                                                        className={`group relative rounded-xl overflow-hidden border cursor-pointer transition flex flex-col bg-white ${
                                                            active
                                                                ? 'border-[#0176D3] ring-2 ring-[#0176D3]/30'
                                                                : 'border-slate-200 hover:border-slate-400'
                                                        }`}
                                                    >
                                                        <div className="relative h-40 w-full bg-slate-50 flex items-center justify-center overflow-hidden">
                                                            {isVid ? (
                                                                <video
                                                                    src={f.url}
                                                                    poster={f.thumbnail_url || undefined}
                                                                    muted
                                                                    preload="metadata"
                                                                    className="w-full h-full object-contain bg-black"
                                                                />
                                                            ) : (
                                                                <img src={f.url} alt={f.label} className="w-full h-full object-contain" />
                                                            )}
                                                            {isVid && (
                                                                <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900/85 text-white text-[9.5px] font-bold">
                                                                    <Play className="w-2.5 h-2.5 fill-white" /> Video
                                                                </span>
                                                            )}
                                                            {f.source === 'creative_agent' && (
                                                                <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#0176D3]/95 text-white text-[9px] font-bold shadow-xs">
                                                                    <Sparkles className="w-2.5 h-2.5" /> Creative Agent
                                                                </span>
                                                            )}
                                                            {f.source === 'chatgpt' && (
                                                                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[9px] font-bold">
                                                                    ChatGPT
                                                                </span>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setZoomMedia({
                                                                        url: f.url,
                                                                        mediaType: isVid ? 'video' : 'image',
                                                                        label: f.label,
                                                                    });
                                                                }}
                                                                className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/95 hover:bg-white border border-slate-200 text-slate-700 text-[9.5px] font-bold shadow-xs cursor-pointer"
                                                                title="Ver completo o reproducir"
                                                            >
                                                                <Eye className="w-2.5 h-2.5" /> Ver
                                                            </button>
                                                            {active && (
                                                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0176D3] text-white text-[10px] font-bold flex items-center justify-center shadow">
                                                                    {creativeMode === 'carousel' ? carouselIdx + 1 : <Check className="w-3 h-3 stroke-[3]" />}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="px-2 py-1.5 border-t border-slate-100 bg-white text-[10.5px] font-medium text-slate-600 truncate">
                                                            {f.label}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        {filteredLibrary.length === 0 && (
                                            <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-[11px] text-slate-400">
                                                <span>
                                                    No hay archivos en este filtro todavía. Cambia a "Todos" o sube uno arriba.
                                                </span>
                                                <Link
                                                    to="/creative-agent"
                                                    onClick={onClose}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF5FC] text-[#0176D3] font-bold hover:bg-[#DCEBFA]"
                                                >
                                                    <Sparkles className="w-3 h-3" /> Crear en Creative Agent →
                                                </Link>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-slate-400">
                                        No hay flyers ni videos guardados en Planning para {selectedPageName}. Sube uno arriba o envíalo desde ChatGPT eligiendo {selectedPageName}.
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    {/* STEP 3 */}
                    {step === 3 && (
                        <div className="space-y-4">
                            {launchMode === 'existing_budget' && selectedExistingCampaign ? (
                                <div className="rounded-2xl bg-white border border-slate-200/90 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div>
                                        <span className="text-[10.5px] text-slate-500">Campaña destino</span>
                                        <p className="font-bold text-slate-900 truncate mt-0.5">{selectedExistingCampaign.name}</p>
                                    </div>
                                    <div>
                                        <span className="text-[10.5px] text-slate-500">Presupuesto</span>
                                        <p className="font-bold text-emerald-700 mt-0.5">Compartido ($0 extra)</p>
                                    </div>
                                    <div>
                                        <span className="text-[10.5px] text-slate-500">Conjunto / público</span>
                                        <p className="font-bold text-slate-900 truncate mt-0.5">
                                            {selectedExistingAdSet?.name || 'Conjunto activo'}
                                        </p>
                                    </div>
                                    <div>
                                        <span className="text-[10.5px] text-slate-500">Tu anuncio</span>
                                        <p className="font-bold text-slate-900 truncate mt-0.5">{campaignName || headline}</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="rounded-2xl bg-white border border-slate-200/90 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div>
                                        <span className="text-[10.5px] text-slate-500">Campaña</span>
                                        <p className="font-bold text-slate-900 truncate mt-0.5">{campaignName}</p>
                                    </div>
                                    <div>
                                        <span className="text-[10.5px] text-slate-500">Presupuesto estricto</span>
                                        <p className="font-bold text-[#0176D3] mt-0.5">${dailyBudgetUsd}/día (~${monthlyEst.toLocaleString()}/mes)</p>
                                        <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                                            Verificado en Meta + Monitor 15m
                                        </p>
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
                            )}

                            {/* Visual Facebook Ad Preview (Full Uncropped Image, Playable Video, or Interactive Carousel) */}
                            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                                <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                                        Vista previa del anuncio
                                        <InfoHint
                                            align="left"
                                            text="Así verá tu anuncio el cliente en Facebook e Instagram. Si es carrusel puedes pasar las fotos con las flechas, y si es video puedes darle Play aquí mismo."
                                        />
                                    </span>
                                    {objective === 'OUTCOME_LEADS' && selectedFormName && (
                                        <div className="flex items-center gap-1.5 min-w-0 max-w-[65%]">
                                            <span className="text-[10.5px] text-slate-500 truncate">
                                                Formulario: <strong className="text-slate-700">{selectedFormName}</strong>
                                            </span>
                                            {selectedLeadForm?.origin && (
                                                <span
                                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold shrink-0 ${
                                                        selectedLeadForm.origin === 'crm_created'
                                                            ? 'bg-[#EEF5FC] text-[#0176D3]'
                                                            : 'bg-slate-200/70 text-slate-700'
                                                    }`}
                                                >
                                                    {selectedLeadForm.origin === 'crm_created' ? 'CRM' : 'Meta'}
                                                </span>
                                            )}
                                            {selectedFormQuestions.length > 0 && (
                                                <span className="text-[10px] font-semibold text-emerald-700 shrink-0">
                                                    · {selectedFormQuestions.length} campos
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                                <div className="p-4 space-y-2.5">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-full bg-[#1877F2] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                                            {pageInitials}
                                        </div>
                                        <div>
                                            <p className="text-xs font-bold text-slate-900 leading-tight">{selectedPageName}</p>
                                            <p className="text-[10px] text-slate-400">Publicidad · Facebook / Instagram</p>
                                        </div>
                                    </div>

                                    <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                                        {primaryText}
                                    </p>

                                    {creativeMode === 'carousel' && carouselItems.length > 0 ? (
                                        <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100/80">
                                            <img
                                                src={carouselItems[safeCarouselIdx]?.url}
                                                alt={carouselItems[safeCarouselIdx]?.label || 'Slide del carrusel'}
                                                className="w-full max-h-[440px] object-contain mx-auto"
                                            />
                                            {carouselItems.length > 1 && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setCarouselPreviewIdx((i) => (i - 1 + carouselItems.length) % carouselItems.length)
                                                        }
                                                        className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-800 flex items-center justify-center shadow cursor-pointer"
                                                        aria-label="Foto anterior"
                                                    >
                                                        <ChevronLeft className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setCarouselPreviewIdx((i) => (i + 1) % carouselItems.length)
                                                        }
                                                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-800 flex items-center justify-center shadow cursor-pointer"
                                                        aria-label="Siguiente foto"
                                                    >
                                                        <ChevronRight className="w-4 h-4" />
                                                    </button>
                                                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-bold">
                                                        {safeCarouselIdx + 1} / {carouselItems.length}
                                                    </span>
                                                    <div className="py-2 flex items-center justify-center gap-1.5 bg-white border-t border-slate-100">
                                                        {carouselItems.map((_, idx) => (
                                                            <button
                                                                key={idx}
                                                                type="button"
                                                                onClick={() => setCarouselPreviewIdx(idx)}
                                                                className={`h-2 rounded-full transition cursor-pointer ${
                                                                    safeCarouselIdx === idx ? 'w-5 bg-[#0176D3]' : 'w-2 bg-slate-300'
                                                                }`}
                                                                aria-label={`Ver slide ${idx + 1}`}
                                                            />
                                                        ))}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    ) : mediaUrl ? (
                                        <div className={`rounded-xl overflow-hidden border border-slate-200 ${mediaType === 'video' ? 'bg-black' : 'bg-slate-100/80'}`}>
                                            {mediaType === 'video' ? (
                                                <video src={mediaUrl} controls playsInline className="w-full max-h-[440px] object-contain mx-auto" />
                                            ) : (
                                                <img src={mediaUrl} alt="Vista previa del anuncio" className="w-full max-h-[440px] object-contain mx-auto" />
                                            )}
                                        </div>
                                    ) : null}

                                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-slate-900 truncate">{headline}</p>
                                            {description && (
                                                <p className="text-[11px] text-slate-500 truncate">{description}</p>
                                            )}
                                        </div>
                                        <span className="px-3 py-1.5 rounded-lg bg-slate-200/80 text-slate-800 text-[11px] font-semibold shrink-0">
                                            {CTA_LABELS[cta] || 'Más información'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2.5">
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
                                                ? 'border-[#0176D3] bg-[#EEF5FC]'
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
                            onClick={handleNextStep}
                            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold cursor-pointer"
                        >
                            Siguiente <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handleLaunch}
                            disabled={creating}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                            {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            {launchMode === 'existing_budget'
                                ? publishStatus === 'ACTIVE'
                                    ? 'Agregar y activar anuncio'
                                    : 'Agregar borrador (pausado)'
                                : publishStatus === 'ACTIVE'
                                ? 'Crear y activar en Meta'
                                : 'Crear borrador en Meta'}
                        </button>
                    )}
                </div>
            </div>

            {/* Full-size Lightbox Preview for Images & Playable Videos */}
            {zoomMedia && (
                <div
                    className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setZoomMedia(null)}
                >
                    <div
                        className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl border border-slate-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
                            <p className="text-xs font-bold text-slate-900 truncate">{zoomMedia.label}</p>
                            <button
                                type="button"
                                onClick={() => setZoomMedia(null)}
                                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="bg-slate-950 flex items-center justify-center max-h-[75vh]">
                            {zoomMedia.mediaType === 'video' ? (
                                <video
                                    src={zoomMedia.url}
                                    controls
                                    autoPlay
                                    playsInline
                                    className="max-h-[75vh] w-full object-contain"
                                />
                            ) : (
                                <img
                                    src={zoomMedia.url}
                                    alt={zoomMedia.label}
                                    className="max-h-[75vh] w-full object-contain bg-slate-100"
                                />
                            )}
                        </div>
                        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50">
                            <button
                                type="button"
                                onClick={() => setZoomMedia(null)}
                                className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                                Cerrar
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    toggleLibraryItem({
                                        id: zoomMedia.url,
                                        label: zoomMedia.label,
                                        url: zoomMedia.url,
                                        media_type: zoomMedia.mediaType,
                                        source: 'planning',
                                        created_at: '',
                                    });
                                    setZoomMedia(null);
                                }}
                                className="px-4 py-1.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-semibold cursor-pointer"
                            >
                                Usar este creativo
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <MetaLeadFormBuilderModal
                open={formBuilderOpen}
                companyId={companyId}
                adAccountId={selectedAdAccountId}
                pageId={pageId}
                pageName={selectedPageName}
                hasLeadsPermission={hasLeadsPermission}
                onClose={() => setFormBuilderOpen(false)}
                onCreated={(newForm) => {
                    setLeadForms((prev) => [newForm, ...prev]);
                    setLeadFormId(newForm.id);
                    setHasLeadsPermission(true);
                }}
                onRequirePermission={() => setHasLeadsPermission(false)}
                onRequireTos={() => setNeedsLeadgenTos(true)}
            />
        </div>
    );
}
