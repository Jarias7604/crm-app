import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Film,
  Gauge,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Music,
  Palette,
  Pencil,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../auth/AuthProvider';
import { SecurityHelpTip } from '../../components/ui/SecurityHelpTip';
import Switch from '../../components/ui/Switch';
import {
  AutopilotShieldIllustration,
  CreativeFlowIllustration,
  FormatVectorBadge,
} from '../../components/creative-agent/CreativeIllustrations';
import { BrandKitModal } from '../../components/creative-agent/BrandKitModal';
import { PreGenerationChecklist } from '../../components/creative-agent/PreGenerationChecklist';
import {
  VoiceDictationButton,
  appendDictatedTranscript,
} from '../../components/creative-agent/VoiceDictationButton';
import {
  evaluatePreGenerationReadiness,
  type ReadinessActionType,
  type ReadinessItem,
} from '../../components/creative-agent/preGenReadiness';
import {
  MediaPickerModal,
  formatMediaSlotLabel,
  isVideoUrl,
  type SelectedStudioMedia,
} from '../../components/creative-agent/MediaPickerModal';
import { ModernSelect } from '../../components/creative-agent/ModernSelect';
import {
  COMMERCIAL_SFX_LIBRARY,
  ReelAudioPreviewController,
  buildVoicePreviewCacheKey,
  clampMusicMixVolume,
  resolveMusicPreviewTrack,
  type AudioPreviewMode,
} from '../../components/creative-agent/reelAudioPreview';
import { QuotaAndAccessTab } from '../../components/creative-agent/QuotaAndAccessTab';
import {
  CREATIVE_VISUAL_STYLES,
  CURATED_STOCK_BANK,
  extractRealVideoFrameDataUrl,
  renderCreativeAssetsLocally,
  type CreativeVisualStyle,
  type RenderedCreativeAsset,
} from '../../components/creative-agent/creativeCompositor';
import {
  createLatestSearchGuard,
  creativeAgentService,
  type CommercialSfxId,
  type CreativeBrandKit,
  type CreativeCustomPhotoItem,
  type CreativeFinish,
  type CreativeFormat,
  type CreativeJob,
  type CreativeLiveStockPhotoItem,
  type CreativeLiveStockVideoItem,
  type CreativeServicesHealthResult,
  type CreativeOverviewResponse,
  type CreativeRadarItem,
  type CreativeRules,
  type CreativeWinningAngleChip,
  type FocusHighlightMode,
  type LogoPosition,
  type PlannedSceneMedia,
  type ReelDurationSeconds,
  type ReelPreviewPlanResult,
  type SceneFocusHighlight,
  type SceneMediaOverride,
  type SceneSfxDirective,
  type SceneVisualEntrance,
  type TalentRegion,
  type VoiceDeliveryStyle,
} from '../../services/creativeAgentService';
import {
  buildCreativeMetaHandoffFromJob,
  saveCreativeMetaHandoff,
} from '../../components/social/metaCreativeBridge';

type AgentTab = 'radar' | 'studio' | 'autopilot' | 'access';

const SUITE_MODE_BADGE: Record<
  string,
  { label: string; desc: string; cls: string }
