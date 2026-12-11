import { supabase } from './supabase';

export type CreativeFormat = 'brief_copy' | 'flyer_4_5' | 'carousel_4_5' | 'reel_9_16';
export type CreativePermissionKey =
  | 'creative_agent.view'
  | 'creative_agent.generate'
  | 'creative_agent.publish'
  | 'creative_agent.admin';
export type CreativePlanTier = 'starter' | 'pro' | 'enterprise' | 'custom' | 'unlimited';
export type CreativeSuiteMode = 'standalone' | 'creative_and_planning' | 'creative_and_meta' | 'full_suite';

export interface BrandPronunciationRule {
  term: string;
  spoken: string;
}

export interface CreativeBrandKit {
  id: string;
  company_id: string;
  name: string;
  slug: string;
  is_default: boolean;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  gradient_end_color?: string | null;
  surface_color: string;
  logo_url?: string | null;
  logo_white_url?: string | null;
  signature_url?: string | null;
  website_domain?: string | null;
  industry?: string | null;
  visual_keywords?: string[];
  default_avoid_terms?: string[];
  font_family: string;
  voice_locale: string;
  language?: 'es' | 'en' | 'pt';
  country?: string | null;
  default_music_mood?: 'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
  tone: string;
  audience_address: 'usted' | 'vos' | 'tu';
  tagline?: string | null;
  default_cta: string;
  privacy_guard_enabled: boolean;
  value_props: string[];
  pronunciation_rules?: BrandPronunciationRule[];
  updated_at?: string;
}

export interface CreativeRules {
  company_id?: string;
  mode: 'off' | 'copilot' | 'autonomous';
  allow_zero_extra_meta_push: boolean;
  allow_planning_autofill: boolean;
  max_assets_per_week: number;
  pause_at_quota_pct: number;
  require_visual_qa_pass: boolean;
  default_brand_kit_id?: string | null;
  default_meta_ad_status: 'PAUSED' | 'ACTIVE';
}

export type CreativeFinish = 'limpio' | 'dinamico_comercial' | 'sobrio';
export type VoiceDeliveryStyle = 'conversacional' | 'comercial' | 'sobria';
export type SceneVisualEntrance = 'fade' | 'slide' | 'highlight';
export type CommercialSfxId = 'none' | 'click' | 'notification' | 'transition' | 'confirm';
export type FocusHighlightMode = 'auto' | 'manual' | 'off';
export type SceneMediaRequirement = 'real_footage' | 'real_screen_capture';

export interface PlannedSceneMedia {
  url: string | null;
  preview_thumbnail_url: string | null;
  source:
    | 'user_assigned_media'
    | 'pixabay_live_video'
    | 'pixabay_live_photo'
    | 'pexels_live_video'
    | 'pexels_live_photo'
    | 'audited_catalog'
    | 'approved_brand_media'
    | 'missing_product_capture'
    | 'needs_user_media';
  media_type: 'video' | 'image' | 'none';
  label: string;
  search_query: string;
  candidate_tags?: string;
  action_match_verified: boolean;
  needs_review: boolean;
  review_reason?: string | null;
  locked_by_preview?: boolean;
}

export interface FocusZoneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SceneFocusHighlight {
  id: string;
  label: string;
  scene_index: number;
  order: number;
  zone: FocusZoneRect;
  panel_step_index?: number;
  trigger_word?: string | null;
  start_offset_ms?: number | null;
  zoom_pan: boolean;
  zoom_scale?: number;
  border_style?: 'trace_glow' | 'pulse_frame' | 'corner_brackets';
  enabled?: boolean;
  source?: 'auto' | 'vision' | 'manual';
}

export interface SceneSfxDirective {
  sfx_id: CommercialSfxId;
  trigger_word?: string | null;
  offset_ms?: number;
  volume?: number;
  enabled?: boolean;
}

export interface TimedMotionCue {
  id: string;
  kind: 'calendar' | 'role_card' | 'status_pill';
  title: string;
  subtitle?: string;
  badge?: string;
  trigger_word: string;
  scene_index: number;
  order?: number;
  entrance?: SceneVisualEntrance;
  sfx_id?: CommercialSfxId;
  accent_variant?: 'brand' | 'available' | 'reserved' | 'sold';
}

export interface SfxAuditEntry {
  target: 'scene' | 'motion_cue' | 'focus_highlight' | 'cta' | 'opening' | 'transition';
  scene_index?: number;
  sfx_id: CommercialSfxId;
  trigger_word?: string | null;
  resolved_s: number;
  volume: number;
  source: 'auto' | 'user_override';
}