> = {
  full_suite: {
    label: 'Suite Completa (Meta + Planning)',
    desc: 'Conectado a recomendaciones de Meta Ads ($0 extra), Social Planning (FB + IG) y descarga HD.',
    cls: 'bg-[#EEF5FC] text-[#0176D3] border-[#C6DEF7]',
  },
  creative_and_meta: {
    label: 'Creative + Meta Ads',
    desc: 'Lee recomendaciones de Meta y envía anuncios con $0 extra sin requerir Social Planning.',
    cls: 'bg-[#EEF5FC] text-[#0176D3] border-[#C6DEF7]',
  },
  creative_and_planning: {
    label: 'Creative + Planning',
    desc: 'Genera creativos y prográmalos directo en Facebook + Instagram en 1 clic.',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  standalone: {
    label: 'Modo Independiente',
    desc: 'Opera 100% autónomo sin requerir Planning ni Meta Ads: descarga HD, copia el copy y guarda en tu biblioteca.',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

const QUICK_STANDALONE_TEMPLATES = [
  {
    title: 'Control total de tu operación',
    objective: 'Captar prospectos B2B solicitando demostración',
    format: 'flyer_4_5' as CreativeFormat,
    tag: 'Flyer Conversión',
  },
  {
    title: '4 señales de que pierdes dinero con procesos manuales',
    objective: 'Educar y posicionar autoridad en carrusel',
    format: 'carousel_4_5' as CreativeFormat,
    tag: 'Carrusel 4 láminas',
  },
  {
    title: 'Por qué elegir una solución completa y no a medias',
    objective: 'Video vertical 9:16 para Reels y Meta Ads',
    format: 'reel_9_16' as CreativeFormat,
    tag: 'Reel 9:16 HD',
  },
];

export function pickDefaultPreviewJob<T extends { status?: string | null }>(jobs: T[] | null | undefined): T | null {
  if (!Array.isArray(jobs) || jobs.length === 0) return null;
  return jobs.find((j) => j && j.status !== 'failed') || null;
}

export default function CreativeAgent() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<AgentTab>('radar');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState<CreativeOverviewResponse | null>(null);

  // Studio generation state
  const [selectedBrandKitId, setSelectedBrandKitId] = useState<string>('');
  const selectedBrandKitIdRef = useRef<string>('');
  const prevBrandKitIdRef = useRef<string>('');
  useEffect(() => {
    selectedBrandKitIdRef.current = selectedBrandKitId;
  }, [selectedBrandKitId]);
  const [format, setFormat] = useState<CreativeFormat>('flyer_4_5');
  const [topic, setTopic] = useState('');
  const [objective, setObjective] = useState('Captar clientes potenciales calificados');
  const [studioCta, setStudioCta] = useState('');
  const [extraNotes, setExtraNotes] = useState('');
  const [selectedStockPhoto, setSelectedStockPhoto] = useState<string>('');
  const [creativeFinish, setCreativeFinish] = useState<CreativeFinish>('dinamico_comercial');
  const [visualStyle, setVisualStyle] = useState<CreativeVisualStyle>('auto');
  const [reelVoiceEngine, setReelVoiceEngine] = useState<'edge_tts' | 'elevenlabs'>('edge_tts');
  const [reelEdgeVoice, setReelEdgeVoice] = useState<string>('es-GT-AndresNeural');
  const [reelElevenLabsVoice, setReelElevenLabsVoice] = useState<string>('alberto_latam');
  const [reelVoiceSpeed, setReelVoiceSpeed] = useState<number>(0.98);
  const [reelVoiceStyle, setReelVoiceStyle] = useState<VoiceDeliveryStyle>('comercial');
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [previewingOpening, setPreviewingOpening] = useState(false);
  const [previewingMix, setPreviewingMix] = useState(false);
  const [audioPreviewMode, setAudioPreviewMode] = useState<AudioPreviewMode>('idle');
  const [musicMixVolume, setMusicMixVolume] = useState<number>(0.22);
  const audioPreviewCtrlRef = useRef<ReelAudioPreviewController | null>(null);
  if (!audioPreviewCtrlRef.current) {
    audioPreviewCtrlRef.current = new ReelAudioPreviewController({
      onStateChange: (mode) => setAudioPreviewMode(mode),
    });
  }
  const [reelStyle, setReelStyle] = useState<'editorial_clean_reel' | 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel'>('executive_focus_reel');
  const [reelMusicMood, setReelMusicMood] = useState<'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano'>('auto');
  const [reelDuration, setReelDuration] = useState<ReelDurationSeconds>(15);
  const [talentRegion, setTalentRegion] = useState<TalentRegion>('latam');
  const [logoEditorOpen, setLogoEditorOpen] = useState(false);
  const [logoPosDraft, setLogoPosDraft] = useState<LogoPosition>('top-left');
  const [logoScaleDraft, setLogoScaleDraft] = useState<number>(1);
  const [ctaDraft, setCtaDraft] = useState<string>('');
  const [headlineDraft, setHeadlineDraft] = useState<string>('');
  const [subheadlineDraft, setSubheadlineDraft] = useState<string>('');
  const [bulletsDraft, setBulletsDraft] = useState<string[]>(['', '', '']);
  const [applyingLogo, setApplyingLogo] = useState(false);
  const [variationSeed, setVariationSeed] = useState(0);
  const [uploadingCustomPhoto, setUploadingCustomPhoto] = useState(false);
  const [customPhotos, setCustomPhotos] = useState<CreativeCustomPhotoItem[]>([]);
  const [liveSearchQuery, setLiveSearchQuery] = useState('');
  const [liveSearchAppliedQuery, setLiveSearchAppliedQuery] = useState('');
  const [liveSearchTranslatedQuery, setLiveSearchTranslatedQuery] = useState('');
  const [liveSearchHasSearched, setLiveSearchHasSearched] = useState(false);
  const [liveSearchNoResults, setLiveSearchNoResults] = useState(false);
  const [liveSearchLoading, setLiveSearchLoading] = useState(false);
  const [liveSearchResults, setLiveSearchResults] = useState<CreativeLiveStockPhotoItem[]>([]);
  const [liveVideoResults, setLiveVideoResults] = useState<CreativeLiveStockVideoItem[]>([]);
  const liveSearchGuardRef = useRef(createLatestSearchGuard());
  const [mirroringPhotoId, setMirroringPhotoId] = useState<string | null>(null);
  // Studio Agency v5.0: Full-width multi-line brief + wide MediaPickerModal (photos & HD clips with slot assignment)
  const [creativeDirExpanded, setCreativeDirExpanded] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [scenePickerTargetIndex, setScenePickerTargetIndex] = useState<number | null>(null);
  const [preExportPickerSceneIndex, setPreExportPickerSceneIndex] = useState<number | null>(null);
  const [selectedStudioMedia, setSelectedStudioMedia] = useState<SelectedStudioMedia | null>(null);
  const [confirmingMedia, setConfirmingMedia] = useState(false);
  // Studio Agency v5.4: 0-credit Pre-Export Scene Plan (Preview === MP4 lock + missing capture warning!)
  const [preExportPlan, setPreExportPlan] = useState<ReelPreviewPlanResult | null>(null);
  const [planningPreview, setPlanningPreview] = useState(false);
  const [preExportOverrides, setPreExportOverrides] = useState<SceneMediaOverride[]>([]);
  const [rewritingSceneIndex, setRewritingSceneIndex] = useState<number | null>(null);
  // Paso 2: Guided pre-generation readiness checklist + live service health (OpenAI/Vision, Pexels, Pixabay)
  const [servicesHealth, setServicesHealth] = useState<CreativeServicesHealthResult | null>(null);
  const [checkingServices, setCheckingServices] = useState(false);
  const [allowProceedWithRed, setAllowProceedWithRed] = useState(false);
  // Studio Agency v5.2: Automático vs per-scene manual editor (clip, text, entrance, SFX add/move/volume/remove)
  const [sceneEditMode, setSceneEditMode] = useState<'auto' | 'custom'>('auto');
  const [sceneDrafts, setSceneDrafts] = useState<
    Array<{
      index: number;
      narration: string;
      visual_cue: string;
      visual_entrance: SceneVisualEntrance;
      sfx: SceneSfxDirective;
      focus_highlight_mode: FocusHighlightMode;
      focus_highlights: SceneFocusHighlight[];
    }>
  >([]);
  const [ctaSfxDraft, setCtaSfxDraft] = useState<SceneSfxDirective>({
    sfx_id: 'confirm',
    offset_ms: 0,
    volume: 0.74,
    enabled: true,
  });
  const [sceneMediaOverridesDraft, setSceneMediaOverridesDraft] = useState<SceneMediaOverride[]>([]);
  const [applyingSceneOverrides, setApplyingSceneOverrides] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [repairingJobId, setRepairingJobId] = useState<string | null>(null);
  const [batchRepairProgress, setBatchRepairProgress] = useState<{ current: number; total: number } | null>(null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [coverFrameSecond, setCoverFrameSecond] = useState<number>(2.4);
  const [coverPhotoDraft, setCoverPhotoDraft] = useState<string>('');
  const [coverStyleDraft, setCoverStyleDraft] = useState<CreativeVisualStyle>('auto');
  const [sourceRec, setSourceRec] = useState<CreativeRadarItem | null>(null);

  // Active preview job + rendered local assets
  const [selectedJob, setSelectedJob] = useState<CreativeJob | null>(null);
  const [localPreviews, setLocalPreviews] = useState<RenderedCreativeAsset[]>([]);
  const [slideIdx, setSlideIdx] = useState(0);

  // Brand Kit Modal
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [editingKit, setEditingKit] = useState<Partial<CreativeBrandKit> | null>(null);
  const [savingKit, setSavingKit] = useState(false);

  // Autopilot rules draft
  const [rulesDraft, setRulesDraft] = useState<CreativeRules | null>(null);
  const [savingRules, setSavingRules] = useState(false);

  // Send to Planning Modal (Draft or Scheduled under exact Brand — NEVER Publish Now)
  const [planningJob, setPlanningJob] = useState<CreativeJob | null>(null);
  const [planningMode, setPlanningMode] = useState<'draft' | 'scheduled'>('draft');
  const [planningCaption, setPlanningCaption] = useState('');
  const [planningSelectedAccountKeys, setPlanningSelectedAccountKeys] = useState<string[]>([]);
  const [scheduleDatetime, setScheduleDatetime] = useState(() => {
    const d = new Date(Date.now() + 24 * 3600_000);
    return `${d.toISOString().slice(0, 10)}T10:00`;
  });
  const [schedulingPlanning, setSchedulingPlanning] = useState(false);

  const resolveJobBrandName = useCallback(
    (job: CreativeJob | null): string => {
      if (!job) return '';
      const kit = overview?.brand_kits?.find((k) => k.id === job.brand_kit_id);
      return String(kit?.name || job.brief_payload?.brand_name || overview?.company?.name || '').trim();
    },
    [overview],
  );

  const matchBrandAccountLabel = useCallback((brandName: string, accountLabel: string): boolean => {
    const norm = (s: string) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const stop = new Set(['the', 'and', 'del', 'los', 'las', 'para', 'con', 'inc', 'llc', 'de', 'el', 'la', 'sv', 'ai', 'erp', 'crm', 'app', 'saas', 'oficial', 'official', 'group', 'grupo', 'defense']);
    const a = norm(brandName);
    const b = norm(accountLabel);
    if (!a || !b) return false;
    if (a.length >= 4 && b.length >= 4 && (a === b || a.includes(b) || b.includes(a))) return true;
    const core = (s: string) => {
      const tokens = s.split(' ').filter((t) => t.length >= 2);
      const filtered = tokens.filter((t) => t.length >= 3 && !stop.has(t));
      return filtered.length > 0 ? filtered : tokens.filter((t) => t.length >= 3);
    };
    const ac = core(a);
    const bc = core(b);
    if (!ac.length || !bc.length) return false;
    const bSet = new Set(bc);
    const shared = ac.filter((t) => bSet.has(t));
    if (!shared.length) return false;
    if (ac.length === 1 || bc.length === 1) return shared.some((t) => t.length >= 4);
    return shared.length >= 2 || shared.some((t) => t.length >= 5);
  }, []);

  const openPlanningModalForJob = useCallback(
    (job: CreativeJob) => {
      const brandLabel = resolveJobBrandName(job);
      const allAccounts = (overview?.social_accounts || []).filter(
        (a) => a && a.is_active !== false && a.platform !== 'meta_ads' && Boolean(a.account_id),
      );
      const matchedKeys = allAccounts
        .filter((acc) => matchBrandAccountLabel(brandLabel, String(acc.display_name || acc.account_name || '')))
        .map((acc) => `${acc.platform}:${acc.account_id}`);
      setPlanningJob(job);
      setPlanningMode('draft');
      setPlanningCaption(String(job.brief_payload?.social_caption || job.title || ''));
      setPlanningSelectedAccountKeys(matchedKeys);
    },
    [overview, resolveJobBrandName, matchBrandAccountLabel],
  );

  const loadOverview = useCallback(
    async (silent = false, explicitBrandKitId?: string) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const requestedBrandKitId = explicitBrandKitId || selectedBrandKitIdRef.current || undefined;
        const res = await creativeAgentService.getOverview(
          profile?.company_id || undefined,
          requestedBrandKitId,
        );
        setOverview(res);
        setCustomPhotos(Array.isArray(res.custom_photos) ? res.custom_photos : []);
        setRulesDraft(res.rules);
        const resolvedBrandKitId =
          requestedBrandKitId && res.brand_kits.some((k) => k.id === requestedBrandKitId)
            ? requestedBrandKitId
            : res.brand_kits.find((k) => k.is_default)?.id || res.brand_kits[0]?.id || '';
        setSelectedBrandKitId(resolvedBrandKitId);
        setSelectedJob((prev) => {
          const kitJobs = resolvedBrandKitId
            ? res.jobs.filter((j) => j.brand_kit_id === resolvedBrandKitId)
            : res.jobs;
          if (prev) {
            const refreshed = kitJobs.find((j) => j.id === prev.id);
            if (refreshed) return refreshed;
          }
          return pickDefaultPreviewJob(kitJobs);
        });
      } catch (e: any) {
        toast.error(e?.message || 'No se pudo cargar Creative Agent');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [profile?.company_id],
  );

  const runServicesHealthCheck = useCallback(
    async (force = false, companyIdOverride?: string) => {
      setCheckingServices(true);
      try {
        const res = await creativeAgentService.checkServicesHealth(
          companyIdOverride || overview?.company?.id || profile?.company_id || undefined,
          force,
        );
        setServicesHealth(res);
      } catch (err: any) {
        const errMsg = String(err?.message || 'Error consultando el estado de los servicios');
        setServicesHealth({
          checked_at: new Date().toISOString(),
          all_core_ok: false,
          services: {
            openai_vision: { ok: false, configured: false, status: 0, latency_ms: 0, error_es: errMsg },
            pexels: { ok: false, configured: false, status: 0, latency_ms: 0, error_es: errMsg },
            pixabay: { ok: false, configured: false, status: 0, latency_ms: 0, error_es: errMsg },
            render_worker: { ok: false, configured: false, status: 0, latency_ms: 0, error_es: errMsg },
          },
        });
      } finally {
        setCheckingServices(false);
      }
    },
    [overview?.company?.id, profile?.company_id],
  );

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    if (!overview?.company?.id) return;
    runServicesHealthCheck(false, overview.company.id);
  }, [overview?.company?.id, runServicesHealthCheck]);

  // Automatic 6-second live polling while Google Cloud Run is rendering a 9:16 MP4 Reel
  const renderingJobId = selectedJob?.status === 'rendering_video' ? selectedJob.id : null;
  useEffect(() => {
    if (!renderingJobId) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await creativeAgentService.getOverview(
          profile?.company_id || undefined,
          selectedBrandKitIdRef.current || undefined,
        );
        setOverview(res);
        const updated = res.jobs.find((j) => j.id === renderingJobId);
        if (updated) {
          setSelectedJob(updated);
          if (updated.status === 'ready') {
            setSlideIdx(0);
            toast.success('¡Tu Reel 9:16 HD con voz comercial y música ya está listo!');
          } else if (updated.status === 'failed') {
            toast.error('El render del video falló y tus créditos fueron reembolsados automáticamente.');
          }
        }
      } catch {
        // Silent retry next tick
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [renderingJobId, profile?.company_id]);

  const activeBrandKit = useMemo(
    () =>
      overview?.brand_kits.find((k) => k.id === selectedBrandKitId) ||
      overview?.brand_kits[0] ||
      null,
    [overview?.brand_kits, selectedBrandKitId],
  );

  // Strict multi-Brand-Kit isolation: switching Brand Kit resets ALL transient media/plan state,
  // syncs this kit's CTA/voice/music defaults, scopes previewed job, and reloads ONLY this kit's assets!
  useEffect(() => {
    if (!activeBrandKit) return;
    setStudioCta(String(activeBrandKit.default_cta || 'Solicite una demo').slice(0, 46));
    setReelMusicMood(activeBrandKit.default_music_mood || 'auto');
    if (activeBrandKit.voice_locale && /-Neural$/i.test(activeBrandKit.voice_locale)) {
      setReelEdgeVoice(activeBrandKit.voice_locale);
    }

    const prevId = prevBrandKitIdRef.current;
    prevBrandKitIdRef.current = activeBrandKit.id;
    if (!prevId || prevId === activeBrandKit.id) return;

    // Switching from Brand Kit A -> Brand Kit B: clear EVERY Client-A draft/media immediately!
    liveSearchGuardRef.current.invalidate();
    audioPreviewCtrlRef.current?.stopAll();
    setSelectedStudioMedia(null);
    setSelectedStockPhoto('');
    setPreExportPlan(null);
    setPreExportOverrides([]);
    setSceneMediaOverridesDraft([]);
    setLiveSearchResults([]);
    setLiveVideoResults([]);
    setLiveSearchHasSearched(false);
    setLiveSearchNoResults(false);
    setLiveSearchAppliedQuery('');
    setLiveSearchTranslatedQuery('');
    setCoverPhotoDraft('');
    setLocalPreviews([]);
    setSlideIdx(0);
    setCustomPhotos([]);

    // Scope active previewed job strictly to the newly selected Brand Kit (never auto-open a stale failed attempt!)
    setSelectedJob((prevJob) => {
      if (prevJob && prevJob.brand_kit_id === activeBrandKit.id && prevJob.status !== 'failed') return prevJob;
      const nextKitJobs = (overview?.jobs || []).filter((j) => j.brand_kit_id === activeBrandKit.id);
      return pickDefaultPreviewJob(nextKitJobs);
    });

    if (!overview?.company?.id) return;
    let cancelled = false;
    creativeAgentService
      .listCustomPhotos(overview.company.id, activeBrandKit.id)
      .then((kitPhotos) => {
        if (!cancelled) setCustomPhotos(kitPhotos);
      })
      .catch(() => {
        if (!cancelled) setCustomPhotos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeBrandKit?.id,
    activeBrandKit?.default_cta,
    activeBrandKit?.default_music_mood,
    activeBrandKit?.voice_locale,
    overview?.company?.id,
  ]);

  // Sync per-scene editor drafts whenever active preview job updates
  useEffect(() => {
    const scenes = selectedJob?.brief_payload?.reel_script?.scenes;
    if (Array.isArray(scenes) && scenes.length > 0) {
      setSceneDrafts(
        scenes.map((sc, idx) => ({
          index: Number(sc.index) || idx + 1,
          narration: String(sc.narration || ''),
          visual_cue: String(sc.visual_cue || ''),
          visual_entrance: (sc.visual_entrance as SceneVisualEntrance) || (idx === 0 ? 'highlight' : 'slide'),
          sfx: sc.sfx
            ? {
                sfx_id: sc.sfx.sfx_id || 'click',
                trigger_word: sc.sfx.trigger_word ?? null,
                offset_ms: typeof sc.sfx.offset_ms === 'number' ? sc.sfx.offset_ms : 0,
                volume: typeof sc.sfx.volume === 'number' ? sc.sfx.volume : 0.72,
                enabled: sc.sfx.enabled !== false && sc.sfx.sfx_id !== 'none',
              }
            : {
                sfx_id: idx === 0 ? 'transition' : 'click',
                trigger_word: null,
                offset_ms: 0,
                volume: 0.68,
                enabled: true,
              },
          focus_highlight_mode: (sc.focus_highlight_mode as FocusHighlightMode) || 'auto',
          focus_highlights: Array.isArray(sc.focus_highlights)
            ? sc.focus_highlights
            : Array.isArray(selectedJob?.brief_payload?.focus_highlights)
              ? selectedJob.brief_payload.focus_highlights.filter(
                  (fh) => Number(fh.scene_index) === (Number(sc.index) || idx + 1),
                )
              : [],
        })),
      );
      const rawCtaSfx = selectedJob?.brief_payload?.cta_sfx;
      setCtaSfxDraft(
        rawCtaSfx
          ? {
              sfx_id: rawCtaSfx.sfx_id || 'confirm',
              offset_ms: typeof rawCtaSfx.offset_ms === 'number' ? rawCtaSfx.offset_ms : 0,
              volume: typeof rawCtaSfx.volume === 'number' ? rawCtaSfx.volume : 0.74,
              enabled: rawCtaSfx.enabled !== false && rawCtaSfx.sfx_id !== 'none',
            }
          : { sfx_id: 'confirm', offset_ms: 0, volume: 0.74, enabled: true },
      );
      setSceneMediaOverridesDraft(
        Array.isArray(selectedJob?.brief_payload?.scene_media_overrides)
          ? selectedJob.brief_payload.scene_media_overrides
          : [],
      );
    } else {
      setSceneDrafts([]);
      setSceneMediaOverridesDraft([]);
    }
    setSceneEditMode('auto');
  }, [selectedJob?.id, selectedJob?.updated_at]);

  const handleSelectCreativeFinish = (nextFinish: CreativeFinish) => {
    setCreativeFinish(nextFinish);
    if (nextFinish === 'limpio') {
      setReelStyle('editorial_clean_reel');
      setVisualStyle('bright_wave');
    } else if (nextFinish === 'sobrio') {
      setReelStyle('glass_cards_reel');
      setVisualStyle('editorial_pro');
    } else {
      setReelStyle('executive_focus_reel');
      setVisualStyle('glass_cards');
    }
  };

  const handleLaunchFromRadar = (rec: CreativeRadarItem) => {
    setSourceRec(rec);
    setFormat(rec.recommendedFormat);
    setTopic(rec.suggestedTopic);
    setObjective(rec.impactLabel);
    setActiveTab('studio');
    toast.success('Brief precargado desde el Radar. Revisa y haz clic en Generar.');
  };

  const hasValidBrandKitName = (kit?: { name?: string | null } | null): boolean => {
    const clean = String(kit?.name || '').trim();
    return clean.length >= 2 && clean.toLowerCase() !== 'general';
  };

  const ensureValidActiveBrandKit = (): boolean => {
    if (activeBrandKit && hasValidBrandKitName(activeBrandKit)) return true;
    toast.error('Falta configurar el nombre de tu empresa o marca en el Brand Kit antes de continuar.');
    if (overview?.viewer?.can_admin) {
      setEditingKit(activeBrandKit || null);
      setBrandModalOpen(true);
    }
    return false;
  };

  const preGenReadiness = useMemo(
    () =>
      evaluatePreGenerationReadiness({
        format,
        brandKit: activeBrandKit,
        customMedia: customPhotos,
        servicesHealth,
        checkingServices,
        topic,
        objective,
        cta: studioCta || activeBrandKit?.default_cta || '',
        extraNotes,
        voiceId: reelEdgeVoice,
        durationSeconds: reelDuration,
        preExportPlan,
        preExportOverrides,
        hasUploadedCustomPhoto: Boolean(selectedStudioMedia?.url || selectedStockPhoto),
      }),
    [
      format,
      activeBrandKit,
      customPhotos,
      servicesHealth,
      checkingServices,
      topic,
      objective,
      studioCta,
      extraNotes,
      reelEdgeVoice,
      reelDuration,
      preExportPlan,
      preExportOverrides,
      selectedStudioMedia?.url,
      selectedStockPhoto,
    ],
  );

  const canLaunchGenerate = preGenReadiness.allGreen || allowProceedWithRed;

  useEffect(() => {
    setAllowProceedWithRed(false);
  }, [selectedBrandKitId, format, reelDuration, topic, preExportPlan]);

  const handleReadinessAction = (actionType: ReadinessActionType, item: ReadinessItem) => {
    if (actionType === 'edit_brand_kit' || actionType === 'fill_brand_from_url') {
      if (overview?.viewer?.can_admin) {
        setEditingKit(activeBrandKit || null);
        setBrandModalOpen(true);
      } else {
        toast.error('Solo un administrador puede editar el Brand Kit de esta marca.');
      }
      return;
    }
    if (actionType === 'upload_product_capture') {
      setScenePickerTargetIndex(null);
      setPreExportPickerSceneIndex(preGenReadiness.firstPendingSceneIndex);
      setMediaPickerOpen(true);
      return;
    }
    if (actionType === 'recheck_services') {
      runServicesHealthCheck(true);
      return;
    }
    if (actionType === 'focus_topic') {
      const el = document.querySelector('[data-testid="studio-topic-input"]') as HTMLElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
      return;
    }
    if (actionType === 'focus_objective') {
      const el = document.querySelector('[data-testid="studio-objective-input"]') as HTMLElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
      return;
    }
    if (actionType === 'focus_cta') {
      const el = document.querySelector('[data-testid="studio-cta-input"]') as HTMLElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
      return;
    }
    if (actionType === 'focus_voice_duration') {
      const el = document.querySelector('[data-testid="btn-preview-mix"]') as HTMLElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (actionType === 'plan_preview') {
      const btn = document.querySelector('[data-testid="btn-plan-reel-preview"]') as HTMLButtonElement | null;
      btn?.click();
      return;
    }
    if (actionType === 'fix_scene') {
      setScenePickerTargetIndex(null);
      setPreExportPickerSceneIndex(item.scene_index || preGenReadiness.firstPendingSceneIndex || 1);
      setMediaPickerOpen(true);
    }
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!overview) return;
    if (!ensureValidActiveBrandKit() || !activeBrandKit) return;
    if (!topic.trim()) {
      toast.error('Escribe qué producto, oferta o beneficio deseas promocionar');
      return;
    }
    if (!canLaunchGenerate) {
      toast.error(
        `Faltan ${preGenReadiness.redCount} punto(s) en rojo en la validación guiada. Corrígelos o marca la casilla para continuar con los pendientes.`,
      );
      return;
    }

    setGenerating(true);
    setLocalPreviews([]);
    setSlideIdx(0);
    // Pre-resolve concrete agency style so AI Photographer frames the person on the exact matching side (left/right/full)!
    const styleCycle: Array<Exclude<CreativeVisualStyle, 'auto'>> = [
      'bright_wave',
      'glass_cards',
      'cinema_ribbon',
      'editorial_pro',
    ];
    const resolvedStyleForRun: Exclude<CreativeVisualStyle, 'auto'> =
      visualStyle === 'auto' ? styleCycle[variationSeed % styleCycle.length] : visualStyle;

    const baseOverrides: SceneMediaOverride[] = selectedStudioMedia
      ? [
          {
            slot: selectedStudioMedia.slot,
            media_type: selectedStudioMedia.mediaType,
            url: selectedStudioMedia.url,
            label: selectedStudioMedia.label,
            ...(selectedStudioMedia.previewUrl ? { thumbnail_url: selectedStudioMedia.previewUrl } : {}),
          },
        ]
      : [];
    // Merge any per-scene picks made inside Pre-Export "Guion y escenas"
    const mergedOverridesMap = new Map<string, SceneMediaOverride>();
    for (const ov of baseOverrides) mergedOverridesMap.set(String(ov.slot), ov);
    if (format === 'reel_9_16') {
      for (const ov of preExportOverrides) mergedOverridesMap.set(String(ov.slot), ov);
    }
    const resolvedOverrides = Array.from(mergedOverridesMap.values());
    const resolvedPhotoUrl =
      selectedStudioMedia?.mediaType === 'image'
        ? selectedStudioMedia.url
        : selectedStockPhoto || null;

    try {
      const res = await creativeAgentService.generateCreative({
        companyId: overview.company.id,
        brandKitId: activeBrandKit.id,
        format,
        topic: topic.trim(),
        objective: objective.trim(),
        extraNotes: extraNotes.trim(),
        explicitCta:
          studioCta.trim() && studioCta.trim() !== (activeBrandKit.default_cta || '').trim()
            ? studioCta.trim()
            : null,
        customPhotoUrl: resolvedPhotoUrl,
        sceneMediaOverrides: resolvedOverrides,
        ...(format === 'reel_9_16' && preExportPlan?.brief ? { plannedBrief: preExportPlan.brief } : {}),
        generateAiBackground: false,
        visualStyle: resolvedStyleForRun,
        creativeFinish,
        voiceEngine: format === 'reel_9_16' ? reelVoiceEngine : 'edge_tts',
        voiceId: format === 'reel_9_16' ? (reelVoiceEngine === 'elevenlabs' ? reelElevenLabsVoice : reelEdgeVoice) : undefined,
        voiceSpeed: format === 'reel_9_16' ? reelVoiceSpeed : undefined,
        voiceStyle: format === 'reel_9_16' ? reelVoiceStyle : undefined,
        reelStyle: format === 'reel_9_16' ? reelStyle : undefined,
        musicMood: format === 'reel_9_16' ? reelMusicMood : undefined,
        musicMixVolume: format === 'reel_9_16' ? musicMixVolume : undefined,
        durationSeconds: format === 'reel_9_16' ? reelDuration : 15,
        talentRegion,
        logoPosition: logoPosDraft,
        logoScale: logoScaleDraft,
        triggerSource: sourceRec
          ? sourceRec.source === 'planning_gap'
            ? 'planning_gap'
            : 'meta_recommendation'
          : 'manual',
        sourceRecommendationKey: sourceRec?.key || null,
        sourceCampaignId: sourceRec?.campaignId || null,
        sourceCampaignName: sourceRec?.campaignName || null,
      });

      let finalJob = res.job;
      setSelectedJob(finalJob);
      setPreExportPlan(null);
      setPreExportOverrides([]);

      // Deterministic agency-grade HD composition (Flyer 4:5 or 4-slide Carousel — Reels 9:16 NEVER render local fake AI cover!)
      if (format !== 'brief_copy' && finalJob.status !== 'rendering_video') {
        try {
          const rendered = await renderCreativeAssetsLocally(format, finalJob.brief_payload, activeBrandKit, {
            topic: topic.trim(),
            objective: objective.trim(),
            customPhotoUrl: selectedStockPhoto || null,
            visualStyle: resolvedStyleForRun,
            creativeFinish,
            variationSeed,
            logoPosition: logoPosDraft,
            logoScale: logoScaleDraft,
            ignoreLegacyAiBackground: true,
          });
          setVariationSeed((v) => v + 1);
          setLocalPreviews(rendered);
          // Only persist local JPEG output when the Phase-2 Cloud Run worker is NOT rendering the MP4 asynchronously
          if (finalJob.status !== 'rendering_video') {
            const uploadedUrls: string[] = [];
            for (const asset of rendered) {
              const url = await creativeAgentService.uploadRenderedBlob(
                overview.company.id,
                finalJob.id,
                asset.fileName,
                asset.blob,
                finalJob.brand_kit_id || activeBrandKit.id,
              );
              uploadedUrls.push(url);
            }
            if (uploadedUrls.length > 0) {
              const upd = await creativeAgentService.updateJobAssets(
                overview.company.id,
                finalJob.id,
                uploadedUrls,
                uploadedUrls[0],
              );
              finalJob = upd.job;
              setSelectedJob(finalJob);
            }
          }
        } catch (renderErr: any) {
          console.warn('[CreativeAgent] HD upload fallback to local preview:', renderErr?.message);
        }
      }

      const etaLabel =
        reelDuration === 120
          ? '~8–11 min'
          : reelDuration === 60
            ? '~5–7 min'
            : reelDuration === 30
              ? '~3–4 min'
              : '~1–2 min';
      toast.success(
        finalJob.status === 'rendering_video'
          ? `Renderizando Reel 9:16 HD (${reelDuration} s · ${etaLabel}) (-${finalJob.credits_charged} cr.)`
          : `Pieza generada con QA ${res.qa.score}/100 (-${finalJob.credits_charged} créditos)`,
      );
      setSourceRec(null);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Error generando creativo');
    } finally {
      setGenerating(false);
    }
  };

  const handleApplyLogoAdjustment = async () => {
    if (!overview || !selectedJob) return;
    const kit =
      overview.brand_kits.find((k) => k.id === selectedJob.brand_kit_id) ||
      activeBrandKit ||
      overview.brand_kits[0];
    if (!kit) return;

    setApplyingLogo(true);
    try {
      const cleanCta = ctaDraft.trim() || undefined;
      const cleanHeadline = headlineDraft.trim() || undefined;
      const cleanSubheadline = subheadlineDraft.trim() || undefined;
      const cleanBullets = bulletsDraft.map((b) => b.trim()).filter(Boolean).slice(0, 3);

      if (selectedJob.format === 'reel_9_16') {
        const res = await creativeAgentService.rerenderReelLogo({
          companyId: overview.company.id,
          jobId: selectedJob.id,
          logoPosition: logoPosDraft,
          logoScale: logoScaleDraft,
          ...(cleanCta ? { cta: cleanCta } : {}),
          ...(cleanHeadline ? { headline: cleanHeadline } : {}),
          ...(cleanSubheadline ? { subheadline: cleanSubheadline } : {}),
          ...(cleanBullets.length > 0 ? { bullets: cleanBullets } : {}),
        });
        setSelectedJob(res.job);
        setLogoEditorOpen(false);
        toast.success('Actualizando logo y textos en tu Reel (0 cr. extra)… listo en ~45–60 s.');
      } else {
        const patchedBrief = {
          ...selectedJob.brief_payload,
          ...(cleanCta ? { cta: cleanCta } : {}),
          ...(cleanHeadline ? { headline: cleanHeadline } : {}),
          ...(cleanSubheadline ? { subheadline: cleanSubheadline } : {}),
          ...(cleanBullets.length > 0 ? { bullets: cleanBullets } : {}),
          logo_position: logoPosDraft,
          logo_scale: logoScaleDraft,
        };
        const existingBg = selectedJob.brief_payload?.background_image_url || null;
        const safeBg = existingBg && !existingBg.includes('/creative-agent/portraits/') ? existingBg : null;
        const rendered = await renderCreativeAssetsLocally(
          selectedJob.format,
          patchedBrief,
          kit,
          {
            topic: selectedJob.title,
            objective: selectedJob.objective || '',
            customPhotoUrl: safeBg,
            visualStyle: (selectedJob.brief_payload?.visual_style as CreativeVisualStyle) || 'bright_wave',
            logoPosition: logoPosDraft,
            logoScale: logoScaleDraft,
            ignoreLegacyAiBackground: true,
          },
        );
        setLocalPreviews(rendered);
        const uploadedUrls: string[] = [];
        for (const asset of rendered) {
          const url = await creativeAgentService.uploadRenderedBlob(
            overview.company.id,
            selectedJob.id,
            asset.fileName,
            asset.blob,
            selectedJob.brand_kit_id || kit.id,
          );
          uploadedUrls.push(url);
        }
        if (uploadedUrls.length > 0) {
          const upd = await creativeAgentService.updateJobAssets(
            overview.company.id,
            selectedJob.id,
            uploadedUrls,
            uploadedUrls[0],
            {
              cta: patchedBrief.cta,
              headline: patchedBrief.headline,
              subheadline: patchedBrief.subheadline,
              bullets: patchedBrief.bullets,
              logo_position: logoPosDraft,
              logo_scale: logoScaleDraft,
            },
          );
          setSelectedJob(upd.job);
        }
        setLogoEditorOpen(false);
        toast.success('Logo y textos actualizados al instante (0 cr. extra)');
      }
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo aplicar los cambios');
    } finally {
      setApplyingLogo(false);
    }
  };

  const handleSaveBrandKit = async (kit: Partial<CreativeBrandKit>) => {
    if (!overview) return;
    setSavingKit(true);
    try {
      const res = await creativeAgentService.saveBrandKit(overview.company.id, kit);
      toast.success(`Brand Kit "${res.brand_kit.name}" guardado`);
      setBrandModalOpen(false);
      setSelectedBrandKitId(res.brand_kit.id);
      await loadOverview(true, res.brand_kit.id);
    } catch (e: any) {
      toast.error(e?.message || 'Error guardando Brand Kit');
    } finally {
      setSavingKit(false);
    }
  };

  const handleSaveRules = async () => {
    if (!overview || !rulesDraft) return;
    setSavingRules(true);
    try {
      await creativeAgentService.saveRules(overview.company.id, rulesDraft);
      toast.success('Configuración de Piloto Automático guardada');
      await loadOverview(true);
    } catch (e: any) {
      toast.error(e?.message || 'No se pudieron guardar las reglas');
    } finally {
      setSavingRules(false);
    }
  };

  const handleSchedulePlanning = async () => {
    if (!overview || !planningJob) return;
    setSchedulingPlanning(true);
    try {
      const brandName = resolveJobBrandName(planningJob);
      const allAccounts = (overview.social_accounts || []).filter(
        (a) => a && a.is_active !== false && a.platform !== 'meta_ads' && Boolean(a.account_id),
      );
      const chosenTargets = allAccounts
        .filter((acc) => planningSelectedAccountKeys.includes(`${acc.platform}:${acc.account_id}`))
        .map((acc) => ({
          platform: acc.platform,
          account_id: acc.account_id,
          account_name: acc.display_name || acc.account_name || acc.platform,
        }));
      const isoSv = planningMode === 'scheduled' ? `${scheduleDatetime}:00-06:00` : null;
      const res = await creativeAgentService.sendToPlanning({
        companyId: overview.company.id,
        jobId: planningJob.id,
        mode: planningMode,
        scheduledFor: isoSv,
        caption: planningCaption.trim() || planningJob.brief_payload?.social_caption || planningJob.title,
        platforms: chosenTargets.length > 0 ? Array.from(new Set(chosenTargets.map((t) => t.platform))) : ['facebook', 'instagram'],
        targetAccounts: chosenTargets.length > 0 ? chosenTargets : undefined,
        brandName,
      });
      const brandText = res.matched_brand || brandName || 'la marca';
      if (planningMode === 'draft') {
        toast.success(`Guardado como borrador en Planning bajo ${brandText}`);
      } else {
        toast.success(`Programado en Social Planning bajo ${brandText}`);
      }
      setPlanningJob(null);
      await loadOverview(true);
    } catch (e: any) {
      toast.error(e?.message || 'Error enviando a Social Planning');
    } finally {
      setSchedulingPlanning(false);
    }
  };

  const handleCopyText = (text: string, label = 'Copy') => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado al portapapeles`);
  };

  const handleDownloadUrl = (url: string, name: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleUploadCustomPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'studio' | 'cover' = 'studio',
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || !overview) return;
    if (!activeBrandKit?.id) {
      toast.error('Guarda o selecciona un Brand Kit antes de subir fotos o capturas.');
      return;
    }
    const valid = files.filter((f) => {
      const isVid = f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(f.name);
      return f.size <= (isVid ? 25 * 1024 * 1024 : 8 * 1024 * 1024);
    });
    if (valid.length === 0) {
      toast.error('Cada foto debe pesar máximo 8 MB y cada clip máximo 25 MB');
      return;
    }
    setUploadingCustomPhoto(true);
    try {
      const uploaded: CreativeCustomPhotoItem[] = [];
      for (const file of valid.slice(0, 6)) {
        const item = await creativeAgentService.uploadCustomPhoto(
          overview.company.id,
          file,
          activeBrandKit.id,
        );
        uploaded.push(item);
      }
      if (uploaded.length > 0) {
        setCustomPhotos((prev) => {
          const seen = new Set(uploaded.map((u) => u.url));
          return [...uploaded, ...prev.filter((p) => !seen.has(p.url))];
        });
        if (target === 'cover') {
          setCoverPhotoDraft(uploaded[0].url);
        } else {
          const first = uploaded[0];
          const isVid = isVideoUrl(first.url);
          if (!isVid) setSelectedStockPhoto(first.url);
          setSelectedStudioMedia({
            url: first.url,
            previewUrl: first.url,
            mediaType: isVid ? 'video' : 'image',
            slot: selectedStudioMedia?.slot || 'opening',
            label: first.name,
            source: 'custom',
          });
        }
        toast.success(
          uploaded.length === 1
            ? 'Archivo propio guardado en tu galería y seleccionado'
            : `${uploaded.length} archivos propios guardados en tu galería`,
        );
      }
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo subir el archivo');
    } finally {
      setUploadingCustomPhoto(false);
    }
  };

  const handleDeleteCustomPhoto = async (photo: CreativeCustomPhotoItem) => {
    if (!overview || !activeBrandKit?.id) return;
    try {
      const remaining = await creativeAgentService.deleteCustomPhoto(
        overview.company.id,
        photo.path,
        activeBrandKit.id,
      );
      setCustomPhotos(remaining);
      if (selectedStockPhoto === photo.url) setSelectedStockPhoto('');
      if (selectedStudioMedia?.url === photo.url) setSelectedStudioMedia(null);
      if (coverPhotoDraft === photo.url) setCoverPhotoDraft('');
      toast.success('Archivo eliminado de tu galería');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo eliminar el archivo');
    }
  };

  const handlePlanReelPreview = async () => {
    if (!overview) return;
    if (!ensureValidActiveBrandKit() || !activeBrandKit) return;
    if (!topic.trim()) {
      toast.error('Describe el tema o producto antes de previsualizar las escenas');
      return;
    }
    setPlanningPreview(true);
    try {
      const baseOverrides: SceneMediaOverride[] = selectedStudioMedia
        ? [
            {
              slot: selectedStudioMedia.slot,
              media_type: selectedStudioMedia.mediaType,
              url: selectedStudioMedia.url,
              label: selectedStudioMedia.label,
              ...(selectedStudioMedia.previewUrl ? { thumbnail_url: selectedStudioMedia.previewUrl } : {}),
            },
          ]
        : [];
      const mergedMap = new Map<string, SceneMediaOverride>();
      for (const ov of baseOverrides) mergedMap.set(String(ov.slot), ov);
      for (const ov of preExportOverrides) mergedMap.set(String(ov.slot), ov);
      const resolvedPhotoUrl =
        selectedStudioMedia?.mediaType === 'image'
          ? selectedStudioMedia.url
          : selectedStockPhoto || null;

      const res = await creativeAgentService.planReelPreview({
        companyId: overview.company.id,
        brandKitId: activeBrandKit.id,
        topic: topic.trim(),
        objective: objective.trim(),
        extraNotes: extraNotes.trim(),
        explicitCta:
          studioCta.trim() && studioCta.trim() !== (activeBrandKit.default_cta || '').trim()
            ? studioCta.trim()
            : null,
        creativeFinish,
        customPhotoUrl: resolvedPhotoUrl,
        sceneMediaOverrides: Array.from(mergedMap.values()),
        voiceEngine: reelVoiceEngine,
        voiceStyle: reelVoiceStyle,
        reelStyle,
        durationSeconds: reelDuration,
        talentRegion,
      });
      setPreExportPlan(res.plan);
      if (res.plan.missing_product_capture) {
        toast('Falta captura o grabación del producto — revísalo antes de exportar.', { icon: '⚠️' });
      } else if (res.plan.scenes_needing_review > 0) {
        toast(`${res.plan.scenes_needing_review} escena(s) requieren revisión antes de exportar.`, { icon: '🔎' });
      } else {
        toast.success(`Plan listo (${res.plan.brief.reel_script?.scenes?.length || 0} escenas · ${res.plan.requested_duration_s} s · 0 cr.)`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo previsualizar el guion y escenas');
    } finally {
      setPlanningPreview(false);
    }
  };

  const handleLivePhotoSearch = async (overrideQuery?: string) => {
    if (!overview) return;
    const q = String(overrideQuery ?? liveSearchQuery).trim();
    if (!q) {
      toast.error('Escribe qué escena deseas buscar (ej. contadores, clínica dental, almacén, pastor checking phone)');
      return;
    }
    const reqToken = liveSearchGuardRef.current.next();
    setLiveSearchLoading(true);
    setLiveSearchResults([]);
    setLiveVideoResults([]);
    setLiveSearchNoResults(false);
    try {
      try {
        const res = await creativeAgentService.searchRealMedia({
          companyId: overview.company.id,
          query: q,
          contextHint: topic.trim(),
          extraNotes: extraNotes.trim(),
          limit: 12,
        });
        // Discard stale response if a newer search was dispatched while this one was in flight!
        if (!liveSearchGuardRef.current.isLatest(reqToken)) return;
        const photos = res.photos || [];
        const videos = res.videos || [];
        setLiveSearchAppliedQuery(res.raw_query || q);
        setLiveSearchTranslatedQuery(res.query || q);
        setLiveSearchHasSearched(true);
        setLiveSearchResults(photos);
        setLiveVideoResults(videos);
        setLiveSearchNoResults(Boolean(res.no_pertinent_results) || (photos.length === 0 && videos.length === 0));
      } catch {
        const res = await creativeAgentService.searchRealPhotos({
          companyId: overview.company.id,
          query: q,
          contextHint: topic.trim(),
          extraNotes: extraNotes.trim(),
          limit: 12,
        });
        if (!liveSearchGuardRef.current.isLatest(reqToken)) return;
        const photos = res.photos || [];
        setLiveSearchAppliedQuery(res.raw_query || q);
        setLiveSearchTranslatedQuery(res.query || q);
        setLiveSearchHasSearched(true);
        setLiveSearchResults(photos);
        setLiveVideoResults([]);
        setLiveSearchNoResults(photos.length === 0);
      }
    } catch (err: any) {
      if (!liveSearchGuardRef.current.isLatest(reqToken)) return;
      toast.error(err?.message || 'No se pudo consultar el banco en vivo');
    } finally {
      if (liveSearchGuardRef.current.isLatest(reqToken)) {
        setLiveSearchLoading(false);
      }
    }
  };

  const handleApplySceneOverrides = async () => {
    if (!overview || !selectedJob || selectedJob.format !== 'reel_9_16') return;
    setApplyingSceneOverrides(true);
    try {
      const res = await creativeAgentService.rerenderReelLogo({
        companyId: overview.company.id,
        jobId: selectedJob.id,
        logoPosition: selectedJob.brief_payload?.logo_position || logoPosDraft,
        logoScale: selectedJob.brief_payload?.logo_scale || logoScaleDraft,
        creativeFinish: selectedJob.brief_payload?.creative_finish || creativeFinish,
        voiceStyle: reelVoiceStyle,
        musicMixVolume,
        cta: selectedJob.brief_payload?.cta || studioCta.trim() || undefined,
        ctaSfx: ctaSfxDraft,
        sceneMediaOverrides: sceneMediaOverridesDraft,
        sceneOverrides: sceneDrafts.map((sc) => ({
          index: sc.index,
          narration: sc.narration.trim(),
          visual_cue: sc.visual_cue.trim(),
          visual_entrance: sc.visual_entrance,
          sfx: {
            sfx_id: sc.sfx.enabled === false ? 'none' : sc.sfx.sfx_id,
            trigger_word: sc.sfx.trigger_word || null,
            offset_ms: sc.sfx.offset_ms ?? 0,
            volume: sc.sfx.volume ?? 0.72,
            enabled: sc.sfx.enabled !== false && sc.sfx.sfx_id !== 'none',
          },
          focus_highlight_mode: sc.focus_highlight_mode || 'auto',
          focus_highlights:
            sc.focus_highlight_mode === 'off'
              ? []
              : sc.focus_highlights.map((h, hIdx) => ({
                  ...h,
                  scene_index: sc.index,
                  order: hIdx + 1,
                  source: sc.focus_highlight_mode === 'manual' ? 'manual' : h.source || 'auto',
                })),
        })),
      });
      setSelectedJob(res.job);
      setSceneEditMode('auto');
      toast.success('Aplicando tus ajustes de escena, bordes animados y efectos al MP4 (0 cr. extra)…');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudieron aplicar los ajustes de escena');
    } finally {
      setApplyingSceneOverrides(false);
    }
  };

  const handleConfirmStudioMedia = async (selection: SelectedStudioMedia | null) => {
    // 0) If modal was opened from a specific scene in Pre-Export "Guion y escenas", bind directly to that scene in the plan!
    if (preExportPickerSceneIndex !== null && preExportPlan) {
      const targetSlot = preExportPickerSceneIndex;
      if (!selection) {
        setPreExportOverrides((prev) => prev.filter((o) => Number(o.slot) !== targetSlot));
        setPreExportPickerSceneIndex(null);
        setMediaPickerOpen(false);
        toast.success(`Escena ${targetSlot} restaurada a Auto Real`);
        return;
      }
      let finalUrl = selection.url;
      if (selection.source === 'pixabay_photo' && selection.liveLargeUrl && selection.livePhotoId && overview) {
        setConfirmingMedia(true);
        try {
          finalUrl = await creativeAgentService.mirrorStockPhoto(
            overview.company.id,
            selection.liveLargeUrl,
            selection.livePhotoId,
            activeBrandKit?.id || null,
          );
        } catch (err: any) {
          toast.error(err?.message || 'No se pudo preparar la foto seleccionada');
          setConfirmingMedia(false);
          return;
        } finally {
          setConfirmingMedia(false);
        }
      }
      const nextOv: SceneMediaOverride = {
        slot: targetSlot,
        media_type: selection.mediaType,
        url: finalUrl,
        label: selection.label,
        ...(selection.previewUrl ? { thumbnail_url: selection.previewUrl } : {}),
      };
      setPreExportOverrides((prev) => [...prev.filter((o) => Number(o.slot) !== targetSlot), nextOv]);
      const currentScenesSnapshot = (preExportPlan.brief.reel_script?.scenes || []).map((s) => ({
        index: Number(s.index),
        narration: String(s.narration || ''),
      }));
      setPreExportPlan((prev) => {
        if (!prev?.brief?.reel_script?.scenes) return prev;
        const nextPlanned: PlannedSceneMedia = {
          url: finalUrl,
          preview_thumbnail_url: selection.mediaType === 'image' ? finalUrl : selection.previewUrl || null,
          source: 'user_assigned_media',
          media_type: selection.mediaType,
          label: selection.label || (selection.mediaType === 'video' ? 'Clip asignado por ti' : 'Captura asignada por ti'),
          search_query: '(user_assigned_media)',
          candidate_tags: selection.whatIsSeenEs || '',
          action_match_verified: true,
          needs_review: false,
          review_reason: null,
          locked_by_preview: true,
        };
        const updatedScenes = prev.brief.reel_script.scenes.map((sc) =>
          Number(sc.index) === targetSlot
            ? {
                ...sc,
                ...(selection.isProductCapture ? { media_requirement: 'real_screen_capture' as const } : {}),
                planned_media: nextPlanned,
              }
            : sc,
        );
        const stillMissingCapture = updatedScenes.some((sc) => sc.planned_media?.source === 'missing_product_capture');
        const reviewCount = updatedScenes.filter((sc) => sc.planned_media?.needs_review).length;
        return {
          ...prev,
          missing_product_capture: stillMissingCapture,
          missing_product_capture_message: stillMissingCapture ? 'Falta captura o grabación del producto' : null,
          scenes_needing_review: reviewCount,
          brief: {
            ...prev.brief,
            missing_product_capture: stillMissingCapture,
            missing_product_capture_message: stillMissingCapture ? 'Falta captura o grabación del producto' : null,
            workflow_demo: prev.brief.workflow_demo
              ? {
                  ...prev.brief.workflow_demo,
                  ...(selection.mediaType === 'image' ? { real_screen_url: finalUrl } : {}),
                  missing_product_capture: stillMissingCapture,
                  missing_product_capture_message: stillMissingCapture ? 'Falta captura o grabación del producto' : null,
                }
              : prev.brief.workflow_demo,
            reel_script: {
              ...prev.brief.reel_script,
              scenes: updatedScenes,
            },
          },
        };
      });
      setPreExportPickerSceneIndex(null);
      setMediaPickerOpen(false);

      // Bloque 3: Automatically rewrite ONLY this scene's phrase so narration matches the newly selected shot!
      if (overview?.company?.id && activeBrandKit?.id) {
        setRewritingSceneIndex(targetSlot);
        toast(`Adaptando la frase de la escena ${targetSlot} a la nueva toma…`, { icon: '✍️' });
        try {
          const rw = await creativeAgentService.rewriteSceneForShot({
            companyId: overview.company.id,
            brandKitId: activeBrandKit.id,
            brandName: activeBrandKit.name,
            topic: topic.trim(),
            objective: objective.trim(),
            extraNotes: extraNotes.trim(),
            durationSeconds: reelDuration,
            sceneIndex: targetSlot,
            totalScenes: currentScenesSnapshot.length || 6,
            scenes: currentScenesSnapshot,
            newShot: {
              url: finalUrl,
              thumbnail_url: selection.previewUrl || (selection.mediaType === 'image' ? finalUrl : undefined),
              media_type: selection.mediaType,
              label: selection.label,
              what_is_seen_es: selection.whatIsSeenEs,
              is_product_capture: Boolean(selection.isProductCapture),
            },
          });
          setPreExportPlan((prev) => {
            if (!prev?.brief?.reel_script?.scenes) return prev;
            return {
              ...prev,
              brief: {
                ...prev.brief,
                reel_script: {
                  ...prev.brief.reel_script,
                  scenes: prev.brief.reel_script.scenes.map((sc) =>
                    Number(sc.index) === targetSlot
                      ? {
                          ...sc,
                          narration: rw.narration || sc.narration,
                          visual_cue: rw.visual_cue || sc.visual_cue,
                          subject: rw.subject || sc.subject,
                          action: rw.action || sc.action,
                        }
                      : sc,
                  ),
                },
              },
            };
          });
          toast.success(`Escena ${targetSlot} actualizada y frase adaptada automáticamente`);
        } catch {
          toast.success(`Escena ${targetSlot} fijada con: ${selection.label}`);
        } finally {
          setRewritingSceneIndex(null);
        }
      } else {
        toast.success(`Escena ${targetSlot} fijada con: ${selection.label}`);
      }
      return;
    }

    // If modal was opened from a specific scene in the Preview Scene Editor, bind directly to that scene slot!
    if (scenePickerTargetIndex !== null) {
      const targetSlot = scenePickerTargetIndex;
      if (!selection) {
        setSceneMediaOverridesDraft((prev) => prev.filter((o) => Number(o.slot) !== targetSlot));
        setScenePickerTargetIndex(null);
        setMediaPickerOpen(false);
        toast.success(`Escena ${targetSlot} restaurada a Automático`);
        return;
      }
      let finalUrl = selection.url;
      if (selection.source === 'pixabay_photo' && selection.liveLargeUrl && selection.livePhotoId && overview) {
        setConfirmingMedia(true);
        try {
          finalUrl = await creativeAgentService.mirrorStockPhoto(
            overview.company.id,
            selection.liveLargeUrl,
            selection.livePhotoId,
            activeBrandKit?.id || null,
          );
        } catch (err: any) {
          toast.error(err?.message || 'No se pudo preparar la foto seleccionada');
          setConfirmingMedia(false);
          return;
        } finally {
          setConfirmingMedia(false);
        }
      }
      setSceneMediaOverridesDraft((prev) => [
        ...prev.filter((o) => Number(o.slot) !== targetSlot),
        {
          slot: targetSlot,
          media_type: selection.mediaType,
          url: finalUrl,
          label: selection.label,
        },
      ]);
      setScenePickerTargetIndex(null);
      setMediaPickerOpen(false);
      toast.success(`Escena ${targetSlot} actualizada con: ${selection.label}`);
      return;
    }

    if (!selection) {
      setSelectedStudioMedia(null);
      setSelectedStockPhoto('');
      setMediaPickerOpen(false);
      toast.success('Modo Auto Real activado');
      return;
    }
    if (selection.source === 'pixabay_photo' && selection.liveLargeUrl && selection.livePhotoId && overview) {
      setConfirmingMedia(true);
      try {
        const mirroredUrl = await creativeAgentService.mirrorStockPhoto(
          overview.company.id,
          selection.liveLargeUrl,
          selection.livePhotoId,
          activeBrandKit?.id || null,
        );
        const committed: SelectedStudioMedia = {
          ...selection,
          url: mirroredUrl,
          previewUrl: selection.previewUrl || mirroredUrl,
        };
        setSelectedStudioMedia(committed);
        setSelectedStockPhoto(mirroredUrl);
        setMediaPickerOpen(false);
        toast.success(`Foto asignada a: ${formatMediaSlotLabel(committed.slot)}`);
      } catch (err: any) {
        toast.error(err?.message || 'No se pudo preparar la foto seleccionada');
      } finally {
        setConfirmingMedia(false);
      }
      return;
    }
    setSelectedStudioMedia(selection);
    if (selection.mediaType === 'image') {
      setSelectedStockPhoto(selection.url);
    } else {
      setSelectedStockPhoto('');
    }
    setMediaPickerOpen(false);
    toast.success(
      `${selection.mediaType === 'video' ? 'Clip' : 'Foto'} asignado a: ${formatMediaSlotLabel(selection.slot)}`,
    );
  };

  const handleSelectLivePhoto = async (
    item: CreativeLiveStockPhotoItem,
    target: 'studio' | 'cover' = 'studio',
  ) => {
    if (!overview) return;
    setMirroringPhotoId(item.id);
    try {
      const mirroredUrl = await creativeAgentService.mirrorStockPhoto(
        overview.company.id,
        item.large_url,
        item.id,
        activeBrandKit?.id || null,
      );
      if (target === 'cover') {
        setCoverPhotoDraft(mirroredUrl);
      } else {
        setSelectedStockPhoto(mirroredUrl);
      }
      toast.success(`Foto real seleccionada (${item.photographer})`);
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo preparar la fotografía seleccionada');
    } finally {
      setMirroringPhotoId(null);
    }
  };

  const handleSelectWinningAngle = (chip: CreativeWinningAngleChip) => {
    setTopic(chip.topicPrompt);
    toast.success(`Ángulo ganador cargado (${chip.badge})`);
  };

  // Stop any audio sample cleanly on unmount or when switching tabs
  useEffect(() => {
    return () => {
      audioPreviewCtrlRef.current?.stopAll();
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'studio') {
      audioPreviewCtrlRef.current?.stopAll();
    }
  }, [activeTab]);

  useEffect(() => {
    audioPreviewCtrlRef.current?.stopAll();
  }, [reelVoiceEngine, reelEdgeVoice, reelElevenLabsVoice, reelVoiceSpeed, reelVoiceStyle, reelMusicMood]);

  const resolvedMusicTrack = useMemo(
    () =>
      resolveMusicPreviewTrack(
        reelMusicMood,
        `${activeBrandKit?.name || ''} ${activeBrandKit?.tagline || ''} ${topic}`,
      ),
    [reelMusicMood, activeBrandKit?.name, activeBrandKit?.tagline, topic],
  );

  const scriptOpeningPreviewText = useMemo(() => {
    const planSc0 = preExportPlan?.brief?.reel_script?.scenes?.[0]?.narration;
    if (planSc0 && planSc0.trim().length >= 6) return planSc0.trim().slice(0, 170);
    const sc0 = selectedJob?.brief_payload?.reel_script?.scenes?.[0]?.narration;
    if (sc0 && sc0.trim().length >= 6) return sc0.trim().slice(0, 170);
    if (topic.trim().length >= 6) return topic.trim().slice(0, 170);
    return '';
  }, [preExportPlan?.brief?.reel_script?.scenes, selectedJob?.brief_payload?.reel_script?.scenes, topic]);

  const mentionedBriefDuration = useMemo<ReelDurationSeconds | null>(() => {
    const n = `${topic} ${extraNotes}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (/\b(?:120\s*segundos?|2\s*minutos?)\b/.test(n)) return 120;
    if (/\b(?:60\s*segundos?|1\s*minuto)\b/.test(n)) return 60;
    if (/\b30\s*segundos?\b/.test(n)) return 30;
    if (/\b15\s*segundos?\b/.test(n)) return 15;
    return null;
  }, [topic, extraNotes]);

  const getOrFetchVoicePreviewUrl = useCallback(
    async (customSampleText?: string): Promise<string> => {
      if (!overview) throw new Error('Espere a que cargue el Estudio');
      const voiceId = reelVoiceEngine === 'elevenlabs' ? reelElevenLabsVoice : reelEdgeVoice;
      const cleanSample = String(customSampleText || '').trim().slice(0, 170);
      const pronRules = Array.isArray(activeBrandKit?.pronunciation_rules)
        ? activeBrandKit.pronunciation_rules
        : [];
      const pronSig = pronRules.map((r) => `${r.term}=${r.spoken}`).join('|');
      const cacheKey = `${buildVoicePreviewCacheKey(
        reelVoiceEngine,
        voiceId,
        reelVoiceSpeed,
        reelVoiceStyle,
        cleanSample || undefined,
      )}:${activeBrandKit?.name || ''}:${pronSig}`;
      const cached = audioPreviewCtrlRef.current?.getCachedVoiceUrl(cacheKey);
      if (cached) return cached;
      const res = await creativeAgentService.previewVoice({
        companyId: overview.company.id,
        voiceEngine: reelVoiceEngine,
        voiceId,
        voiceSpeed: reelVoiceSpeed,
        voiceStyle: reelVoiceStyle,
        brandKitId: activeBrandKit?.id,
        brandName: activeBrandKit?.name,
        pronunciationRules: pronRules,
        ...(cleanSample.length >= 6 ? { sampleText: cleanSample } : {}),
      });
      if (!res.audio_url) throw new Error('Sin audio de muestra');
      audioPreviewCtrlRef.current?.setCachedVoiceUrl(cacheKey, res.audio_url);
      return res.audio_url;
    },
    [
      overview,
      activeBrandKit,
      reelVoiceEngine,
      reelElevenLabsVoice,
      reelEdgeVoice,
      reelVoiceSpeed,
      reelVoiceStyle,
    ],
  );

  const handlePreviewScriptOpening = async () => {
    const ctrl = audioPreviewCtrlRef.current;
    if (!overview || !ctrl) return;
    if (!scriptOpeningPreviewText) {
      toast('Escribe el tema o genera un guion primero para escuchar su apertura.');
      return;
    }
    if (audioPreviewMode === 'voice') {
      ctrl.stopAll();
      return;
    }
    ctrl.stopAll();
    setPreviewingOpening(true);
    try {
      const voiceUrl = await getOrFetchVoicePreviewUrl(scriptOpeningPreviewText);
      await ctrl.playVoice(voiceUrl);
    } catch (err: any) {
      ctrl.stopAll();
      toast.error(err?.message || 'No se pudo reproducir la apertura del guion');
    } finally {
      setPreviewingOpening(false);
    }
  };

  const handlePreviewSfx = async (sfxId: CommercialSfxId, volume = 0.78) => {
    const ctrl = audioPreviewCtrlRef.current;
    if (!ctrl || sfxId === 'none') return;
    try {
      await ctrl.playSfx(sfxId, volume);
    } catch {
      toast.error('No se pudo reproducir el efecto');
    }
  };

  const handlePreviewVoice = async () => {
    const ctrl = audioPreviewCtrlRef.current;
    if (!overview || !ctrl) return;
    if (audioPreviewMode === 'voice') {
      ctrl.stopAll();
      return;
    }
    ctrl.stopAll();
    setPreviewingVoice(true);
    try {
      const voiceUrl = await getOrFetchVoicePreviewUrl();
      await ctrl.playVoice(voiceUrl);
    } catch (err: any) {
      ctrl.stopAll();
      toast.error(err?.message || 'No se pudo reproducir la muestra de voz');
    } finally {
      setPreviewingVoice(false);
    }
  };

  const handlePreviewMusic = async () => {
    const ctrl = audioPreviewCtrlRef.current;
    if (!ctrl) return;
    if (audioPreviewMode === 'music') {
      ctrl.stopAll();
      return;
    }
    try {
      await ctrl.playMusic(resolvedMusicTrack.url, 9000);
    } catch (err: any) {
      ctrl.stopAll();
      toast.error(err?.message || 'No se pudo reproducir la muestra musical');
    }
  };

  const handlePreviewVoiceWithMusic = async () => {
    const ctrl = audioPreviewCtrlRef.current;
    if (!overview || !ctrl) return;
    if (audioPreviewMode === 'mix') {
      ctrl.stopAll();
      return;
    }
    ctrl.stopAll();
    setPreviewingMix(true);
    try {
      const voiceUrl = await getOrFetchVoicePreviewUrl();
      await ctrl.playMix(voiceUrl, resolvedMusicTrack.url, musicMixVolume, 11000);
    } catch (err: any) {
      ctrl.stopAll();
      toast.error(err?.message || 'No se pudo reproducir la mezcla de voz con música');
    } finally {
      setPreviewingMix(false);
    }
  };

  const handleMusicMixVolumeChange = (pct: number) => {
    const nextVol = clampMusicMixVolume(pct / 100);
    setMusicMixVolume(nextVol);
    audioPreviewCtrlRef.current?.setMixVolume(nextVol);
  };

  const handleArchiveJob = async (jobId: string) => {
    if (!overview) return;
    try {
      await creativeAgentService.archiveJob(overview.company.id, jobId);
      if (selectedJob?.id === jobId) setSelectedJob(null);
      toast.success('Pieza archivada');
      await loadOverview(true);
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo archivar');
    }
  };

  /**
   * 0-Credit Real-Photo / Real-Video-Frame Cover & Flyer Repair:
   * - For Reels 9:16: extracts a 100% REAL frame from the existing MP4 video (or chosen real photo) via Cloud Run /render-cover-only (~3s) and syncs Social Planning!
   * - For Flyers / Carousels: re-composes in bright Claude Luminous Standard with a 100% REAL human photo (zero plastic AI faces) and syncs Social Planning!
   */
  const repairSingleJobWithRealPhoto = async (
    job: CreativeJob,
    opts?: {
      customPhotoUrl?: string | null;
      frameSecond?: number;
      visualStyle?: CreativeVisualStyle;
      seedOffset?: number;
      silent?: boolean;
    },
  ): Promise<CreativeJob | null> => {
    if (!overview || job.format === 'brief_copy' || job.status === 'rendering_video') return null;
    const kit =
      overview.brand_kits.find((k) => k.id === job.brand_kit_id) ||
      activeBrandKit ||
      overview.brand_kits[0];
    if (!kit) return null;

    setRepairingJobId(job.id);
    try {
      if (job.format === 'reel_9_16') {
        try {
          const res = await creativeAgentService.regenerateCoverReal({
            companyId: overview.company.id,
            jobId: job.id,
            frameSecond: opts?.frameSecond ?? 2.4,
            customPhotoUrl: opts?.customPhotoUrl || null,
          });
          if (selectedJob?.id === job.id) {
            setSelectedJob(res.job);
            setLocalPreviews([]);
          }
          if (!opts?.silent) {
            const srcLabel =
              res.frame_source === 'reel_video_frame'
                ? `fotograma real del video (${res.frame_second ?? 2.4}s)`
                : 'fotografía real';
            toast.success(
              `Portada del Reel actualizada con ${srcLabel} (0 cr.)${res.synced_planning_posts ? ' · Planning sincronizado' : ''}`,
            );
          }
          return res.job;
        } catch (workerErr: any) {
          // Instant zero-latency browser fallback: extract REAL video frame directly from the Reel MP4 + render Claude Luminous 9:16 Cover locally!
          console.warn('[CreativeAgent] Worker /render-cover-only fallback to real-frame browser cover:', workerErr?.message);
          const existingMp4 = (Array.isArray(job.output_urls) ? job.output_urls : []).find((u) =>
            /\.(mp4|mov|webm)(\?|$)/i.test(String(u)),
          );
          const extractedFrameUrl =
            !opts?.customPhotoUrl && existingMp4
              ? await extractRealVideoFrameDataUrl(existingMp4, opts?.frameSecond ?? 2.4)
              : null;

          const cleanHead = (job.brief_payload?.headline || job.title || '').trim();
          const rendered = await renderCreativeAssetsLocally(
            'reel_9_16',
            { ...job.brief_payload, headline: cleanHead, ai_photo_provider: null },
            kit,
            {
              topic: cleanHead,
              objective: job.objective || '',
              customPhotoUrl: opts?.customPhotoUrl || extractedFrameUrl || null,
              variationSeed: opts?.seedOffset ?? variationSeed,
              logoPosition: job.brief_payload?.logo_position,
              logoScale: job.brief_payload?.logo_scale,
              ignoreLegacyAiBackground: true,
            },
          );
          const coverUrl = await creativeAgentService.uploadRenderedBlob(
            overview.company.id,
            job.id,
            'reel_9_16_cover_real.jpg',
            rendered[0].blob,
            job.brand_kit_id || kit.id,
          );
          const nextOutputs = existingMp4 ? [existingMp4, coverUrl] : [coverUrl];
          const upd = await creativeAgentService.updateJobAssets(
            overview.company.id,
            job.id,
            nextOutputs,
            coverUrl,
            {
              headline: cleanHead,
              background_image_url: opts?.customPhotoUrl || null,
              ai_photo_provider: null,
            },
          );
          if (selectedJob?.id === job.id) {
            setSelectedJob(upd.job);
            setLocalPreviews([]);
          }
          if (!opts?.silent) {
            toast.success(
              extractedFrameUrl
                ? `Portada del Reel actualizada con fotograma real del video (${opts?.frameSecond ?? 2.4}s) (0 cr.)`
                : 'Portada del Reel actualizada con fotografía 100% real (0 cr.)',
            );
          }
          return upd.job;
        }
      }

      const styleCycle: Array<Exclude<CreativeVisualStyle, 'auto'>> = [
        'bright_wave',
        'glass_cards',
        'editorial_pro',
        'cinema_ribbon',
      ];
      const seed = opts?.seedOffset ?? variationSeed;
      const chosenStyle: Exclude<CreativeVisualStyle, 'auto'> =
        opts?.visualStyle && opts.visualStyle !== 'auto'
          ? opts.visualStyle
          : styleCycle[seed % styleCycle.length];

      const cleanHeadline = (job.brief_payload?.headline || job.title || '').trim();
      const patchedBrief = {
        ...job.brief_payload,
        headline: cleanHeadline,
        visual_style: chosenStyle,
        ai_photo_provider: null,
      };

      const rendered = await renderCreativeAssetsLocally(job.format, patchedBrief, kit, {
        topic: cleanHeadline,
        objective: job.objective || '',
        customPhotoUrl: opts?.customPhotoUrl || null,
        visualStyle: chosenStyle,
        variationSeed: seed,
        logoPosition: job.brief_payload?.logo_position,
        logoScale: job.brief_payload?.logo_scale,
        ignoreLegacyAiBackground: true,
      });

      const uploadedUrls: string[] = [];
      for (const asset of rendered) {
        const url = await creativeAgentService.uploadRenderedBlob(
          overview.company.id,
          job.id,
          asset.fileName,
          asset.blob,
          job.brand_kit_id || kit.id,
        );
        uploadedUrls.push(url);
      }

      if (uploadedUrls.length > 0) {
        const upd = await creativeAgentService.updateJobAssets(
          overview.company.id,
          job.id,
          uploadedUrls,
          uploadedUrls[0],
          {
            headline: cleanHeadline,
            visual_style: chosenStyle,
            background_image_url: rendered[0]?.resolvedPhotoUrl || opts?.customPhotoUrl || null,
            ai_photo_provider: null,
          },
        );
        if (selectedJob?.id === job.id) {
          setSelectedJob(upd.job);
          setLocalPreviews(rendered);
        }
        if (!opts?.silent) {
          toast.success('Arte regenerado con fotografía 100% real y diseño luminoso (0 cr.)');
        }
        return upd.job;
      }
      return null;
    } catch (e: any) {
      if (!opts?.silent) {
        toast.error(e?.message || 'No se pudo actualizar con foto real');
      }
      return null;
    } finally {
      setRepairingJobId(null);
    }
  };

  const handleBatchRepairAllRealCovers = async () => {
    if (!overview || batchRepairProgress) return;
    const repairable = overview.jobs.filter(
      (j) =>
        (!activeBrandKit || j.brand_kit_id === activeBrandKit.id) &&
        j.format !== 'brief_copy' &&
        j.status !== 'rendering_video' &&
        j.status !== 'failed',
    );
    if (repairable.length === 0) {
      toast('No hay piezas pendientes para actualizar.');
      return;
    }
    setBatchRepairProgress({ current: 0, total: repairable.length });
    let fixed = 0;
    for (let i = 0; i < repairable.length; i++) {
      setBatchRepairProgress({ current: i + 1, total: repairable.length });
      const res = await repairSingleJobWithRealPhoto(repairable[i], {
        seedOffset: i,
        frameSecond: 2.4,
        silent: true,
      });
      if (res) fixed += 1;
    }
    setBatchRepairProgress(null);
    await loadOverview(true);
    toast.success(
      `¡${fixed} de ${repairable.length} piezas actualizadas con fotos reales y diseño luminoso (0 cr.)!`,
    );
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-7 h-7 animate-spin text-[#0176D3]" />
        <p className="text-xs font-semibold">Cargando CRM Creative Agent…</p>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="max-w-lg mx-auto my-16 rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-base font-bold text-[#032D60]">Acceso no disponible</h2>
        <p className="text-xs text-slate-500">
          No pudimos inicializar Creative Agent para tu sesión actual. Verifica tus permisos o recarga la página.
        </p>
        <button
          type="button"
          onClick={() => loadOverview(false)}
          className="px-4 py-2 rounded-xl bg-[#0176D3] text-white text-xs font-semibold cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const { capabilities, quota, viewer, radar, jobs, brand_kits } = overview;
  const jobsForActiveBrand = activeBrandKit
    ? jobs.filter((j) => j.brand_kit_id === activeBrandKit.id)
    : jobs;
  const allWinningAngles = overview.winning_angles || [];
  const liveStockConfigured = overview.live_stock_configured !== false;

  // Contextualize Meta + CRM winning angle chips strictly to the active Brand Kit
  const contextualWinningChips = (() => {
    const kitText = `${activeBrandKit?.name || ''} ${activeBrandKit?.slug || ''} ${activeBrandKit?.tagline || ''}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const isChurchKit = /\b(iglesia|church|pastor|ministerio)\b/.test(kitText);
    const kitTokens = new Set(kitText.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && w !== 'group'));

    const matched = allWinningAngles.filter((chip) => {
      const chipHay = `${chip.label} ${chip.matchKeywords.join(' ')}`.toLowerCase();
      const chipIsChurch = /\b(iglesia|church|pastor|ministerio)\b/.test(chipHay);
      if (isChurchKit !== chipIsChurch) return false;
      if (kitTokens.size === 0) return true;
      return chip.matchKeywords.some((kw) => kitTokens.has(kw) || kitText.includes(kw));
    });

    // If single-brand company (non-church) has real Meta/CRM winners without exact token match, show top 3 real winners
    if (matched.length === 0 && !isChurchKit && brand_kits.length <= 1 && allWinningAngles.length > 0) {
      return allWinningAngles.slice(0, 3);
    }
    return matched.slice(0, 4);
  })();

  const brandKitFallbackAngles = (() => {
    if (contextualWinningChips.length > 0 || !activeBrandKit) return [];
    const props = Array.isArray(activeBrandKit.value_props)
      ? activeBrandKit.value_props.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    return props.slice(0, 3).map((vp, idx) => ({
      id: `bk-vp-${idx}`,
      label: vp.slice(0, 30),
      topicPrompt: `${activeBrandKit.name}: ${vp}${activeBrandKit.tagline ? ` — ${activeBrandKit.tagline}` : ''}`,
    }));
  })();
  const qEval = quota.evaluation;
  const suiteMeta = SUITE_MODE_BADGE[capabilities.mode] || SUITE_MODE_BADGE.standalone;

  const previewUrls =
    selectedJob && Array.isArray(selectedJob.output_urls) && selectedJob.output_urls.length > 0
      ? selectedJob.output_urls
      : localPreviews.map((p) => p.previewDataUrl);

  const safeSlideIdx = previewUrls.length > 0 ? Math.min(slideIdx, previewUrls.length - 1) : 0;
  const activePreviewUrl = previewUrls[safeSlideIdx] || '';
  const isVideoAsset = /\.(mp4|mov|webm)(\?|$)/i.test(activePreviewUrl);

  const effectiveCreditCost = (fmt: CreativeFormat) => {
    if (fmt !== 'reel_9_16') return overview.credit_costs[fmt].credits;
    if (!overview.worker_configured) return 2;
    const durBase = reelDuration === 120 ? 24 : reelDuration === 60 ? 16 : overview.credit_costs[fmt].credits;
    const elExtra = reelVoiceEngine === 'elevenlabs' ? (reelDuration === 120 ? 8 : reelDuration === 60 ? 6 : 4) : 0;
    return durBase + elExtra;
  };

  return (
    <div className="min-h-screen bg-[#F6F7FC] pb-8" data-testid="creative-agent-page">
      {/* ── Top Swiss-Minimalist Header (mirrors SocialPlanning.tsx) ── */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-[1640px] mx-auto px-4 sm:px-6 lg:px-7 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0176D3] to-[#032D60] text-white flex items-center justify-center shadow-sm shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-black text-[#032D60] tracking-tight truncate">
                  Creative Agent
                </h1>
                <SecurityHelpTip
                  align="left"
                  title="CRM Creative Agent SaaS"
                  text="Agente creativo autónomo con identidad fija por Brand Kit. Genera Flyers 4:5, Carruseles y paquetes de Reels 9:16 con calidad profesional, QA automático y candado $0 extra."
                  bullets={[
                    'Funciona 100% independiente aunque la empresa no tenga Social Planning',
                    'Si tienes Planning, programa en FB + IG en 1 clic',
                    'Si tienes Meta Ads, responde a recomendaciones con $0 extra',
                  ]}
                />
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {overview.company.name} · Producción creativa profesional bajo control de créditos y RBAC
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${suiteMeta.cls}`}>
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              {suiteMeta.label}
              <SecurityHelpTip title={suiteMeta.label} text={suiteMeta.desc} />
            </span>

            <button
              type="button"
              onClick={() => setActiveTab('access')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 hover:border-[#0176D3] text-[11px] font-bold text-[#032D60] cursor-pointer"
            >
              <Gauge className="w-3.5 h-3.5 text-[#0176D3]" />
              {qEval.isUnlimited ? 'Créditos: Ilimitado' : `${qEval.remaining} / ${qEval.totalLimit} cr.`}
            </button>

            <button
              type="button"
              onClick={() => loadOverview(true)}
              disabled={refreshing}
              title="Actualizar datos"
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#0176D3]' : ''}`} />
            </button>
          </div>
        </div>

        {/* Clean single-line tabs */}
        <div className="max-w-[1640px] mx-auto px-4 sm:px-6 lg:px-7 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'radar' as AgentTab, label: 'Radar & Cola', icon: Radar, count: radar.length },
            { id: 'studio' as AgentTab, label: 'Estudio Creativo', icon: Wand2, count: jobsForActiveBrand.length },
            { id: 'autopilot' as AgentTab, label: 'Piloto Automático', icon: Bot },
            { id: 'access' as AgentTab, label: 'Consumo & Accesos', icon: ShieldCheck },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`creative-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[#0176D3] text-[#0176D3]'
                    : 'border-transparent text-slate-500 hover:text-[#032D60]'
                }`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                      active ? 'bg-[#0176D3] text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Main Content Container ── */}
      <div className="max-w-[1640px] mx-auto px-4 sm:px-6 lg:px-7 pt-4 space-y-5">
        {/* ══════════════════════════ TAB 1: RADAR & COLA ══════════════════════════ */}
        {activeTab === 'radar' && (
          <div className="space-y-6">
            {/* Hero architectural visual card */}
            <div className="rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-6 flex flex-col lg:flex-row items-center justify-between gap-6">
              <div className="space-y-2.5 max-w-xl">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EEF5FC] text-[#0176D3] text-[10.5px] font-bold">
                  <Sparkles className="w-3 h-3" />
                  Motor Creativo Profesional · Cero texto deformado · Cero PII
                </div>
                <h2 className="text-lg font-black text-[#032D60] leading-snug">
                  Convierte recomendaciones de Meta y objetivos comerciales en piezas listas para publicar
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {capabilities.mode === 'standalone'
                    ? 'Tu empresa opera en Modo Independiente: crea Flyers 4:5, Carruseles y paquetes de Reels 9:16 con tu Brand Kit oficial y descárgalos en HD sin necesitar Social Planning.'
                    : 'El radar lee tus campañas de Meta Ads y huecos en Planning para proponerte exactamente el formato que baja tu costo por lead (con $0 de gasto adicional en pauta).'}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('studio')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-bold cursor-pointer shadow-xs"
                  >
                    <Wand2 className="w-3.5 h-3.5" /> Abrir Estudio Creativo
                  </button>
                  {viewer.can_admin && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKit(activeBrandKit || null);
                        setBrandModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0176D3] text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      <Palette className="w-3.5 h-3.5 text-[#0176D3]" /> Configurar Brand Kit
                    </button>
                  )}
                </div>
              </div>
              <CreativeFlowIllustration mode={capabilities.mode} />
            </div>

            {/* Detected Radar Opportunities */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-[#032D60]">
                    Oportunidades detectadas ({radar.length})
                  </h3>
                  <SecurityHelpTip
                    align="left"
                    title="Radar inteligente"
                    text="Detecta automáticamente recomendaciones de Meta (ej. video 9:16 con audio, fatiga creativa, carrusel) y vacíos de contenido en Planning."
                  />
                </div>
              </div>

              {radar.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {radar.map((rec) => (
                    <div
                      key={rec.key}
                      className="rounded-2xl bg-white border border-slate-200/90 p-4 flex flex-col justify-between gap-3 hover:border-[#93C5FD] transition"
                    >
                      <div className="flex items-start gap-3">
                        <FormatVectorBadge format={rec.recommendedFormat} active />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full bg-[#EEF5FC] text-[#0176D3] text-[10px] font-bold">
                              {rec.badge}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                              {rec.impactLabel}
                            </span>
                          </div>
                          <h4 className="text-xs font-bold text-slate-900 leading-snug">{rec.title}</h4>
                          <p className="text-[11px] text-slate-500 leading-relaxed">{rec.summary}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Consumo: <strong className="text-[#032D60]">{rec.creditCost} créditos</strong>
                        </span>
                        {viewer.can_generate && (
                          <button
                            type="button"
                            onClick={() => handleLaunchFromRadar(rec)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-bold cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" /> Generar solución
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* Standalone / Clean empty radar -> Instant Quick-Start templates */
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {QUICK_STANDALONE_TEMPLATES.map((tpl) => (
                    <div
                      key={tpl.title}
                      className="rounded-2xl bg-white border border-slate-200/90 p-4 flex flex-col justify-between gap-3 hover:border-[#93C5FD] transition"
                    >
                      <div className="flex items-start gap-3">
                        <FormatVectorBadge format={tpl.format} />
                        <div className="space-y-1">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                            {tpl.tag}
                          </span>
                          <h4 className="text-xs font-bold text-[#032D60]">{tpl.title}</h4>
                          <p className="text-[11px] text-slate-500">{tpl.objective}</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <span className="text-[10.5px] font-semibold text-slate-500">
                          {overview.credit_costs[tpl.format].credits} créditos
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setFormat(tpl.format);
                            setTopic(tpl.title);
                            setObjective(tpl.objective);
                            setActiveTab('studio');
                          }}
                          className="text-[11px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                        >
                          Usar plantilla →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Generated Library */}
            <div className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[#032D60]">
                    Biblioteca reciente ({jobsForActiveBrand.length})
                  </h3>
                  {activeBrandKit && (
                    <span
                      data-testid="library-brand-scope-badge"
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EEF5FC] text-[#032D60] border border-[#C6DEF7] text-[10px] font-bold"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: activeBrandKit.primary_color }}
                      />
                      Solo {activeBrandKit.name}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                    100% Gente Real · Cero caras IA
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {brand_kits.length > 1 && (
                    <div className="w-48">
                      <ModernSelect
                        size="sm"
                        hideTriggerBadge
                        testId="library-brand-kit-filter"
                        value={selectedBrandKitId}
                        onChange={(val) => setSelectedBrandKitId(val)}
                        options={brand_kits.map((k) => ({
                          value: k.id,
                          label: k.name,
                          swatchColor: k.primary_color,
                        }))}
                      />
                    </div>
                  )}
                  {viewer.can_generate && jobsForActiveBrand.length > 0 && (
                    <button
                      type="button"
                      data-testid="btn-batch-repair-real-covers"
                      disabled={Boolean(batchRepairProgress || repairingJobId)}
                      onClick={handleBatchRepairAllRealCovers}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60 shadow-xs"
                    >
                      {batchRepairProgress ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Reparando {batchRepairProgress.current}/{batchRepairProgress.total}…
                        </>
                      ) : (
                        <>
                          <ImageIcon className="w-3.5 h-3.5" /> Reparar portadas con foto real (0 cr.)
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('studio')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0176D3] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Nueva pieza
                  </button>
                </div>
              </div>
              {jobsForActiveBrand.length === 0 ? (
                <div className="p-10 text-center text-slate-400 space-y-2">
                  <Sparkles className="w-7 h-7 mx-auto opacity-35" />
                  <p className="text-xs font-semibold text-slate-500">
                    {activeBrandKit
                      ? `Aún no has generado piezas para ${activeBrandKit.name}.`
                      : 'Aún no has generado piezas con Creative Agent.'}
                  </p>
                  <p className="text-[11px]">
                    Haz clic en «Abrir Estudio Creativo» o elige una oportunidad arriba para crear tu primer Flyer, Carrusel o Reel.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-5">
                  {jobsForActiveBrand.slice(0, 8).map((job) => (
                    <div
                      key={job.id}
                      className="rounded-2xl border border-slate-200/90 overflow-hidden bg-[#FAFBFD] flex flex-col hover:border-[#93C5FD] transition"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedJob(job);
                          setLocalPreviews([]);
                          setSlideIdx(0);
                          setActiveTab('studio');
                        }}
                        className="relative aspect-[4/5] bg-slate-100 overflow-hidden cursor-pointer group"
                      >
                        {job.thumbnail_url ? (
                          <img
                            src={job.thumbnail_url}
                            alt={job.title}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-slate-400">
                            <FormatVectorBadge format={job.format} active />
                            <p className="text-[11px] font-bold text-[#032D60] mt-2 line-clamp-2">{job.title}</p>
                          </div>
                        )}
                        {typeof job.qa_score === 'number' && (
                          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-white/95 text-emerald-700 text-[10px] font-black shadow-sm">
                            QA {job.qa_score}
                          </span>
                        )}
                        <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#032D60]/90 text-white text-[9.5px] font-bold">
                          {overview.credit_costs[job.format]?.label}
                        </span>
                      </button>
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900 line-clamp-1">{job.title}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(job.created_at).toLocaleDateString('es-SV', {
                              day: '2-digit',
                              month: 'short',
                            })}{' '}
                            · -{job.credits_charged} cr.
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedJob(job);
                              setLocalPreviews([]);
                              setSlideIdx(0);
                              setActiveTab('studio');
                            }}
                            className="text-[11px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                          >
                            Ver / Exportar
                          </button>
                          <div className="flex items-center gap-1">
                            {viewer.can_generate && job.format !== 'brief_copy' && job.status !== 'rendering_video' && (
                              <button
                                type="button"
                                disabled={repairingJobId === job.id || Boolean(batchRepairProgress)}
                                onClick={async () => {
                                  await repairSingleJobWithRealPhoto(job, {
                                    seedOffset: variationSeed,
                                    frameSecond: 2.4,
                                  });
                                  setVariationSeed((v) => v + 1);
                                  await loadOverview(true);
                                }}
                                title="Regenerar portada con fotografía/fotograma 100% real (0 créditos)"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {repairingJobId === job.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <ImageIcon className="w-3 h-3" />
                                )}
                                Foto real
                              </button>
                            )}
                            {viewer.can_admin && (
                              <button
                                type="button"
                                onClick={() => handleArchiveJob(job.id)}
                                title="Archivar"
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════ TAB 2: ESTUDIO CREATIVO ══════════════════════════ */}
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start" data-testid="studio-two-col-layout">
            {/* Left Builder Column — Laptop 2-col (config left, vertical preview right); Mobile 1-col */}
            <form
              onSubmit={handleGenerate}
              className="lg:col-span-6 rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-4 h-fit shadow-xs"
            >
              {/* Brand Kit Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <label className="text-xs font-bold text-[#032D60]">1. Brand Kit (Identidad fija)</label>
                    <SecurityHelpTip
                      align="left"
                      title="Identidad bloqueada por marca"
                      text="Cada Brand Kit fija logo oficial, colores, pronunciación y voz. Puedes tener varios Brand Kits dentro de tu empresa."
                    />
                  </div>
                  {viewer.can_admin && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKit(null);
                        setBrandModalOpen(true);
                      }}
                      className="text-[11px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                    >
                      + Nuevo Kit
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <ModernSelect
                    className="flex-1"
                    size="sm"
                    testId="select-brand-kit"
                    value={selectedBrandKitId}
                    onChange={(val) => setSelectedBrandKitId(val)}
                    options={brand_kits.map((k) => ({
                      value: k.id,
                      label: k.name,
                      subtitle: k.tagline ? k.tagline.slice(0, 62) : k.primary_color,
                      swatchColor: k.primary_color,
                      ...(k.is_default ? { badge: 'Predeterminado', badgeTone: 'sky' as const } : {}),
                    }))}
                  />
                  {viewer.can_admin && activeBrandKit && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKit(activeBrandKit);
                        setBrandModalOpen(true);
                      }}
                      className="h-8 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:border-[#0176D3] text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0"
                    >
                      Editar
                    </button>
                  )}
                </div>
              </div>

                {(!activeBrandKit || !hasValidBrandKitName(activeBrandKit)) && (
                  <div
                    data-testid="missing-brand-kit-banner"
                    className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900 flex items-center justify-between gap-2"
                  >
                    <span>
                      Configura primero el nombre real de tu empresa o marca en tu Brand Kit para generar creatividades.
                    </span>
                    {viewer.can_admin && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKit(activeBrandKit || null);
                          setBrandModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold text-[10.5px] shrink-0 cursor-pointer hover:bg-amber-700"
                      >
                        Configurar marca
                      </button>
                    )}
                  </div>
                )}

              {/* Format Visual Cards */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-bold text-[#032D60]">2. Formato creativo</label>
                  <SecurityHelpTip
                    align="left"
                    title="Formatos profesionales"
                    text="Flyers y Carruseles se componen al píxel en 1080×1350 con tu logo oficial. Reels 9:16 generan guión comercial, portada 1080×1920 y paquete listo para el Worker Remotion."
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['flyer_4_5', 'carousel_4_5', 'reel_9_16', 'brief_copy'] as CreativeFormat[]).map((fmt) => {
                    const spec = overview.credit_costs[fmt];
                    const active = format === fmt;
                    const isPhase1Reel = fmt === 'reel_9_16' && !overview.worker_configured;
                    const credits = effectiveCreditCost(fmt);
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setFormat(fmt)}
                        className={`p-2 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                          active
                            ? 'border-[#0176D3] bg-[#EEF5FC]/70 ring-1 ring-[#0176D3]/20'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <FormatVectorBadge format={fmt} active={active} />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-[#032D60] truncate">
                            {isPhase1Reel
                              ? 'Reel 9:16 (Portada + Guión)'
                              : fmt === 'reel_9_16'
                                ? `Reel 9:16 Full HD (${reelDuration} s)`
                                : spec.label}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {isPhase1Reel
                              ? `${credits} cr. · Video .mp4 en Fase 2`
                              : `${credits} cr. · ${spec.dimensions}`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Topic & Product chips */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#EEF5FC] border border-[#0176D3]/25 text-[#0176D3]">
                      <Pencil className="w-3 h-3" />
                    </span>
                    <label className="block text-xs font-bold text-[#032D60]">3. Tema, oferta o producto *</label>
                    <SecurityHelpTip
                      align="left"
                      title="¿Debo escribir un prompt o una frase?"
                      text="No necesitas escribir un prompt técnico: explica en 1 a 3 líneas (o díctalo con el botón azul Dictar) el dolor de tu cliente + tu oferta o beneficio. La IA crea automáticamente el titular, el guión escena por escena, los clips hispanos y el copy listo para Meta Ads."
                    />
                  </div>
                  <VoiceDictationButton
                    fieldLabel="Tema, oferta o producto"
                    lang={activeBrandKit?.language === 'en' ? 'en-US' : 'es-ES'}
                    testId="btn-dictate-topic"
                    onAppendText={(chunk) => setTopic((prev) => appendDictatedTranscript(prev, chunk))}
                  />
                </div>
                {contextualWinningChips.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1" data-testid="winning-angle-chips">
                    {contextualWinningChips.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        title={`Ángulo ganador real (${chip.badge}) — clic para cargar en el tema`}
                        onClick={() => handleSelectWinningAngle(chip)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300/90 hover:border-amber-500 text-[10px] font-bold text-amber-950 cursor-pointer transition"
                      >
                        <Trophy className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                        <span>{chip.label}</span>
                        <span className="text-[9px] font-semibold text-amber-700">· {chip.badge}</span>
                      </button>
                    ))}
                  </div>
                ) : brandKitFallbackAngles.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1" data-testid="brand-angle-chips">
                    {brandKitFallbackAngles.map((ang) => (
                      <button
                        key={ang.id}
                        type="button"
                        onClick={() => setTopic(ang.topicPrompt)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF5FC] border border-[#0176D3]/25 hover:border-[#0176D3] text-[10px] font-semibold text-[#032D60] cursor-pointer transition"
                      >
                        <Sparkles className="w-2.5 h-2.5 text-[#0176D3]" />
                        {ang.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <textarea
                  data-testid="studio-topic-input"
                  rows={2}
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Escribe el dolor del cliente + tu oferta en 1–3 líneas (ej. Deje de perder ventas y ahorre en Meta Ads con WhatsApp IA y CAPI automático)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/25 focus:border-[#0176D3]"
                />
              </div>

              {/* Full-width Brief: Objetivo comercial + Dirección creativa / Qué evitar (6+ lines with expand & line breaks) */}
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#032D60] mb-1">
                    Objetivo comercial
                  </label>
                  <input
                    data-testid="studio-objective-input"
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    placeholder="Ej. Generar solicitudes de demo o citas calificadas para tu producto o servicio"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/20 focus:border-[#0176D3]"
                  />
                </div>

                {/* Exact Closing CTA Field (respected verbatim on button; voice speaks it ONLY if in approved script) */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[11px] font-bold text-[#032D60]">
                      Llamado a la acción (CTA del botón de cierre)
                    </label>
                    <span className="text-[10px] font-medium text-slate-400">
                      {studioCta.length} / 46
                    </span>
                  </div>
                  <input
                    data-testid="studio-cta-input"
                    value={studioCta}
                    onChange={(e) => setStudioCta(e.target.value)}
                    maxLength={46}
                    placeholder={activeBrandKit?.default_cta || 'Ej. Solicite una demo'}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0176D3]/20 focus:border-[#0176D3]"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    El botón de cierre muestra este texto exacto; la voz solo lo dice si forma parte del guion aprobado.
                  </p>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#EEF5FC] border border-[#0176D3]/25 text-[#0176D3]">
                        <Pencil className="w-3 h-3" />
                      </span>
                      <label className="block text-[11px] font-bold text-[#032D60]">
                        Dirección creativa / Qué evitar
                      </label>
                      <SecurityHelpTip
                        align="left"
                        title="Brief visual completo escena por escena"
                        text="Escribe o dicta con el micrófono la historia completa: qué debe verse en apertura, desarrollo, cierre y qué evitar. Si lo dejas vacío, el sistema aplica automáticamente las reglas del Brand Kit y del acabado."
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <VoiceDictationButton
                        fieldLabel="Dirección creativa"
                        lang={activeBrandKit?.language === 'en' ? 'en-US' : 'es-ES'}
                        maxLength={2000}
                        testId="btn-dictate-direction"
                        onAppendText={(chunk) =>
                          setExtraNotes((prev) => appendDictatedTranscript(prev, chunk, 2000))
                        }
                      />
                      <span className="text-[10px] font-medium text-slate-400">
                        {extraNotes.length} / 2000
                      </span>
                      <button
                        type="button"
                        data-testid="btn-toggle-creative-direction"
                        onClick={() => setCreativeDirExpanded((v) => !v)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:border-[#0176D3] text-[10px] font-bold text-[#032D60] cursor-pointer"
                      >
                        {creativeDirExpanded ? (
                          <>
                            <Minimize2 className="w-3 h-3" /> Contraer
                          </>
                        ) : (
                          <>
                            <Maximize2 className="w-3 h-3" /> Ampliar
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={creativeDirExpanded ? 11 : 6}
                    maxLength={2000}
                    data-testid="creative-direction-textarea"
                    value={extraNotes}
                    onChange={(e) => setExtraNotes(e.target.value)}
                    placeholder={
                      'Apertura: pastor mirando su celular un sábado por la noche.\nDesarrollo: equipo de voluntarios coordinando el domingo con orden.\nCierre: Escríbanos EQUIPO para una demo.\nEvitar: animales, tazas de café, ofertas de 30 días gratis.'
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap resize-y focus:outline-none focus:ring-2 focus:ring-[#0176D3]/20 focus:border-[#0176D3]"
                  />
                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                    {[
                      'Solo personas hispanas',
                      'Sin Excel ni hojas',
                      'Enfoque WhatsApp y Meta Ads',
                      'Tono ejecutivo directo',
                    ].map((chip) => {
                      const alreadyIn = extraNotes.toLowerCase().includes(chip.toLowerCase());
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            if (alreadyIn) return;
                            setExtraNotes((prev) => (prev.trim() ? `${prev.trim()}\n${chip}` : chip));
                          }}
                          className={`px-2 py-0.5 rounded-full border text-[9.5px] font-semibold cursor-pointer transition ${
                            alreadyIn
                              ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
                              : 'border-slate-200 bg-white hover:border-[#0176D3] text-slate-500'
                          }`}
                        >
                          {alreadyIn ? '✓ ' : '+ '}
                          {chip}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {format !== 'brief_copy' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <label className="text-xs font-bold text-[#032D60]">4. Fotografía / Escena comercial</label>
                      <SecurityHelpTip
                        align="left"
                        title="Fotografía 100% real de personas (Estándar Claude)"
                        text="Cero caras plásticas generadas por IA. Cada Flyer y Carrusel usa fotografías 100% reales de personas licenciadas según tu industria (o tu foto propia), y los Reels 9:16 extraen su portada luminosa directamente de un fotograma real del video."
                      />
                    </div>
                    <label className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#0176D3] hover:underline cursor-pointer">
                      {uploadingCustomPhoto ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Upload className="w-3 h-3" />
                      )}
                      Subir foto propia
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        className="hidden"
                        disabled={uploadingCustomPhoto}
                        onChange={(ev) => handleUploadCustomPhoto(ev, 'studio')}
                      />
                    </label>
                  </div>

                  {/* Primary SaaS default card: Automatic Live Pixabay Real Photos & HD Videos for ANY industry + persistent custom photos (ZERO plastic AI faces!) */}
                  {format === 'reel_9_16' ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3 py-2 flex items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="text-[11px] font-bold text-emerald-900 truncate">
                            Videos HD reales en vivo por tema + Portada del video
                          </span>
                        </div>
                        <p className="text-[10px] text-emerald-800/85 leading-snug truncate">
                          {liveStockConfigured
                            ? 'Pixabay API busca automáticamente clips reales coherentes para cualquier rubro.'
                            : 'Personas reales grabadas en cámara. Portada luminosa extraída del video real.'}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[9.5px] font-extrabold shrink-0">
                        {liveStockConfigured ? 'API Real' : '100% Real'}
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3 py-2 flex items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="text-[11px] font-bold text-emerald-900 truncate">
                            Motor automático de fotos 100% reales (Cero caras IA)
                          </span>
                        </div>
                        <p className="text-[10px] text-emerald-800/85 leading-snug truncate">
                          {liveStockConfigured
                            ? 'En Auto Real busca fotos reales en Pixabay coherentes con tu tema (cualquier industria) o usa tus fotos propias.'
                            : 'Banco de fotos reales licenciadas que rotan según tu rubro o sube tus fotos propias.'}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[9.5px] font-extrabold shrink-0">
                        {liveStockConfigured ? 'API Real' : '100% Real'}
                      </span>
                    </div>
                  )}

                  {/* Clean Media Picker Trigger + Selected Resource Card (replaces cramped thumbnail strip!) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-[10.5px] font-bold text-[#032D60]">Personas:</span>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-[#F8FAFC] p-0.5">
                        <button
                          type="button"
                          onClick={() => setTalentRegion('latam')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                            talentRegion === 'latam'
                              ? 'bg-[#0176D3] text-white shadow-xs'
                              : 'text-slate-600 hover:text-[#032D60]'
                          }`}
                        >
                          Hispanas / LATAM
                        </button>
                        <button
                          type="button"
                          onClick={() => setTalentRegion('international')}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                            talentRegion === 'international'
                              ? 'bg-[#0176D3] text-white shadow-xs'
                              : 'text-slate-600 hover:text-[#032D60]'
                          }`}
                        >
                          Mixto
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="btn-open-media-picker"
                      onClick={() => {
                        setScenePickerTargetIndex(null);
                        setMediaPickerOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-[#032D60] hover:bg-[#0176D3] text-white text-[11px] font-bold cursor-pointer shadow-xs transition"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      Elegir foto o clip
                    </button>
                  </div>

                  {selectedStudioMedia ? (
                    <div
                      data-testid="selected-media-summary-card"
                      className="rounded-xl border border-[#C6DEF7] bg-[#F5F9FE] p-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative w-14 h-12 rounded-lg overflow-hidden border border-[#C6DEF7] bg-slate-900 shrink-0">
                          {selectedStudioMedia.mediaType === 'video' && !selectedStudioMedia.previewUrl ? (
                            <video src={selectedStudioMedia.url} muted playsInline className="w-full h-full object-cover" />
                          ) : (
                            <img
                              src={selectedStudioMedia.previewUrl || selectedStudioMedia.url}
                              alt={selectedStudioMedia.label}
                              className="w-full h-full object-cover"
                            />
                          )}
                          {selectedStudioMedia.mediaType === 'video' && (
                            <span className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-950/80 text-white flex items-center justify-center">
                              <Play className="w-2.5 h-2.5 fill-current" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-[#032D60] truncate">
                            {selectedStudioMedia.label}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="px-2 py-0.5 rounded-full bg-[#0176D3] text-white text-[9.5px] font-bold">
                              Se usará en: {formatMediaSlotLabel(selectedStudioMedia.slot)}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">
                              {selectedStudioMedia.mediaType === 'video' ? 'Clip HD' : 'Foto real'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setMediaPickerOpen(true)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-[#0176D3] text-[10.5px] font-bold text-[#032D60] cursor-pointer"
                        >
                          Cambiar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStudioMedia(null);
                            setSelectedStockPhoto('');
                          }}
                          className="px-2 py-1 rounded-lg text-[10.5px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          Auto Real
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-[#F8FAFC] px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-[10.5px] text-slate-600">
                        Selección actual: <strong className="text-emerald-700">Auto Real por escena</strong> (0 clips irrelevantes · {customPhotos.length} archivos propios guardados).
                      </span>
                      <button
                        type="button"
                        onClick={() => setMediaPickerOpen(true)}
                        className="text-[10.5px] font-bold text-[#0176D3] hover:underline cursor-pointer shrink-0"
                      >
                        Abrir galería →
                      </button>
                    </div>
                  )}

                  {/* Universal Commercial Finish Selector (Limpio · Dinámico comercial · Sobrio) for Reels, Flyers & Carousels */}
                  <div className="space-y-1.5 pt-1" data-testid="creative-finish-selector">
                    <div className="flex items-center justify-between gap-1.5">
                      <label className="text-xs font-bold text-[#032D60]">
                        Acabado profesional (cualquier marca)
                      </label>
                      <span className="text-[10px] font-semibold text-slate-500">
                        Conserva paleta y logo de {activeBrandKit?.name || 'tu marca'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'limpio', label: 'Limpio', desc: 'Metraje nítido y entradas suaves' },
                          { id: 'dinamico_comercial', label: 'Dinámico comercial', desc: 'Ritmo ágil y realces de marca' },
                          { id: 'sobrio', label: 'Sobrio', desc: 'Editorial sereno y ejecutivo' },
                        ] as Array<{ id: CreativeFinish; label: string; desc: string }>
                      ).map((fin) => {
                        const active = creativeFinish === fin.id;
                        return (
                          <button
                            key={fin.id}
                            type="button"
                            data-testid={`btn-finish-${fin.id}`}
                            onClick={() => handleSelectCreativeFinish(fin.id)}
                            className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                              active
                                ? 'border-[#0176D3] bg-[#EEF5FC] ring-1 ring-[#0176D3]/25'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <p className="text-[11px] font-bold text-[#032D60] leading-tight">{fin.label}</p>
                            <p className="text-[9.5px] text-slate-500 leading-tight mt-0.5">{fin.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(format === 'flyer_4_5' || format === 'carousel_4_5') && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <label className="text-xs font-bold text-[#032D60]">5. Estilo visual de agencia</label>
                        <SecurityHelpTip
                          align="left"
                          title="4 estilos luminosos comerciales (Estándar Claude)"
                          text="En modo Auto (Variado) cada arte rota entre 4 composiciones luminosas de agencia sobre fondo perla claro (Editorial + Tablet 3D, Foto Real + Tarjetas Cristal, Tablero Pro 3D con retrato circular, y Portada Estándar con vista móvil 3D) siempre con personas reales."
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CREATIVE_VISUAL_STYLES.map((st) => {
                          const active = visualStyle === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              title={st.desc}
                              onClick={() => setVisualStyle(st.id)}
                              className={`px-2.5 py-1.5 rounded-xl border text-[10.5px] font-bold cursor-pointer transition ${
                                active
                                  ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3] ring-1 ring-[#0176D3]/25'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                              }`}
                            >
                              {st.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {format === 'reel_9_16' && (
                    <div className="space-y-2.5 pt-0.5">
                      {/* 5. Dual Voice Engine Switcher (Free Edge-TTS 10 cr. vs Premium ElevenLabs 14 cr. / +4 tokens) */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <label className="text-xs font-bold text-[#032D60]">5. Motor de voz y locutor (Reels)</label>
                          <SecurityHelpTip
                            align="left"
                            title="Elige voz gratis incluida o ElevenLabs Pro con tokens"
                            text="Edge-TTS Neural (Rodrigo, Jorge, Gonzalo, Andrés, Dalia) no tiene costo externo y consume 10 créditos. ElevenLabs Pro usa locutores comerciales nativos de Latinoamérica y consume +4 tokens (14 cr. en total)."
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReelVoiceEngine('edge_tts')}
                            className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                              reelVoiceEngine === 'edge_tts'
                                ? 'border-[#0176D3] bg-[#EEF5FC]/80 ring-1 ring-[#0176D3]/25'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-[#032D60]">Edge-TTS Neural</span>
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9.5px] font-extrabold shrink-0">
                                Gratis · {reelDuration === 120 ? 24 : reelDuration === 60 ? 16 : 10} cr.
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                              Andrés, Rodrigo, Jorge, Gonzalo, Dalia
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReelVoiceEngine('elevenlabs')}
                            className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                              reelVoiceEngine === 'elevenlabs'
                                ? 'border-violet-600 bg-violet-50/80 ring-1 ring-violet-600/25'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-[#032D60]">ElevenLabs Pro</span>
                              <span className="px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[9.5px] font-extrabold shrink-0">
                                +{reelDuration === 120 ? 8 : reelDuration === 60 ? 6 : 4} cr. ·{' '}
                                {reelDuration === 120 ? 32 : reelDuration === 60 ? 22 : 14} cr.
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                              9 locutores comerciales LATAM (Dicción Pro)
                            </p>
                          </button>
                        </div>

                        {/* Modern Voice Selector + 0-credit Live Voice Preview Button */}
                        <div className="flex items-center gap-1.5">
                          {reelVoiceEngine === 'edge_tts' ? (
                            <ModernSelect
                              className="flex-1"
                              size="sm"
                              testId="select-edge-voice"
                              value={reelEdgeVoice}
                              onChange={(val) => setReelEdgeVoice(val)}
                              options={[
                                { value: 'es-GT-AndresNeural', label: 'Andrés — Guatemala', subtitle: 'Locutor comercial centroamericano · Estándar Claude', recommended: true },
                                { value: 'es-SV-RodrigoNeural', label: 'Rodrigo — Centroamérica', subtitle: 'Comercial natural neutro', recommended: true },
                                { value: 'es-CO-GonzaloNeural', label: 'Gonzalo — Colombia', subtitle: 'Ejecutivo claro y profesional' },
                                { value: 'es-MX-JorgeNeural', label: 'Jorge — México', subtitle: 'Locutor dinámico comercial' },
                                { value: 'es-MX-DaliaNeural', label: 'Dalia — México', subtitle: 'Femenina comercial cálida' },
                              ]}
                            />
                          ) : (
                            <ModernSelect
                              className="flex-1"
                              size="sm"
                              accent="purple"
                              testId="select-elevenlabs-voice"
                              value={reelElevenLabsVoice}
                              onChange={(val) => setReelElevenLabsVoice(val)}
                              options={[
                                { value: 'alberto_latam', label: 'Alberto Rodríguez — LATAM Neutro', subtitle: 'Ejecutivo grave · Dicción comercial impecable', recommended: true },
                                { value: 'miguel_latam', label: 'Miguel — LATAM Cinematográfico', subtitle: 'Voz profunda tipo comercial TV / marca grande', recommended: true },
                                { value: 'mateo_latam', label: 'Mateo — LATAM Corporativo Limpio', subtitle: 'Claridad total para negocios y explicativos', recommended: true },
                                { value: 'valentina_latam', label: 'Valentina — LATAM Femenina Pro', subtitle: 'Femenina radiante, clara y cercana', recommended: true },
                                { value: 'santiago_latam', label: 'Santiago — LATAM Comercial Seguro', subtitle: 'Dinámico, moderno y confiable' },
                                { value: 'fernando_latam', label: 'Fernando Martínez — LATAM Ágil', subtitle: 'Persuasivo rápido para anuncios cortos' },
                                { value: 'enrique_mx', label: 'Enrique Mondragón — México', subtitle: 'Comercial mexicano energético' },
                                { value: 'cristina_latam', label: 'Cristina Campos — LATAM Cálida', subtitle: 'Femenina cálida para iglesias y comunidad' },
                                { value: 'lina_co', label: 'Lina — Colombia Comercial', subtitle: 'Femenina fresca y amigable' },
                              ]}
                            />
                          )}
                          <button
                            type="button"
                            disabled={previewingVoice}
                            onClick={handlePreviewVoice}
                            data-testid="btn-preview-voice"
                            title="Escuchar muestra de esta voz y velocidad antes de generar (0 créditos)"
                            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-xl border text-[10.5px] font-bold cursor-pointer transition shrink-0 ${
                              audioPreviewMode === 'voice'
                                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'border-[#0176D3]/30 bg-[#EEF5FC] text-[#0176D3] hover:bg-[#DCEBFB]'
                            }`}
                          >
                            {previewingVoice ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : audioPreviewMode === 'voice' ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            {audioPreviewMode === 'voice' ? 'Parar voz' : 'Escuchar voz'}
                          </button>
                        </div>

                        {/* Voice Delivery Style (Conversacional · Comercial · Sobria) + Audition Script Opening */}
                        <div className="space-y-1.5" data-testid="voice-delivery-style-selector">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <label className="text-[10.5px] font-bold text-[#032D60]">
                              Estilo de locución
                            </label>
                            <button
                              type="button"
                              disabled={previewingOpening || previewingVoice || !scriptOpeningPreviewText}
                              onClick={handlePreviewScriptOpening}
                              data-testid="btn-preview-script-opening"
                              title="Escuchar la apertura de tu propio guion o tema con esta voz y estilo (0 créditos)"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[#0176D3]/30 bg-[#EEF5FC] hover:bg-[#DCEBFB] text-[#0176D3] text-[10px] font-bold cursor-pointer disabled:opacity-45 transition"
                            >
                              {previewingOpening ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Volume2 className="w-3 h-3" />
                              )}
                              Escuchar apertura del guion
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { id: 'conversacional', label: 'Conversacional', sub: 'Natural y cercana' },
                                { id: 'comercial', label: 'Comercial', sub: 'Segura y nítida' },
                                { id: 'sobria', label: 'Sobria', sub: 'Pausada ejecutiva' },
                              ] as Array<{ id: VoiceDeliveryStyle; label: string; sub: string }>
                            ).map((vs) => {
                              const active = reelVoiceStyle === vs.id;
                              return (
                                <button
                                  key={vs.id}
                                  type="button"
                                  data-testid={`btn-voice-style-${vs.id}`}
                                  onClick={() => setReelVoiceStyle(vs.id)}
                                  className={`px-2 py-1.5 rounded-xl border text-left transition cursor-pointer ${
                                    active
                                      ? 'border-[#0176D3] bg-[#EEF5FC] text-[#032D60] ring-1 ring-[#0176D3]/20'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <p className="text-[10.5px] font-bold leading-tight">{vs.label}</p>
                                  <p className="text-[9px] text-slate-500 leading-tight mt-0.5">{vs.sub}</p>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Voice Diction Speed Selector with sky-blue "Recomendada" pill */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <label className="text-[10.5px] font-bold text-[#032D60]">
                              Velocidad de locución y dicción
                            </label>
                            <span className="px-2 py-0.5 rounded-full bg-[#0176D3] text-white text-[9px] font-bold leading-none">
                              0.98x Recomendada
                            </span>
                          </div>
                          <ModernSelect
                            size="sm"
                            testId="select-voice-speed"
                            value={String(reelVoiceSpeed)}
                            onChange={(val) => setReelVoiceSpeed(Number(val) || 0.98)}
                            options={[
                              { value: '0.98', label: '0.98x — Comercial Nítida', subtitle: 'Pronunciación clara sin comerse sílabas (ideal 15s–60s)', recommended: true },
                              { value: '0.9', label: '0.90x — Pausada / Explicativa', subtitle: 'Ritmo calmado y solemne (ideal 60s–120s o iglesias)' },
                              { value: '1.04', label: '1.04x — Ágil / Dinámica', subtitle: 'Ritmo publicitario rápido para Reels de 15 s' },
                              { value: '1.1', label: '1.10x — Rápida / Promo', subtitle: 'Alta energía para ofertas urgentes' },
                            ]}
                          />
                        </div>
                      </div>

                      {/* 6. Reel Style + Duration (15s Recomendada / 30s / 60s / 120s) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10.5px] font-bold text-[#032D60] mb-1">
                            6. Estilo de Reel
                          </label>
                          <ModernSelect
                            size="sm"
                            dropUp
                            hideTriggerBadge
                            menuMinWidthClass="min-w-[225px]"
                            testId="select-reel-style"
                            value={reelStyle}
                            onChange={(val) =>
                              setReelStyle(
                                val as 'editorial_clean_reel' | 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel',
                              )
                            }
                            options={[
                              { value: 'editorial_clean_reel', label: 'Editorial Limpio', subtitle: 'Estilo editorial luminoso', recommended: true },
                              { value: 'executive_focus_reel', label: 'Comercial Pro', subtitle: 'Zoom + Tablero 3D', recommended: true },
                              { value: 'glass_cards_reel', label: 'Tarjetas Cristal', subtitle: 'Tarjetas flotantes limpias' },
                              { value: 'cinema_kpi_reel', label: 'Impacto KPIs', subtitle: 'Cifras y resultados' },
                            ]}
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="text-[10.5px] font-bold text-[#032D60]">Duración</label>
                            <span className="px-1.5 py-0.5 rounded-full bg-[#0176D3] text-white text-[8.5px] font-bold leading-none">
                              15 s Rec.
                            </span>
                          </div>
                          <ModernSelect
                            size="sm"
                            dropUp
                            hideTriggerBadge
                            menuMinWidthClass="min-w-[235px]"
                            testId="select-reel-duration"
                            value={String(reelDuration)}
                            onChange={(val) => {
                              const n = Number(val);
                              setReelDuration(n === 120 ? 120 : n === 60 ? 60 : n === 30 ? 30 : 15);
                            }}
                            options={[
                              { value: '15', label: '15 s (Anuncio)', subtitle: 'Alto alcance Meta/IG · 10 cr.', recommended: true },
                              { value: '30', label: '30 s (Comercial)', subtitle: '7 escenas completas · 10 cr.' },
                              { value: '60', label: '60 s (1 min)', subtitle: '10 escenas explicativas · 16 cr.' },
                              { value: '120', label: '120 s (2 min)', subtitle: '14 escenas demo/historia · 24 cr.' },
                            ]}
                          />
                          {mentionedBriefDuration && mentionedBriefDuration !== reelDuration && (
                            <button
                              type="button"
                              data-testid="btn-sync-brief-duration"
                              onClick={() => setReelDuration(mentionedBriefDuration)}
                              className="mt-1.5 w-full text-left px-2 py-1 rounded-lg bg-amber-50 border border-amber-300 hover:bg-amber-100 text-[10px] font-bold text-amber-900 cursor-pointer transition"
                            >
                              Tu brief menciona {mentionedBriefDuration} s → Cambiar a {mentionedBriefDuration} s
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 7. Background Music + Instant 0-Credit Music Preview + Voice+Music Mix with Volume Control */}
                      <div className="space-y-2 pt-0.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <label className="text-[10.5px] font-bold text-[#032D60]">
                            Música de fondo
                          </label>
                          {reelMusicMood === 'auto' && (
                            <span className="text-[9.5px] font-semibold text-slate-500 truncate">
                              Auto → {resolvedMusicTrack.label}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <ModernSelect
                            className="flex-1"
                            size="sm"
                            dropUp
                            hideTriggerBadge
                            menuMinWidthClass="min-w-[240px]"
                            testId="select-reel-music"
                            value={reelMusicMood}
                            onChange={(val) => {
                              audioPreviewCtrlRef.current?.stopAll();
                              setReelMusicMood(
                                val as 'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano',
                              );
                            }}
                            options={[
                              { value: 'auto', label: 'Auto (rubro)', subtitle: `Resuelve a ${resolvedMusicTrack.label}`, recommended: true },
                              { value: 'corporate_pop', label: 'Pop Corporativo', subtitle: '118 BPM moderno' },
                              { value: 'upbeat_acoustic', label: 'Acústico', subtitle: 'Cercano comercial' },
                              { value: 'warm_inspiring', label: 'Inspirador', subtitle: 'Piano + cuerdas cálidas' },
                              { value: 'clean_piano', label: 'Piano Pro', subtitle: 'Limpio institucional' },
                            ]}
                          />
                          <button
                            type="button"
                            onClick={handlePreviewMusic}
                            data-testid="btn-preview-music"
                            title={`Escuchar muestra de ${resolvedMusicTrack.label} antes de generar (0 créditos)`}
                            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-xl border text-[10.5px] font-bold cursor-pointer transition shrink-0 ${
                              audioPreviewMode === 'music'
                                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'border-[#0176D3]/30 bg-[#EEF5FC] text-[#0176D3] hover:bg-[#DCEBFB]'
                            }`}
                          >
                            {audioPreviewMode === 'music' ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Music className="w-3.5 h-3.5" />
                            )}
                            {audioPreviewMode === 'music' ? 'Parar música' : 'Escuchar música'}
                          </button>
                        </div>

                        {/* Mixed Voice + Background Music Preview Bar with Volume Balance Slider (0 credits!) */}
                        <div
                          data-testid="audio-mix-preview-bar"
                          className="rounded-xl border border-[#C6DEF7] bg-[#F5F9FE] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={previewingMix || previewingVoice}
                              onClick={handlePreviewVoiceWithMusic}
                              data-testid="btn-preview-mix"
                              title="Escuchar voz locutada con la música de fondo antes de generar (0 créditos, no exporta)"
                              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-[11px] font-bold cursor-pointer transition shadow-xs disabled:opacity-55 ${
                                audioPreviewMode === 'mix'
                                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                  : 'bg-[#032D60] hover:bg-[#0176D3] text-white'
                              }`}
                            >
                              {previewingMix ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : audioPreviewMode === 'mix' ? (
                                <Square className="w-3 h-3 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current" />
                              )}
                              {audioPreviewMode === 'mix' ? 'Parar mezcla' : 'Escuchar voz + música'}
                            </button>
                            <span className="text-[10px] font-semibold text-emerald-700">
                              0 cr. · Sin exportar
                            </span>
                          </div>

                          <div className="flex items-center gap-2 min-w-[165px] flex-1 sm:flex-initial justify-end">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#0176D3] shrink-0" />
                            <label
                              htmlFor="slider-music-mix-volume"
                              className="text-[10px] font-bold text-[#032D60] shrink-0"
                            >
                              Música
                            </label>
                            <input
                              id="slider-music-mix-volume"
                              data-testid="slider-music-mix-volume"
                              type="range"
                              min={5}
                              max={55}
                              step={1}
                              value={Math.round(musicMixVolume * 100)}
                              onChange={(e) => handleMusicMixVolumeChange(Number(e.target.value))}
                              className="w-24 accent-[#0176D3] cursor-pointer"
                            />
                            <span className="text-[10px] font-extrabold text-[#0176D3] w-8 text-right tabular-nums">
                              {Math.round(musicMixVolume * 100)}%
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Commercial Summary Strip right above Generate CTA: Brand · Format · Duration · Credits */}
              <div
                data-testid="generate-summary-bar"
                className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#032D60]">
                    {activeBrandKit?.logo_url || activeBrandKit?.logo_white_url ? (
                      <img
                        src={activeBrandKit.logo_url || activeBrandKit.logo_white_url || ''}
                        alt={activeBrandKit.name}
                        className="h-4 max-w-[68px] object-contain shrink-0"
                      />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: activeBrandKit?.primary_color || '#0176D3' }}
                      />
                    )}
                    {activeBrandKit?.name || overview.company.name}
                  </span>
                  {activeBrandKit && !activeBrandKit.logo_url && !activeBrandKit.logo_white_url && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                      Sin logo
                    </span>
                  )}
                  <span className="text-slate-300">·</span>
                  <span className="font-semibold text-slate-700">
                    {format === 'reel_9_16'
                      ? 'Reel 9:16 (1080 × 1920 Full HD)'
                      : `${overview.credit_costs[format].label} (${overview.credit_costs[format].dimensions})`}
                  </span>
                  {format === 'reel_9_16' && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#EEF5FC] text-[#0176D3] font-bold">
                        {reelDuration} s
                      </span>
                    </>
                  )}
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#032D60] text-white font-extrabold shrink-0">
                  {effectiveCreditCost(format)} créditos
                </span>
              </div>

              {/* Paso 2: Guided Pre-Generation Readiness Checklist (green/red + inline fixes + Generate lock) */}
              <PreGenerationChecklist
                readiness={preGenReadiness}
                checkingServices={checkingServices}
                allowProceedWithRed={allowProceedWithRed}
                onToggleAllowProceedWithRed={setAllowProceedWithRed}
                onAction={handleReadinessAction}
                onRecheckServices={() => runServicesHealthCheck(true)}
              />

              <div className="space-y-2">
                {format === 'reel_9_16' && (
                  <button
                    type="button"
                    disabled={planningPreview || generating || !topic.trim()}
                    onClick={handlePlanReelPreview}
                    data-testid="btn-plan-reel-preview"
                    className="w-full h-9 rounded-xl border border-[#0176D3]/35 bg-[#EEF5FC] hover:bg-[#DCEBFB] text-[#032D60] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 transition"
                  >
                    {planningPreview ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0176D3]" />
                        Buscando tomas verificadas y armando guion (0 cr.)…
                      </>
                    ) : (
                      <>
                        <Film className="w-3.5 h-3.5 text-[#0176D3]" />
                        {preExportPlan
                          ? `Actualizar guion y escenas (${reelDuration} s · 0 cr.)`
                          : `Previsualizar guion y escenas (${reelDuration} s · 0 cr.)`}
                      </>
                    )}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={
                    generating ||
                    !viewer.can_generate ||
                    !canLaunchGenerate ||
                    (!qEval.isUnlimited && qEval.remaining < effectiveCreditCost(format))
                  }
                  data-testid="creative-generate-btn"
                  title={
                    !canLaunchGenerate
                      ? `Completa los ${preGenReadiness.redCount} punto(s) en rojo o marca la casilla de confirmación para generar`
                      : undefined
                  }
                  className="w-full h-10 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed shadow-sm"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {format === 'reel_9_16'
                        ? 'Creando guión y despachando Reel Full HD 1080×1920…'
                        : 'Componiendo arte luminoso con fotografía real y pasando QA…'}
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />{' '}
                      {format === 'reel_9_16' && !overview.worker_configured
                        ? 'Generar Portada + Guión Reel 9:16'
                        : format === 'reel_9_16'
                          ? preExportPlan
                            ? `Confirmar y generar reel (${reelDuration} s · ${effectiveCreditCost(format)} cr.)`
                            : `Generar reel (${reelDuration} s · ${effectiveCreditCost(format)} cr.)`
                          : `Generar ${overview.credit_costs[format].label} (${effectiveCreditCost(format)} cr.)`}
                    </>
                  )}
                </button>
              </div>

              {!qEval.isUnlimited && qEval.remaining < effectiveCreditCost(format) && (
                <p className="text-[11px] font-semibold text-rose-600 text-center">
                  Créditos insuficientes este mes ({qEval.remaining} disponibles). Solicita recarga o ampliación de plan.
                </p>
              )}
            </form>

            {/* Right Live Preview & Actions Stage — Sticky vertical 9:16 preview + structured script on laptop */}
            <div className="lg:col-span-6 lg:sticky lg:top-4 rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 flex flex-col gap-3.5 shadow-xs">
              {activeBrandKit && !activeBrandKit.logo_url && !activeBrandKit.logo_white_url && (
                <div
                  data-testid="missing-brand-logo-alert"
                  className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-amber-950"
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-amber-950">
                        {activeBrandKit.name} todavía no tiene logo oficial cargado
                      </p>
                      <p className="text-[10.5px] text-amber-800 leading-snug mt-0.5">
                        Agrégalo antes de exportar para mostrar tu logo oficial en la apertura y la tarjeta final (si exportas sin logo, se mostrará solo el nombre de la marca).
                      </p>
                    </div>
                  </div>
                  {viewer.can_admin && (
                    <button
                      type="button"
                      data-testid="btn-add-missing-brand-logo"
                      onClick={() => setEditingKit(activeBrandKit)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer shrink-0 shadow-xs"
                    >
                      <Upload className="w-3.5 h-3.5" /> Agregar logo
                    </button>
                  )}
                </div>
              )}
              {preExportPlan && format === 'reel_9_16' && (
                <div
                  data-testid="pre-export-storyboard-preview"
                  className="rounded-2xl border-2 border-[#0176D3]/35 bg-[#F8FBFF] p-3.5 space-y-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#C6DEF7]/80">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-[#0176D3] text-white text-[9.5px] font-extrabold">
                          Vista previa antes de exportar (0 cr.)
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[#032D60] text-[9.5px] font-bold">
                          {preExportPlan.requested_duration_s} s · {preExportPlan.brief.reel_script?.scenes?.length || 0} escenas
                        </span>
                        {preExportPlan.scenes_needing_review > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[9.5px] font-extrabold">
                            {preExportPlan.scenes_needing_review} escena(s) requieren revisión
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9.5px] font-extrabold">
                            ✓ Todas las escenas verificadas
                          </span>
                        )}
                      </div>
                      <h3 className="text-xs font-black text-[#032D60] mt-1">
                        Guion y escenas que entrarán al MP4 ({preExportPlan.brand_kit.name})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreExportPlan(null)}
                      className="text-[10.5px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Ocultar plan
                    </button>
                  </div>

                  {preExportPlan.preview_qa && (
                    <div
                      data-testid="pre-export-qa-gate-banner"
                      className={`rounded-xl border p-3 space-y-1.5 text-[11px] ${
                        preExportPlan.preview_qa.passed
                          ? (preExportPlan.preview_qa.warnings_es?.length || 0) > 0
                            ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                            : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                          : 'border-rose-300 bg-rose-50 text-rose-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold">
                          {preExportPlan.preview_qa.passed
                            ? `Control de calidad previo: ${preExportPlan.preview_qa.score}/100`
                            : `Requiere ajuste antes de exportar (${preExportPlan.preview_qa.score}/100)`}
                        </span>
                        {typeof preExportPlan.preview_qa.vision_cost_usd === 'number' && (
                          <span className="text-[10px] font-semibold opacity-80">
                            Visión: ${preExportPlan.preview_qa.vision_cost_usd.toFixed(4)} USD · caché:{' '}
                            {preExportPlan.preview_qa.cache_hits || 0}
                          </span>
                        )}
                      </div>
                      {preExportPlan.preview_qa.spanish_summary && (
                        <p className="text-[10.5px] leading-snug">{preExportPlan.preview_qa.spanish_summary}</p>
                      )}
                      {Array.isArray(preExportPlan.preview_qa.blocking_reasons_es) &&
                        preExportPlan.preview_qa.blocking_reasons_es.length > 0 && (
                          <ul className="list-disc pl-4 space-y-0.5 text-[10.5px] font-semibold text-rose-900">
                            {preExportPlan.preview_qa.blocking_reasons_es.map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        )}
                      {Array.isArray(preExportPlan.preview_qa.warnings_es) &&
                        preExportPlan.preview_qa.warnings_es.length > 0 && (
                          <ul className="list-disc pl-4 space-y-0.5 text-[10.5px] text-amber-900">
                            {preExportPlan.preview_qa.warnings_es.map((warn, idx) => (
                              <li key={idx}>{warn}</li>
                            ))}
                          </ul>
                        )}
                    </div>
                  )}

                  {preExportPlan.missing_product_capture && (
                    <div
                      data-testid="missing-product-capture-alert"
                      className="rounded-xl border border-amber-400 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-amber-950"
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-extrabold text-amber-950">
                            {preExportPlan.missing_product_capture_message || 'Falta captura o grabación del producto'}
                          </p>
                          <p className="text-[10.5px] text-amber-900 leading-snug mt-0.5">
                            Tu brief pide mostrar la interfaz o grabación real del producto. Sube o asigna tu captura/video a la escena marcada antes de exportar para evitar pantallas genéricas.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="btn-upload-missing-capture"
                        onClick={() => {
                          const missingScene = preExportPlan.brief.reel_script?.scenes?.find(
                            (s) => s.planned_media?.source === 'missing_product_capture' || s.media_requirement === 'real_screen_capture',
                          );
                          setScenePickerTargetIndex(null);
                          setPreExportPickerSceneIndex(missingScene?.index || 3);
                          setMediaPickerOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10.5px] font-bold cursor-pointer shrink-0 shadow-xs"
                      >
                        <Upload className="w-3.5 h-3.5" /> Asignar captura / grabación
                      </button>
                    </div>
                  )}

                  {preExportPlan.mentioned_duration_s && preExportPlan.mentioned_duration_s !== preExportPlan.requested_duration_s && (
                    <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 flex items-center justify-between gap-2 text-[10.5px] text-sky-950">
                      <span>
                        Tu brief menciona <strong>{preExportPlan.mentioned_duration_s} s</strong>, pero seleccionaste <strong>{preExportPlan.requested_duration_s} s</strong>.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setReelDuration(preExportPlan.mentioned_duration_s!);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#0176D3] text-white text-[10px] font-bold cursor-pointer shrink-0"
                      >
                        Cambiar a {preExportPlan.mentioned_duration_s} s
                      </button>
                    </div>
                  )}

                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {(preExportPlan.brief.reel_script?.scenes || []).map((sc) => {
                      const pm = sc.planned_media;
                      const isMissing = pm?.source === 'missing_product_capture';
                      const needsReview = Boolean(pm?.needs_review);
                      const thumbUrl = pm?.preview_thumbnail_url || (pm?.media_type === 'image' ? pm.url : null);
                      return (
                        <div
                          key={`pre-${sc.index}`}
                          data-testid={`preexport-scene-card-${sc.index}`}
                          className={`rounded-xl border p-2.5 flex items-start gap-2.5 bg-white ${
                            isMissing
                              ? 'border-amber-400 bg-amber-50/40'
                              : needsReview
                                ? 'border-amber-300 bg-amber-50/25'
                                : 'border-slate-200/90'
                          }`}
                        >
                          <div className="w-20 h-14 rounded-lg overflow-hidden border border-slate-200 bg-slate-900 shrink-0 relative flex items-center justify-center">
                            {thumbUrl ? (
                              <img src={thumbUrl} alt={pm?.label || `Escena ${sc.index}`} className="w-full h-full object-cover" />
                            ) : isMissing ? (
                              <div className="w-full h-full bg-amber-100 flex flex-col items-center justify-center text-amber-800 p-1 text-center">
                                <AlertTriangle className="w-4 h-4 mb-0.5" />
                                <span className="text-[8px] font-extrabold leading-tight">Falta captura</span>
                              </div>
                            ) : (
                              <div className="w-full h-full bg-slate-100 flex flex-col items-center justify-center text-slate-500 p-1 text-center">
                                <Film className="w-4 h-4 mb-0.5" />
                                <span className="text-[8px] font-bold leading-tight">Revisar</span>
                              </div>
                            )}
                            {pm?.media_type === 'video' && thumbUrl && (
                              <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-slate-950/80 text-white text-[8px] font-bold">
                                HD
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <div className="flex flex-wrap items-center gap-1 min-w-0">
                                <span className="text-[10px] font-black text-[#032D60] uppercase">Escena {sc.index}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    isMissing
                                      ? 'bg-amber-200 text-amber-950'
                                      : needsReview
                                        ? 'bg-amber-100 text-amber-900'
                                        : pm?.source === 'user_assigned_media'
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-[#EEF5FC] text-[#0176D3]'
                                  }`}
                                >
                                  {isMissing
                                    ? 'Falta captura o grabación del producto'
                                    : needsReview
                                      ? 'Requiere revisión'
                                      : pm?.source === 'user_assigned_media'
                                        ? 'Captura / archivo asignado'
                                        : pm?.source === 'pexels_live_video'
                                          ? 'Pexels HD ✓'
                                          : pm?.source === 'pexels_live_photo'
                                            ? 'Foto Pexels ✓'
                                            : pm?.source === 'pixabay_live_photo'
                                              ? 'Foto Pixabay ✓'
                                              : 'Pixabay HD ✓'}
                                </span>
                                {rewritingSceneIndex === sc.index && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-100 text-[#0176D3] text-[9px] font-bold">
                                    <Loader2 className="w-2.5 h-2.5 animate-spin" /> Reescribiendo frase…
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                data-testid={`btn-preexport-scene-media-${sc.index}`}
                                onClick={() => {
                                  setScenePickerTargetIndex(null);
                                  setPreExportPickerSceneIndex(sc.index);
                                  setMediaPickerOpen(true);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-[#F8FAFC] hover:border-[#0176D3] text-[9.5px] font-bold text-[#032D60] cursor-pointer shrink-0"
                              >
                                <ImageIcon className="w-2.5 h-2.5" />
                                {isMissing ? 'Subir / elegir' : 'Cambiar'}
                              </button>
                            </div>
                            <p className="text-[10.5px] font-semibold text-slate-800 leading-snug">
                              <strong className="text-[#0176D3]">Se dirá:</strong> «{sc.narration}»
                            </p>
                            <p className="text-[10px] text-slate-600 leading-snug">
                              <strong className="text-slate-700">Acción visual:</strong>{' '}
                              {sc.subject ? `${sc.subject} · ` : ''}
                              {sc.action || sc.visual_cue}
                            </p>
                            {pm?.label && !isMissing && (
                              <p className="text-[9.5px] text-slate-500 truncate">
                                Recurso: <span className="font-semibold text-slate-700">{pm.label}</span>
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-xl bg-[#032D60] text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <div className="min-w-0">
                      <span className="text-[9px] uppercase font-bold tracking-wide text-sky-300 block">
                        Cierre confirmado (CTA)
                      </span>
                      <span className="font-extrabold text-xs">
                        {preExportPlan.brief.cta || studioCta || activeBrandKit?.default_cta || 'Solicite una demo'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={generating || !viewer.can_generate || !canLaunchGenerate}
                      title={
                        !canLaunchGenerate
                          ? `Completa los ${preGenReadiness.redCount} punto(s) en rojo o marca la casilla para generar`
                          : undefined
                      }
                      onClick={() => {
                        const btn = document.querySelector('[data-testid="creative-generate-btn"]') as HTMLButtonElement | null;
                        btn?.click();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0176D3] hover:bg-[#0284C7] text-white text-[10.5px] font-extrabold cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Generar este MP4 ({reelDuration} s)
                    </button>
                  </div>
                </div>
              )}

              {!selectedJob ? (
                <div className="flex-1 min-h-[420px] flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-3">
                  <FormatVectorBadge format={format} active />
                  <h3 className="text-sm font-bold text-[#032D60]">Vista previa en alta definición</h3>
                  <p className="text-xs text-slate-500 max-w-sm">
                    Completa el brief a la izquierda y presiona <strong>Generar</strong> para componer tu pieza con el Brand Kit oficial y pasar la auditoría QA automática.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-[#EEF5FC] text-[#0176D3] text-[10px] font-bold">
                          {overview.credit_costs[selectedJob.format]?.label}
                        </span>
                        {typeof selectedJob.qa_score === 'number' && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              selectedJob.status === 'failed'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {selectedJob.status === 'failed' ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}{' '}
                            QA {selectedJob.qa_score}/100
                          </span>
                        )}
                        {selectedJob.brief_payload?.ai_photo_provider ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                            Portada IA anterior · Usa «Portada / Foto real (0 cr.)»
                          </span>
                        ) : selectedJob.format !== 'brief_copy' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" /> 100% Foto real
                          </span>
                        ) : null}
                      </div>
                      <h3 className="text-sm font-black text-[#032D60] mt-1 truncate">{selectedJob.title}</h3>
                    </div>

                    {/* Smart Destination Buttons (adapts to standalone vs Planning vs Meta!) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedJob.status === 'failed' && (
                        <button
                          type="button"
                          data-testid="btn-dismiss-failed-job"
                          onClick={() => {
                            const nextKitJobs = (overview?.jobs || []).filter(
                              (j) => !activeBrandKit?.id || j.brand_kit_id === activeBrandKit.id,
                            );
                            setSelectedJob(pickDefaultPreviewJob(nextKitJobs));
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#0176D3] hover:text-[#0176D3] text-slate-700 text-[11px] font-bold cursor-pointer transition"
                        >
                          <X className="w-3.5 h-3.5" /> Limpiar / Nueva pieza
                        </button>
                      )}
                      {selectedJob.status !== 'failed' && selectedJob.format !== 'brief_copy' && viewer.can_generate && selectedJob.status !== 'rendering_video' && (
                        <button
                          type="button"
                          data-testid="btn-repair-cover-studio"
                          onClick={() => {
                            setCoverPhotoDraft('');
                            setCoverFrameSecond(2.4);
                            setCoverStyleDraft((selectedJob.brief_payload?.visual_style as CreativeVisualStyle) || 'auto');
                            setCoverPickerOpen((v) => !v);
                            setLogoEditorOpen(false);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                            coverPickerOpen
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                              : 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" /> Portada / Foto real (0 cr.)
                        </button>
                      )}
                      {selectedJob.status !== 'failed' && selectedJob.format !== 'brief_copy' && viewer.can_generate && selectedJob.status !== 'rendering_video' && (
                        <button
                          type="button"
                          onClick={() => {
                            setLogoPosDraft(selectedJob.brief_payload?.logo_position || 'top-left');
                            setLogoScaleDraft(selectedJob.brief_payload?.logo_scale || 1);
                            setCtaDraft(selectedJob.brief_payload?.cta || activeBrandKit?.default_cta || 'Solicite una demo');
                            setHeadlineDraft(selectedJob.brief_payload?.headline || selectedJob.title || '');
                            setSubheadlineDraft(selectedJob.brief_payload?.subheadline || '');
                            const bList = Array.isArray(selectedJob.brief_payload?.bullets)
                              ? selectedJob.brief_payload.bullets
                              : [];
                            setBulletsDraft([bList[0] || '', bList[1] || '', bList[2] || '']);
                            setLogoEditorOpen((v) => !v);
                            setCoverPickerOpen(false);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                            logoEditorOpen
                              ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
                              : 'border-slate-200 bg-white hover:border-[#0176D3] text-slate-700'
                          }`}
                        >
                          <Palette className="w-3.5 h-3.5" /> Ajustar logo y textos
                        </button>
                      )}
                      {activePreviewUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadUrl(
                              activePreviewUrl,
                              `${selectedJob.format}_${safeSlideIdx + 1}.${isVideoAsset ? 'mp4' : 'jpg'}`,
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" /> {isVideoAsset ? 'Descargar MP4' : 'Descargar HD'}
                        </button>
                      )}
                      {selectedJob.status !== 'failed' && capabilities.hasPlanning && viewer.can_publish && (
                        <button
                          type="button"
                          data-testid="btn-send-creative-to-planning"
                          onClick={() => openPlanningModalForJob(selectedJob)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-bold cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" /> Enviar a Planning
                        </button>
                      )}
                      {selectedJob.status !== 'failed' && capabilities.hasMetaAds && viewer.can_publish && (
                        <button
                          type="button"
                          data-testid="btn-send-creative-to-meta"
                          onClick={() => {
                            if (selectedJob.status === 'rendering_video') {
                              toast('Espera unos segundos a que termine el render del video MP4 antes de enviarlo a Meta Ads.');
                              return;
                            }
                            const handoff = buildCreativeMetaHandoffFromJob(selectedJob);
                            if (handoff && overview?.company.id) {
                              saveCreativeMetaHandoff(overview.company.id, handoff);
                              navigate(
                                `/marketing/planning?tab=analytics&from_creative=${encodeURIComponent(selectedJob.id)}`,
                              );
                            } else {
                              navigate('/marketing/planning?tab=analytics');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EEF5FC] border border-[#C6DEF7] text-[#0176D3] hover:bg-[#DCEBFA] text-[11px] font-bold cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5" /> Meta Ads ($0 extra)
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 0-Credit Real Photo / Real Video-Frame Cover Picker Drawer */}
                  {coverPickerOpen && selectedJob.format !== 'brief_copy' && (
                    <div
                      data-testid="inline-real-cover-picker"
                      className="rounded-xl border border-emerald-200 bg-emerald-50/55 p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-bold text-emerald-950">
                          {selectedJob.format === 'reel_9_16'
                            ? 'Cambiar portada del Reel con fotograma REAL del video o foto real (0 créditos · ~3 s)'
                            : 'Cambiar foto real y estilo luminoso del Flyer (0 créditos · al instante)'}
                        </div>
                        <button
                          type="button"
                          onClick={() => setCoverPickerOpen(false)}
                          className="text-[10.5px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>

                      {selectedJob.format === 'reel_9_16' && (
                        <div className="space-y-1.5">
                          <span className="block text-[10px] font-bold text-emerald-900">
                            Opción A — Extraer fotograma REAL directo de este mismo Reel:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { sec: 1.5, label: 'Escena 1 (1.5s)' },
                              { sec: 2.4, label: 'Escena 1 (2.4s · Rec.)' },
                              { sec: 5.0, label: 'Escena 2 (5.0s)' },
                              { sec: 8.5, label: 'Escena 3 (8.5s)' },
                              { sec: 12.0, label: 'Escena 4 (12.0s)' },
                            ].map((m) => (
                              <button
                                key={m.sec}
                                type="button"
                                onClick={() => {
                                  setCoverFrameSecond(m.sec);
                                  setCoverPhotoDraft('');
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold cursor-pointer transition ${
                                  !coverPhotoDraft && coverFrameSecond === m.sec
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-500'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {selectedJob.format !== 'reel_9_16' && (
                        <div className="space-y-1">
                          <span className="block text-[10px] font-bold text-emerald-900">
                            Estilo luminoso estándar Claude:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {CREATIVE_VISUAL_STYLES.map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => setCoverStyleDraft(st.id)}
                                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition ${
                                  coverStyleDraft === st.id
                                    ? 'border-[#0176D3] bg-[#0176D3] text-white'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-[#0176D3]'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="block text-[10px] font-bold text-emerald-900">
                            {selectedJob.format === 'reel_9_16'
                              ? 'Opción B — O elegir foto propia / foto real en vivo:'
                              : 'Fotografía propia o 100% real de personas (sin caras IA):'}
                          </span>
                          <label className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0176D3] hover:underline cursor-pointer">
                            {uploadingCustomPhoto ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3" />
                            )}
                            Subir foto propia
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              multiple
                              className="hidden"
                              disabled={uploadingCustomPhoto}
                              onChange={(ev) => handleUploadCustomPhoto(ev, 'cover')}
                            />
                          </label>
                        </div>
                        {liveStockConfigured && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              data-testid="live-photo-search-input"
                              value={liveSearchQuery}
                              onChange={(e) => setLiveSearchQuery(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleLivePhotoSearch();
                                }
                              }}
                              placeholder="Buscar otra foto real en Pixabay (ej. pastor, clínica, tienda...)"
                              className="flex-1 h-7 px-2.5 rounded-lg border border-emerald-200 bg-white text-[10.5px] text-slate-800 focus:outline-none focus:border-emerald-600"
                            />
                            <button
                              type="button"
                              disabled={liveSearchLoading}
                              onClick={() => handleLivePhotoSearch(liveSearchQuery || selectedJob.title)}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] font-bold cursor-pointer disabled:opacity-55 shrink-0"
                            >
                              {liveSearchLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                              Buscar
                            </button>
                          </div>
                        )}
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          <button
                            type="button"
                            onClick={() => setCoverPhotoDraft('')}
                            className={`shrink-0 w-16 h-14 rounded-xl border text-[9.5px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                              !coverPhotoDraft
                                ? 'border-emerald-600 bg-emerald-100 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {selectedJob.format === 'reel_9_16' ? 'Del Video' : 'Auto Real'}
                          </button>
                          {customPhotos.map((cp) => (
                            <button
                              key={`cov-own-${cp.path}`}
                              type="button"
                              title={`Foto propia: ${cp.name}`}
                              onClick={() => setCoverPhotoDraft(cp.url)}
                              className={`relative shrink-0 w-16 h-14 rounded-xl overflow-hidden border cursor-pointer transition ${
                                coverPhotoDraft === cp.url
                                  ? 'border-emerald-600 ring-2 ring-emerald-500/40'
                                  : 'border-sky-300 opacity-95 hover:opacity-100'
                              }`}
                            >
                              <img src={cp.url} alt={cp.name} className="w-full h-full object-cover" />
                              <span className="absolute top-0.5 left-0.5 bg-[#0176D3] text-white text-[7.5px] font-extrabold px-1 rounded">
                                Propia
                              </span>
                              <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 text-white text-[8px] font-semibold px-1 py-0.5 truncate">
                                {cp.name}
                              </span>
                            </button>
                          ))}
                          {liveSearchResults.map((item) => (
                            <button
                              key={`cov-live-${item.id}`}
                              type="button"
                              disabled={mirroringPhotoId === item.id}
                              title={`Pixabay · ${item.tags}`}
                              onClick={() => handleSelectLivePhoto(item, 'cover')}
                              className="relative shrink-0 w-16 h-14 rounded-xl overflow-hidden border border-emerald-300 hover:border-emerald-600 cursor-pointer transition"
                            >
                              <img src={item.preview_url} alt={item.tags} className="w-full h-full object-cover" />
                              <span className="absolute top-0.5 left-0.5 bg-emerald-600/90 text-white text-[7.5px] font-extrabold px-1 rounded">
                                En vivo
                              </span>
                              <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 text-white text-[8px] font-semibold px-1 py-0.5 truncate">
                                {item.tags.split(',')[0]?.trim() || 'Real'}
                              </span>
                            </button>
                          ))}
                          {[...CURATED_STOCK_BANK]
                            .sort((a, b) => {
                              const isChurch = /iglesia|church|ministerio|eclesi/i.test(
                                `${selectedJob.title} ${activeBrandKit?.name || ''}`,
                              );
                              const am = isChurch ? a.category === 'church' : a.category !== 'church';
                              const bm = isChurch ? b.category === 'church' : b.category !== 'church';
                              return Number(bm) - Number(am);
                            })
                            .map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                title={st.label}
                                onClick={() => setCoverPhotoDraft(st.src)}
                                className={`relative shrink-0 w-16 h-14 rounded-xl overflow-hidden border cursor-pointer transition ${
                                  coverPhotoDraft === st.src
                                    ? 'border-emerald-600 ring-2 ring-emerald-500/40'
                                    : 'border-slate-200 opacity-90 hover:opacity-100'
                                }`}
                              >
                                <img src={st.src} alt={st.label} className="w-full h-full object-cover" />
                                <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 text-white text-[8px] font-semibold px-1 py-0.5 truncate">
                                  {st.label.replace(/^Iglesia · /, '').split(' / ')[0]}
                                </span>
                              </button>
                            ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-emerald-200/70">
                        <button
                          type="button"
                          disabled={repairingJobId === selectedJob.id}
                          onClick={async () => {
                            await repairSingleJobWithRealPhoto(selectedJob, {
                              customPhotoUrl: coverPhotoDraft || null,
                              frameSecond: coverFrameSecond,
                              visualStyle: coverStyleDraft,
                              seedOffset: variationSeed,
                            });
                            setVariationSeed((v) => v + 1);
                            setCoverPickerOpen(false);
                            await loadOverview(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-55"
                        >
                          {repairingJobId === selectedJob.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          {selectedJob.format === 'reel_9_16'
                            ? 'Aplicar portada real (0 cr.)'
                            : 'Aplicar foto real y estilo (0 cr.)'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Safe Inline Logo + Texts/CTA Editor (0 extra credits!) */}
                  {logoEditorOpen && selectedJob.format !== 'brief_copy' && (
                    <div
                      data-testid="inline-logo-text-editor"
                      className="rounded-xl border border-[#C6DEF7] bg-[#F5F9FE] p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-bold text-[#032D60]">
                          Editar botón CTA, textos del cierre y logo{' '}
                          <span className="font-semibold text-emerald-700">(0 créditos extra)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLogoEditorOpen(false)}
                          className="text-[10.5px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>

                      {/* Editable CTA + Headline + 3 Closing Bullets (0 extra credits) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold text-slate-600">
                            Texto del botón (CTA)
                          </label>
                          <input
                            value={ctaDraft}
                            onChange={(e) => setCtaDraft(e.target.value)}
                            maxLength={46}
                            placeholder="Ej. Solicite una demo"
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                          />
                          <div className="flex flex-wrap gap-1">
                            {['Solicite una demo', 'Llámenos ahora', 'Escríbanos hoy', 'Cotice hoy'].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setCtaDraft(preset)}
                                className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-[#0176D3] text-[9.5px] font-semibold text-slate-600 cursor-pointer"
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[10px] font-bold text-slate-600">
                            Titular principal / cierre
                          </label>
                          <input
                            value={headlineDraft}
                            onChange={(e) => setHeadlineDraft(e.target.value)}
                            maxLength={54}
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                          />
                          <input
                            value={subheadlineDraft}
                            onChange={(e) => setSubheadlineDraft(e.target.value)}
                            maxLength={110}
                            placeholder="Subtítulo breve"
                            className="w-full h-7 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-600"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[0, 1, 2].map((bIdx) => (
                          <div key={bIdx}>
                            <label className="block text-[9.5px] font-bold text-slate-500 mb-0.5">
                              Beneficio #{bIdx + 1}
                            </label>
                            <input
                              value={bulletsDraft[bIdx] || ''}
                              onChange={(e) =>
                                setBulletsDraft((prev) => {
                                  const next = [...prev];
                                  next[bIdx] = e.target.value;
                                  return next;
                                })
                              }
                              maxLength={44}
                              className="w-full h-7 px-2 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-800"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[#C6DEF7]/70">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] font-bold text-slate-500 mr-1">Logo:</span>
                          {(
                            [
                              { id: 'top-left', label: '↖ Izq.' },
                              { id: 'top-center', label: '↑ Centro' },
                              { id: 'top-right', label: '↗ Der.' },
                              { id: 'bottom-left', label: '↙ Abajo Izq.' },
                              { id: 'bottom-right', label: '↘ Abajo Der.' },
                            ] as Array<{ id: LogoPosition; label: string }>
                          ).map((pos) => (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() => setLogoPosDraft(pos.id)}
                              className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition ${
                                logoPosDraft === pos.id
                                  ? 'border-[#0176D3] bg-[#0176D3] text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#0176D3]'
                              }`}
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] font-bold text-slate-500 mr-1">Tamaño:</span>
                          {[
                            { val: 0.85, label: '85%' },
                            { val: 1, label: '100%' },
                            { val: 1.3, label: '130%' },
                            { val: 1.6, label: '160%' },
                          ].map((sz) => (
                            <button
                              key={sz.val}
                              type="button"
                              onClick={() => setLogoScaleDraft(sz.val)}
                              className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition ${
                                Math.abs(logoScaleDraft - sz.val) < 0.05
                                  ? 'border-[#032D60] bg-[#032D60] text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#032D60]'
                              }`}
                            >
                              {sz.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={applyingLogo}
                          onClick={handleApplyLogoAdjustment}
                          className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-bold cursor-pointer disabled:opacity-55"
                        >
                          {applyingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          {selectedJob.format === 'reel_9_16' ? 'Aplicar al Reel (0 cr.)' : 'Aplicar cambios (0 cr.)'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Preview Grid: Generous HD Visual Showcase (7 cols) + Copy/Script/QA (5 cols) */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                    {/* Visual frame */}
                    <div className="md:col-span-7 space-y-2.5">
                      {previewUrls.length > 0 ? (
                        <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-b from-slate-50 to-slate-100/80 p-3 flex flex-col items-center justify-center gap-2.5">
                          <div className="relative inline-flex justify-center w-full">
                            {isVideoAsset ? (
                              <div className="relative w-full max-w-[335px] xl:max-w-[380px] aspect-[9/16] rounded-xl overflow-hidden shadow-lg bg-slate-950 ring-1 ring-slate-900/10">
                                <video
                                  src={activePreviewUrl}
                                  poster={selectedJob.thumbnail_url || undefined}
                                  controls
                                  playsInline
                                  className="w-full h-full object-contain bg-slate-950"
                                />
                                {logoEditorOpen && (
                                  <div
                                    className={`pointer-events-none absolute z-20 px-2.5 py-1 rounded-full border-2 border-dashed border-rose-500 bg-rose-600/85 text-white text-[10px] font-extrabold shadow-md ${
                                      logoPosDraft === 'top-center'
                                        ? 'top-4 left-1/2 -translate-x-1/2'
                                        : logoPosDraft === 'top-right'
                                          ? 'top-4 right-3'
                                          : logoPosDraft === 'bottom-left'
                                            ? 'bottom-12 left-3'
                                            : logoPosDraft === 'bottom-right'
                                              ? 'bottom-12 right-3'
                                              : 'top-4 left-3'
                                    }`}
                                    style={{ transform: `${logoPosDraft === 'top-center' ? 'translateX(-50%) ' : ''}scale(${Math.min(1.25, 0.75 + logoScaleDraft * 0.25)})` }}
                                  >
                                    LOGO ({Math.round(logoScaleDraft * 100)}%)
                                  </div>
                                )}
                              </div>
                            ) : selectedJob.format === 'reel_9_16' && selectedJob.status === 'rendering_video' ? (
                              <div className="relative w-full max-w-[335px] xl:max-w-[380px] aspect-[9/16] rounded-xl overflow-hidden shadow-lg bg-gradient-to-b from-[#F7F8FC] via-white to-[#EEF5FC] ring-1 ring-slate-200 flex flex-col items-center justify-center p-6 text-center gap-4">
                                <div className="w-14 h-14 rounded-2xl bg-[#0176D3]/10 border border-[#0176D3]/25 flex items-center justify-center">
                                  <Loader2 className="w-7 h-7 text-[#0176D3] animate-spin" />
                                </div>
                                <div className="space-y-1.5">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                    100% Video Real · Cero Caras IA
                                  </span>
                                  <h4 className="text-base font-extrabold text-[#032D60] leading-tight">
                                    {selectedJob.title}
                                  </h4>
                                  <p className="text-xs text-slate-600 leading-relaxed">
                                    Renderizando escenas reales en movimiento, voz comercial, subtítulos exactos, portada real del video y cierre luminoso…
                                  </p>
                                </div>
                              </div>
                            ) : selectedJob.format === 'reel_9_16' ? (
                              <div className="relative w-full max-w-[335px] xl:max-w-[380px] aspect-[9/16] rounded-xl overflow-hidden shadow-lg bg-slate-950 ring-1 ring-slate-900/10">
                                <img
                                  src={activePreviewUrl}
                                  alt={selectedJob.title}
                                  className="w-full h-full object-cover"
                                />
                                {logoEditorOpen && (
                                  <div
                                    className={`pointer-events-none absolute z-20 px-2.5 py-1 rounded-full border-2 border-dashed border-rose-500 bg-rose-600/85 text-white text-[10px] font-extrabold shadow-md ${
                                      logoPosDraft === 'top-center'
                                        ? 'top-4 left-1/2 -translate-x-1/2'
                                        : logoPosDraft === 'top-right'
                                          ? 'top-4 right-3'
                                          : logoPosDraft === 'bottom-left'
                                            ? 'bottom-6 left-3'
                                            : logoPosDraft === 'bottom-right'
                                              ? 'bottom-6 right-3'
                                              : 'top-4 left-3'
                                    }`}
                                  >
                                    LOGO ({Math.round(logoScaleDraft * 100)}%)
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="relative inline-block">
                                <img
                                  src={activePreviewUrl}
                                  alt={selectedJob.title}
                                  className="w-full h-auto max-h-[600px] xl:max-h-[660px] object-contain rounded-xl shadow-md mx-auto"
                                />
                                {logoEditorOpen && (
                                  <div
                                    className={`pointer-events-none absolute z-20 px-2.5 py-1 rounded-full border-2 border-dashed border-rose-500 bg-rose-600/85 text-white text-[10px] font-extrabold shadow-md ${
                                      logoPosDraft === 'top-center'
                                        ? 'top-4 left-1/2 -translate-x-1/2'
                                        : logoPosDraft === 'top-right'
                                          ? 'top-4 right-3'
                                          : logoPosDraft === 'bottom-left'
                                            ? 'bottom-4 left-3'
                                            : logoPosDraft === 'bottom-right'
                                              ? 'bottom-4 right-3'
                                              : 'top-4 left-3'
                                    }`}
                                  >
                                    LOGO ({Math.round(logoScaleDraft * 100)}%)
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          {previewUrls.length > 1 && (
                            <div className="w-full max-w-[360px] flex items-center justify-between bg-white border border-slate-200/90 text-[#032D60] px-3 py-1.5 rounded-xl text-[11px] font-bold shadow-xs">
                              <button
                                type="button"
                                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                                disabled={safeSlideIdx === 0}
                                className="p-0.5 text-slate-600 hover:text-[#0176D3] disabled:opacity-35 cursor-pointer"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                              <span>
                                {isVideoAsset
                                  ? `Video MP4 (${safeSlideIdx + 1} / ${previewUrls.length})`
                                  : `Lámina ${safeSlideIdx + 1} / ${previewUrls.length}`}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSlideIdx((i) => Math.min(previewUrls.length - 1, i + 1))}
                                disabled={safeSlideIdx >= previewUrls.length - 1}
                                className="p-0.5 text-slate-600 hover:text-[#0176D3] disabled:opacity-35 cursor-pointer"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-400">
                          <Layers className="w-7 h-7 mx-auto mb-2 opacity-40" />
                          <p className="text-xs font-semibold text-slate-600">Solo texto / Copy IA</p>
                        </div>
                      )}

                      {selectedJob.format === 'reel_9_16' && (
                        <div
                          className={`rounded-xl border p-3 text-[11px] flex items-start gap-2 ${
                            selectedJob.status === 'rendering_video'
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : selectedJob.status === 'failed'
                                ? 'bg-rose-50 border-rose-200 text-rose-900'
                                : 'bg-[#EEF5FC] border-[#C6DEF7] text-[#032D60]'
                          }`}
                        >
                          {selectedJob.status === 'rendering_video' ? (
                            <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0 mt-0.5" />
                          ) : (
                            <Film className="w-4 h-4 text-[#0176D3] shrink-0 mt-0.5" />
                          )}
                          <div>
                            <p className="font-bold">
                              {selectedJob.status === 'rendering_video'
                                ? `Renderizando video 9:16 HD en Google Cloud Run… (${
                                    selectedJob.brief_payload?.duration_seconds === 120
                                      ? '~8–11 min'
                                      : selectedJob.brief_payload?.duration_seconds === 60
                                        ? '~5–7 min'
                                        : selectedJob.brief_payload?.duration_seconds === 30
                                          ? '~3–4 min'
                                          : '~1–2 min'
                                  })`
                                : selectedJob.status === 'failed'
                                  ? 'Error en render de video (créditos reembolsados)'
                                  : isVideoAsset
                                    ? 'Video Reel 9:16 HD listo con voz comercial y música (-14 LUFS)'
                                    : overview.worker_configured
                                      ? 'Render Remotion HD conectado en nube'
                                      : 'Paquete Reel 9:16 listo (Portada HD + Guión cronometrado)'}
                            </p>
                            <p className="text-[10.5px] opacity-80">
                              {selectedJob.status === 'rendering_video'
                                ? 'Generando voz comercial centroamericana, subtítulos karaoke, música 118 BPM y tablet 3D. Esta vista se actualizará sola.'
                                : selectedJob.status === 'failed'
                                  ? selectedJob.error_message || 'Intenta generar nuevamente en unos segundos.'
                                  : isVideoAsset
                                    ? 'Puedes reproducirlo arriba, descargarlo en MP4 o enviarlo directo a Social Planning / Meta Ads ($0 extra).'
                                    : overview.worker_configured
                                      ? 'El video .mp4 con voz, música y SFX aparecerá aquí automáticamente al terminar.'
                                      : 'Portada 1080×1920 y guión comercial listos. Al conectar el Worker Remotion Cloud (Fase 2), el .mp4 se renderiza 100% solo.'}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right detail column: Copy, Reel script, QA checks */}
                    <div className="md:col-span-5 space-y-3 text-xs">
                      <div className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#032D60]">Copy listo (FB / IG / Meta)</span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(selectedJob.brief_payload?.social_caption || '', 'Copy')}
                            className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                          >
                            <Copy className="w-3 h-3" /> Copiar
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-700 whitespace-pre-line leading-relaxed max-h-40 overflow-y-auto">
                          {selectedJob.brief_payload?.social_caption}
                        </p>
                      </div>

                      {selectedJob.brief_payload?.video_metadata && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                            {selectedJob.brief_payload.video_metadata.width} × {selectedJob.brief_payload.video_metadata.height} Full HD · {selectedJob.brief_payload.video_metadata.aspect_ratio}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#EEF5FC] text-[#0176D3] font-bold">
                            Objetivo: {selectedJob.brief_payload.duration_seconds || 15} s
                          </span>
                          <span
                            data-testid="real-mp4-duration-badge"
                            className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold"
                          >
                            Duración real: {selectedJob.brief_payload.video_metadata.duration_s} s
                          </span>
                        </div>
                      )}

                      {selectedJob.brief_payload?.reel_script?.scenes && (
                        <div
                          data-testid="reel-storyboard-preview"
                          className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-bold text-[#032D60]">
                                Guión y escenas ({selectedJob.brief_payload.reel_script.estimated_duration_s}s)
                              </span>
                              <span className="px-1.5 py-0.5 rounded-full bg-white border border-slate-200 text-[9px] font-bold text-slate-600">
                                {sceneEditMode === 'auto' ? 'Automático' : 'Ajuste por escena'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {selectedJob.format === 'reel_9_16' && viewer.can_generate && selectedJob.status !== 'rendering_video' && (
                                <button
                                  type="button"
                                  data-testid="btn-toggle-scene-editor"
                                  onClick={() => setSceneEditMode((m) => (m === 'auto' ? 'custom' : 'auto'))}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold cursor-pointer transition ${
                                    sceneEditMode === 'custom'
                                      ? 'border-[#0176D3] bg-[#0176D3] text-white'
                                      : 'border-slate-200 bg-white text-[#032D60] hover:border-[#0176D3]'
                                  }`}
                                >
                                  <SlidersHorizontal className="w-3 h-3" />
                                  {sceneEditMode === 'custom' ? 'Ver resumen' : 'Ajustar escenas'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyText(
                                    selectedJob.brief_payload.reel_script!.scenes
                                      .map((s) => `${s.index}. ${s.narration}`)
                                      .join('\n'),
                                    'Guión',
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#0176D3] hover:underline cursor-pointer"
                              >
                                <Copy className="w-3 h-3" /> Copiar
                              </button>
                            </div>
                          </div>

                          {/* Word-synced Motion Cues summary strip (e.g., Calendario -> "cierre", Ventas -> Administración) */}
                          {Array.isArray(selectedJob.brief_payload.motion_cues) &&
                            selectedJob.brief_payload.motion_cues.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                                <span className="font-bold text-[#032D60]">Sincronizado a voz:</span>
                                {selectedJob.brief_payload.motion_cues.map((cue) => (
                                  <span
                                    key={cue.id}
                                    className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold"
                                  >
                                    {cue.title} → «{cue.trigger_word}»
                                  </span>
                                ))}
                              </div>
                            )}

                          {/* Apertura / Hook */}
                          <div className="rounded-lg bg-[#EEF5FC]/80 border border-[#C6DEF7] p-2 space-y-0.5">
                            <span className="text-[9.5px] font-extrabold uppercase tracking-wide text-[#0176D3]">
                              Apertura / Gancho
                            </span>
                            <p className="text-[11px] font-black text-[#032D60]">
                              {selectedJob.brief_payload.reel_script.hook_overlay?.[0] || selectedJob.brief_payload.headline}
                            </p>
                          </div>

                          {/* Escenas: Qué se verá, Qué se dirá + Per-Scene Controls in 'custom' mode */}
                          <div
                            className={`space-y-2 overflow-y-auto pr-1 ${
                              sceneEditMode === 'custom' ? 'max-h-[420px]' : 'max-h-60'
                            }`}
                          >
                            {selectedJob.brief_payload.reel_script.scenes.map((sc, sIdx) => {
                              const auditRow = selectedJob.brief_payload.scene_media_audit?.[sIdx];
                              const draft = sceneDrafts[sIdx];
                              const sceneOverrideMedia = sceneMediaOverridesDraft.find(
                                (o) => Number(o.slot) === Number(sc.index),
                              );
                              const entranceLabel =
                                sc.visual_entrance === 'fade'
                                  ? 'Aparición suave'
                                  : sc.visual_entrance === 'highlight'
                                    ? 'Realce'
                                    : 'Deslizamiento';
                              const sfxId = (draft?.sfx?.sfx_id || sc.sfx?.sfx_id || 'click') as CommercialSfxId;
                              const sfxEnabled = draft ? draft.sfx.enabled !== false && sfxId !== 'none' : sc.sfx?.enabled !== false;

                              return (
                                <div
                                  key={sc.index}
                                  data-testid={`scene-card-${sc.index}`}
                                  className="bg-white rounded-lg border border-slate-200/80 p-2 space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                                      <span className="text-[9.5px] font-extrabold text-[#032D60] uppercase shrink-0">
                                        Escena {sc.index}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[8.5px] font-bold">
                                        {entranceLabel}
                                      </span>
                                      {sfxEnabled && sfxId !== 'none' && (
                                        <button
                                          type="button"
                                          title="Escuchar efecto asignado (0 cr.)"
                                          onClick={() => handlePreviewSfx(sfxId, draft?.sfx?.volume ?? sc.sfx?.volume ?? 0.72)}
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#EEF5FC] text-[#0176D3] hover:bg-[#DCEBFB] text-[8.5px] font-bold cursor-pointer"
                                        >
                                          <Volume2 className="w-2.5 h-2.5" />
                                          {COMMERCIAL_SFX_LIBRARY[sfxId]?.label || sfxId}
                                        </button>
                                      )}
                                    </div>
                                    {sceneOverrideMedia ? (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold truncate max-w-[140px]">
                                        Clip elegido
                                      </span>
                                    ) : auditRow ? (
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-semibold truncate max-w-[145px]">
                                        {auditRow.selected_source === 'user_assigned_media'
                                          ? 'Recurso elegido'
                                          : auditRow.selected_source === 'pixabay_live'
                                            ? 'Pixabay HD'
                                            : auditRow.selected_source === 'approved_brand_media'
                                              ? 'Recurso de marca'
                                              : 'Catálogo verificado'}
                                      </span>
                                    ) : null}
                                  </div>

                                  {sceneEditMode === 'custom' && draft ? (
                                    <div className="space-y-2 pt-1 border-t border-slate-100">
                                      <div className="flex items-center justify-between gap-1.5">
                                        <span className="text-[9.5px] font-bold text-slate-500">
                                          Clip o foto de esta escena
                                        </span>
                                        <button
                                          type="button"
                                          data-testid={`btn-scene-media-${sc.index}`}
                                          onClick={() => {
                                            setScenePickerTargetIndex(sc.index);
                                            setMediaPickerOpen(true);
                                          }}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-[#F8FAFC] hover:border-[#0176D3] text-[9.5px] font-bold text-[#032D60] cursor-pointer"
                                        >
                                          <ImageIcon className="w-2.5 h-2.5" />
                                          {sceneOverrideMedia ? 'Cambiar clip' : 'Elegir clip/foto'}
                                        </button>
                                      </div>

                                      <textarea
                                        rows={2}
                                        value={draft.narration}
                                        onChange={(e) =>
                                          setSceneDrafts((prev) =>
                                            prev.map((row, rIdx) =>
                                              rIdx === sIdx ? { ...row, narration: e.target.value } : row,
                                            ),
                                          )
                                        }
                                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-[10.5px] text-slate-800 leading-snug focus:outline-none focus:border-[#0176D3]"
                                      />

                                      {/* Entrance selector pills */}
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="text-[9.5px] font-bold text-slate-500 mr-0.5">Entrada:</span>
                                        {(
                                          [
                                            { id: 'fade', label: 'Aparición suave' },
                                            { id: 'slide', label: 'Deslizamiento' },
                                            { id: 'highlight', label: 'Realce' },
                                          ] as Array<{ id: SceneVisualEntrance; label: string }>
                                        ).map((en) => (
                                          <button
                                            key={en.id}
                                            type="button"
                                            onClick={() =>
                                              setSceneDrafts((prev) =>
                                                prev.map((row, rIdx) =>
                                                  rIdx === sIdx ? { ...row, visual_entrance: en.id } : row,
                                                ),
                                              )
                                            }
                                            className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold cursor-pointer ${
                                              draft.visual_entrance === en.id
                                                ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
                                                : 'border-slate-200 bg-white text-slate-600'
                                            }`}
                                          >
                                            {en.label}
                                          </button>
                                        ))}
                                      </div>

                                      {/* Per-Scene SFX Selector + Audition + Timing Shift + Volume */}
                                      <div className="rounded-lg bg-[#F8FAFC] border border-slate-200/80 p-2 space-y-1.5">
                                        <div className="flex items-center gap-1 min-w-0">
                                          <ModernSelect
                                            className="flex-1 min-w-0"
                                            size="sm"
                                            hideTriggerBadge
                                            testId={`select-scene-sfx-${sc.index}`}
                                            value={draft.sfx.enabled === false ? 'none' : draft.sfx.sfx_id}
                                            onChange={(val) => {
                                              const nextId = val as CommercialSfxId;
                                              setSceneDrafts((prev) =>
                                                prev.map((row, rIdx) =>
                                                  rIdx === sIdx
                                                    ? {
                                                        ...row,
                                                        sfx: {
                                                          ...row.sfx,
                                                          sfx_id: nextId,
                                                          enabled: nextId !== 'none',
                                                        },
                                                      }
                                                    : row,
                                                ),
                                              );
                                            }}
                                            options={[
                                              { value: 'none', label: 'Sin efecto', subtitle: 'Quitar sonido de esta escena' },
                                              { value: 'click', label: 'Clic suave', subtitle: 'Calendario / acción UI' },
                                              { value: 'notification', label: 'Notificación', subtitle: 'Entrada de tarjeta' },
                                              { value: 'transition', label: 'Transición', subtitle: 'Cambio de escena' },
                                              { value: 'confirm', label: 'Confirmación', subtitle: 'Acento positivo / cierre' },
                                            ]}
                                          />
                                          <button
                                            type="button"
                                            disabled={!sfxEnabled || sfxId === 'none'}
                                            onClick={() => handlePreviewSfx(sfxId, draft.sfx.volume ?? 0.72)}
                                            title="Escuchar efecto (0 cr.)"
                                            className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-[#0176D3]/30 bg-white text-[#0176D3] hover:bg-[#EEF5FC] disabled:opacity-40 cursor-pointer shrink-0"
                                          >
                                            <Play className="w-3 h-3 fill-current" />
                                          </button>
                                        </div>

                                        {sfxEnabled && sfxId !== 'none' && (
                                          <div className="space-y-1.5">
                                            <div>
                                              <label className="block text-[9px] font-bold text-slate-500">
                                                Palabra disparadora · desfase (ms)
                                              </label>
                                              <div className="flex items-center gap-1 mt-0.5">
                                                <input
                                                  type="text"
                                                  placeholder="ej. cierre"
                                                  value={draft.sfx.trigger_word || ''}
                                                  onChange={(e) =>
                                                    setSceneDrafts((prev) =>
                                                      prev.map((row, rIdx) =>
                                                        rIdx === sIdx
                                                          ? { ...row, sfx: { ...row.sfx, trigger_word: e.target.value || null } }
                                                          : row,
                                                      ),
                                                    )
                                                  }
                                                  className="flex-1 min-w-0 h-6 px-1.5 rounded border border-slate-200 bg-white text-[10px] text-slate-800"
                                                />
                                                <input
                                                  type="number"
                                                  step={50}
                                                  min={-400}
                                                  max={800}
                                                  value={draft.sfx.offset_ms ?? 0}
                                                  onChange={(e) =>
                                                    setSceneDrafts((prev) =>
                                                      prev.map((row, rIdx) =>
                                                        rIdx === sIdx
                                                          ? { ...row, sfx: { ...row.sfx, offset_ms: Number(e.target.value) || 0 } }
                                                          : row,
                                                      ),
                                                    )
                                                  }
                                                  className="w-14 shrink-0 h-6 px-1 rounded border border-slate-200 bg-white text-[10px] text-center text-slate-800"
                                                />
                                              </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                              <span className="text-[9px] font-bold text-slate-500 shrink-0">Volumen</span>
                                              <input
                                                type="range"
                                                min={10}
                                                max={100}
                                                step={5}
                                                value={Math.round((draft.sfx.volume ?? 0.72) * 100)}
                                                onChange={(e) =>
                                                  setSceneDrafts((prev) =>
                                                    prev.map((row, rIdx) =>
                                                      rIdx === sIdx
                                                        ? {
                                                            ...row,
                                                            sfx: { ...row.sfx, volume: Number(e.target.value) / 100 },
                                                          }
                                                        : row,
                                                    ),
                                                  )
                                                }
                                                className="flex-1 min-w-0 accent-[#0176D3] cursor-pointer"
                                              />
                                              <span className="text-[9px] font-bold text-[#0176D3] w-7 text-right tabular-nums shrink-0">
                                                {Math.round((draft.sfx.volume ?? 0.72) * 100)}%
                                              </span>
                                            </div>
                                          </div>
                                        )}
                                      </div>

                                      {/* Reusable Sequential Animated Focus Border Controls (Auto / Manual / Off) */}
                                      {(() => {
                                        const focusMode = draft.focus_highlight_mode || 'auto';
                                        const focusList = draft.focus_highlights || [];
                                        const brandBorderHex = activeBrandKit?.primary_color || '#BE0429';
                                        const realScreenPreview =
                                          selectedJob?.brief_payload?.workflow_demo?.real_screen_url ||
                                          (selectedJob?.brief_payload?.stock_photo_source === 'custom_upload'
                                            ? selectedJob?.brief_payload?.background_image_url || null
                                            : null);
                                        const updateSceneFocus = (
                                          nextMode: FocusHighlightMode,
                                          nextList: SceneFocusHighlight[],
                                        ) => {
                                          setSceneDrafts((prev) =>
                                            prev.map((row, rIdx) =>
                                              rIdx === sIdx
                                                ? {
                                                    ...row,
                                                    focus_highlight_mode: nextMode,
                                                    focus_highlights: nextList,
                                                  }
                                                : row,
                                            ),
                                          );
                                        };
                                        const quickZonePresets: Array<{ label: string; zone: { x: number; y: number; w: number; h: number } }> = [
                                          { label: 'T1', zone: { x: 13.5, y: 15.7, w: 20.0, h: 16.5 } },
                                          { label: 'T2', zone: { x: 35.0, y: 15.7, w: 20.0, h: 16.5 } },
                                          { label: 'T3', zone: { x: 56.2, y: 15.7, w: 20.1, h: 16.5 } },
                                          { label: 'T4', zone: { x: 77.4, y: 15.7, w: 20.1, h: 16.5 } },
                                          { label: 'Centro', zone: { x: 25, y: 34, w: 50, h: 30 } },
                                        ];

                                        return (
                                          <div
                                            data-testid={`scene-focus-controls-${sc.index}`}
                                            className="rounded-lg bg-[#F8FAFC] border border-slate-200/80 p-2 space-y-1.5 overflow-x-hidden"
                                          >
                                            <div className="space-y-1">
                                              <span className="inline-flex items-center gap-1 text-[9.5px] font-extrabold text-[#032D60]">
                                                <span
                                                  className="w-2 h-2 rounded-full shrink-0"
                                                  style={{ backgroundColor: brandBorderHex }}
                                                />
                                                Realce con borde animado
                                              </span>
                                              <div className="grid grid-cols-3 gap-0.5 w-full">
                                                {(
                                                  [
                                                    { id: 'auto', label: 'Automático' },
                                                    { id: 'manual', label: 'Manual' },
                                                    { id: 'off', label: 'Apagado' },
                                                  ] as Array<{ id: FocusHighlightMode; label: string }>
                                                ).map((m) => (
                                                  <button
                                                    key={m.id}
                                                    type="button"
                                                    data-testid={`btn-focus-mode-${sc.index}-${m.id}`}
                                                    onClick={() => {
                                                      const seedList =
                                                        m.id === 'manual' && focusList.length === 0
                                                          ? [
                                                              {
                                                                id: `fh_man_s${sc.index}_1`,
                                                                label: 'Zona 1',
                                                                scene_index: sc.index,
                                                                order: 1,
                                                                zone: { x: 35, y: 16, w: 20, h: 17 },
                                                                trigger_word: null,
                                                                start_offset_ms: null,
                                                                zoom_pan: Boolean(realScreenPreview),
                                                                border_style: 'trace_glow' as const,
                                                                enabled: true,
                                                                source: 'manual' as const,
                                                              },
                                                            ]
                                                          : focusList;
                                                      updateSceneFocus(m.id, m.id === 'off' ? [] : seedList);
                                                    }}
                                                    className={`px-1 py-0.5 rounded text-[8px] font-bold border text-center truncate cursor-pointer ${
                                                      focusMode === m.id
                                                        ? 'border-[#0176D3] bg-[#EEF5FC] text-[#0176D3]'
                                                        : 'border-slate-200 bg-white text-slate-600'
                                                    }`}
                                                  >
                                                    {m.label}
                                                  </button>
                                                ))}
                                              </div>
                                            </div>

                                            {focusMode === 'auto' && (
                                              <div className="flex flex-wrap items-center gap-1">
                                                {focusList.length > 0 ? (
                                                  focusList.map((fh, fhIdx) => (
                                                    <span
                                                      key={fh.id || fhIdx}
                                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border text-[8.5px] font-bold text-slate-700"
                                                      style={{ borderColor: `${brandBorderHex}66` }}
                                                    >
                                                      <span style={{ color: brandBorderHex }}>{fhIdx + 1}.</span>
                                                      {fh.label}
                                                      {fh.trigger_word ? (
                                                        <span className="text-slate-400">«{fh.trigger_word}»</span>
                                                      ) : null}
                                                    </span>
                                                  ))
                                                ) : (
                                                  <span className="text-[8.5px] text-slate-500">
                                                    Automático resalta el elemento visible cuando la voz lo menciona (color del Brand Kit).
                                                  </span>
                                                )}
                                              </div>
                                            )}

                                            {focusMode === 'manual' && (
                                              <div className="space-y-2">
                                                {realScreenPreview && focusList.length > 0 && (
                                                  <div
                                                    className="relative w-full rounded-md overflow-hidden border border-slate-300 bg-slate-900 cursor-crosshair select-none"
                                                    title="Haz clic sobre la captura para centrar el último marco en esa zona"
                                                    onClick={(e) => {
                                                      const rect = e.currentTarget.getBoundingClientRect();
                                                      if (!rect.width || !rect.height) return;
                                                      const clickX = ((e.clientX - rect.left) / rect.width) * 100;
                                                      const clickY = ((e.clientY - rect.top) / rect.height) * 100;
                                                      const targetIdx = focusList.length - 1;
                                                      const nextList = focusList.map((item, idx) => {
                                                        if (idx !== targetIdx) return item;
                                                        const nx = Math.max(0, Math.min(100 - item.zone.w, Number((clickX - item.zone.w / 2).toFixed(1))));
                                                        const ny = Math.max(0, Math.min(100 - item.zone.h, Number((clickY - item.zone.h / 2).toFixed(1))));
                                                        return { ...item, source: 'manual' as const, zone: { ...item.zone, x: nx, y: ny } };
                                                      });
                                                      updateSceneFocus('manual', nextList);
                                                    }}
                                                  >
                                                    <img
                                                      src={realScreenPreview}
                                                      alt="Vista previa de zonas de realce"
                                                      className="w-full h-auto block opacity-95"
                                                    />
                                                    {focusList.map((fh, fhIdx) => (
                                                      <div
                                                        key={fh.id || fhIdx}
                                                        style={{
                                                          position: 'absolute',
                                                          left: `${fh.zone.x}%`,
                                                          top: `${fh.zone.y}%`,
                                                          width: `${fh.zone.w}%`,
                                                          height: `${fh.zone.h}%`,
                                                          border: `2px solid ${brandBorderHex}`,
                                                          background: `${brandBorderHex}1A`,
                                                          borderRadius: 4,
                                                          pointerEvents: 'none',
                                                        }}
                                                      >
                                                        <span
                                                          style={{
                                                            position: 'absolute',
                                                            top: -11,
                                                            left: 0,
                                                            background: brandBorderHex,
                                                            color: '#FFFFFF',
                                                            fontSize: 8,
                                                            fontWeight: 800,
                                                            padding: '0 4px',
                                                            borderRadius: 3,
                                                            lineHeight: '11px',
                                                          }}
                                                        >
                                                          {fhIdx + 1}
                                                        </span>
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}

                                                {focusList.map((fh, fhIdx) => (
                                                  <div
                                                    key={fh.id || fhIdx}
                                                    className="rounded-md bg-white border border-slate-200 p-1.5 space-y-1.5"
                                                  >
                                                    <div className="flex items-center gap-1">
                                                      <span
                                                        className="w-4 h-4 rounded-full text-[8.5px] font-black text-white inline-flex items-center justify-center shrink-0"
                                                        style={{ backgroundColor: brandBorderHex }}
                                                      >
                                                        {fhIdx + 1}
                                                      </span>
                                                      <input
                                                        type="text"
                                                        value={fh.label}
                                                        placeholder="Etiqueta (ej. Cobrado)"
                                                        onChange={(e) => {
                                                          const nextList = focusList.map((it, i) =>
                                                            i === fhIdx ? { ...it, label: e.target.value, source: 'manual' as const } : it,
                                                          );
                                                          updateSceneFocus('manual', nextList);
                                                        }}
                                                        className="flex-1 min-w-0 h-6 px-1.5 rounded border border-slate-200 text-[9.5px] font-semibold text-slate-800"
                                                      />
                                                      <button
                                                        type="button"
                                                        title="Quitar realce"
                                                        onClick={() => {
                                                          const nextList = focusList.filter((_, i) => i !== fhIdx);
                                                          updateSceneFocus('manual', nextList);
                                                        }}
                                                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                                      >
                                                        <Trash2 className="w-3 h-3" />
                                                      </button>
                                                    </div>

                                                    <div className="flex items-center gap-1">
                                                      <input
                                                        type="text"
                                                        value={fh.trigger_word || ''}
                                                        placeholder="Palabra (ej. por cobrar)"
                                                        onChange={(e) => {
                                                          const nextList = focusList.map((it, i) =>
                                                            i === fhIdx
                                                              ? { ...it, trigger_word: e.target.value || null, source: 'manual' as const }
                                                              : it,
                                                          );
                                                          updateSceneFocus('manual', nextList);
                                                        }}
                                                        className="flex-1 min-w-0 h-6 px-1.5 rounded border border-slate-200 text-[9px] text-slate-700"
                                                      />
                                                      <input
                                                        type="number"
                                                        step={100}
                                                        min={0}
                                                        max={15000}
                                                        placeholder="ms"
                                                        title="Tiempo manual opcional en ms desde inicio de escena"
                                                        value={fh.start_offset_ms ?? ''}
                                                        onChange={(e) => {
                                                          const val = e.target.value === '' ? null : Number(e.target.value);
                                                          const nextList = focusList.map((it, i) =>
                                                            i === fhIdx ? { ...it, start_offset_ms: val, source: 'manual' as const } : it,
                                                          );
                                                          updateSceneFocus('manual', nextList);
                                                        }}
                                                        className="w-14 shrink-0 h-6 px-1 rounded border border-slate-200 text-[9px] text-center text-slate-700"
                                                      />
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-1">
                                                      {quickZonePresets.map((pr) => (
                                                        <button
                                                          key={pr.label}
                                                          type="button"
                                                          onClick={() => {
                                                            const nextList = focusList.map((it, i) =>
                                                              i === fhIdx ? { ...it, zone: { ...pr.zone }, source: 'manual' as const } : it,
                                                            );
                                                            updateSceneFocus('manual', nextList);
                                                          }}
                                                          className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[8px] font-bold text-slate-600 cursor-pointer"
                                                        >
                                                          {pr.label}
                                                        </button>
                                                      ))}
                                                    </div>

                                                    <div className="grid grid-cols-2 gap-1">
                                                      {(
                                                        [
                                                          { k: 'x', lbl: 'X%' },
                                                          { k: 'y', lbl: 'Y%' },
                                                          { k: 'w', lbl: 'An%' },
                                                          { k: 'h', lbl: 'Al%' },
                                                        ] as const
                                                      ).map((axis) => (
                                                        <label key={axis.k} className="block min-w-0">
                                                          <span className="block text-[8px] font-bold text-slate-400">{axis.lbl}</span>
                                                          <input
                                                            type="number"
                                                            step={1}
                                                            min={0}
                                                            max={100}
                                                            value={Math.round(fh.zone[axis.k])}
                                                            onChange={(e) => {
                                                              const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                                              const nextList = focusList.map((it, i) =>
                                                                i === fhIdx
                                                                  ? {
                                                                      ...it,
                                                                      zone: { ...it.zone, [axis.k]: v },
                                                                      source: 'manual' as const,
                                                                    }
                                                                  : it,
                                                              );
                                                              updateSceneFocus('manual', nextList);
                                                            }}
                                                            className="w-full min-w-0 h-5 px-1 rounded border border-slate-200 text-[9px] text-center text-slate-800"
                                                          />
                                                        </label>
                                                      ))}
                                                    </div>

                                                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                                                      <label className="inline-flex items-center gap-1 text-[8.5px] font-bold text-slate-600 cursor-pointer">
                                                        <input
                                                          type="checkbox"
                                                          checked={fh.zoom_pan !== false}
                                                          onChange={(e) => {
                                                            const nextList = focusList.map((it, i) =>
                                                              i === fhIdx
                                                                ? { ...it, zoom_pan: e.target.checked, source: 'manual' as const }
                                                                : it,
                                                            );
                                                            updateSceneFocus('manual', nextList);
                                                          }}
                                                          className="accent-[#0176D3]"
                                                        />
                                                        Zoom y desplazamiento
                                                      </label>
                                                      {fh.zoom_pan !== false && (
                                                        <div className="flex items-center gap-1">
                                                          <input
                                                            type="range"
                                                            min={120}
                                                            max={380}
                                                            step={10}
                                                            value={Math.round((fh.zoom_scale ?? 2.8) * 100)}
                                                            onChange={(e) => {
                                                              const nextList = focusList.map((it, i) =>
                                                                i === fhIdx
                                                                  ? {
                                                                      ...it,
                                                                      zoom_scale: Number(e.target.value) / 100,
                                                                      source: 'manual' as const,
                                                                    }
                                                                  : it,
                                                              );
                                                              updateSceneFocus('manual', nextList);
                                                            }}
                                                            className="w-16 accent-[#0176D3] cursor-pointer"
                                                          />
                                                          <span className="text-[8.5px] font-bold text-[#0176D3] tabular-nums">
                                                            {(fh.zoom_scale ?? 2.8).toFixed(1)}×
                                                          </span>
                                                        </div>
                                                      )}
                                                    </div>
                                                  </div>
                                                ))}

                                                {focusList.length < 4 && (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      const nextOrd = focusList.length + 1;
                                                      const preset = quickZonePresets[Math.min(quickZonePresets.length - 1, nextOrd)]?.zone || {
                                                        x: 35,
                                                        y: 16,
                                                        w: 20,
                                                        h: 17,
                                                      };
                                                      updateSceneFocus('manual', [
                                                        ...focusList,
                                                        {
                                                          id: `fh_man_s${sc.index}_${nextOrd}`,
                                                          label: `Zona ${nextOrd}`,
                                                          scene_index: sc.index,
                                                          order: nextOrd,
                                                          zone: { ...preset },
                                                          trigger_word: null,
                                                          start_offset_ms: null,
                                                          zoom_pan: Boolean(realScreenPreview),
                                                          border_style: 'trace_glow',
                                                          enabled: true,
                                                          source: 'manual',
                                                        },
                                                      ]);
                                                    }}
                                                    className="w-full py-1 rounded border border-dashed border-[#0176D3]/50 bg-white hover:bg-[#EEF5FC] text-[9px] font-bold text-[#0176D3] cursor-pointer"
                                                  >
                                                    + Agregar zona de realce
                                                  </button>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  ) : (
                                    <div className="flex items-start gap-2">
                                      {(sc.planned_media?.preview_thumbnail_url ||
                                        (sc.planned_media?.media_type === 'image' && sc.planned_media?.url)) && (
                                        <img
                                          src={sc.planned_media.preview_thumbnail_url || sc.planned_media.url || ''}
                                          alt={sc.planned_media.label || `Escena ${sc.index}`}
                                          className="w-14 h-10 rounded-md object-cover border border-slate-200 shrink-0 mt-0.5"
                                        />
                                      )}
                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        {sc.planned_media?.needs_review && (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[8.5px] font-extrabold mb-0.5">
                                            <AlertTriangle className="w-2.5 h-2.5" />
                                            {sc.planned_media.review_reason || 'Requiere revisión'}
                                          </span>
                                        )}
                                        <p className="text-[10.5px] text-slate-500 leading-snug">
                                          <strong className="text-slate-700">Se verá:</strong>{' '}
                                          {sc.subject ? `${sc.subject} · ` : ''}
                                          {sc.action || sc.visual_cue}
                                        </p>
                                        <p className="text-[11px] font-semibold text-slate-800 leading-snug">
                                          <strong className="text-[#0176D3]">Se dirá:</strong> «{sc.narration}»
                                        </p>
                                        {Array.isArray(sc.focus_highlights) && sc.focus_highlights.length > 0 && sc.focus_highlight_mode !== 'off' && (
                                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                            <span className="text-[8.5px] font-extrabold text-slate-500">Borde animado:</span>
                                            {sc.focus_highlights.map((fh, fhIdx) => (
                                              <span
                                                key={fh.id || fhIdx}
                                                className="px-1.5 py-0.5 rounded bg-white border text-[8.5px] font-bold text-slate-700"
                                                style={{ borderColor: `${activeBrandKit?.primary_color || '#BE0429'}66` }}
                                              >
                                                {fhIdx + 1}. {fh.label}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* CTA Closing Card + Optional CTA Button SFX Override */}
                          <div className="rounded-lg bg-[#032D60] text-white p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[9px] font-bold uppercase tracking-wide text-sky-300">
                                Cierre / Llamado a la acción
                              </span>
                              {ctaSfxDraft.enabled !== false && ctaSfxDraft.sfx_id !== 'none' && (
                                <button
                                  type="button"
                                  onClick={() => handlePreviewSfx(ctaSfxDraft.sfx_id, ctaSfxDraft.volume ?? 0.74)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[9px] font-bold text-white cursor-pointer"
                                >
                                  <Volume2 className="w-2.5 h-2.5" />
                                  {COMMERCIAL_SFX_LIBRARY[ctaSfxDraft.sfx_id]?.label || 'Confirmación'}
                                </button>
                              )}
                            </div>
                            <p className="text-xs font-extrabold">
                              {selectedJob.brief_payload.cta || activeBrandKit?.default_cta || 'Solicite una demo'}
                            </p>
                            {sceneEditMode === 'custom' && (
                              <div className="pt-1.5 border-t border-white/15 space-y-1.5">
                                <span className="block text-[9px] font-bold text-sky-200">
                                  Efecto sincronizado al aparecer el botón CTA:
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {(
                                    [
                                      { id: 'confirm', label: 'Confirmación' },
                                      { id: 'click', label: 'Clic suave' },
                                      { id: 'notification', label: 'Notificación' },
                                      { id: 'none', label: 'Sin efecto' },
                                    ] as Array<{ id: CommercialSfxId; label: string }>
                                  ).map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() =>
                                        setCtaSfxDraft((prev) => ({
                                          ...prev,
                                          sfx_id: opt.id,
                                          enabled: opt.id !== 'none',
                                        }))
                                      }
                                      className={`px-2 py-0.5 rounded-md text-[9.5px] font-bold cursor-pointer ${
                                        (ctaSfxDraft.enabled === false ? 'none' : ctaSfxDraft.sfx_id) === opt.id
                                          ? 'bg-white text-[#032D60]'
                                          : 'bg-white/10 text-white/85 hover:bg-white/20'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          {sceneEditMode === 'custom' && (
                            <button
                              type="button"
                              disabled={applyingSceneOverrides}
                              data-testid="btn-apply-scene-overrides"
                              onClick={handleApplySceneOverrides}
                              className="w-full h-9 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55 shadow-xs"
                            >
                              {applyingSceneOverrides ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Aplicar ajustes al MP4 (0 cr.)
                            </button>
                          )}
                        </div>
                      )}

                      {selectedJob.qa_report?.checks && (
                        <div
                          data-testid="job-real-qa-report"
                          className="rounded-xl bg-white border border-slate-200/90 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold text-[#032D60]">Auditoría QA automática</p>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                selectedJob.qa_report.passed
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {selectedJob.qa_report.passed ? 'Aprobado' : 'Bloqueado'} · {selectedJob.qa_report.score}/100
                            </span>
                          </div>
                          {selectedJob.qa_report.spanish_summary && (
                            <p className="text-[10.5px] text-slate-600 leading-snug">
                              {selectedJob.qa_report.spanish_summary}
                            </p>
                          )}
                          {Array.isArray(selectedJob.qa_report.blocking_reasons_es) &&
                            selectedJob.qa_report.blocking_reasons_es.length > 0 && (
                              <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 space-y-1">
                                <p className="text-[10px] font-extrabold text-rose-800">Motivos por los que no pasó:</p>
                                <ul className="list-disc pl-4 space-y-0.5 text-[10px] text-rose-900">
                                  {selectedJob.qa_report.blocking_reasons_es.map((r, i) => (
                                    <li key={i}>{r}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          {selectedJob.qa_report.metrics && typeof selectedJob.qa_report.metrics.lufs === 'number' && (
                            <div className="flex flex-wrap gap-1.5 text-[9.5px] font-semibold text-slate-600">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100">
                                Audio: {selectedJob.qa_report.metrics.lufs.toFixed(1)} LUFS
                              </span>
                              {typeof selectedJob.qa_report.metrics.true_peak_dbtp === 'number' && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100">
                                  Pico: {selectedJob.qa_report.metrics.true_peak_dbtp.toFixed(1)} dBTP
                                </span>
                              )}
                              {typeof selectedJob.qa_report.metrics.max_body_silence_s === 'number' && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100">
                                  Pausa máx.: {selectedJob.qa_report.metrics.max_body_silence_s.toFixed(2)} s
                                </span>
                              )}
                            </div>
                          )}
                          {selectedJob.qa_report.cost_summary && (
                            <div className="text-[9.5px] text-slate-500 font-medium">
                              Costo Visión: ${Number(selectedJob.qa_report.cost_summary.total_vision_cost_usd || 0).toFixed(4)} USD ·{' '}
                              {selectedJob.qa_report.cost_summary.api_calls || 0} llamada(s) ·{' '}
                              {selectedJob.qa_report.cost_summary.cache_hits || 0} desde caché
                            </div>
                          )}
                          <div className="space-y-1.5">
                            {selectedJob.qa_report.checks.map((ck) => (
                              <div key={ck.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                                <span className="flex items-center gap-1.5 text-slate-700">
                                  <Check
                                    className={`w-3.5 h-3.5 ${ck.ok ? 'text-emerald-600' : 'text-rose-500'}`}
                                  />
                                  {ck.label}
                                </span>
                                <span className="text-slate-400 font-medium">{ck.detail}</span>
                              </div>
                            ))}
                          </div>

                          {/* Bloque 4: Tabla QA visible frase | qué se ve | ¿coincide? */}
                          {Array.isArray(selectedJob.qa_report.phrase_match_table) &&
                            selectedJob.qa_report.phrase_match_table.length > 0 && (
                              <div
                                data-testid="qa-phrase-match-table"
                                className="pt-2 border-t border-slate-100 space-y-1.5"
                              >
                                <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#032D60]">
                                  Auditoría Voz vs. Imagen (frase por frase)
                                </p>
                                <div className="overflow-x-auto rounded-lg border border-slate-200">
                                  <table className="w-full text-left border-collapse text-[10px]">
                                    <thead>
                                      <tr className="bg-[#142136] text-white">
                                        <th className="px-2 py-1.5 font-bold">Frase</th>
                                        <th className="px-2 py-1.5 font-bold">Qué se ve</th>
                                        <th className="px-2 py-1.5 font-bold text-center whitespace-nowrap">¿Coincide?</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 bg-white">
                                      {selectedJob.qa_report.phrase_match_table.map((row) => (
                                        <tr key={row.n} className="hover:bg-slate-50/70">
                                          <td className="px-2 py-1.5 font-semibold text-slate-800 align-top">
                                            <span className="text-[#0176D3] font-black mr-1">{row.n}.</span>
                                            «{row.phrase}»
                                          </td>
                                          <td className="px-2 py-1.5 text-slate-600 align-top">
                                            {row.seen_es || '—'}
                                          </td>
                                          <td className="px-2 py-1.5 text-center align-top whitespace-nowrap">
                                            {row.matches === true ? (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[9.5px]">
                                                ✓ Sí
                                              </span>
                                            ) : row.matches === false ? (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 font-extrabold text-[9.5px]">
                                                ✕ No
                                              </span>
                                            ) : (
                                              <span className="text-slate-400">—</span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}

                          {selectedJob.qa_report.contact_sheet_url && (
                            <div className="pt-1.5 border-t border-slate-100">
                              <a
                                href={selectedJob.qa_report.contact_sheet_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#0176D3] hover:underline"
                              >
                                Ver hoja de contacto QA (8 fotogramas reales) →
                              </a>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════ TAB 3: PILOTO AUTOMÁTICO ══════════════════════════ */}
        {activeTab === 'autopilot' && rulesDraft && (
          <div className="space-y-5">
            {/* Immutable Financial Guardrail Banner */}
            <div className="rounded-2xl bg-white border border-[#C6DEF7] p-5 flex flex-col sm:flex-row items-center gap-5">
              <AutopilotShieldIllustration />
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black text-[#032D60]">
                    Candado Financiero Inviolable: $0 Extra en Pauta Pagada
                  </h3>
                  <SecurityHelpTip
                    title="Protección de presupuesto Meta Ads"
                    text="El Creative Agent jamás puede crear presupuestos nuevos ni incrementar tu gasto diario en Meta. Solo puede proponer o rotar creativos dentro de conjuntos ya aprobados por ti."
                  />
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Todo nuevo tenant inicia en modo <strong>Apagado</strong>. Recomendamos iniciar en{' '}
                  <strong>Copiloto (Aprobar en 1 clic)</strong> para validar las primeras piezas antes de encender el modo autónomo.
                </p>
              </div>
            </div>

            {/* 3 Mode Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  id: 'off' as const,
                  title: 'Apagado (Manual)',
                  badge: 'Predeterminado',
                  desc: 'Solo genera piezas cuando tú haces clic en el Estudio o en el Radar. Cero automatización en segundo plano.',
                },
                {
                  id: 'copilot' as const,
                  title: 'Copiloto (Aprobar en 1 clic)',
                  badge: 'Recomendado',
                  desc: 'Cuando Meta pida un 9:16 o detecte fatiga, prepara el creativo y lo deja listo/pausado para tu aprobación rápida.',
                },
                {
                  id: 'autonomous' as const,
                  title: 'Autónomo ($0 extra)',
                  badge: 'Avanzado',
                  desc: 'Genera, valida QA ≥ 80% y publica en conjuntos existentes con $0 extra respetando tu tope semanal y de créditos.',
                },
              ].map((m) => {
                const selected = rulesDraft.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!viewer.can_admin}
                    onClick={() => setRulesDraft((r) => (r ? { ...r, mode: m.id } : r))}
                    className={`rounded-2xl border p-4 text-left transition space-y-2 cursor-pointer disabled:opacity-65 ${
                      selected
                        ? 'bg-[#EEF5FC]/70 border-[#0176D3] ring-2 ring-[#0176D3]/15'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-[#032D60]">{m.title}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                          selected ? 'bg-[#0176D3] text-white' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {m.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{m.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Granular Guardrail Controls */}
            <div className="rounded-2xl bg-white border border-slate-200/90 p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
                  <div>
                    <p className="font-bold text-[#032D60]">Tope máximo de piezas por semana</p>
                    <p className="text-[10.5px] text-slate-500">Evita consumir tu cuota mensual en pocos días.</p>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    disabled={!viewer.can_admin}
                    value={rulesDraft.max_assets_per_week}
                    onChange={(e) =>
                      setRulesDraft((r) =>
                        r ? { ...r, max_assets_per_week: Math.max(1, Math.min(50, parseInt(e.target.value || '5', 10) || 5)) } : r,
                      )
                    }
                    className="w-20 h-9 px-2.5 rounded-xl border border-slate-200 bg-white font-bold text-center text-slate-800"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
                  <div>
                    <p className="font-bold text-[#032D60]">Pausar automático al llegar al % de cuota</p>
                    <p className="text-[10.5px] text-slate-500">Reserva un margen final para solicitudes manuales.</p>
                  </div>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    disabled={!viewer.can_admin}
                    value={rulesDraft.pause_at_quota_pct}
                    onChange={(e) =>
                      setRulesDraft((r) =>
                        r ? { ...r, pause_at_quota_pct: Math.max(50, Math.min(100, parseInt(e.target.value || '90', 10) || 90)) } : r,
                      )
                    }
                    className="w-20 h-9 px-2.5 rounded-xl border border-slate-200 bg-white font-bold text-center text-slate-800"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
                  <div>
                    <p className="font-bold text-[#032D60]">Exigir QA Visual + Cero PII aprobado (≥ 80)</p>
                    <p className="text-[10.5px] text-slate-500">Ninguna pieza sale si falla legibilidad o privacidad.</p>
                  </div>
                  <Switch
                    checked={rulesDraft.require_visual_qa_pass}
                    onChange={(val) =>
                      viewer.can_admin && setRulesDraft((r) => (r ? { ...r, require_visual_qa_pass: val } : r))
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
                  <div>
                    <p className="font-bold text-[#032D60]">Estado inicial al subir anuncio Meta ($0 extra)</p>
                    <p className="text-[10.5px] text-slate-500">Pausado te permite revisar; Activo entra a revisión Meta.</p>
                  </div>
                  <ModernSelect
                    className="w-52 shrink-0"
                    size="sm"
                    dropUp
                    disabled={!viewer.can_admin || !capabilities.hasMetaAds}
                    value={rulesDraft.default_meta_ad_status}
                    onChange={(val) =>
                      setRulesDraft((r) =>
                        r ? { ...r, default_meta_ad_status: val as 'PAUSED' | 'ACTIVE' } : r,
                      )
                    }
                    options={[
                      { value: 'PAUSED', label: 'Pausado', subtitle: 'Validación manual previa', recommended: true },
                      { value: 'ACTIVE', label: 'Activo ($0 extra)', subtitle: 'Entra directo a revisión Meta' },
                    ]}
                  />
                </div>
              </div>

              {viewer.can_admin && (
                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={savingRules}
                    onClick={handleSaveRules}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {savingRules && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Guardar configuración de Piloto
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════ TAB 4: CONSUMO & ACCESOS ══════════════════════════ */}
        {activeTab === 'access' && (
          <QuotaAndAccessTab overview={overview} onRefresh={() => loadOverview(true)} />
        )}
      </div>

      {/* Brand Kit Editor Modal */}
      <BrandKitModal
        open={brandModalOpen}
        companyId={overview.company.id}
        initial={editingKit}
        saving={savingKit}
        onClose={() => setBrandModalOpen(false)}
        onSave={handleSaveBrandKit}
        onAssetsChanged={() => {
          if (overview?.company?.id && activeBrandKit?.id) {
            creativeAgentService
              .listCustomPhotos(overview.company.id, activeBrandKit.id)
              .then((list) => setCustomPhotos(list))
              .catch(() => {});
          }
        }}
      />

      {/* Send to Social Planning Modal (Draft or Scheduled under exact Brand — NEVER Publish Now) */}
      {planningJob && capabilities.hasPlanning && (() => {
        const jobBrand = resolveJobBrandName(planningJob) || 'Marca activa';
        const publishableAccounts = (overview?.social_accounts || []).filter(
          (a) => a && a.is_active !== false && a.platform !== 'meta_ads' && Boolean(a.account_id),
        );
        const matchingBrandAccounts = publishableAccounts.filter((acc) =>
          matchBrandAccountLabel(jobBrand, String(acc.display_name || acc.account_name || '')),
        );
        const otherBrandAccounts = publishableAccounts.filter(
          (acc) => !matchBrandAccountLabel(jobBrand, String(acc.display_name || acc.account_name || '')),
        );
        const toggleAccountKey = (key: string) => {
          setPlanningSelectedAccountKeys((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
          );
        };
        const selectedOtherBrand = otherBrandAccounts.some((acc) =>
          planningSelectedAccountKeys.includes(`${acc.platform}:${acc.account_id}`),
        );

        return (
          <div className="fixed inset-0 z-[120] bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#032D60]">Enviar a Social Planning</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Marca de la pieza: <strong className="text-[#032D60]">{jobBrand}</strong>
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                  {planningMode === 'draft' ? 'Borrador seguro' : 'Programado (SV)'}
                </span>
              </div>

              {/* Mode selector: Draft (recommended) vs Scheduled — NEVER Publish Now */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="planning-mode-draft"
                  onClick={() => setPlanningMode('draft')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    planningMode === 'draft'
                      ? 'border-[#0176D3] bg-[#EEF5FC] text-[#032D60]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <div className="font-bold text-[11px] flex items-center justify-between">
                    <span>Guardar como borrador</span>
                    <span className="px-1.5 py-0.5 rounded bg-white text-[#0176D3] text-[9px] font-bold">Rec.</span>
                  </div>
                  <p className="text-[10px] text-slate-500 mt-0.5">Queda en Planning para revisión antes de publicar.</p>
                </button>
                <button
                  type="button"
                  data-testid="planning-mode-scheduled"
                  onClick={() => setPlanningMode('scheduled')}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    planningMode === 'scheduled'
                      ? 'border-[#0176D3] bg-[#EEF5FC] text-[#032D60]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <div className="font-bold text-[11px]">Programar fecha</div>
                  <p className="text-[10px] text-slate-500 mt-0.5">Reserva fecha y hora SV (-06:00), sin publicar ya.</p>
                </button>
              </div>

              {/* Brand-matched Social Accounts */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#032D60] text-[11px]">
                    Cuentas conectadas para {jobBrand}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {planningSelectedAccountKeys.length} seleccionada(s)
                  </span>
                </div>

                {matchingBrandAccounts.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {matchingBrandAccounts.map((acc) => {
                      const key = `${acc.platform}:${acc.account_id}`;
                      const checked = planningSelectedAccountKeys.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => toggleAccountKey(key)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                            checked
                              ? 'border-[#0176D3] bg-white text-[#032D60] shadow-2xs'
                              : 'border-slate-200 bg-white/60 text-slate-500'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${checked ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                          <span className="uppercase text-[9px] font-black text-slate-400">{acc.platform}</span>
                          <span>{acc.display_name || acc.account_name}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                    No hay cuentas sociales conectadas con el nombre <strong>{jobBrand}</strong>. El borrador se guardará etiquetado bajo <strong>{jobBrand}</strong> sin mezclarse con cuentas de otra marca.
                  </p>
                )}

                {otherBrandAccounts.length > 0 && (
                  <details className="pt-1">
                    <summary className="text-[10px] font-semibold text-slate-500 cursor-pointer hover:text-slate-700">
                      Otras marcas conectadas ({otherBrandAccounts.length}) — solo si deseas asignarlas manualmente
                    </summary>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {otherBrandAccounts.map((acc) => {
                        const key = `${acc.platform}:${acc.account_id}`;
                        const checked = planningSelectedAccountKeys.includes(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleAccountKey(key)}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                              checked
                                ? 'border-amber-500 bg-amber-50 text-amber-900'
                                : 'border-slate-200 bg-white text-slate-500'
                            }`}
                          >
                            <span className="uppercase text-[9px] font-bold">{acc.platform}</span>
                            <span>{acc.display_name || acc.account_name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </details>
                )}

                {selectedOtherBrand && (
                  <p className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
                    Aviso: seleccionaste una cuenta que no coincide con el nombre «{jobBrand}». Confirma que sea la marca correcta antes de guardar.
                  </p>
                )}
              </div>

              {planningMode === 'scheduled' && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fecha y hora de publicación</label>
                  <input
                    type="datetime-local"
                    value={scheduleDatetime}
                    onChange={(e) => setScheduleDatetime(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Copy para Social Planning</label>
                <textarea
                  rows={3}
                  value={planningCaption}
                  onChange={(e) => setPlanningCaption(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 resize-y"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <Link
                  to="/marketing/planning"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0176D3] hover:underline"
                >
                  Abrir Planning <ExternalLink className="w-3 h-3" />
                </Link>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPlanningJob(null)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    data-testid="btn-confirm-send-planning"
                    disabled={schedulingPlanning}
                    onClick={handleSchedulePlanning}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0176D3] hover:bg-[#0160AC] text-white font-bold cursor-pointer disabled:opacity-60"
                  >
                    {schedulingPlanning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {planningMode === 'draft' ? 'Guardar borrador en Planning' : 'Guardar programación'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      <MediaPickerModal
        open={mediaPickerOpen}
        format={format}
        brandName={activeBrandKit?.name || overview?.company?.name || ''}
        topicHint={topic}
        liveStockConfigured={liveStockConfigured}
        currentSelection={selectedStudioMedia}
        initialSlot={preExportPickerSceneIndex ?? scenePickerTargetIndex ?? undefined}
        customMedia={customPhotos}
        verifiedPool={preExportPlan?.verified_pool || []}
        livePhotos={liveSearchResults}
        liveVideos={liveVideoResults}
        liveSearchQuery={liveSearchQuery}
        liveSearchAppliedQuery={liveSearchAppliedQuery}
        liveSearchTranslatedQuery={liveSearchTranslatedQuery}
        liveSearchHasSearched={liveSearchHasSearched}
        liveSearchNoResults={liveSearchNoResults}
        liveSearchLoading={liveSearchLoading}
        uploadingCustom={uploadingCustomPhoto}
        confirming={confirmingMedia}
        sceneCount={
          preExportPlan?.brief?.reel_script?.scenes?.length ||
          selectedJob?.brief_payload?.reel_script?.scenes?.length ||
          0
        }
        onChangeSearchQuery={setLiveSearchQuery}
        onRunLiveSearch={handleLivePhotoSearch}
        onUploadCustomFile={(ev) => handleUploadCustomPhoto(ev, 'studio')}
        onDeleteCustomFile={handleDeleteCustomPhoto}
        onConfirm={handleConfirmStudioMedia}
        onCancel={() => {
          setScenePickerTargetIndex(null);
          setPreExportPickerSceneIndex(null);
          setMediaPickerOpen(false);
        }}
      />
    </div>
  );
}