export interface CreativeBriefPayload {
  headline: string;
  subheadline: string;
  kicker: string;
  bullets: string[];
  cta: string;
  social_caption: string;
  hashtags: string[];
  meta_ad_headline: string;
  meta_ad_primary_text: string;
  layout_variant: 'hero_split' | 'editorial_cards' | 'showcase_dark';
  visual_style?: 'cinema_ribbon' | 'bright_wave' | 'glass_cards' | 'editorial_pro';
  creative_finish?: CreativeFinish;
  photo_art_direction?: string;
  photo_search_query?: string;
  stock_photo_source?: 'pixabay_live' | 'pexels_live' | 'custom_upload' | 'curated_bank' | null;
  stock_photo_query?: string | null;
  stock_photo_author?: string | null;
  video_tags?: string[];
  ai_photo_provider?: 'openai_gpt_image' | 'fal_flux' | 'openai_dalle3' | 'fallback_stock' | null;
  ai_powered?: boolean;
  background_image_url?: string | null;
  slides?: Array<{
    slide_number: number;
    kicker: string;
    headline: string;
    body: string;
    highlight: string;
    photo_search_query?: string;
    photo_url?: string | null;
  }>;
  reel_script?: {
    voice_locale: string;
    estimated_duration_s: number;
    hook_overlay: [string, string];
    scenes: Array<{
      index: number;
      narration: string;
      visual_cue: string;
      subject?: string;
      action?: string;
      media_requirement?: SceneMediaRequirement;
      planned_media?: PlannedSceneMedia;
      video_search_query?: string;
      visual_entrance?: SceneVisualEntrance;
      sfx?: SceneSfxDirective;
      motion_cues?: TimedMotionCue[];
      focus_highlight_mode?: FocusHighlightMode;
      focus_highlights?: SceneFocusHighlight[];
    }>;
  };
  duration_seconds?: ReelDurationSeconds;
  detected_industry?: string;
  missing_product_capture?: boolean;
  missing_product_capture_message?: string | null;
  avoid_illustrated_demo?: boolean;
  mentioned_duration_s?: ReelDurationSeconds | null;
  talent_region?: TalentRegion;
  logo_position?: LogoPosition;
  logo_scale?: number;
  reel_style?: 'editorial_clean_reel' | 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel';
  voice_engine?: 'edge_tts' | 'elevenlabs';
  voice_id?: string;
  voice_speed?: number;
  voice_style?: VoiceDeliveryStyle;
  music_mood?: 'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
  music_mix_volume?: number;
  cta_sfx?: SceneSfxDirective;
  motion_cues?: TimedMotionCue[];
  focus_highlights?: SceneFocusHighlight[];
  sfx_audit?: SfxAuditEntry[];
  creative_direction?: string;
  resolved_cta_source?: 'cta_field' | 'brief_override' | 'brand_kit' | 'default';
  avoid_terms?: string[];
  scene_media_overrides?: SceneMediaOverride[];
  scene_media_audit?: SceneMediaAuditEntry[];
  workflow_demo?: ReelWorkflowDemo;
  video_metadata?: VideoMetadataProbe;
  brand_name?: string | null;
}

export interface ReelWorkflowDemoStep {
  label: string;
  detail: string;
  status_badge: string;
}

export interface ReelWorkflowDemo {
  opening_context_label: string;
  opening_message: string;
  demo_badge: string;
  demo_title: string;
  steps: ReelWorkflowDemoStep[];
  approved_stat?: { label: string; value: string } | null;
  real_screen_url?: string | null;
  avoid_illustrated_demo?: boolean;
  missing_product_capture?: boolean;
  missing_product_capture_message?: string | null;
}

export type MediaAssignmentSlot = 'opening' | 'cover' | 'development' | 'closing' | number;

export interface SceneMediaOverride {
  slot: MediaAssignmentSlot;
  media_type: 'image' | 'video';
  url: string;
  label?: string;
  thumbnail_url?: string;
}

export interface VerifiedPoolShot {
  shot_id: string;
  clip_key: string;
  provider: 'pexels' | 'pixabay' | 'brand_capture' | 'brand_media';
  media_type: 'video' | 'image';
  url: string;
  thumbnail_url: string;
  label: string;
  what_is_seen_es: string;
  suggested_role: 'opening' | 'pain' | 'solution' | 'outcome' | 'product' | 'general';
  is_product_capture: boolean;
  width?: number;
  height?: number;
  duration?: number;
}

export interface ReelPreviewPlanResult {
  brief: CreativeBriefPayload;
  qa: CreativeQaReport;
  preview_qa?: CreativeQaReport | null;
  vision_audit?: {
    candidates_evaluated?: number;
    cache_hits?: number;
    api_calls?: number;
    estimated_cost_usd?: number;
  } | null;
  verified_pool?: VerifiedPoolShot[];
  providers_used?: string[];
  missing_product_capture: boolean;
  missing_product_capture_message: string | null;
  scenes_needing_review: number;
  requested_duration_s: ReelDurationSeconds;
  mentioned_duration_s: ReelDurationSeconds | null;
  effective_credits: number;
  brand_kit: {
    id: string | null;
    name: string;
    primary_color: string;
    logo_url: string | null;
  };
}

export interface SceneMediaAuditEntry {
  scene_index: number;
  scene_role: 'opening' | 'development' | 'closing';
  scene_action_intent?: string;
  action_match_verified?: boolean;
  needs_user_media_review?: boolean;
  narration_excerpt: string;
  search_query: string;
  fallback_queries_tried: string[];
  pixabay_hits_total: number;
  pixabay_rejected_reasons: string[];
  selected_source: 'user_assigned_media' | 'pixabay_live' | 'audited_catalog' | 'approved_brand_media';
  selected_candidate: string;
  final_mp4_clip: string;
  fallback_reason?: string | null;
}

export interface VideoMetadataProbe {
  width: number;
  height: number;
  duration_s: number;
  aspect_ratio: string;
  codec?: string;
  audio_codec?: string;
}

export type LogoPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right';
export type TalentRegion = 'latam' | 'international';
export type ReelDurationSeconds = 15 | 30 | 60 | 120;

export interface CreativeQaReport {
  score: number;
  passed: boolean;
  spanish_summary?: string;
  blocking_reasons_es?: string[];
  warnings_es?: string[];
  checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
  piiRedactedCount?: number;
  metrics?: {
    width?: number;
    height?: number;
    fps?: number;
    duration_s?: number;
    lufs?: number | null;
    true_peak_dbtp?: number | null;
    max_body_silence_s?: number;
    faststart?: boolean;
  };
  cost_summary?: {
    total_vision_cost_usd?: number;
    clip_checks_cost_usd?: number;
    qa_sheet_cost_usd?: number;
    cache_hits?: number;
    api_calls?: number;
  };
  contact_sheet_url?: string | null;
  phrase_match_table?: Array<{
    n: number;
    phrase: string;
    seen_es: string;
    matches: boolean | null;
    media_label?: string;
  }>;
  attempts?: number;
  vision_cost_usd?: number;
  cache_hits?: number;
}

export interface CreativeJob {
  id: string;
  company_id: string;
  brand_kit_id?: string | null;
  created_by?: string | null;
  trigger_source: 'manual' | 'meta_recommendation' | 'planning_gap' | 'autopilot';
  format: CreativeFormat;
  status: string;
  title: string;
  objective?: string | null;
  source_recommendation_key?: string | null;
  source_campaign_id?: string | null;
  source_campaign_name?: string | null;
  brief_payload: CreativeBriefPayload;
  output_urls: string[];
  thumbnail_url?: string | null;
  qa_score?: number | null;
  qa_report?: CreativeQaReport | null;
  credits_charged: number;
  llm_tokens_used?: number;
  estimated_cost_usd?: number;
  planning_post_id?: string | null;
  meta_ad_id?: string | null;
  render_worker_job_id?: string | null;
  error_message?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface CreativeRadarItem {
  key: string;
  source: 'meta_official' | 'meta_crm' | 'planning_gap';
  recommendedFormat: CreativeFormat;
  badge: string;
  title: string;
  summary: string;
  impactLabel: string;
  campaignId: string | null;
  campaignName: string | null;
  suggestedTopic: string;
  creditCost: number;
}

export interface CreativeQuotaEvaluation {
  isUnlimited: boolean;
  totalLimit: number;
  used: number;
  remaining: number;
  pctUsed: number;
  level: 'unlimited' | 'healthy' | 'warning' | 'critical' | 'exceeded';
  canAfford: boolean;
  equivalents: { flyers: number; carousels: number; reels: number };
}

export interface CreativeTeamMember {
  id: string;
  full_name: string | null;
  email: string;
  role: string;
  avatar_url?: string | null;
  permissions?: Record<string, boolean> | null;
  is_active?: boolean;
}

export interface CreativeSaasPlanGuide {
  tier: CreativePlanTier;
  name: string;
  priceUsdMonthly: number;
  monthlyCredits: number;
  examplePack: string;
  estProviderCostUsd: number;
  estGrossMarginPct: number;
}

export interface SuperAdminTenantQuotaRow {
  company_id: string;
  company_name: string;
  license_status: string;
  creative_agent_enabled: boolean;
  planning_enabled: boolean;
  plan_tier: CreativePlanTier;
  is_unlimited: boolean;
  monthly_credits_limit: number;
  bonus_credits: number;
  credits_used_this_month: number;
  monthly_tokens_used: number;
  monthly_estimated_cost_usd: number;
  reset_at: string | null;
}

export interface SuperAdminCloudBudget {
  monthly_cloud_cap_usd: number;
  warning_threshold_pct: number;
  hard_stop_enabled: boolean;
  email_alerts_enabled: boolean;
  alert_email: string;
  trial_credits_usd: number;
  trial_expires_at: string;
  gcp_project_id: string;
  gcp_billing_account_id: string;
  gcp_budget_id: string;
  evaluation: {
    monthlyCapUsd: number;
    warningThresholdPct: number;
    hardStopEnabled: boolean;
    emailAlertsEnabled: boolean;
    alertEmail: string;
    usedCloudRunUsd: number;
    usedAiUsd: number;
    usedTotalUsd: number;
    remainingUsd: number;
    pctUsed: number;
    reelsRenderedThisMonth: number;
    estReelsRemainingUnderCap: number;
    trialCreditsUsd: number;
    trialExpiresAt: string;
    trialDaysRemaining: number;
    trialActive: boolean;
    status: 'healthy' | 'warning' | 'hard_stopped';
    canDispatchVideo: boolean;
  };
}

export interface CreativePlanningAccount {
  id: string;
  platform: string;
  account_id: string;
  account_name?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  is_default?: boolean | null;
  is_active?: boolean | null;
}

export interface CreativeOverviewResponse {
  ok: boolean;
  company: { id: string; name: string; logo_url?: string | null; primary_color?: string | null };
  viewer: {
    is_super_admin: boolean;
    can_generate: boolean;
    can_publish: boolean;
    can_admin: boolean;
  };
  capabilities: {
    mode: CreativeSuiteMode;
    hasPlanning: boolean;
    hasMetaAds: boolean;
    destinations: Array<'download' | 'library' | 'planning' | 'meta_zero_extra'>;
  };
  credit_costs: Record<CreativeFormat, { credits: number; estUsd: number; label: string; dimensions: string }>;
  quota: {
    plan_tier?: CreativePlanTier;
    monthly_credits_limit?: number;
    credits_used_this_month?: number;
    bonus_credits?: number;
    is_unlimited?: boolean;
    monthly_tokens_used?: number;
    monthly_estimated_cost_usd?: number;
    reset_at?: string;
    evaluation: CreativeQuotaEvaluation;
  };
  brand_kits: CreativeBrandKit[];
  rules: CreativeRules;
  radar: CreativeRadarItem[];
  jobs: CreativeJob[];
  ledger: Array<{
    id: string;
    action_type: string;
    credits_delta: number;
    llm_tokens?: number;
    estimated_cost_usd?: number;
    metadata?: Record<string, any>;
    created_at: string;
  }>;
  team_members: CreativeTeamMember[];
  social_accounts?: CreativePlanningAccount[];
  products: Array<{ id: string; name: string; description?: string | null }>;
  winning_angles?: CreativeWinningAngleChip[];
  custom_photos?: CreativeCustomPhotoItem[];
  live_stock_configured?: boolean;
  worker_configured: boolean;
  super_admin_overview: {
    pricing_guide: CreativeSaasPlanGuide[];
    refill_pack: { priceUsd: number; credits: number; examplePack: string; estProviderCostUsd: number };
    cloud_budget?: SuperAdminCloudBudget | null;
    tenants: SuperAdminTenantQuotaRow[];
  } | null;
}

export interface CreativeWinningAngleChip {
  id: string;
  label: string;
  source: 'meta_and_crm' | 'meta_winner' | 'crm_closed';
  badge: string;
  topicPrompt: string;
  matchKeywords: string[];
  qualifiedCount: number;
  closedCount: number;
  metaLeads: number;
  cplUsd: number | null;
  score: number;
}

export interface CreativeServiceHealthStatus {
  ok: boolean;
  configured: boolean;
  status: number;
  latency_ms: number;
  error_es: string | null;
}

export interface CreativeServicesHealthResult {
  checked_at: string;
  cached?: boolean;
  all_core_ok: boolean;
  services: {
    openai_vision: CreativeServiceHealthStatus;
    pexels: CreativeServiceHealthStatus;
    pixabay: CreativeServiceHealthStatus;
    render_worker: CreativeServiceHealthStatus;
  };
}

export interface BrandUrlAnalysisResult {
  name: string;
  tagline: string;
  website_domain: string;
  logo_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  accent_color: string | null;
  captures: Array<{ name: string; url: string; source: 'site_image' | 'chromium_capture' }>;
  captures_saved_to_kit: boolean;
  warning_es?: string | null;
}

export interface CreativeCustomPhotoItem {
  name: string;
  path: string;
  url: string;
  brand_kit_id?: string;
  asset_kind?: 'photo' | 'capture' | 'video';
  created_at: string | null;
}

export interface CreativeLiveStockPhotoItem {
  id: string;
  provider: 'pixabay' | 'pexels';
  preview_url: string;
  large_url: string;
  tags: string;
  photographer: string;
  width: number;
  height: number;
}

export interface CreativeLiveStockVideoItem {
  id: string;
  provider: 'pixabay' | 'pexels' | 'audited_catalog';
  preview_url: string;
  preview_image_url?: string;
  video_url: string;
  large_video_url?: string;
  tags: string;
  photographer: string;
  duration: number;
  width: number;
  height: number;
}

/**
 * Monotonic Latest-Search Race-Condition Guard (v5.4):
 * Guarantees that manual gallery search results ALWAYS correspond to the most recent query,
 * even when an earlier slower request (e.g. "almacén") resolves AFTER a newer query ("contadores").
 */
export function createLatestSearchGuard() {
  let latestToken = 0;
  return {
    next(): number {
      latestToken += 1;
      return latestToken;
    },
    isLatest(token: number): boolean {
      return token === latestToken;
    },
    invalidate(): void {
      latestToken += 1;
    },
    current(): number {
      return latestToken;
    },
  };
}

async function invokeCreativeEngine<T = any>(payload: Record<string, any>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('creative-agent-engine', {
    body: payload,
  });
  if (error) {
    let detailedMsg = error.message || 'Error de comunicación con Creative Agent';
    try {
      const ctx = (error as any)?.context;
      if (ctx && typeof ctx.json === 'function') {
        const bodyJson = await ctx.json();
        if (bodyJson?.error) detailedMsg = String(bodyJson.error);
      }
    } catch {
      // keep default message
    }
    throw new Error(detailedMsg);
  }
  if (!data?.ok) {
    const err = new Error(data?.error || 'Operación no completada en Creative Agent') as Error & {
      code?: string;
      quota?: any;
    };
    err.code = data?.code;
    err.quota = data?.quota;
    throw err;
  }
  return data as T;
}

export const creativeAgentService = {
  async getOverview(companyId?: string, brandKitId?: string): Promise<CreativeOverviewResponse> {
    return invokeCreativeEngine<CreativeOverviewResponse>({
      action: 'get_overview',
      ...(companyId ? { company_id: companyId } : {}),
      ...(brandKitId ? { brand_kit_id: brandKitId } : {}),
    });
  },

  async saveBrandKit(companyId: string, brandKit: Partial<CreativeBrandKit>): Promise<{ brand_kit: CreativeBrandKit }> {
    return invokeCreativeEngine({
      action: 'save_brand_kit',
      company_id: companyId,
      brand_kit: brandKit,
    });
  },

  async saveRules(companyId: string, rules: Partial<CreativeRules>): Promise<{ rules: CreativeRules }> {
    return invokeCreativeEngine({
      action: 'save_rules',
      company_id: companyId,
      rules,
    });
  },

  async planReelPreview(params: {
    companyId: string;
    brandKitId?: string;
    topic: string;
    objective: string;
    extraNotes?: string;
    explicitCta?: string | null;
    creativeFinish?: CreativeFinish;
    customPhotoUrl?: string | null;
    sceneMediaOverrides?: SceneMediaOverride[];
    voiceEngine?: 'edge_tts' | 'elevenlabs';
    voiceStyle?: VoiceDeliveryStyle;
    reelStyle?: 'editorial_clean_reel' | 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel';
    durationSeconds?: ReelDurationSeconds;
    talentRegion?: TalentRegion;
  }): Promise<{ plan: ReelPreviewPlanResult }> {
    const dur =
      params.durationSeconds === 120
        ? 120
        : params.durationSeconds === 60
          ? 60
          : params.durationSeconds === 30
            ? 30
            : 15;
    return invokeCreativeEngine({
      action: 'plan_reel_preview',
      company_id: params.companyId,
      brand_kit_id: params.brandKitId,
      topic: params.topic,
      objective: params.objective,
      extra_notes: params.extraNotes || '',
      ...(params.explicitCta && params.explicitCta.trim() ? { explicit_cta: params.explicitCta.trim() } : {}),
      ...(params.creativeFinish ? { creative_finish: params.creativeFinish } : {}),
      custom_photo_url: params.customPhotoUrl || null,
      ...(Array.isArray(params.sceneMediaOverrides) && params.sceneMediaOverrides.length > 0
        ? { scene_media_overrides: params.sceneMediaOverrides }
        : {}),
      voice_engine: params.voiceEngine || 'edge_tts',
      ...(params.voiceStyle ? { voice_style: params.voiceStyle } : {}),
      reel_style: params.reelStyle || 'executive_focus_reel',
      duration_seconds: dur,
      talent_region: params.talentRegion || 'latam',
    });
  },

  async generateCreative(params: {
    companyId: string;
    brandKitId?: string;
    format: CreativeFormat;
    topic: string;
    objective: string;
    extraNotes?: string;
    explicitCta?: string | null;
    creativeFinish?: CreativeFinish;
    customPhotoUrl?: string | null;
    sceneMediaOverrides?: SceneMediaOverride[];
    plannedBrief?: CreativeBriefPayload | null;
    generateAiBackground?: boolean;
    visualStyle?: string;
    voiceEngine?: 'edge_tts' | 'elevenlabs';
    voiceId?: string;
    voiceSpeed?: number;
    voiceStyle?: VoiceDeliveryStyle;
    reelStyle?: 'editorial_clean_reel' | 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel';
    musicMood?: 'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
    musicMixVolume?: number;
    ctaSfx?: SceneSfxDirective;
    durationSeconds?: ReelDurationSeconds;
    talentRegion?: TalentRegion;
    logoPosition?: LogoPosition;
    logoScale?: number;
    triggerSource?: 'manual' | 'meta_recommendation' | 'planning_gap' | 'autopilot';
    sourceRecommendationKey?: string | null;
    sourceCampaignId?: string | null;
    sourceCampaignName?: string | null;
  }): Promise<{ job: CreativeJob; qa: CreativeQaReport; quota: any }> {
    const dur =
      params.durationSeconds === 120
        ? 120
        : params.durationSeconds === 60
          ? 60
          : params.durationSeconds === 30
            ? 30
            : 15;
    return invokeCreativeEngine({
      action: 'generate_creative',
      company_id: params.companyId,
      brand_kit_id: params.brandKitId,
      format: params.format,
      topic: params.topic,
      objective: params.objective,
      extra_notes: params.extraNotes || '',
      ...(params.explicitCta && params.explicitCta.trim() ? { explicit_cta: params.explicitCta.trim() } : {}),
      ...(params.creativeFinish ? { creative_finish: params.creativeFinish } : {}),
      custom_photo_url: params.customPhotoUrl || null,
      ...(Array.isArray(params.sceneMediaOverrides) && params.sceneMediaOverrides.length > 0
        ? { scene_media_overrides: params.sceneMediaOverrides }
        : {}),
      ...(params.plannedBrief ? { planned_brief: params.plannedBrief } : {}),
      generate_ai_background: params.generateAiBackground === true,
      visual_style: params.visualStyle || 'bright_wave',
      voice_engine: params.voiceEngine || 'edge_tts',
      voice_id: params.voiceId || '',
      ...(typeof params.voiceSpeed === 'number' ? { voice_speed: params.voiceSpeed } : {}),
      ...(params.voiceStyle ? { voice_style: params.voiceStyle } : {}),
      reel_style: params.reelStyle || 'executive_focus_reel',
      music_mood: params.musicMood || 'auto',
      ...(typeof params.musicMixVolume === 'number' ? { music_mix_volume: params.musicMixVolume } : {}),
      ...(params.ctaSfx ? { cta_sfx: params.ctaSfx } : {}),
      duration_seconds: dur,
      talent_region: params.talentRegion || 'latam',
      ...(params.logoPosition ? { logo_position: params.logoPosition } : {}),
      ...(typeof params.logoScale === 'number' ? { logo_scale: params.logoScale } : {}),
      trigger_source: params.triggerSource || 'manual',
      source_recommendation_key: params.sourceRecommendationKey || null,
      source_campaign_id: params.sourceCampaignId || null,
      source_campaign_name: params.sourceCampaignName || null,
    });
  },

  async rerenderReelLogo(params: {
    companyId: string;
    jobId: string;
    logoPosition: LogoPosition;
    logoScale: number;
    cta?: string;
    headline?: string;
    subheadline?: string;
    bullets?: string[];
    creativeFinish?: CreativeFinish;
    voiceStyle?: VoiceDeliveryStyle;
    musicMixVolume?: number;
    sceneOverrides?: Array<{
      index: number;
      narration?: string;
      visual_cue?: string;
      visual_entrance?: SceneVisualEntrance;
      sfx?: SceneSfxDirective;
      motion_cues?: TimedMotionCue[];
      focus_highlight_mode?: FocusHighlightMode;
      focus_highlights?: SceneFocusHighlight[];
    }>;
    sceneMediaOverrides?: SceneMediaOverride[];
    ctaSfx?: SceneSfxDirective;
    realScreenUrl?: string | null;
  }): Promise<{ job: CreativeJob }> {
    return invokeCreativeEngine({
      action: 'rerender_reel_logo',
      company_id: params.companyId,
      job_id: params.jobId,
      logo_position: params.logoPosition,
      logo_scale: params.logoScale,
      ...(params.cta ? { cta: params.cta } : {}),
      ...(params.headline ? { headline: params.headline } : {}),
      ...(params.subheadline ? { subheadline: params.subheadline } : {}),
      ...(Array.isArray(params.bullets) ? { bullets: params.bullets } : {}),
      ...(params.creativeFinish ? { creative_finish: params.creativeFinish } : {}),
      ...(params.voiceStyle ? { voice_style: params.voiceStyle } : {}),
      ...(typeof params.musicMixVolume === 'number' ? { music_mix_volume: params.musicMixVolume } : {}),
      ...(Array.isArray(params.sceneOverrides) && params.sceneOverrides.length > 0
        ? { scene_overrides: params.sceneOverrides }
        : {}),
      ...(Array.isArray(params.sceneMediaOverrides) && params.sceneMediaOverrides.length > 0
        ? { scene_media_overrides: params.sceneMediaOverrides }
        : {}),
      ...(params.ctaSfx ? { cta_sfx: params.ctaSfx } : {}),
      ...(params.realScreenUrl ? { real_screen_url: params.realScreenUrl } : {}),
    });
  },

  async regenerateCoverReal(params: {
    companyId: string;
    jobId: string;
    frameSecond?: number;
    customPhotoUrl?: string | null;
  }): Promise<{
    job: CreativeJob;
    frame_source?: string;
    frame_second?: number;
    synced_planning_posts?: number;
  }> {
    return invokeCreativeEngine({
      action: 'regenerate_cover_real',
      company_id: params.companyId,
      job_id: params.jobId,
      ...(typeof params.frameSecond === 'number' ? { frame_second: params.frameSecond } : {}),
      ...(params.customPhotoUrl ? { custom_photo_url: params.customPhotoUrl } : {}),
    });
  },

  async uploadRenderedBlob(
    companyId: string,
    jobId: string,
    fileName: string,
    blob: Blob,
    brandKitId?: string | null,
  ): Promise<string> {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const safeKit = String(brandKitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const path = safeKit
      ? `${companyId}/creative-agent/brand-kits/${safeKit}/jobs/${jobId}/${Date.now()}_${safeName}`
      : `${companyId}/creative-agent/${jobId}/${Date.now()}_${safeName}`;
    const buckets = ['marketing_assets', 'avatars'];
    for (const bucket of buckets) {
      const { error } = await supabase.storage.from(bucket).upload(path, blob, {
        contentType: blob.type || 'image/jpeg',
        upsert: true,
      });
      if (!error) {
        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        if (data?.publicUrl) return data.publicUrl;
      }
    }
    throw new Error('No se pudo guardar el archivo renderizado en Storage.');
  },

  async uploadBrandLogo(
    companyId: string,
    file: File,
    variant: 'light' | 'white' | 'signature' | 'photo' = 'light',
    brandKitId?: string | null,
  ): Promise<string> {
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const safeKit = String(brandKitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    const path = safeKit
      ? `${companyId}/creative-agent/brand-kits/${safeKit}/logos/${Date.now()}_${variant}.${ext}`
      : `${companyId}/creative-agent/brand-logos-draft/${Date.now()}_${variant}.${ext}`;
    const buckets = ['marketing_assets', 'avatars'];
    for (const bucket of buckets) {
      const { error } = await supabase.storage.from(bucket).upload(path, file, {
        contentType: file.type || 'image/png',
        upsert: true,
      });
      if (!error) {
        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        if (data?.publicUrl) return data.publicUrl;
      }
    }
    throw new Error('No se pudo subir la imagen a Storage.');
  },

  async uploadCustomPhoto(
    companyId: string,
    file: File,
    brandKitId: string,
    explicitAssetKind?: 'photo' | 'capture' | 'video',
  ): Promise<CreativeCustomPhotoItem> {
    const safeKit = String(brandKitId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeKit) {
      throw new Error('Selecciona o guarda un Brand Kit antes de subir fotos o capturas.');
    }
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const baseName = file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 28) || 'foto';
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    const resolvedKind: 'photo' | 'capture' | 'video' = explicitAssetKind || (isVideo ? 'video' : 'photo');
    const folder = resolvedKind === 'capture' ? 'captures' : 'assets';
    const objPath = `${companyId}/creative-agent/brand-kits/${safeKit}/${folder}/${Date.now()}_${baseName}.${ext}`;
    const buckets = ['marketing_assets', 'avatars'];
    for (const bucket of buckets) {
      const { error } = await supabase.storage.from(bucket).upload(objPath, file, {
        contentType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
        upsert: true,
      });
      if (!error) {
        const { data } = supabase.storage.from(bucket).getPublicUrl(objPath);
        if (data?.publicUrl) {
          const label = baseName.replace(/_/g, ' ');
          try {
            await invokeCreativeEngine({
              action: 'register_brand_asset',
              company_id: companyId,
              brand_kit_id: safeKit,
              asset_kind: resolvedKind,
              storage_bucket: bucket,
              storage_path: objPath,
              public_url: data.publicUrl,
              name: label,
              mime_type: file.type || null,
            });
          } catch {
            // Storage object is already stored under the strict brand-kit prefix; DB registry is best-effort
          }
          return {
            name: label,
            path: `${bucket}:${objPath}`,
            url: data.publicUrl,
            brand_kit_id: safeKit,
            asset_kind: resolvedKind,
            created_at: new Date().toISOString(),
          };
        }
      }
    }
    throw new Error('No se pudo subir tu archivo propio a Storage.');
  },

  async analyzeBrandUrl(
    companyId: string,
    url: string,
    brandKitId?: string | null,
  ): Promise<BrandUrlAnalysisResult> {
    const res = await invokeCreativeEngine<{ ok: boolean; extracted: BrandUrlAnalysisResult }>({
      action: 'analyze_brand_url',
      company_id: companyId,
      url,
      ...(brandKitId ? { brand_kit_id: brandKitId } : {}),
    });
    return res.extracted;
  },

  async listCustomPhotos(companyId: string, brandKitId: string): Promise<CreativeCustomPhotoItem[]> {
    const safeKit = String(brandKitId || '').trim();
    if (!safeKit) return [];
    const res = await invokeCreativeEngine<{ ok: boolean; custom_photos: CreativeCustomPhotoItem[] }>({
      action: 'list_custom_photos',
      company_id: companyId,
      brand_kit_id: safeKit,
    });
    return res.custom_photos || [];
  },

  async deleteCustomPhoto(
    companyId: string,
    path: string,
    brandKitId: string,
  ): Promise<CreativeCustomPhotoItem[]> {
    const safeKit = String(brandKitId || '').trim();
    if (!safeKit) {
      throw new Error('Falta especificar el Brand Kit para eliminar el archivo.');
    }
    const res = await invokeCreativeEngine<{ ok: boolean; custom_photos: CreativeCustomPhotoItem[] }>({
      action: 'delete_custom_photo',
      company_id: companyId,
      brand_kit_id: safeKit,
      path,
    });
    return res.custom_photos || [];
  },

  async searchRealPhotos(params: {
    companyId: string;
    query: string;
    contextHint?: string;
    extraNotes?: string;
    limit?: number;
  }): Promise<{
    raw_query?: string;
    query: string;
    was_translated?: boolean;
    industry?: string;
    no_pertinent_results?: boolean;
    live_stock_configured: boolean;
    photos: CreativeLiveStockPhotoItem[];
  }> {
    return invokeCreativeEngine({
      action: 'search_real_photos',
      company_id: params.companyId,
      query: params.query,
      context_hint: params.contextHint || '',
      extra_notes: params.extraNotes || '',
      limit: params.limit || 12,
    });
  },

  async searchRealMedia(params: {
    companyId: string;
    query: string;
    contextHint?: string;
    extraNotes?: string;
    limit?: number;
  }): Promise<{
    raw_query?: string;
    query: string;
    was_translated?: boolean;
    industry?: string;
    no_pertinent_results?: boolean;
    live_stock_configured: boolean;
    photos: CreativeLiveStockPhotoItem[];
    videos: CreativeLiveStockVideoItem[];
  }> {
    const res = await invokeCreativeEngine<{
      raw_query?: string;
      query: string;
      was_translated?: boolean;
      industry?: string;
      no_pertinent_results?: boolean;
      live_stock_configured: boolean;
      photos?: CreativeLiveStockPhotoItem[];
      videos?: Array<CreativeLiveStockVideoItem & { preview_image_url?: string }>;
    }>({
      action: 'search_real_media',
      company_id: params.companyId,
      query: params.query,
      context_hint: params.contextHint || '',
      extra_notes: params.extraNotes || '',
      limit: params.limit || 12,
    });
    return {
      ...res,
      photos: Array.isArray(res.photos) ? res.photos : [],
      videos: Array.isArray(res.videos)
        ? res.videos.map((v) => ({
            ...v,
            preview_url: v.preview_url || v.preview_image_url || '',
          }))
        : [],
    };
  },

  async mirrorStockPhoto(
    companyId: string,
    remoteUrl: string,
    photoId: string,
    brandKitId?: string | null,
  ): Promise<string> {
    const res = await invokeCreativeEngine<{ ok: boolean; url: string }>({
      action: 'mirror_stock_photo',
      company_id: companyId,
      ...(brandKitId ? { brand_kit_id: brandKitId } : {}),
      remote_url: remoteUrl,
      photo_id: photoId,
    });
    return res.url;
  },

  async previewVoice(params: {
    companyId: string;
    brandKitId?: string;
    brandName?: string;
    pronunciationRules?: BrandPronunciationRule[];
    voiceEngine: 'edge_tts' | 'elevenlabs';
    voiceId: string;
    voiceSpeed: number;
    voiceStyle?: VoiceDeliveryStyle;
    sampleText?: string;
  }): Promise<{ audio_url: string; cached: boolean; label: string; speed: number; voice_style?: VoiceDeliveryStyle }> {
    return invokeCreativeEngine({
      action: 'preview_voice',
      company_id: params.companyId,
      ...(params.brandKitId ? { brand_kit_id: params.brandKitId } : {}),
      ...(params.brandName && params.brandName.trim() ? { brand_name: params.brandName.trim() } : {}),
      ...(Array.isArray(params.pronunciationRules) && params.pronunciationRules.length > 0
        ? { pronunciation_rules: params.pronunciationRules }
        : {}),
      voice_engine: params.voiceEngine,
      voice_id: params.voiceId,
      voice_speed: params.voiceSpeed,
      ...(params.voiceStyle ? { voice_style: params.voiceStyle } : {}),
      ...(params.sampleText && params.sampleText.trim() ? { sample_text: params.sampleText.trim().slice(0, 220) } : {}),
    });
  },

  async updateJobAssets(
    companyId: string,
    jobId: string,
    outputUrls: string[],
    thumbnailUrl?: string,
    briefPatch?: Partial<CreativeBriefPayload>,
  ): Promise<{ job: CreativeJob }> {
    return invokeCreativeEngine({
      action: 'update_job_assets',
      company_id: companyId,
      job_id: jobId,
      output_urls: outputUrls,
      thumbnail_url: thumbnailUrl || outputUrls[0],
      ...(briefPatch ? { brief_patch: briefPatch } : {}),
    });
  },

  async checkServicesHealth(
    companyId?: string,
    force = false,
  ): Promise<CreativeServicesHealthResult> {
    return invokeCreativeEngine<CreativeServicesHealthResult>({
      action: 'check_services_health',
      ...(companyId ? { company_id: companyId } : {}),
      force,
    });
  },

  async rewriteSceneForShot(params: {
    companyId: string;
    brandKitId: string;
    brandName?: string;
    topic: string;
    objective: string;
    extraNotes?: string;
    durationSeconds: ReelDurationSeconds;
    sceneIndex: number;
    totalScenes: number;
    scenes: Array<{ index: number; narration: string }>;
    newShot: {
      url: string;
      thumbnail_url?: string;
      media_type: 'image' | 'video';
      label?: string;
      what_is_seen_es?: string;
      is_product_capture?: boolean;
    };
  }): Promise<{
    scene_index: number;
    narration: string;
    visual_cue: string;
    subject: string;
    action: string;
    what_is_seen_es: string;
  }> {
    return invokeCreativeEngine({
      action: 'rewrite_scene_for_shot',
      company_id: params.companyId,
      brand_kit_id: params.brandKitId,
      brand_name: params.brandName,
      topic: params.topic,
      objective: params.objective,
      extra_notes: params.extraNotes || '',
      duration_seconds: params.durationSeconds,
      scene_index: params.sceneIndex,
      total_scenes: params.totalScenes,
      scenes: params.scenes,
      new_shot: params.newShot,
    });
  },

  async archiveJob(companyId: string, jobId: string): Promise<void> {
    await invokeCreativeEngine({
      action: 'archive_job',
      company_id: companyId,
      job_id: jobId,
    });
  },

  async sendToPlanning(params: {
    companyId: string;
    jobId: string;
    mode?: 'draft' | 'scheduled';
    scheduledFor?: string | null;
    caption?: string;
    platforms?: string[];
    targetAccounts?: Array<{ platform: string; account_id: string; account_name?: string | null }>;
    brandName?: string;
  }): Promise<{
    planning_post: {
      id: string;
      scheduled_at: string | null;
      status: string;
      content_url?: string | null;
      thumbnail_url?: string | null;
      platforms?: string[];
      target_account_ids?: Array<{ platform: string; account_id: string; account_name?: string | null }>;
      editorial_line?: string | null;
    };
    matched_brand?: string;
    matched_by?: 'explicit' | 'brand_match' | 'none_for_brand';
    matched_accounts_count?: number;
  }> {
    return invokeCreativeEngine({
      action: 'send_to_planning',
      company_id: params.companyId,
      job_id: params.jobId,
      mode: params.mode || 'draft',
      scheduled_for: params.mode === 'scheduled' ? params.scheduledFor || null : null,
      caption: params.caption,
      platforms: params.platforms || ['facebook', 'instagram'],
      target_accounts: params.targetAccounts,
      brand_name: params.brandName,
    });
  },

  async toggleMemberAccess(
    companyId: string,
    memberId: string,
    permissions: Partial<Record<CreativePermissionKey, boolean>>,
  ): Promise<{ member_id: string; permissions: Record<string, boolean> }> {
    return invokeCreativeEngine({
      action: 'toggle_member_access',
      company_id: companyId,
      member_id: memberId,
      permissions,
    });
  },

  async adminSetCompanyQuota(params: {
    targetCompanyId: string;
    planTier: CreativePlanTier;
    monthlyCreditsLimit: number;
    bonusCredits?: number;
    isUnlimited?: boolean;
    enableModule?: boolean;
  }): Promise<{ quota: any }> {
    return invokeCreativeEngine({
      action: 'admin_set_company_quota',
      target_company_id: params.targetCompanyId,
      plan_tier: params.planTier,
      monthly_credits_limit: params.monthlyCreditsLimit,
      bonus_credits: params.bonusCredits ?? 0,
      is_unlimited: Boolean(params.isUnlimited),
      ...(typeof params.enableModule === 'boolean' ? { enable_module: params.enableModule } : {}),
    });
  },

  async adminSaveCloudBudget(params: {
    monthlyCloudCapUsd: number;
    warningThresholdPct: number;
    hardStopEnabled: boolean;
    emailAlertsEnabled: boolean;
    alertEmail: string;
    sendTestAlert?: boolean;
  }): Promise<{ ok: boolean; cloud_budget: SuperAdminCloudBudget; test_alert_sent: boolean }> {
    return invokeCreativeEngine({
      action: 'admin_save_cloud_budget',
      monthly_cloud_cap_usd: params.monthlyCloudCapUsd,
      warning_threshold_pct: params.warningThresholdPct,
      hard_stop_enabled: params.hardStopEnabled,
      email_alerts_enabled: params.emailAlertsEnabled,
      alert_email: params.alertEmail,
      send_test_alert: Boolean(params.sendTestAlert),
    });
  },
};
