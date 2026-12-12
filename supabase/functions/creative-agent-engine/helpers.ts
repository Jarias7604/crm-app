// Pure, zero-dependency domain helpers for CRM Creative Agent SaaS
// Shared between Edge Function runtime (Deno) and automated regression tests (Node).

export type CreativeFormat = 'brief_copy' | 'flyer_4_5' | 'carousel_4_5' | 'reel_9_16';
export type ReelVoiceEngine = 'edge_tts' | 'elevenlabs';
export type ReelVisualStyle = 'editorial_clean_reel' | 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel';
export type CreativeFinish = 'limpio' | 'dinamico_comercial' | 'sobrio';
export type VoiceDeliveryStyle = 'conversacional' | 'comercial' | 'sobria';
export type SceneVisualEntrance = 'fade' | 'slide' | 'highlight';
export type CommercialSfxId = 'none' | 'click' | 'notification' | 'transition' | 'confirm';
export type FocusHighlightMode = 'auto' | 'manual' | 'off';

export interface FocusZoneRect {
  /** Normalized percentages relative to the image / panel (0..100) */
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
  /** Optional 0-based illustrated panel step index when applied to illustrated WorkflowDemoPanel */
  panel_step_index?: number;
  /** Spoken word or phrase (e.g. "cobrado", "por cobrar", "vencido", "existencia", "turno confirmado") */
  trigger_word?: string | null;
  /** Optional manual start offset in ms relative to scene start */
  start_offset_ms?: number | null;
  /** Smooth camera zoom & pan toward this zone so it is legible on mobile */
  zoom_pan: boolean;
  /** Optional manual camera zoom factor (1.0..4.0); auto-calculated from zone width when omitted */
  zoom_scale?: number;
  border_style?: 'trace_glow' | 'pulse_frame' | 'corner_brackets';
  enabled?: boolean;
  source?: 'auto' | 'vision' | 'manual';
}
export type ReelMusicMood = 'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
export type ReelDurationSeconds = 15 | 30 | 60 | 120;
export type TalentRegion = 'latam' | 'international';
export type LogoPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right';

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

export const CREATIVE_FINISH_CONFIG: Record<
  CreativeFinish,
  {
    label: string;
    subtitle: string;
    reelStyle: ReelVisualStyle;
    visualStyle: 'bright_wave' | 'glass_cards' | 'editorial_pro' | 'cinema_ribbon';
    defaultEntrance: SceneVisualEntrance;
  }
> = {
  limpio: {
    label: 'Limpio',
    subtitle: 'Metraje nítido, jerarquía clara y entradas suaves',
    reelStyle: 'editorial_clean_reel',
    visualStyle: 'bright_wave',
    defaultEntrance: 'fade',
  },
  dinamico_comercial: {
    label: 'Dinámico comercial',
    subtitle: 'Ritmo ágil, realces con color de marca y tarjetas activas',
    reelStyle: 'executive_focus_reel',
    visualStyle: 'glass_cards',
    defaultEntrance: 'slide',
  },
  sobrio: {
    label: 'Sobrio',
    subtitle: 'Editorial ejecutivo, contraste sereno y acentos medidos',
    reelStyle: 'glass_cards_reel',
    visualStyle: 'editorial_pro',
    defaultEntrance: 'fade',
  },
};

export const VOICE_DELIVERY_STYLE_CONFIG: Record<
  VoiceDeliveryStyle,
  {
    label: string;
    subtitle: string;
    edgeRateDelta: number;
    edgePitch: string;
    elevenStability: number;
    elevenStyle: number;
  }
> = {
  conversacional: {
    label: 'Conversacional',
    subtitle: 'Natural, cercana y fluida',
    edgeRateDelta: 0,
    edgePitch: '+1Hz',
    elevenStability: 0.56,
    elevenStyle: 0.24,
  },
  comercial: {
    label: 'Comercial',
    subtitle: 'Segura, nítida y con energía publicitaria',
    edgeRateDelta: 2,
    edgePitch: '+3Hz',
    elevenStability: 0.65,
    elevenStyle: 0.18,
  },
  sobria: {
    label: 'Sobria',
    subtitle: 'Pausada, institucional y ejecutiva',
    edgeRateDelta: -4,
    edgePitch: '-1Hz',
    elevenStability: 0.78,
    elevenStyle: 0.06,
  },
};

export function resolveCreativeFinish(raw?: string | null, fallbackReelStyle?: string | null): CreativeFinish {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'limpio' || clean === 'dinamico_comercial' || clean === 'sobrio') {
    return clean;
  }
  const rs = String(fallbackReelStyle || '').trim().toLowerCase();
  if (rs === 'editorial_clean_reel') return 'limpio';
  if (rs === 'glass_cards_reel' || rs === 'editorial_pro') return 'sobrio';
  return 'dinamico_comercial';
}

export function resolveVoiceDeliveryStyle(raw?: string | null): VoiceDeliveryStyle {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'conversacional' || clean === 'comercial' || clean === 'sobria') {
    return clean;
  }
  return 'comercial';
}
export const REEL_ELEVENLABS_EXTRA_CREDITS = 4;

export function resolveEffectiveJobCredits(
  format: CreativeFormat,
  opts?: { workerConfigured?: boolean; voiceEngine?: ReelVoiceEngine; durationSeconds?: ReelDurationSeconds },
): number {
  const base = CREATIVE_CREDIT_COSTS[format]?.credits ?? 2;
  if (format !== 'reel_9_16') return base;
  if (opts?.workerConfigured === false) return 2;
  const dur = opts?.durationSeconds ?? 15;
  const durationBase = dur === 120 ? 24 : dur === 60 ? 16 : base;
  const elevenExtra =
    opts?.voiceEngine === 'elevenlabs'
      ? dur === 120
        ? 8
        : dur === 60
          ? 6
          : REEL_ELEVENLABS_EXTRA_CREDITS
      : 0;
  return durationBase + elevenExtra;
}
export type CreativePermissionKey =
  | 'creative_agent.view'
  | 'creative_agent.generate'
  | 'creative_agent.publish'
  | 'creative_agent.admin';

export type CreativePlanTier = 'starter' | 'pro' | 'enterprise' | 'custom' | 'unlimited';
export type CreativeSuiteMode = 'standalone' | 'creative_and_planning' | 'creative_and_meta' | 'full_suite';

export const CREATIVE_PERMISSION_KEYS: CreativePermissionKey[] = [
  'creative_agent.view',
  'creative_agent.generate',
  'creative_agent.publish',
  'creative_agent.admin',
];

export const CREATIVE_CREDIT_COSTS: Record<CreativeFormat, { credits: number; estUsd: number; label: string; dimensions: string }> = {
  brief_copy:   { credits: 1,  estUsd: 0.01, label: 'Análisis & Copy IA',       dimensions: 'Texto + Ángulos' },
  flyer_4_5:    { credits: 2,  estUsd: 0.08, label: 'Flyer Profesional 4:5',    dimensions: '1080 × 1350 px' },
  carousel_4_5: { credits: 5,  estUsd: 0.18, label: 'Carrusel (4 láminas 4:5)', dimensions: '4 × 1080 × 1350 px' },
  reel_9_16:    { credits: 10, estUsd: 0.25, label: 'Reel 9:16 Full HD',        dimensions: '1080 × 1920 px' },
};

// Super Admin ONLY pricing reference (LATAM SMB market)
export const CREATIVE_SAAS_PLANS: Array<{
  tier: CreativePlanTier;
  name: string;
  priceUsdMonthly: number;
  monthlyCredits: number;
  examplePack: string;
  estProviderCostUsd: number;
  estGrossMarginPct: number;
}> = [
  {
    tier: 'starter',
    name: 'Starter PYME',
    priceUsdMonthly: 39,
    monthlyCredits: 60,
    examplePack: '20 Flyers + 2 Reels (o 30 Flyers)',
    estProviderCostUsd: 2.2,
    estGrossMarginPct: 94,
  },
  {
    tier: 'pro',
    name: 'Pro / Growth',
    priceUsdMonthly: 79,
    monthlyCredits: 200,
    examplePack: '40 Flyers + 10 Reels + 4 Carruseles',
    estProviderCostUsd: 6.5,
    estGrossMarginPct: 92,
  },
  {
    tier: 'enterprise',
    name: 'Enterprise / Multimarca',
    priceUsdMonthly: 159,
    monthlyCredits: 500,
    examplePack: '80 Flyers + 25 Reels + 18 Carruseles + Piloto Automático',
    estProviderCostUsd: 16.0,
    estGrossMarginPct: 90,
  },
  {
    tier: 'unlimited',
    name: 'Interno (Ilimitado)',
    priceUsdMonthly: 0,
    monthlyCredits: 0,
    examplePack: 'Uso interno ilimitado con telemetría de costo real',
    estProviderCostUsd: 0,
    estGrossMarginPct: 100,
  },
];

export const CREATIVE_EXTRA_REFILL_PACK = {
  priceUsd: 23,
  credits: 80,
  examplePack: '+40 Flyers o +8 Reels adicionales',
  estProviderCostUsd: 2.5,
};

export interface CallerAccessContext {
  role?: string | null;
  is_platform_owner?: boolean | null;
  permissions?: Record<string, any> | null;
  is_agency_scoped?: boolean | null;
}

export interface AccessEvaluation {
  allowed: boolean;
  isSuperAdmin: boolean;
  reason?: string;
}

/**
 * 3-Layer fail-closed SaaS RBAC check honoring PROTECTION_PROTOCOL.md:
 *  - Super Admin / Platform Owner always allowed.
 *  - External agency collaborators are blocked by default.
 *  - Non-super-admin MUST belong to a company with 'creative_agent' in allowed_permissions.
 *  - Individual profile.permissions snapshot is ABSOLUTE LAW: explicit false always denies,
 *    and missing/undefined defaults to FALSE (fail-closed) so nobody gets unintended access.
 */
export function evaluateCreativeAgentAccess(
  caller: CallerAccessContext | null | undefined,
  companyAllowedPermissions: string[] | null | undefined,
  requiredPermission: CreativePermissionKey,
): AccessEvaluation {
  if (!caller) {
    return { allowed: false, isSuperAdmin: false, reason: 'unauthenticated' };
  }

  const isSuperAdmin =
    caller.role === 'super_admin' || Boolean(caller.is_platform_owner);

  if (isSuperAdmin) {
    return { allowed: true, isSuperAdmin: true };
  }

  if (caller.is_agency_scoped) {
    return { allowed: false, isSuperAdmin: false, reason: 'agency_scoped_forbidden' };
  }

  const normalizedLicense = Array.isArray(companyAllowedPermissions)
    ? companyAllowedPermissions.map((k) => String(k || '').trim().toLowerCase())
    : [];

  if (!normalizedLicense.includes('creative_agent')) {
    return { allowed: false, isSuperAdmin: false, reason: 'module_not_licensed' };
  }

  const perms = (caller.permissions && typeof caller.permissions === 'object')
    ? caller.permissions
    : {};

  // PROTECTION_PROTOCOL.md: explicit false on view or required key always blocks
  if (perms['creative_agent.view'] === false || perms[requiredPermission] === false) {
    return { allowed: false, isSuperAdmin: false, reason: 'permission_revoked_override' };
  }

  if (requiredPermission === 'creative_agent.view') {
    const hasAnyCreativePerm = CREATIVE_PERMISSION_KEYS.some((k) => perms[k] === true);
    return hasAnyCreativePerm
      ? { allowed: true, isSuperAdmin: false }
      : { allowed: false, isSuperAdmin: false, reason: 'permission_not_granted' };
  }

  if (perms[requiredPermission] === true || perms['creative_agent.admin'] === true) {
    return { allowed: true, isSuperAdmin: false };
  }

  return { allowed: false, isSuperAdmin: false, reason: 'permission_not_granted' };
}

export interface TenantCapabilities {
  mode: CreativeSuiteMode;
  hasPlanning: boolean;
  hasMetaAds: boolean;
  destinations: Array<'download' | 'library' | 'planning' | 'meta_zero_extra'>;
}

export function resolveTenantCapabilities(
  companyAllowedPermissions: string[] | null | undefined,
  hasMetaAdsConnection: boolean,
  isSuperAdmin: boolean,
): TenantCapabilities {
  const allowed = Array.isArray(companyAllowedPermissions)
    ? companyAllowedPermissions.map((k) => String(k || '').trim().toLowerCase())
    : [];

  const hasPlanning = isSuperAdmin || allowed.includes('social_planning');
  const hasMetaAds = Boolean(hasMetaAdsConnection);

  const destinations: Array<'download' | 'library' | 'planning' | 'meta_zero_extra'> = [
    'download',
    'library',
  ];
  if (hasPlanning) destinations.push('planning');
  if (hasMetaAds) destinations.push('meta_zero_extra');

  let mode: CreativeSuiteMode = 'standalone';
  if (hasPlanning && hasMetaAds) mode = 'full_suite';
  else if (hasMetaAds) mode = 'creative_and_meta';
  else if (hasPlanning) mode = 'creative_and_planning';

  return { mode, hasPlanning, hasMetaAds, destinations };
}

export interface QuotaRowLike {
  plan_tier?: string | null;
  monthly_credits_limit?: number | null;
  credits_used_this_month?: number | null;
  bonus_credits?: number | null;
  is_unlimited?: boolean | null;
  monthly_tokens_used?: number | null;
  monthly_estimated_cost_usd?: number | null;
  reset_at?: string | null;
}

export interface QuotaEvaluation {
  isUnlimited: boolean;
  totalLimit: number;
  used: number;
  remaining: number;
  pctUsed: number;
  level: 'unlimited' | 'healthy' | 'warning' | 'critical' | 'exceeded';
  canAfford: boolean;
  equivalents: {
    flyers: number;
    carousels: number;
    reels: number;
  };
}

export function evaluateQuotaStatus(
  quota: QuotaRowLike | null | undefined,
  requestedCredits = 0,
): QuotaEvaluation {
  const isUnlimited = Boolean(quota?.is_unlimited);
  const used = Math.max(0, Number(quota?.credits_used_this_month) || 0);
  const baseLimit = Math.max(0, Number(quota?.monthly_credits_limit ?? 60));
  const bonus = Math.max(0, Number(quota?.bonus_credits) || 0);
  const totalLimit = baseLimit + bonus;

  if (isUnlimited) {
    return {
      isUnlimited: true,
      totalLimit,
      used,
      remaining: 999999,
      pctUsed: 0,
      level: 'unlimited',
      canAfford: true,
      equivalents: { flyers: 9999, carousels: 9999, reels: 9999 },
    };
  }

  const remaining = Math.max(0, totalLimit - used);
  const pctUsed = totalLimit > 0 ? Math.min(100, Math.round((used / totalLimit) * 100)) : 100;
  const canAfford = used + Math.max(0, requestedCredits) <= totalLimit;

  let level: QuotaEvaluation['level'] = 'healthy';
  if (remaining <= 0 || !canAfford) level = 'exceeded';
  else if (pctUsed >= 90) level = 'critical';
  else if (pctUsed >= 75) level = 'warning';

  return {
    isUnlimited: false,
    totalLimit,
    used,
    remaining,
    pctUsed,
    level,
    canAfford,
    equivalents: {
      flyers: Math.floor(remaining / CREATIVE_CREDIT_COSTS.flyer_4_5.credits),
      carousels: Math.floor(remaining / CREATIVE_CREDIT_COSTS.carousel_4_5.credits),
      reels: Math.floor(remaining / CREATIVE_CREDIT_COSTS.reel_9_16.credits),
    },
  };
}

/**
 * Updates only the 4 creative_agent.* keys in a member's permissions snapshot
 * without ever wiping or mutating any other CRM permission (PROTECTION_PROTOCOL.md).
 */
export function buildMemberCreativePermissionSnapshot(
  existingPermissions: Record<string, any> | null | undefined,
  updates: Partial<Record<CreativePermissionKey, boolean>>,
): Record<string, boolean> {
  const snapshot: Record<string, boolean> = {};
  if (existingPermissions && typeof existingPermissions === 'object') {
    for (const [k, v] of Object.entries(existingPermissions)) {
      snapshot[k] = Boolean(v);
    }
  }

  const nextView =
    updates['creative_agent.view'] !== undefined
      ? Boolean(updates['creative_agent.view'])
      : Boolean(snapshot['creative_agent.view']);

  if (!nextView && updates['creative_agent.view'] === false) {
    // Turning off view cascades all creative_agent.* permissions to explicit false
    for (const key of CREATIVE_PERMISSION_KEYS) {
      snapshot[key] = false;
    }
    return snapshot;
  }

  let anySubEnabled = false;
  for (const key of CREATIVE_PERMISSION_KEYS) {
    if (updates[key] !== undefined) {
      snapshot[key] = Boolean(updates[key]);
    } else if (snapshot[key] === undefined) {
      snapshot[key] = false;
    }
    if (key !== 'creative_agent.view' && snapshot[key] === true) {
      anySubEnabled = true;
    }
  }

  if (anySubEnabled) {
    snapshot['creative_agent.view'] = true;
  }

  return snapshot;
}

export interface CreativeRadarOpportunity {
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

export function detectCreativeOpportunities(
  metaRecommendations: Array<Record<string, any>> | null | undefined,
  planningScheduledNext10Days: number,
  hasPlanning: boolean,
): CreativeRadarOpportunity[] {
  const out: CreativeRadarOpportunity[] = [];
  const seenKeys = new Set<string>();

  for (const rec of metaRecommendations || []) {
    const title = String(rec?.title || '').trim();
    const summary = String(rec?.summary || '').trim();
    const code = String(rec?.rule_code || rec?.type || '').toLowerCase();
    const text = `${title} ${summary} ${code}`.toLowerCase();

    let recommendedFormat: CreativeFormat | null = null;
    let badge = 'Recomendación Meta';
    let impactLabel = 'Mejora de CPL estimada';

    if (text.includes('9:16') || text.includes('reels') || text.includes('video vertical')) {
      recommendedFormat = 'reel_9_16';
      badge = 'Meta Oficial · Video 9:16';
      impactLabel = 'Hasta -8% en costo por resultado';
    } else if (text.includes('carrusel') || text.includes('carousel') || text.includes('varias tarjetas')) {
      recommendedFormat = 'carousel_4_5';
      badge = 'Meta · Carrusel';
      impactLabel = 'Mayor interacción y retención';
    } else if (
      text.includes('fatiga') ||
      text.includes('rotar anuncio') ||
      text.includes('replicar creativo ganador') ||
      code.includes('fatigue') ||
      code.includes('winner_relay')
    ) {
      recommendedFormat = 'flyer_4_5';
      badge = code.includes('fatigue') ? 'Fatiga creativa' : 'Relevo ganador ($0 extra)';
      impactLabel = 'Renueva frecuencia y protege CPL';
    }

    if (!recommendedFormat) continue;
    const key = String(rec?.key || `${recommendedFormat}:${rec?.campaign_id || title.slice(0, 24)}`);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    out.push({
      key,
      source: rec?.source === 'meta_official' ? 'meta_official' : 'meta_crm',
      recommendedFormat,
      badge,
      title: title || 'Oportunidad creativa detectada en Meta',
      summary: summary || 'Genera una nueva pieza profesional alineada a tu Brand Kit y cárgala con $0 extra.',
      impactLabel,
      campaignId: rec?.campaign_id ? String(rec.campaign_id) : null,
      campaignName: rec?.campaign_name ? String(rec.campaign_name) : null,
      suggestedTopic: title.replace(/^[^:]+:\s*/, '').slice(0, 80) || 'Propuesta de valor principal',
      creditCost: CREATIVE_CREDIT_COSTS[recommendedFormat].credits,
    });
  }

  if (hasPlanning && planningScheduledNext10Days < 4) {
    out.push({
      key: 'planning_gap:next_10_days',
      source: 'planning_gap',
      recommendedFormat: 'flyer_4_5',
      badge: 'Calendario Planning',
      title: `Solo tienes ${planningScheduledNext10Days} publicaciones programadas en los próximos 10 días`,
      summary: 'Genera Flyers 4:5 o Carruseles profesionales con tu Brand Kit y prográmalos en Facebook + Instagram en 1 clic.',
      impactLabel: 'Presencia orgánica constante',
      campaignId: null,
      campaignName: null,
      suggestedTopic: 'Beneficio clave de tu solución + prueba de valor',
      creditCost: CREATIVE_CREDIT_COSTS.flyer_4_5.credits,
    });
  }

  return out;
}

export interface BrandPronunciationRule {
  term: string;
  spoken: string;
}

export function normalizePronunciationRules(raw: unknown): BrandPronunciationRule[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    const out: BrandPronunciationRule[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const term = String((item as any).term ?? (item as any).word ?? '').trim().slice(0, 64);
      const spoken = String((item as any).spoken ?? (item as any).phonetic ?? '').trim().slice(0, 96);
      if (!term || !spoken) continue;
      const key = term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ term, spoken });
      if (out.length >= 40) break;
    }
    return out;
  }
  if (typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .map(([k, v]) => ({ term: String(k || '').trim().slice(0, 64), spoken: String(v || '').trim().slice(0, 96) }))
      .filter((r) => r.term.length > 0 && r.spoken.length > 0)
      .slice(0, 40);
  }
  return [];
}

export function isValidBrandName(name?: string | null): boolean {
  const clean = String(name || '').replace(/™|®/g, '').trim();
  return clean.length >= 2 && clean.toLowerCase() !== 'general';
}

export function requireValidBrandName(name?: string | null): string {
  const clean = String(name || '').trim();
  if (!isValidBrandName(clean)) {
    throw new Error('Falta configurar el nombre de tu empresa o marca en el Brand Kit.');
  }
  return clean;
}

export function applyBrandPronunciationRules(
  text: string,
  pronunciationRules?: BrandPronunciationRule[] | null,
): string {
  let out = String(text || '');
  const rules = normalizePronunciationRules(pronunciationRules);
  if (!out || rules.length === 0) return out;
  // Longest term first so multi-word or domain terms match before shorter stems
  const sorted = [...rules].sort((a, b) => b.term.length - a.term.length);
  for (const rule of sorted) {
    const escaped = rule.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{N}_])`, 'giu');
    out = out.replace(rx, (_m, prefix: string) => `${prefix}${rule.spoken}`);
  }
  return out;
}

export const ALLOWED_BRAND_INDUSTRIES = [
  '',
  'business',
  'consulting',
  'accounting',
  'church',
  'real_estate',
  'dental',
  'health',
  'veterinary',
  'retail',
  'warehouse',
  'restaurant',
  'fitness',
  'education',
  'automotive',
  'construction',
  'legal',
  'beauty',
] as const;

export type BrandIndustryCode = (typeof ALLOWED_BRAND_INDUSTRIES)[number];

export function normalizeBrandStringList(raw: unknown, maxItems = 12, maxLen = 40): string[] {
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,;\n]+/)
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const clean = String(item || '').trim().slice(0, maxLen);
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export interface BrandKitLike {
  id?: string | null;
  company_id?: string | null;
  name: string;
  primary_color?: string | null;
  secondary_color?: string | null;
  accent_color?: string | null;
  gradient_end_color?: string | null;
  surface_color?: string | null;
  logo_url?: string | null;
  logo_white_url?: string | null;
  signature_url?: string | null;
  website_domain?: string | null;
  industry?: string | null;
  visual_keywords?: string[] | null;
  default_avoid_terms?: string[] | null;
  font_family?: string | null;
  voice_locale?: string | null;
  tone?: string | null;
  audience_address?: string | null;
  language?: string | null;
  country?: string | null;
  default_music_mood?: string | null;
  default_cta?: string | null;
  privacy_guard_enabled?: boolean | null;
  tagline?: string | null;
  value_props?: string[] | null;
  pronunciation_rules?: BrandPronunciationRule[] | null;
}

export type BrandKitStorageSubfolder = 'assets' | 'logos' | 'voice-previews' | 'stock-cache' | 'jobs';

export function sanitizeScopeId(raw?: string | null): string {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
}

export function buildBrandKitStoragePrefix(
  companyId: string,
  brandKitId: string,
  subfolder: BrandKitStorageSubfolder,
): string {
  const safeComp = sanitizeScopeId(companyId);
  const safeKit = sanitizeScopeId(brandKitId);
  if (!safeComp || !safeKit) {
    throw new Error('Se requieren company_id y brand_kit_id válidos para aislar activos en Storage.');
  }
  return `${safeComp}/creative-agent/brand-kits/${safeKit}/${subfolder}`;
}

export function extractCreativeStorageScopeFromUrl(
  rawUrl?: string | null,
): { isCreativeStorage: boolean; companyId: string | null; brandKitId: string | null; isSharedGlobal: boolean } {
  const clean = String(rawUrl || '').trim();
  if (!clean) return { isCreativeStorage: false, companyId: null, brandKitId: null, isSharedGlobal: false };

  let pathPart = clean;
  if (/^https?:\/\//i.test(clean)) {
    try {
      pathPart = decodeURIComponent(new URL(clean).pathname);
    } catch {
      return { isCreativeStorage: false, companyId: null, brandKitId: null, isSharedGlobal: false };
    }
  }

  // Strip optional bucket prefix ("marketing_assets:" or "/storage/v1/object/public/<bucket>/")
  pathPart = pathPart
    .replace(/^[a-z0-9_-]+:/i, '')
    .replace(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/[^/]+\//i, '')
    .replace(/^\/+/, '');

  if (pathPart.startsWith('shared/creative-voice-previews/')) {
    return { isCreativeStorage: true, companyId: null, brandKitId: null, isSharedGlobal: true };
  }

  const mKit = pathPart.match(/^([^/]+)\/creative-agent\/brand-kits\/([^/]+)\//i);
  if (mKit) {
    return { isCreativeStorage: true, companyId: mKit[1], brandKitId: mKit[2], isSharedGlobal: false };
  }

  const mComp = pathPart.match(/^([^/]+)\/creative-agent\//i);
  if (mComp) {
    return { isCreativeStorage: true, companyId: mComp[1], brandKitId: null, isSharedGlobal: false };
  }

  return { isCreativeStorage: false, companyId: null, brandKitId: null, isSharedGlobal: false };
}

export function isStorageUrlAllowedForBrandKit(
  url: string | null | undefined,
  companyId: string,
  brandKitId: string,
): { allowed: boolean; reason?: string } {
  const scope = extractCreativeStorageScopeFromUrl(url);
  if (!scope.isCreativeStorage) return { allowed: true };

  const safeComp = sanitizeScopeId(companyId);
  const safeKit = sanitizeScopeId(brandKitId);
  if (!safeComp || !safeKit) {
    return { allowed: false, reason: 'missing_brand_kit_scope' };
  }
  if (scope.isSharedGlobal) {
    return { allowed: false, reason: 'global_shared_storage_disallowed' };
  }
  if (!scope.companyId || scope.companyId.toLowerCase() !== safeComp.toLowerCase()) {
    return { allowed: false, reason: 'cross_tenant_asset' };
  }
  if (scope.brandKitId && scope.brandKitId.toLowerCase() !== safeKit.toLowerCase()) {
    return { allowed: false, reason: 'cross_brand_kit_asset' };
  }
  return { allowed: true };
}

export function assertBrandKitMediaIsolation(params: {
  companyId: string;
  brandKitId: string;
  urls: Array<string | null | undefined>;
}): { ok: true } | { ok: false; offendingUrl: string; reason: string } {
  for (const u of params.urls || []) {
    if (!u || !String(u).trim()) continue;
    const check = isStorageUrlAllowedForBrandKit(u, params.companyId, params.brandKitId);
    if (!check.allowed) {
      return { ok: false, offendingUrl: String(u), reason: check.reason || 'cross_brand_kit_asset' };
    }
  }
  return { ok: true };
}

export function resolveBrandLanguageAndCountry(brandKit?: BrandKitLike | null): {
  language: 'es' | 'en' | 'pt';
  languageLabel: string;
  country: string;
} {
  const rawLang = String(brandKit?.language || 'es').trim().toLowerCase();
  const language: 'es' | 'en' | 'pt' = rawLang === 'en' ? 'en' : rawLang === 'pt' ? 'pt' : 'es';
  const languageLabel =
    language === 'en' ? 'inglés natural comercial' : language === 'pt' ? 'portugués comercial natural' : 'español comercial natural';
  const country = String(brandKit?.country || '').trim().slice(0, 64);
  return { language, languageLabel, country };
}

export interface ReelWorkflowDemoStep {
  label: string;
  detail: string;
  status_badge: string;
}

export type SceneMediaRequirement = 'real_footage' | 'real_screen_capture' | 'brand_photo';

export interface PlannedSceneMedia {
  source:
    | 'user_assigned_media'
    | 'pixabay_live'
    | 'pixabay_live_video'
    | 'pixabay_live_photo'
    | 'pexels_live_video'
    | 'pexels_live_photo'
    | 'audited_catalog'
    | 'approved_brand_media'
    | 'missing_product_capture';
  media_type: 'video' | 'image' | 'none';
  url: string | null;
  preview_thumbnail_url: string | null;
  label: string;
  search_query: string;
  candidate_tags?: string;
  action_match_verified: boolean;
  needs_review: boolean;
  review_reason?: string | null;
  clip_key?: string | null;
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
      subject?: string;
      action?: string;
      visual_cue: string;
      media_requirement?: SceneMediaRequirement;
      video_search_query?: string;
      planned_media?: PlannedSceneMedia;
      visual_entrance?: SceneVisualEntrance;
      sfx?: SceneSfxDirective;
      motion_cues?: TimedMotionCue[];
      focus_highlight_mode?: FocusHighlightMode;
      focus_highlights?: SceneFocusHighlight[];
    }>;
  };
  detected_industry?: string;
  missing_product_capture?: boolean;
  missing_product_capture_message?: string | null;
  avoid_illustrated_demo?: boolean;
  mentioned_duration_s?: ReelDurationSeconds | null;
  duration_seconds?: ReelDurationSeconds;
  talent_region?: TalentRegion;
  logo_position?: LogoPosition;
  logo_scale?: number;
  reel_style?: ReelVisualStyle;
  voice_engine?: ReelVoiceEngine;
  voice_id?: string;
  voice_speed?: number;
  voice_style?: VoiceDeliveryStyle;
  music_mood?: ReelMusicMood;
  music_mix_volume?: number;
  cta_sfx?: SceneSfxDirective;
  motion_cues?: TimedMotionCue[];
  sfx_audit?: SfxAuditEntry[];
  background_image_url?: string | null;
  creative_direction?: string;
  resolved_cta_source?: 'cta_field' | 'brief_override' | 'brand_kit' | 'default';
  avoid_terms?: string[];
  scene_media_overrides?: Array<{
    slot: 'cover' | 'opening' | 'development' | 'closing' | number;
    url: string;
    media_type: 'image' | 'video';
    label?: string;
  }>;
  scene_media_audit?: Array<{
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
    selected_source: 'user_assigned_media' | 'pixabay_live' | 'approved_brand_media' | 'audited_catalog';
    selected_candidate: string;
    final_mp4_clip: string;
    fallback_reason: string | null;
  }>;
  workflow_demo?: ReelWorkflowDemo;
  vision_audit?: VisionCostAudit;
  video_metadata?: {
    width: number;
    height: number;
    duration_s: number;
    aspect_ratio: string;
    codec?: string;
    audio_codec?: string;
  };
}

export interface QaReport {
  score: number;
  passed: boolean;
  checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
  piiRedactedCount: number;
}

const PII_PHONE_RX = /(?:\+?503[\s.-]?)?\b[267]\d{3}[\s.-]?\d{4}\b/g;
const PII_DUI_RX = /\b\d{8}-\d\b/g;
const PII_EMAIL_RX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

export function stripSensitivePii(text: string): { clean: string; redactedCount: number } {
  let count = 0;
  let clean = String(text || '');
  for (const rx of [PII_DUI_RX, PII_EMAIL_RX, PII_PHONE_RX]) {
    clean = clean.replace(rx, () => {
      count += 1;
      return '[dato protegido]';
    });
  }
  return { clean, redactedCount: count };
}

export function enforceExactBrandSpelling(text: string, brandName?: string | null): string {
  let out = String(text || '');
  if (!out) return out;
  const cleanBrand = String(brandName || '').replace(/™|®/g, '').trim();
  if (cleanBrand.length >= 3 && cleanBrand.toLowerCase() !== 'general') {
    const escaped = cleanBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const brandHasAi = /\bai\b/i.test(cleanBrand);
    // If Brand Kit name does NOT include "AI", also strip unintended "<Brand> AI" drift (e.g. "miMarca AI" -> "MiMarca")
    if (!brandHasAi) {
      const rxWithAi = new RegExp(`(?<![a-z0-9@._/-])(${escaped})(?:\\s+ai)(?![a-z0-9._/-])`, 'gi');
      out = out.replace(rxWithAi, cleanBrand);
    }
    // Enforce exact Brand Kit capitalization everywhere EXCEPT inside domains/emails/URLs/hashtags (e.g. mimarca.ai)
    const rx = new RegExp(`(?<![a-z0-9@._/#-])(${escaped})(?![a-z0-9._/-])`, 'gi');
    out = out.replace(rx, cleanBrand);
  }
  return out;
}

/**
 * Deterministic QA check: detects ANY casing drift or unauthorized "AI" suffix on the brand name
 * across visible/spoken texts (ignoring domain URLs like brand.ai or hashtags).
 */
export function detectBrandNameDrift(
  texts: Array<string | null | undefined>,
  expectedBrandName?: string | null,
): { ok: boolean; driftedMatches: string[] } {
  const cleanBrand = String(expectedBrandName || '').replace(/™|®/g, '').trim();
  if (cleanBrand.length < 3 || cleanBrand.toLowerCase() === 'general') {
    return { ok: true, driftedMatches: [] };
  }
  const escaped = cleanBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const brandHasAi = /\bai\b/i.test(cleanBrand);
  const drifted = new Set<string>();
  const rxBrand = new RegExp(`(?<![a-z0-9@._/#-])(${escaped}(?:\\s+ai)?)(?![a-z0-9._/-])`, 'gi');
  for (const raw of texts) {
    const s = String(raw || '');
    if (!s) continue;
    let m: RegExpExecArray | null;
    rxBrand.lastIndex = 0;
    while ((m = rxBrand.exec(s)) !== null) {
      const found = m[1];
      const trailingAi = /\s+ai$/i.test(found);
      if (trailingAi && !brandHasAi) {
        drifted.add(found);
      } else if (!trailingAi && found !== cleanBrand) {
        drifted.add(found);
      }
    }
  }
  return { ok: drifted.size === 0, driftedMatches: Array.from(drifted) };
}

/**
 * Deterministic QA check: detects mid-sentence cuts between consecutive narration scenes
 * (e.g. Scene 2 ending without punctuation and Scene 3 starting lowercase).
 */
export function detectMidSentenceSceneSplits(
  scenes: Array<{ index?: number; narration?: string | null }>,
): { ok: boolean; badSplits: Array<{ scene_index: number; detail: string }> } {
  const list = Array.isArray(scenes) ? scenes : [];
  const badSplits: Array<{ scene_index: number; detail: string }> = [];
  for (let i = 0; i < list.length - 1; i++) {
    const cur = String(list[i]?.narration || '').replace(/\s+/g, ' ').trim();
    const nxt = String(list[i + 1]?.narration || '').replace(/\s+/g, ' ').trim();
    if (!cur || !nxt) continue;
    const endsSentence = /[.!?…»"']$/.test(cur);
    const nextStartsLower = /^[a-záéíóúüñ]/.test(nxt);
    if (!endsSentence || nextStartsLower) {
      badSplits.push({
        scene_index: Number(list[i]?.index) || i + 1,
        detail: `Escena ${Number(list[i]?.index) || i + 1} cortada a mitad de frase ("${cur.slice(-28)}" → "${nxt.slice(0, 28)}")`,
      });
    }
  }
  return { ok: badSplits.length === 0, badSplits };
}

export function truncateWholeWords(text: string, maxLen: number, ellipsis = ''): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const budget = Math.max(4, maxLen - ellipsis.length);
  const sliced = clean.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  let cut = lastSpace >= Math.floor(budget * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  // Never end a truncated Spanish headline/hook on a dangling connector ("y", "de", "para", "con", etc.)
  cut = cut.replace(/[,:;.\-–—]+$/, '').trim();
  cut = cut.replace(/\s+\b(?:y|e|o|u|de|del|al|en|con|para|por|el|la|los|las|su|sus)\s*$/i, '').trim();
  return `${cut}${ellipsis}`;
}

export function unwrapCreativeBriefJson(parsed: any): Record<string, any> | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (typeof parsed.headline === 'string' || parsed.reel_script || Array.isArray(parsed.bullets)) {
    return parsed;
  }
  for (const key of ['esquema_requerido', 'brief', 'creative', 'data', 'result', 'output', 'response', 'respuesta']) {
    const nested = parsed[key];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      if (typeof nested.headline === 'string' || nested.reel_script || Array.isArray(nested.bullets)) {
        return nested;
      }
    }
  }
  return null;
}

export function sanitizeAndScoreCreativeBrief(
  raw: CreativeBriefPayload,
  brandKit: BrandKitLike,
  format: CreativeFormat,
): { brief: CreativeBriefPayload; qa: QaReport } {
  const guardOn = brandKit.privacy_guard_enabled !== false;
  let piiRedactedCount = 0;

  const cleanStr = (s: string, maxLen: number): string => {
    const trimmed = enforceExactBrandSpelling(String(s || '').replace(/\s+/g, ' ').trim(), brandKit.name);
    if (!guardOn) return truncateWholeWords(trimmed, maxLen);
    const res = stripSensitivePii(trimmed);
    piiRedactedCount += res.redactedCount;
    return truncateWholeWords(res.clean, maxLen);
  };

  const cleanBrandName = requireValidBrandName(brandKit.name);

  const headline = cleanStr(raw.headline || cleanBrandName, 58);
  const subheadline = cleanStr(raw.subheadline || brandKit.tagline || '', 130);
  const kicker = cleanStr(
    raw.kicker && raw.kicker.trim().toLowerCase() !== 'general' ? raw.kicker : cleanBrandName.toUpperCase(),
    44,
  );
  const cta = cleanStr(raw.cta || brandKit.default_cta || 'Solicite una demo', 46);
  const bullets = (Array.isArray(raw.bullets) ? raw.bullets : [])
    .map((b) => cleanStr(String(b), 52))
    .filter(Boolean)
    .slice(0, 3);

  const cleanLong = (s: string): string => {
    const trimmed = enforceExactBrandSpelling(String(s || '').trim(), brandKit.name);
    if (!guardOn) return trimmed;
    const res = stripSensitivePii(trimmed);
    piiRedactedCount += res.redactedCount;
    return res.clean;
  };

  const social_caption = cleanLong(String(raw.social_caption || ''));
  const meta_ad_headline = cleanStr(raw.meta_ad_headline || headline, 42);
  const meta_ad_primary_text = cleanLong(String(raw.meta_ad_primary_text || raw.social_caption || ''));

  const slides = Array.isArray(raw.slides)
    ? raw.slides.slice(0, 5).map((sl, idx) => ({
        slide_number: idx + 1,
        kicker: cleanStr(sl.kicker || `PASO ${idx + 1}`, 28),
        headline: cleanStr(sl.headline || headline, 54),
        body: cleanStr(sl.body || subheadline, 120),
        highlight: cleanStr(sl.highlight || cta, 40),
        ...(sl.photo_search_query ? { photo_search_query: cleanStr(sl.photo_search_query, 90) } : {}),
        ...(sl.photo_url ? { photo_url: String(sl.photo_url).trim() } : {}),
      }))
    : undefined;

  const targetDurS = raw.duration_seconds === 120 ? 120 : raw.duration_seconds === 60 ? 60 : raw.duration_seconds === 30 ? 30 : 15;
  const sceneCountIn = Array.isArray(raw.reel_script?.scenes) ? raw.reel_script.scenes.length : 0;
  const maxReelScenes =
    targetDurS === 120 || sceneCountIn >= 11
      ? 14
      : targetDurS === 60 || sceneCountIn >= 8
        ? 10
        : targetDurS === 30 || sceneCountIn >= 6
          ? 7
          : 5;
  const maxDurationS = targetDurS === 120 ? 136 : targetDurS === 60 ? 68 : targetDurS === 30 ? 35 : 26;
  const maxSceneChars = targetDurS >= 60 ? 185 : 118;
  const reel_script = raw.reel_script
    ? {
        voice_locale: raw.reel_script.voice_locale || 'es-GT-AndresNeural',
        estimated_duration_s: Math.min(maxDurationS, Math.max(15, Number(raw.reel_script.estimated_duration_s) || targetDurS)),
        hook_overlay: [
          cleanStr(raw.reel_script.hook_overlay?.[0] || truncateWholeWords(headline, 34), 34),
          cleanStr(raw.reel_script.hook_overlay?.[1] || truncateWholeWords(cta, 32), 32),
        ] as [string, string],
        scenes: (raw.reel_script.scenes || []).slice(0, maxReelScenes).map((sc, idx) => ({
          index: idx + 1,
          narration: cleanStr(sc.narration, maxSceneChars),
          ...(sc.subject ? { subject: cleanStr(sc.subject, 80) } : {}),
          ...(sc.action ? { action: cleanStr(sc.action, 110) } : {}),
          visual_cue: cleanStr(sc.visual_cue, 120),
          ...(sc.media_requirement && ['real_footage', 'real_screen_capture', 'brand_photo'].includes(sc.media_requirement)
            ? { media_requirement: sc.media_requirement }
            : {}),
          ...(sc.video_search_query ? { video_search_query: cleanStr(sc.video_search_query, 80) } : {}),
          ...(sc.planned_media && typeof sc.planned_media === 'object' ? { planned_media: sc.planned_media } : {}),
          ...(sc.visual_entrance && ['fade', 'slide', 'highlight'].includes(sc.visual_entrance)
            ? { visual_entrance: sc.visual_entrance }
            : {}),
          ...(sc.sfx && typeof sc.sfx === 'object'
            ? {
                sfx: {
                  sfx_id: (['none', 'click', 'notification', 'transition', 'confirm'].includes(String(sc.sfx.sfx_id))
                    ? sc.sfx.sfx_id
                    : 'none') as CommercialSfxId,
                  ...(sc.sfx.trigger_word ? { trigger_word: cleanStr(String(sc.sfx.trigger_word), 32) } : {}),
                  ...(typeof sc.sfx.offset_ms === 'number' && Number.isFinite(sc.sfx.offset_ms)
                    ? { offset_ms: Math.max(-1000, Math.min(2000, Math.round(sc.sfx.offset_ms))) }
                    : {}),
                  ...(typeof sc.sfx.volume === 'number' && Number.isFinite(sc.sfx.volume)
                    ? { volume: Math.max(0.1, Math.min(1, Number(sc.sfx.volume.toFixed(2)))) }
                    : {}),
                  enabled: sc.sfx.enabled !== false && sc.sfx.sfx_id !== 'none',
                },
              }
            : {}),
          ...(Array.isArray(sc.motion_cues) && sc.motion_cues.length > 0
            ? { motion_cues: sc.motion_cues.slice(0, 4) }
            : {}),
        })),
      }
    : undefined;

  const brief: CreativeBriefPayload = {
    headline,
    subheadline,
    kicker,
    bullets: bullets.length > 0 ? bullets : ['Resultados medibles', 'Implementación guiada', 'Soporte local'],
    cta,
    social_caption,
    hashtags: (Array.isArray(raw.hashtags) ? raw.hashtags : [])
      .map((h) => (String(h).startsWith('#') ? String(h) : `#${String(h)}`).replace(/\s+/g, ''))
      .filter((h) => h.toLowerCase() !== '#general')
      .slice(0, 6),
    meta_ad_headline,
    meta_ad_primary_text,
    layout_variant: raw.layout_variant || 'hero_split',
    ...(raw.visual_style ? { visual_style: raw.visual_style } : {}),
    ...(raw.creative_finish ? { creative_finish: resolveCreativeFinish(raw.creative_finish, raw.reel_style) } : {}),
    ...(raw.duration_seconds ? { duration_seconds: raw.duration_seconds } : {}),
    ...(raw.talent_region ? { talent_region: raw.talent_region } : {}),
    ...(raw.logo_position ? { logo_position: raw.logo_position } : {}),
    ...(typeof raw.logo_scale === 'number' ? { logo_scale: Math.max(0.75, Math.min(1.8, raw.logo_scale)) } : {}),
    ...(raw.reel_style ? { reel_style: raw.reel_style } : {}),
    ...(raw.voice_engine ? { voice_engine: raw.voice_engine } : {}),
    ...(raw.voice_id ? { voice_id: raw.voice_id } : {}),
    ...(typeof raw.voice_speed === 'number' ? { voice_speed: Math.max(0.85, Math.min(1.15, Number(raw.voice_speed))) } : {}),
    ...(raw.voice_style ? { voice_style: resolveVoiceDeliveryStyle(raw.voice_style) } : {}),
    ...(raw.music_mood ? { music_mood: raw.music_mood } : {}),
    ...(typeof raw.music_mix_volume === 'number' && Number.isFinite(raw.music_mix_volume)
      ? { music_mix_volume: Math.max(0.05, Math.min(0.55, Number(raw.music_mix_volume.toFixed(2)))) }
      : {}),
    ...(raw.cta_sfx && typeof raw.cta_sfx === 'object' ? { cta_sfx: raw.cta_sfx } : {}),
    ...(Array.isArray(raw.motion_cues) && raw.motion_cues.length > 0 ? { motion_cues: raw.motion_cues.slice(0, 12) } : {}),
    ...(Array.isArray(raw.sfx_audit) && raw.sfx_audit.length > 0 ? { sfx_audit: raw.sfx_audit.slice(0, 24) } : {}),
    ...(raw.photo_art_direction ? { photo_art_direction: cleanStr(raw.photo_art_direction, 240) } : {}),
    ...(raw.photo_search_query ? { photo_search_query: cleanStr(raw.photo_search_query, 90) } : {}),
    ...(raw.stock_photo_source ? { stock_photo_source: raw.stock_photo_source } : {}),
    ...(raw.stock_photo_query ? { stock_photo_query: cleanStr(raw.stock_photo_query, 90) } : {}),
    ...(raw.stock_photo_author ? { stock_photo_author: cleanStr(raw.stock_photo_author, 60) } : {}),
    ...(Array.isArray(raw.video_tags) && raw.video_tags.length > 0
      ? {
          video_tags: raw.video_tags
            .map((t) => String(t || '').toLowerCase().replace(/[^a-z-]/g, '').trim())
            .filter((t) => t.length >= 3 && t.length <= 24)
            .slice(0, 6),
        }
      : {}),
    ...(raw.ai_photo_provider ? { ai_photo_provider: raw.ai_photo_provider } : {}),
    ...(slides ? { slides } : {}),
    ...(reel_script ? { reel_script } : {}),
    background_image_url: raw.background_image_url || null,
    ...(raw.detected_industry ? { detected_industry: String(raw.detected_industry).trim().slice(0, 40) } : {}),
    ...(typeof raw.missing_product_capture === 'boolean' ? { missing_product_capture: raw.missing_product_capture } : {}),
    ...(raw.missing_product_capture_message !== undefined
      ? { missing_product_capture_message: raw.missing_product_capture_message ? String(raw.missing_product_capture_message).slice(0, 140) : null }
      : {}),
    ...(typeof raw.avoid_illustrated_demo === 'boolean' ? { avoid_illustrated_demo: raw.avoid_illustrated_demo } : {}),
    ...(raw.mentioned_duration_s !== undefined ? { mentioned_duration_s: raw.mentioned_duration_s } : {}),
    ...(raw.creative_direction ? { creative_direction: String(raw.creative_direction).trim().slice(0, 2000) } : {}),
    ...(raw.resolved_cta_source ? { resolved_cta_source: raw.resolved_cta_source } : {}),
    ...(Array.isArray(raw.avoid_terms) && raw.avoid_terms.length > 0 ? { avoid_terms: raw.avoid_terms.slice(0, 20) } : {}),
    ...(Array.isArray(raw.scene_media_overrides) && raw.scene_media_overrides.length > 0
      ? { scene_media_overrides: raw.scene_media_overrides.slice(0, 14) }
      : {}),
    ...(Array.isArray(raw.scene_media_audit) && raw.scene_media_audit.length > 0
      ? { scene_media_audit: raw.scene_media_audit.slice(0, 16) }
      : {}),
    ...(raw.workflow_demo && typeof raw.workflow_demo === 'object'
      ? {
          workflow_demo: {
            opening_context_label: cleanStr(raw.workflow_demo.opening_context_label || 'SITUACIÓN REAL', 36),
            opening_message: cleanStr(raw.workflow_demo.opening_message || headline, 68),
            demo_badge: cleanStr(raw.workflow_demo.demo_badge || `ASÍ LO RESUELVE ${cleanBrandName.toUpperCase()}`, 40),
            demo_title: cleanStr(raw.workflow_demo.demo_title || 'Cómo funciona paso a paso', 52),
            steps: (Array.isArray(raw.workflow_demo.steps) ? raw.workflow_demo.steps : [])
              .slice(0, 3)
              .map((st, idx) => ({
                label: cleanStr(st?.label || `Paso ${idx + 1}`, 42),
                detail: cleanStr(st?.detail || '', 62),
                status_badge: cleanStr(st?.status_badge || 'Listo', 22),
              })),
            approved_stat:
              raw.workflow_demo.approved_stat &&
              raw.workflow_demo.approved_stat.label &&
              raw.workflow_demo.approved_stat.value
                ? {
                    label: cleanStr(raw.workflow_demo.approved_stat.label, 34),
                    value: cleanStr(raw.workflow_demo.approved_stat.value, 18),
                  }
                : null,
            ...(raw.workflow_demo.real_screen_url
              ? { real_screen_url: String(raw.workflow_demo.real_screen_url).trim() }
              : {}),
            ...(raw.workflow_demo.avoid_illustrated_demo ? { avoid_illustrated_demo: true } : {}),
            ...(typeof raw.workflow_demo.missing_product_capture === 'boolean'
              ? { missing_product_capture: raw.workflow_demo.missing_product_capture }
              : {}),
            ...(raw.workflow_demo.missing_product_capture_message !== undefined
              ? {
                  missing_product_capture_message: raw.workflow_demo.missing_product_capture_message
                    ? String(raw.workflow_demo.missing_product_capture_message).slice(0, 140)
                    : null,
                }
              : {}),
          },
        }
      : {}),
    ...(raw.vision_audit && typeof raw.vision_audit === 'object' ? { vision_audit: raw.vision_audit } : {}),
    ...(raw.video_metadata ? { video_metadata: raw.video_metadata } : {}),
  };

  const checks = [
    {
      id: 'headline_fit',
      label: 'Titular sin desborde visual',
      ok: brief.headline.length >= 8 && brief.headline.length <= 54,
      detail: `${brief.headline.length} caracteres (óptimo ≤ 54)`,
    },
    {
      id: 'cta_clarity',
      label: 'Llamado a la acción claro',
      ok: brief.cta.length >= 6 && brief.cta.length <= 46,
      detail: brief.cta,
    },
    {
      id: 'brand_colors',
      label: 'Paleta oficial de Brand Kit aplicada',
      ok: /^#[0-9a-f]{6}$/i.test(String(brandKit.primary_color || '')),
      detail: String(brandKit.primary_color || 'Por defecto'),
    },
    {
      id: 'privacy_guard',
      label: 'Protección de datos privados (Cero PII)',
      ok: piiRedactedCount === 0,
      detail: piiRedactedCount === 0 ? 'Sin teléfonos, DUI ni correos expuestos' : `${piiRedactedCount} dato(s) protegido(s) automáticamente`,
    },
    {
      id: 'format_completeness',
      label: 'Estructura completa del formato',
      ok:
        format === 'carousel_4_5'
          ? Boolean(brief.slides && brief.slides.length >= 3)
          : format === 'reel_9_16'
            ? Boolean(brief.reel_script && brief.reel_script.scenes.length >= 4)
            : brief.bullets.length >= 2 && brief.social_caption.length >= 40,
      detail:
        format === 'carousel_4_5'
          ? `${brief.slides?.length || 0} láminas estructuradas`
          : format === 'reel_9_16'
            ? `${brief.reel_script?.scenes.length || 0} escenas narradas (~${brief.reel_script?.estimated_duration_s || 30}s)`
            : `${brief.bullets.length} pilares de valor + copy listo`,
    },
  ];

  const passedCount = checks.filter((c) => c.ok).length;
  const score = Math.round((passedCount / checks.length) * 100);

  return {
    brief,
    qa: {
      score,
      passed: score >= 80,
      checks,
      piiRedactedCount,
    },
  };
}

export function isMetaOrVisualStageDirectionCta(candidate: string): boolean {
  const cNorm = String(candidate || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cNorm) return true;
  if (
    /\b(texto\s+del\s+campo\s+cta|campo\s+cta|campo\s+de\s+cta|cta\s+(?:configurado|existente|del\s+kit|del\s+brand\s+kit|de\s+la\s+marca|seleccionado|guardado)|su\s+propio\s+cta|el\s+cta\s+de\s+(?:la\s+marca|su\s+empresa)|llamado\s+a\s+la\s+accion\s+configurado)\b/.test(
      cNorm,
    )
  ) {
    return true;
  }
  // Visual / editorial stage directions written under "Cierre: ..." (e.g. "Pantalla final limpia con el logo de la marca y llamado a probar...")
  // describe the visual end-card layout and MUST NEVER become button copy or spoken TTS narration!
  if (
    /^(?:pantalla|tarjeta|placa|escena|toma|plano|cuadro|imagen|video|fondo|animacion|cierre|logo|logotipo|mostrar|mostrando|aparece|entra|cerrar\s+con)\b/.test(
      cNorm,
    ) &&
    /\b(final|limpia|limpio|logo|logotipo|marca|boton|cta|llamado|equipo|pastor|sonriendo|blanco|oscuro|visual)\b/.test(cNorm)
  ) {
    return true;
  }
  if (
    /\b(pantalla\s+final|tarjeta\s+final|placa\s+final|escena\s+final|toma\s+final|plano\s+final|cierre\s+limpio|cierre\s+visual|fondo\s+limpio|con\s+el\s+logo|logo\s+de\s+|mostrar\s+el\s+logo|mostrando\s+el\s+logo|llamado\s+a\s+(?:probar|la\s+accion)|boton\s+de\s+cierre|boton\s+cta)\b/.test(
      cNorm,
    )
  ) {
    return true;
  }
  return false;
}

export function stripLeakedStageDirectionSentences(text: string): string {
  const raw = String(text || '').trim();
  if (!raw) return raw;
  const paragraphs = raw.split(/\n{2,}/);
  const cleanedParagraphs = paragraphs
    .map((para) => {
      const sentences = para.split(/(?<=[.!?])\s+|\n+/);
      const kept = sentences.filter((s) => {
        const clean = s.replace(/[.!?]+$/g, '').trim();
        if (!clean) return false;
        return !isMetaOrVisualStageDirectionCta(clean);
      });
      return kept.join(' ').replace(/\s{2,}/g, ' ').trim();
    })
    .filter(Boolean);
  return cleanedParagraphs.join('\n\n').trim();
}

export function extractExplicitCtaFromBrief(params: {
  topic?: string;
  objective?: string;
  extraNotes?: string;
  explicitCta?: string | null;
  brandDefaultCta?: string | null;
  brandName?: string | null;
}): { cta: string; source: 'cta_field' | 'brief_override' | 'brand_kit' | 'default'; explicitKeyword?: string; allowFreeTrial: boolean } {
  const topic = String(params.topic || '').trim();
  const objective = String(params.objective || '').trim();
  const extraNotes = String(params.extraNotes || '').trim();
  const explicitFieldCta = String(params.explicitCta || '').replace(/\s+/g, ' ').trim();
  const brandDefault = String(params.brandDefaultCta || '').trim();
  const combinedBrief = `${extraNotes}\n${objective}\n${topic}`.trim();
  const combinedNorm = combinedBrief
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const combinedWithoutAvoid = combinedNorm.replace(
    /\b(?:evitar|sin|no\s+mostrar|no\s+incluir|no\s+mencionar|nada\s+de)\b[^\n.;]{0,180}/g,
    ' ',
  );
  const allowFreeTrial =
    /\b(30\s*dias\s*gratis|prueba\s*gratis|prueba\s*gratuita|probar(?:\s+(?:la\s+)?(?:plataforma|app|herramienta|sistema))?\s+gratis|plataforma\s+gratis|mes\s*gratis|free\s*trial)\b/.test(
      combinedWithoutAvoid,
    );

  // 0) Explicit user-configured CTA field takes absolute precedence for the closing button!
  //    (Voiceover ONLY speaks it if it is already part of the approved script.)
  if (explicitFieldCta.length >= 2) {
    const cleanField = truncateWholeWords(enforceExactBrandSpelling(explicitFieldCta, params.brandName), 46);
    const kwMatch = cleanField.match(/\b([A-ZÁÉÍÓÚÑ]{3,16})\b/);
    return {
      cta: cleanField,
      source: 'cta_field',
      explicitKeyword: kwMatch?.[1],
      allowFreeTrial: allowFreeTrial || /\b(30\s*d[ií]as\s*gratis|gratis)\b/i.test(cleanField),
    };
  }

  // 1) Explicit quoted closing/CTA phrase inside extraNotes / objective / topic (e.g. «Escríbanos EQUIPO para una demo»)
  const quotedClosingPatterns = [
    /(?:cierre|cta|llamado\s+a\s+la\s+acci[oó]n|final(?:ice|izar)?|termina(?:r)?|debe\s+decir|que\s+diga)[^\n"«“”']{0,48}[«"“']([^»"”'\n]{6,52})[»"”']/i,
    /[«"“]((?:escr[ií]banos|escr[ií]benos|escribe|env[ií]a|env[ií]e|comenta|comente|solicita|solicite|agenda|agende|pide|pida)[^»"”\n]{3,44})[»"”]/i,
  ];
  for (const rx of quotedClosingPatterns) {
    const m = combinedBrief.match(rx);
    if (m?.[1]) {
      const extracted = enforceExactBrandSpelling(m[1].replace(/\s+/g, ' ').trim(), params.brandName);
      if (extracted.length >= 6 && !isMetaOrVisualStageDirectionCta(extracted)) {
        const kwMatch = extracted.match(/\b([A-ZÁÉÍÓÚÑ]{3,16})\b/);
        return {
          cta: truncateWholeWords(extracted, 44),
          source: 'brief_override',
          explicitKeyword: kwMatch?.[1],
          allowFreeTrial,
        };
      }
    }
  }

  // 2) Direct Spanish CTA sentence in extraNotes / objective (e.g. "cierre: Escríbanos EQUIPO para una demo")
  const labeledRx =
    /(?:^|\n|[.;])\s*(?:cierre|cta|llamado\s+a\s+la\s+acci[oó]n)\s*(?:debe\s+decir|con|:|-)\s*([^\n.;]{6,52})/i;
  const labeledMatch = combinedBrief.match(labeledRx);
  if (labeledMatch?.[1]) {
    const rawCta = labeledMatch[1].replace(/^[«"“'\s]+|[»"”'\s]+$/g, '').trim();
    if (rawCta.length >= 6 && !/^(para|de|el|la|un|una)\s+solicitar\b/i.test(rawCta) && !isMetaOrVisualStageDirectionCta(rawCta)) {
      const kwMatch = rawCta.match(/\b([A-ZÁÉÍÓÚÑ]{3,16})\b/);
      return {
        cta: truncateWholeWords(enforceExactBrandSpelling(rawCta, params.brandName), 44),
        source: 'brief_override',
        explicitKeyword: kwMatch?.[1],
        allowFreeTrial,
      };
    }
  }

  // 3) Keyword-triggered CTA (e.g. "escríbanos EQUIPO para una demo" or "escriban la palabra EQUIPO para demo")
  const keywordCtaRx =
    /(?:escr[ií]banos|escr[ií]benos|escriban|escribe|env[ií]e|env[ií]a|comente|comenta|mande|manda)\s+(?:la\s+palabra\s+)?[«"“']?([A-ZÁÉÍÓÚÑ]{3,16})[»"”']?(?:\s+para\s+(?:una\s+)?(demo(?:straci[oó]n)?|informaci[oó]n|cotizaci[oó]n|asesor[ií]a))?/i;
  const kwM = combinedBrief.match(keywordCtaRx);
  if (kwM?.[1]) {
    const word = kwM[1].toUpperCase();
    const purpose = kwM[2] ? (kwM[2].toLowerCase().startsWith('demo') ? 'para una demo' : `para ${kwM[2].toLowerCase()}`) : 'para una demo';
    return {
      cta: `Escríbanos ${word} ${purpose}`,
      source: 'brief_override',
      explicitKeyword: word,
      allowFreeTrial,
    };
  }

  // 4) If the brief explicitly requests a demo/demonstration, NEVER let a stale "30 días gratis" Brand Kit default hijack it!
  const asksForDemo = /\b(demo|demostracion|agendar\s+reunion|solicitar\s+una\s+demo)\b/.test(combinedNorm);
  const brandDefaultIsFreeTrial = /\b(30\s*dias\s*gratis|gratis|free\s*trial)\b/i.test(
    brandDefault.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
  );
  if (asksForDemo && (!brandDefault || (brandDefaultIsFreeTrial && !allowFreeTrial))) {
    return {
      cta: 'Solicite una demo',
      source: 'brief_override',
      allowFreeTrial,
    };
  }

  // 5) Otherwise honor Brand Kit default CTA (unless it's a free trial contradicted by a non-trial brief)
  if (brandDefault && !(brandDefaultIsFreeTrial && !allowFreeTrial)) {
    return {
      cta: truncateWholeWords(enforceExactBrandSpelling(brandDefault, params.brandName), 44),
      source: 'brand_kit',
      allowFreeTrial,
    };
  }

  return {
    cta: 'Solicite su demostración',
    source: 'default',
    allowFreeTrial,
  };
}

// v4: each candidate must ALSO literally illustrate the spoken phrase, so allow a few more checks per scene.
export const MAX_VISION_CANDIDATES_PER_SCENE = 5;

export interface VisionCandidateVerdict {
  approved: boolean;
  is_real_camera_people: boolean;
  is_hands_or_illustration_or_abstract: boolean;
  matches_talent_region: boolean;
  violates_avoid_terms: boolean;
  matches_scene_context: boolean;
  reason_es: string;
  /** v5: 0-10 how clearly the shot illustrates the spoken phrase (10 literal, 6+ clearly related). */
  match_score?: number;
  /** v5: passes every hard quality rule (real people, not 3D, not back-turned, region, avoid terms). */
  quality_ok?: boolean;
  /** v6.3: factual Spanish description of what Vision actually sees in the frame. */
  what_is_seen_es?: string;
}

export interface VisionCostAudit {
  max_candidates_per_scene: number;
  candidates_evaluated: number;
  cache_hits: number;
  api_calls: number;
  approved_count: number;
  rejected_count: number;
  estimated_cost_usd: number;
  qa_sheet_calls?: number;
  qa_sheet_cost_usd?: number;
  rejected_samples: Array<{ clip_key: string; reason_es: string }>;
}

export function requiresStrictHispanicTalent(
  extraNotes?: string | null,
  brandKit?: BrandKitLike | null,
): boolean {
  const hay = `${extraNotes || ''} ${(brandKit?.visual_keywords || []).join(' ')}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(solo\s+personas?\s+hispanas?|unicamente\s+personas?\s+hispanas?|personas?\s+hispanas?|talento\s+hispano|rostros?\s+hispanos?|solo\s+latinos?|personas?\s+latinas?)\b/.test(hay);
}

export function computeVisionCriteriaHash(params: {
  talentRegion?: string;
  visualIndustry?: string;
  avoidTerms?: string[];
  strictHispanicOnly?: boolean;
  /** v6: the exact spoken phrase + visual description of THIS scene. A clip approved for one phrase is NOT approved for another. */
  sceneContext?: string;
}): string {
  const norm = {
    v: 6,
    sc: String(params.sceneContext || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 240),
    r: params.talentRegion === 'international' ? 'international' : 'latam',
    sh: params.strictHispanicOnly ? 1 : 0,
    i: String(params.visualIndustry || 'business').toLowerCase().trim(),
    a: Array.from(
      new Set(
        (params.avoidTerms || [])
          .map((t) => String(t || '').toLowerCase().trim())
          .filter((t) => t.length >= 3),
      ),
    )
      .sort()
      .slice(0, 40),
  };
  const payload = JSON.stringify(norm);
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c + ((i + 1) * 31);
    h2 = Math.imul(h2, 16777619);
  }
  return `v6_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

export function computeGpt4oVisionCostUsd(promptTokens?: number | null, completionTokens?: number | null): number {
  const pt = Number(promptTokens);
  const ct = Number(completionTokens);
  const safePt = Number.isFinite(pt) && pt > 0 ? pt : 360;
  const safeCt = Number.isFinite(ct) && ct > 0 ? ct : 70;
  return Number((((safePt / 1_000_000) * 2.5) + ((safeCt / 1_000_000) * 10.0)).toFixed(6));
}

export function computeGpt4oMiniVisionCostUsd(promptTokens?: number | null, completionTokens?: number | null): number {
  const pt = Number(promptTokens);
  const ct = Number(completionTokens);
  if (Number.isFinite(pt) && pt > 0 && Number.isFinite(ct) && ct >= 0) {
    // OpenAI gpt-4o-mini list pricing: $0.15 / 1M input tokens, $0.60 / 1M output tokens
    return Number(((pt * 0.15 + ct * 0.6) / 1_000_000).toFixed(6));
  }
  // Conservative low-detail image verification fallback (~280 input + 75 output tokens)
  return 0.00009;
}

const NEGATIVE_SENTENCE_START_RX =
  /\b(?:evitar|evite|evita|no\s+mostrar|no\s+incluir|no\s+mencionar|no\s+usar|no\s+utilizar|no\s+poner|no\s+pongas|no\s+quiero|nada\s+de|prohibido|nunca\s+(?:mostrar|usar|incluir)|avoid|do\s+not\s+show|never\s+show|without)\b/i;

const INLINE_NEGATIVE_CLAUSE_RX =
  /\b(?:evitar|evite|evita|no\s+mostrar|no\s+incluir|no\s+mencionar|no\s+usar|no\s+utilizar|no\s+poner|no\s+pongas|no\s+quiero|nada\s+de|prohibido|nunca\s+(?:mostrar|usar|incluir)|sin\s+(?:mostrar|usar|incluir|excel|hojas?|papel(?:es)?|animales?|cafe|tazas?|cliches?|religios[oa]s?|pastores?|iglesias?|templos?|pulpitos?|escenas?\s+vacias?)|avoid|do\s+not\s+show|never\s+show|without)\b(?:[^\n.;]|\.\d)*/gi;

const AVOID_STOPWORDS = new Set([
  'evitar', 'evite', 'evita', 'mostrar', 'incluir', 'mencionar', 'usar', 'utilizar', 'poner', 'pongas', 'quiero',
  'nada', 'prohibido', 'nunca', 'avoid', 'never', 'show', 'without', 'para', 'como', 'sobre', 'entre', 'desde',
  'hasta', 'hacia', 'donde', 'cuando', 'quien', 'quienes', 'cual', 'cuales', 'esto', 'esta', 'estos', 'estas',
  'esos', 'esas', 'aquel', 'todo', 'toda', 'todos', 'todas', 'otro', 'otra', 'otros', 'otras', 'mismo', 'misma',
  'pero', 'sino', 'aunque', 'porque', 'pues', 'tampoco', 'solo', 'solamente', 'mucho', 'mucha', 'poco', 'poca',
  'muy', 'mas', 'menos', 'algo', 'algun', 'alguna', 'ningun', 'ninguna', 'cosa', 'cosas', 'tipo', 'tipos',
  'escena', 'escenas', 'imagen', 'imagenes', 'video', 'videos', 'clip', 'clips', 'foto', 'fotos', 'pantalla',
  'dar', 'impresion', 'llega', 'llegar', 'lenguaje', 'estilo', 'tono', 'cliche', 'cliches', 'visual', 'visuales',
  'with', 'from', 'that', 'this', 'them', 'they', 'there', 'their', 'about', 'into', 'like', 'just',
]);

const AVOID_CONCEPT_EXPANSIONS: Array<[RegExp, string[]]> = [
  [
    /\b(?:pastor(?:es|al)?|iglesias?|templos?|pulpitos?|predicas?|congregacion(?:es)?|religios[oa]s?|liturgic[oa]s?|hermanos?|cultos?|biblias?|oracion(?:es)?|crucifijos?|altares?|parroquias?|santuarios?|clero|clerical)\b/,
    [
      'pastor', 'preacher', 'minister', 'church', 'chapel', 'temple', 'pulpit', 'sermon',
      'congregation', 'religious', 'religion', 'worship', 'christian', 'bible', 'prayer',
      'pray', 'cross', 'crucifix', 'altar', 'cathedral', 'sanctuary', 'pew', 'liturgy',
    ],
  ],
  [
    /\b(?:vaci[oa]s?|desiert[oa]s?|nadie|solitari[oa]s?|soledad|abandonad[oa]s?|sin\s+gente|salas?\s+desiertas?)\b/,
    ['empty', 'deserted', 'vacant', 'nobody', 'lonely', 'abandoned', 'empty_room', 'empty_seats'],
  ],
  [
    /\b(?:excel|hojas?\s+de\s+calculo|hojas?|calculador(?:a|as)?|papel(?:es|eria)?|planillas?)\b/,
    ['excel', 'spreadsheet', 'calculator', 'paper', 'paperwork'],
  ],
  [
    /\b(?:animal(?:es)?|perros?|gatos?|mascotas?|ovejas?)\b/,
    ['animal', 'dog', 'cat', 'sheep', 'pet'],
  ],
  [
    /\b(?:cafe|tazas?|baristas?|bebidas?)\b/,
    ['coffee', 'cup', 'mug', 'cafe', 'barista'],
  ],
  [
    /\b(?:gratis|30\s*dias|prueba\s+gratis|free\s*trial)\b/,
    ['30_dias_gratis', 'gratis', 'free_trial'],
  ],
  [
    /\b(?:manos?|dibujos?|ilustracion(?:es)?|caricaturas?|vectores?|robots?|sintetic[oa]s?)\b/,
    ['hands', 'illustration', 'drawing', 'cartoon', 'vector', 'robot'],
  ],
  [
    /\b(?:oscur[oa]s?|tristes?|estres(?:ad[oa]s?)?|aburr?id[oa]s?|frio|fria)\b/,
    ['dark', 'sad', 'stressed', 'gloomy', 'boring'],
  ],
  [
    /\b(?:montacargas|bodegas?|almacenes?|fabrica|industrial)\b/,
    ['forklift', 'warehouse', 'pallet', 'factory', 'cargo'],
  ],
];

/**
 * Strips ALL negative / "Qué evitar" clauses so excluded concepts NEVER pollute
 * industry classification, positive hooks, or stock search queries.
 */
export function stripNegativeClauses(text?: string | null): string {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const sentences = raw.split(/(?<=[.!?\n;])\s+|\n+/);
  const kept: string[] = [];
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    const normS = trimmed.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (NEGATIVE_SENTENCE_START_RX.test(normS)) {
      // Keep only text strictly BEFORE the negative clause marker in this sentence
      const cleaned = trimmed.replace(INLINE_NEGATIVE_CLAUSE_RX, ' ').replace(/\s{2,}/g, ' ').trim();
      if (cleaned.length >= 6) kept.push(cleaned);
    } else {
      const cleaned = trimmed.replace(INLINE_NEGATIVE_CLAUSE_RX, ' ').replace(/\s{2,}/g, ' ').trim();
      if (cleaned) kept.push(cleaned);
    }
  }
  return kept.join(' ').replace(/\s{2,}/g, ' ').trim();
}

export function extractAvoidTermsFromBrief(
  extraNotes?: string,
  brandDefaultAvoid?: string[] | null,
): string[] {
  const rawNorm = String(extraNotes || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const avoid = new Set<string>();
  const negativeClauses: string[] = [];

  if (rawNorm) {
    // 1) Collect full negative clauses across sentences/newlines (handles multi-line 600+ char directives!)
    const sentences = rawNorm.split(/(?<=[.!?\n;])\s+|\n+/);
    for (const sentence of sentences) {
      const m = sentence.match(INLINE_NEGATIVE_CLAUSE_RX);
      if (m) {
        for (const seg of m) negativeClauses.push(seg);
      }
    }

    for (const clause of negativeClauses) {
      // Expand bilingual visual concepts
      for (const [rx, expanded] of AVOID_CONCEPT_EXPANSIONS) {
        if (rx.test(clause)) {
          for (const term of expanded) avoid.add(term);
        }
      }
      // Also capture every concrete word (length >= 4) explicitly banned by the user for ANY industry
      const tokens = clause
        .replace(/[«»"“”'`()[\]{},.:;!?]/g, ' ')
        .split(/[^a-z0-9_]+/)
        .filter((tok) => tok.length >= 4 && !AVOID_STOPWORDS.has(tok) && !/^\d+$/.test(tok));
      for (const tok of tokens) {
        avoid.add(tok);
      }
    }
  }

  // 2) Merge Brand Kit default_avoid_terms (with the same concept expansion so Spanish defaults also block English Pixabay tags)
  for (const item of brandDefaultAvoid || []) {
    const cleanItem = String(item || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    if (cleanItem.length < 3) continue;
    avoid.add(cleanItem);
    for (const [rx, expanded] of AVOID_CONCEPT_EXPANSIONS) {
      if (rx.test(cleanItem)) {
        for (const term of expanded) avoid.add(term);
      }
    }
  }

  return Array.from(avoid).slice(0, 64);
}

const RELIGIOUS_VISUAL_BAN_TERMS = new Set([
  'church', 'pastor', 'pastores', 'iglesia', 'iglesias', 'temple', 'templo', 'templos',
  'pulpit', 'pulpito', 'pulpitos', 'sermon', 'predica', 'predicas', 'religious', 'religioso',
  'religiosos', 'religiosa', 'religiosas', 'congregation', 'congregacion', 'congregaciones',
  'chapel', 'worship', 'liturgy', 'liturgico', 'liturgica', 'hermanos', 'culto', 'cultos',
]);

export function hasReligiousVisualBan(avoidTerms?: string[] | null): boolean {
  if (!Array.isArray(avoidTerms) || avoidTerms.length === 0) return false;
  return avoidTerms.some((t) => RELIGIOUS_VISUAL_BAN_TERMS.has(String(t || '').toLowerCase().trim()));
}

/**
 * Resolves the effective industry used ONLY for visual stock searches:
 * If a Brand Kit's industry is 'church' (e.g. a church-tech platform) BUT the user's "Qué evitar"
 * explicitly forbids pastors/churches/temples/congregations, visual stock search switches cleanly
 * to 'business' (modern professional teams & laptops) instead of fighting church-only filters!
 */
export function resolveEffectiveVisualIndustry(industry: string, avoidTerms?: string[] | null): string {
  const ind = String(industry || 'business').toLowerCase().trim() || 'business';
  if (ind === 'church' && hasReligiousVisualBan(avoidTerms)) {
    return 'business';
  }
  return ind;
}

const DEFAULT_CLEAN_QUERY_BY_INDUSTRY: Record<string, string> = {
  church: 'church volunteer team smiling community',
  accounting: 'accountant working laptop modern office',
  consulting: 'business consultant executive team meeting laptop',
  dental: 'dentist smiling patient modern dental clinic',
  veterinary: 'veterinarian examining dog modern clinic',
  health: 'doctor consulting patient modern clinic',
  restaurant: 'chef smiling restaurant kitchen service',
  automotive: 'auto mechanic inspecting car garage',
  construction: 'architect engineer reviewing blueprint site',
  legal: 'lawyer client meeting modern office',
  education: 'teacher students classroom laptop learning',
  real_estate: 'real estate agent smiling couple modern home',
  beauty: 'beauty salon stylist smiling client',
  fitness: 'fitness coach training client modern gym',
  warehouse: 'warehouse worker checking inventory tablet',
  retail: 'store owner smiling customer checkout tablet',
  business: 'hispanic team meeting laptop modern office',
};

/**
 * Guarantees NO term from "Qué evitar" EVER enters a Pixabay / stock search query!
 */
export function sanitizeStockQueryAgainstAvoid(
  rawQuery: string,
  avoidTerms: string[] = [],
  visualIndustry = 'business',
  brandVisualKeywords?: string[] | null,
): string {
  const avoidSet = new Set(
    (avoidTerms || [])
      .map((t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim())
      .filter((t) => t.length >= 3),
  );
  const banReligious = hasReligiousVisualBan(avoidTerms);
  const banMedicalInvasive = Array.from(avoidSet).some((t) =>
    /^(jeringa|jeringas|aguja|agujas|sangre|syringe|syringes|needle|needles|blood|inyeccion|inyecciones|dolor)$/.test(t),
  );
  const INVASIVE_CLINICAL_TERMS = new Set([
    'treatment', 'treatments', 'examining', 'examination', 'procedure', 'surgery',
    'drill', 'injection', 'syringe', 'needle', 'blood', 'discomfort', 'pain',
    'braces', 'instrument', 'instruments', 'tool', 'tools',
  ]);

  const isTokenBanned = (tok: string): boolean => {
    const t = tok.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!t) return true;
    if (avoidSet.has(t)) return true;
    if (t.endsWith('s') && t.length >= 4 && avoidSet.has(t.slice(0, -1))) return true;
    if (avoidSet.has(`${t}s`)) return true;
    if (banReligious && RELIGIOUS_VISUAL_BAN_TERMS.has(t)) return true;
    if (banMedicalInvasive && INVASIVE_CLINICAL_TERMS.has(t)) return true;
    return false;
  };

  const kept = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !isTokenBanned(w));

  if (kept.length >= 2) {
    return kept.slice(0, 6).join(' ');
  }

  // Try safe Brand Kit visual keywords if provided and not banned
  const safeBrandKw = (brandVisualKeywords || [])
    .flatMap((kw) => String(kw || '').replace(/[^a-zA-Z0-9\s-]/g, ' ').split(/\s+/))
    .filter((w) => w.length >= 3 && !isTokenBanned(w));
  if (safeBrandKw.length >= 2) {
    return Array.from(new Set([...safeBrandKw.slice(0, 3), 'people', 'smiling'])).slice(0, 5).join(' ');
  }

  const ind = resolveEffectiveVisualIndustry(visualIndustry, avoidTerms);
  const fallback = DEFAULT_CLEAN_QUERY_BY_INDUSTRY[ind] || DEFAULT_CLEAN_QUERY_BY_INDUSTRY.business;
  const fallbackKept = fallback.split(/\s+/).filter((w) => !isTokenBanned(w));
  return fallbackKept.length >= 2 ? fallbackKept.join(' ') : 'hispanic team meeting modern office laptop';
}

/**
 * Strips any explicitly forbidden words/phrases from spoken narration when listed in "Qué evitar"
 * (e.g. "hermanos", "pastores", "templos", "púlpitos", "prédicas", "nadie llega") without touching
 * the Brand Kit's exact brand name!
 */
export function stripAvoidTermsFromNarration(
  text: string,
  avoidTerms: string[] = [],
  brandName?: string | null,
): { text: string; removed: string[] } {
  let out = String(text || '').trim();
  if (!out || !Array.isArray(avoidTerms) || avoidTerms.length === 0) {
    return { text: out, removed: [] };
  }
  const brandNorm = String(brandName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const removed: string[] = [];

  // Map banned Spanish liturgical/cliché narration words to clean neutral operational replacements
  const NARRATION_REPLACEMENTS: Array<[RegExp, string, string[]]> = [
    [/\bhermanos\b/gi, 'colaboradores', ['hermanos', 'hermano', 'religious', 'religiosos']],
    [/\bpastor(?:es)?\b/gi, 'coordinador', ['pastor', 'pastores']],
    [/\biglesias?\b/gi, 'organización', ['iglesia', 'iglesias', 'church']],
    [/\btemplos?\b/gi, 'sede', ['templo', 'templos', 'temple']],
    [/\bp[uú]lpitos?\b/gi, 'escenario', ['pulpito', 'pulpitos', 'pulpit']],
    [/\bpr[eé]dicas?\b/gi, 'presentación', ['predica', 'predicas', 'sermon']],
    [/\bcongregaci[oó]n(?:es)?\b/gi, 'comunidad', ['congregacion', 'congregaciones', 'congregation']],
    [/\bnadie\s+llega\b/gi, 'hay imprevistos', ['nadie', 'empty', 'deserted']],
    [/\bsalas?\s+desiertas?\b/gi, 'turnos desorganizados', ['desiertas', 'deserted', 'empty']],
    [/\bescenas?\s+vac[ií]as?\b/gi, 'turnos sin confirmar', ['vacias', 'empty']],
  ];

  const avoidSet = new Set(avoidTerms.map((t) => String(t || '').toLowerCase().trim()));
  for (const [rx, replacement, triggers] of NARRATION_REPLACEMENTS) {
    if (!triggers.some((t) => avoidSet.has(t))) continue;
    if (brandNorm && rx.test(brandNorm)) continue;
    if (rx.test(out)) {
      removed.push(triggers[0]);
      out = out.replace(rx, replacement);
    }
  }

  // Dynamic multi-industry guard: strip any explicit user-declared Spanish avoid word (>= 4 chars)
  // across ANY industry (e.g. "dolor", "sangre", "agujas", "hipotecas", "comisiones") without ever
  // touching the exact Brand Kit name or generic stopwords.
  const brandWords = new Set(brandNorm.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
  for (const rawTerm of avoidTerms) {
    const cleanTerm = String(rawTerm || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    if (cleanTerm.length < 4 || /[^a-z0-9\s]/.test(cleanTerm)) continue;
    if (AVOID_STOPWORDS.has(cleanTerm)) continue;
    if (brandNorm && (brandNorm.includes(cleanTerm) || brandWords.has(cleanTerm))) continue;
    // Skip English expansion tokens (only remove words actually written in Spanish narration)
    if (/^(pastor|preacher|minister|church|chapel|temple|pulpit|sermon|congregation|religious|religion|worship|christian|bible|prayer|pray|cross|crucifix|altar|cathedral|sanctuary|pew|liturgy|empty|deserted|vacant|nobody|lonely|abandoned|spreadsheet|calculator|paperwork|animal|dog|cat|sheep|pet|coffee|cup|mug|barista|hands|illustration|drawing|cartoon|vector|robot|dark|sad|stressed|gloomy|boring|forklift|warehouse|pallet|factory|cargo|gratis|free)$/.test(cleanTerm)) {
      continue;
    }
    const accentPattern = cleanTerm
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/a/g, '[aá]')
      .replace(/e/g, '[eé]')
      .replace(/i/g, '[ií]')
      .replace(/o/g, '[oó]')
      .replace(/u/g, '[uúü]')
      .replace(/n/g, '[nñ]');
    const dynRx = new RegExp(`(?:\\bsin\\s+|\\bcon\\s+|\\bde\\s+|\\bni\\s+)?\\b${accentPattern}s?\\b`, 'gi');
    if (dynRx.test(out)) {
      removed.push(cleanTerm);
      out = out.replace(dynRx, '');
    }
  }

  return {
    text: out
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/,\s*,+/g, ',')
      .replace(/\s+(?:y|o|ni)\s*([,.;:!?]|$)/gi, '$1')
      .trim(),
    removed: Array.from(new Set(removed)),
  };
}

const FREE_TRIAL_LEAK_RX = /\b30\s*d[ií]as\s*gratis\b/gi;

const NEGATIVE_CLAUSE_STRIP_RX =
  /\b(?:evitar|evite|evita|sin|no\s+mostrar|no\s+incluir|no\s+mencionar|no\s+usar|no\s+utilizar|nada\s+de|prohibido)\b(?:[^\n.;]|\.\d){0,260}/gi;

const NUMERIC_CLAIM_RX =
  /(?:[+-]?\d{1,3}(?:[.,]\d{1,3})*\s*%|\$\s*\d{1,3}(?:[.,]\d{1,3})*(?:\s*[kKmM])?|\b\d(?:[.,]\d)?\s*★)/g;

function normalizeNumericToken(raw: string): string {
  return String(raw || '').replace(/\s+/g, '').toLowerCase();
}

export function extractApprovedNumericClaims(sources: Array<string | null | undefined>): string[] {
  const claims = new Set<string>();
  for (const src of sources || []) {
    const positiveOnly = String(src || '').replace(NEGATIVE_CLAUSE_STRIP_RX, ' ');
    const matches = positiveOnly.match(NUMERIC_CLAIM_RX) || [];
    for (const m of matches) {
      const normTok = normalizeNumericToken(m);
      if (normTok) claims.add(normTok);
    }
  }
  return Array.from(claims);
}

export function stripUnapprovedNumericClaims(text: string, approvedClaims: string[] = []): string {
  const approvedSet = new Set((approvedClaims || []).map(normalizeNumericToken));
  let out = String(text || '');
  if (!out) return out;
  let removedAny = false;
  out = out.replace(
    /(?:(?:hasta|m[aá]s\s+de|menos\s+de|en\s+un|con\s+un|un|del|de|al)\s+)?([+-]?\d{1,3}(?:[.,]\d{1,3})*\s*%|\$\s*\d{1,3}(?:[.,]\d{1,3})*(?:\s*[kKmM])?|\b\d(?:[.,]\d)?\s*★)/gi,
    (fullMatch, token: string) => {
      const normTok = normalizeNumericToken(token);
      if (approvedSet.has(normTok)) return fullMatch;
      removedAny = true;
      return '';
    },
  );
  if (!removedAny) return out;
  return out
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([·•\-–—])\s*([·•\-–—])/g, '$1')
    .replace(/^\s*[·•\-–—,:]+\s*/g, '')
    .replace(/\s*[·•\-–—,]+\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function splitBalancedHookLines(phrase: string, maxLineChars = 28): [string, string] {
  const clean = String(phrase || '').replace(/\s+/g, ' ').trim();
  if (!clean) return ['', ''];
  if (clean.length <= maxLineChars) return [clean, ''];
  const words = clean.split(' ');
  if (words.length <= 1) {
    return [clean.slice(0, maxLineChars), clean.slice(maxLineChars, maxLineChars * 2)];
  }
  let bestSplit = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(' ');
    const right = words.slice(i).join(' ');
    const diff = Math.abs(left.length - right.length) + (left.length > maxLineChars ? 14 : 0) + (right.length > maxLineChars ? 14 : 0);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }
  return [
    truncateWholeWords(words.slice(0, bestSplit).join(' '), maxLineChars + 6),
    truncateWholeWords(words.slice(bestSplit).join(' '), maxLineChars + 6),
  ];
}

export function extractOpeningHookFromBrief(params: {
  topic?: string;
  objective?: string;
  extraNotes?: string;
  brandName?: string | null;
}): {
  openingMessage: string;
  openingContextLabel: string;
  isExplicitQuoteOrQuestion: boolean;
} {
  const topic = String(params.topic || '').trim();
  const objective = String(params.objective || '').trim();
  const extraNotes = String(params.extraNotes || '').trim();
  const combined = `${extraNotes}\n${topic}\n${objective}`;
  const normAll = combined
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Strip mobile readability hints ("para que la pantalla se lea en el celular") so they NEVER falsely trigger "MENSAJE EN CELULAR"!
  const normForMobileCtx = normAll.replace(
    /\b(?:para\s+que\s+(?:la\s+pantalla|el\s+texto|cada\s+tarjeta|se)\s+se\s+lea|legible\s+en\s+(?:el\s+)?celular|se\s+lea\s+(?:bien\s+)?en\s+(?:el\s+)?celular|ver\s+en\s+(?:el\s+)?celular)\b/g,
    ' ',
  );

  // Derive situational context badge strictly from the brief's own real-world moment
  let openingContextLabel = 'SITUACIÓN REAL';
  if (/\b(lotificadora|lotificacion|mapa de lotes|lote|lotes|cuotas vencidas|prima|amortizacion)\b/.test(normForMobileCtx)) {
    openingContextLabel = /\bcierre\b/.test(normForMobileCtx) ? 'CIERRE DE LOTIFICACIÓN' : 'GESTIÓN DE LOTES';
  } else if (/\bsabado\b/.test(normForMobileCtx) && /\b(celular|telefono|whatsapp|mensaje|chat)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'SÁBADO · MENSAJE EN CELULAR';
  } else if (/\b(mirando su celular|revisando su celular|mensaje en celular|mensaje de whatsapp|chat de whatsapp)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'MENSAJE EN CELULAR';
  } else if (/\b(contador(?:es|a|as)?|contabilidad|contable|multiempresa|registros?\s+contables?|cierre\s+contable|declaracion(?:es)?|impuestos?)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'GESTIÓN CONTABLE';
  } else if (/\b(punto de venta|caja|mostrador|vendio|vender|sin existencia|ya no tenia|tienda)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN PUNTO DE VENTA';
  } else if (/\b(bodega|inventario|stock|existencia|almacen|despacho)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN INVENTARIO Y BODEGA';
  } else if (/\b(clinica|paciente|cita|consultorio|doctor|salud|hospital)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN CONSULTA Y AGENDA';
  } else if (/\b(dental|dentista|odontolog\w*|ortodoncia|sonrisa)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN CLÍNICA DENTAL';
  } else if (/\b(veterinari\w*|mascota|perro|gato)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN CLÍNICA VETERINARIA';
  } else if (/\b(restaurante|cocina|mesa|pedido|comensal|menu|barista|cafeteria)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN SERVICIO Y COCINA';
  } else if (/\b(taller|mecanico|vehiculo|automotriz|reparacion\s+de\s+autos|frenos|llantas)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN TALLER Y SERVICIO';
  } else if (/\b(abogado|bufete|legal|juridico|notario|expediente\s+legal)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN DESPACHO LEGAL';
  } else if (/\b(academia|escuela|colegio|curso|clase|estudiantes|docente|maestro)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN AULA Y FORMACIÓN';
  } else if (/\b(inmobiliaria|propiedad|vivienda|casa|apartamento|bienes\s+raices|arquitect\w*|obra|construccion)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'PROYECTO INMOBILIARIO';
  } else if (/\b(gimnasio|fitness|entrenador|entrenamiento|yoga|nutricion)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN ENTRENAMIENTO';
  } else if (/\b(salon\s+de\s+belleza|peluqueria|estetica|barberia|spa)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'EN SALÓN Y ESTÉTICA';
  } else if (/\b(iglesia|pastor|domingo|culto|voluntario|ministerio)\b/.test(normForMobileCtx)) {
    openingContextLabel = 'ANTES DEL DOMINGO';
  }

  // 1) Explicit opening quote in extraNotes / topic (e.g. «¿Quién puede servir mañana?», «¿Vendió un producto que ya no tenía?»)
  const openingQuotePatterns = [
    /(?:apertura|abrir|abre|empezar|iniciar|gancho|mensaje|pregunta|arranque)[^\n«"“']{0,52}[«"“']([^»"”'\n]{8,68})[»"”']/i,
    /[«"“](¿[^»"”\n]{6,64}\?)[»"”]/i,
  ];
  for (const rx of openingQuotePatterns) {
    const m = combined.match(rx);
    if (m?.[1]) {
      const cleaned = enforceExactBrandSpelling(m[1].replace(/\s+/g, ' ').trim(), params.brandName);
      if (cleaned.length >= 8 && !/\b(?:escr[ií]banos|solicite|agende|30\s*d[ií]as)\b/i.test(cleaned)) {
        return {
          openingMessage: truncateWholeWords(cleaned, 66),
          openingContextLabel,
          isExplicitQuoteOrQuestion: true,
        };
      }
    }
  }

  // 2) Direct Spanish question in topic
  const topicQ = topic.match(/(¿[^?\n]{6,64}\?)/);
  if (topicQ?.[1]) {
    return {
      openingMessage: truncateWholeWords(enforceExactBrandSpelling(topicQ[1].trim(), params.brandName), 66),
      openingContextLabel,
      isExplicitQuoteOrQuestion: true,
    };
  }

  // 3) Direct Spanish question in extraNotes (outside avoid clauses)
  const positiveNotes = extraNotes.replace(NEGATIVE_CLAUSE_STRIP_RX, ' ');
  const notesQ = positiveNotes.match(/(¿[^?\n]{6,64}\?)/);
  if (notesQ?.[1]) {
    return {
      openingMessage: truncateWholeWords(enforceExactBrandSpelling(notesQ[1].trim(), params.brandName), 66),
      openingContextLabel,
      isExplicitQuoteOrQuestion: true,
    };
  }

  // 4) Fallback to clean topic
  return {
    openingMessage: truncateWholeWords(enforceExactBrandSpelling(topic || 'Resuelva su operación diaria', params.brandName), 58),
    openingContextLabel,
    isExplicitQuoteOrQuestion: false,
  };
}

export type SceneActionIntent =
  | 'checking_phone'
  | 'office_desk_work'
  | 'warehouse_logistics'
  | 'retail_pos'
  | 'product_screen_demo'
  | 'team_planning'
  | 'customer_service_care'
  | 'field_technical'
  | 'education_training'
  | 'real_estate_property'
  | 'warm_outcome'
  | 'inventory_system_demo';

/**
 * Brief-FIRST Industry Classifier (v5.4):
 * Always scores the user's actual brief (topic + objective + extraNotes) FIRST so a Brand Kit's
 * multi-product tagline (e.g. "Facturación, Inventario y Contabilidad") NEVER hijacks an accounting reel
 * into "warehouse". Supports ANY industry generically with plural-aware Spanish/English matching.
 */
export function detectBriefIndustry(
  briefText: string,
  brandFallbackText = '',
  opts?: { brandIndustry?: string | null; avoidTerms?: string[] | null },
): string {
  const norm = (s: string) =>
    stripNegativeClauses(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const PATTERNS: Array<{ id: string; rx: RegExp }> = [
    { id: 'church', rx: /\b(iglesias?|church|pastor(?:es|al)?|ministerio|culto|diezmos?|parroquia|congregacion|voluntarios?\s+de\s+iglesia|domingo)\b/g },
    { id: 'accounting', rx: /\b(contador(?:es|a|as)?|contabilidad|contable|multiempresa|registros?\s+contables?|cierre\s+contable|declaracion(?:es)?|impuestos?|iva|tributari\w*|fiscal|finanzas|cartera|cobranza|cobros?|cuotas?|facturacion|lotificadora|lotificacion)\b/g },
    { id: 'consulting', rx: /\b(consultor(?:es|a|ia)?|lean|kaizen|mejora\s+continua|transformacion\s+digital|automatizacion\s+empresarial|liderazgo\s+ejecutivo|estrategia\s+empresarial|eficiencia\s+operativa|asesoria\s+empresarial|procesos\s+empresariales)\b/g },
    { id: 'dental', rx: /\b(dental|dentistas?|odontolog\w*|ortodoncia|implantes?\s+dentales?|brackets|profilaxis)\b/g },
    { id: 'veterinary', rx: /\b(veterinari\w*|mascotas?|perros?|gatos?|clinica\s+veterinaria)\b/g },
    { id: 'health', rx: /\b(clinicas?|medic[oa]s?|doctor(?:es|a|as)?|farmacias?|salud|pacientes?|hospital(?:es)?|consultorios?|laboratorios?)\b/g },
    { id: 'restaurant', rx: /\b(restaurantes?|cafeterias?|cocinas?|chefs?|comidas?|baristas?|panaderias?|pastelerias?|comensales?|meseros?|menus?)\b/g },
    { id: 'automotive', rx: /\b(taller(?:es)?|mecanicos?|automotriz|vehiculos?|carros?|autos?|llantas?|repuestos?|frenos|mantenimiento\s+vehicular)\b/g },
    { id: 'construction', rx: /\b(construccion|obras?|arquitect[oa]s?|ingenier[oa]s?\s+civil\w*|planos?|remodelacion|proyectos?\s+de\s+obra|panel(?:es)?\s+solares?)\b/g },
    { id: 'legal', rx: /\b(abogad[oa]s?|bufetes?|juridic[oa]s?|notari[oa]s?|legal(?:es)?|contratos?\s+legales?|litigios?|despacho\s+legal)\b/g },
    { id: 'education', rx: /\b(academias?|escuelas?|colegios?|cursos?|educacion|universidad\w*|capacitacion|diplomados?|estudiantes?|alumnos?|docentes?|maestr[oa]s?|clases?)\b/g },
    { id: 'real_estate', rx: /\b(inmobiliarias?|bienes\s+raices|propiedades?|viviendas?|apartamentos?|hipotecas?|agentes?\s+inmobiliarios?)\b/g },
    { id: 'beauty', rx: /\b(salon(?:es)?\s+de\s+belleza|peluquerias?|esteticas?|spas?|barberias?|skincare|manicure|estilistas?)\b/g },
    { id: 'fitness', rx: /\b(gimnasios?|fitness|entrenadores?|entrenamiento|crossfit|yoga|nutricion|atletas?)\b/g },
    { id: 'warehouse', rx: /\b(bodegas?|ferreterias?|almacen(?:es)?|montacargas|despacho|logistica|mercaderia|estanterias?|inventario\s+fisico|bodeguer[oa]s?)\b/g },
    { id: 'retail', rx: /\b(tiendas?|punto\s+de\s+venta|pos\b|mostrador(?:es)?|supermercados?|comercios?|cajer[oa]s?|retail)\b/g },
  ];

  // Extract avoid terms strictly to EXCLUDE banned industry visuals if the user explicitly forbade them
  const derivedAvoid = opts?.avoidTerms ?? extractAvoidTermsFromBrief(briefText);
  const banChurch = hasReligiousVisualBan(derivedAvoid);

  const scoreText = (raw: string): { best: string; bestScore: number } => {
    const clean = norm(raw);
    let best = 'business';
    let bestScore = 0;
    for (const p of PATTERNS) {
      if (p.id === 'church' && banChurch) continue;
      const matches = clean.match(p.rx);
      const sc = matches ? matches.length : 0;
      if (sc > bestScore) {
        bestScore = sc;
        best = p.id;
      }
    }
    return { best, bestScore };
  };

  // 1) Positive topic/brief text (with ALL "Qué evitar" clauses already stripped!)
  const fromBrief = scoreText(briefText);
  if (fromBrief.bestScore > 0) return fromBrief.best;

  // 2) Explicit Brand Kit `industry` field (never overridden by banned concepts)
  const explicitBrandInd = String(opts?.brandIndustry || '').trim().toLowerCase();
  if (
    explicitBrandInd &&
    explicitBrandInd !== 'business' &&
    (ALLOWED_BRAND_INDUSTRIES as readonly string[]).includes(explicitBrandInd)
  ) {
    return explicitBrandInd === 'church' && banChurch ? 'business' : explicitBrandInd;
  }

  // 3) Fallback Brand Kit positive tagline/name text
  const fromBrand = scoreText(brandFallbackText);
  if (fromBrand.bestScore > 0) return fromBrand.best;
  return 'business';
}

export function detectMentionedDurationSeconds(extraNotes?: string | null): ReelDurationSeconds | null {
  const n = String(extraNotes || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!n) return null;
  if (/\b(?:120\s*segundos?|2\s*minutos?)\b/.test(n)) return 120;
  if (/\b(?:60\s*segundos?|1\s*minuto)\b/.test(n)) return 60;
  if (/\b30\s*segundos?\b/.test(n)) return 30;
  if (/\b15\s*segundos?\b/.test(n)) return 15;
  return null;
}

export function detectProductCaptureRequirement(params: {
  topic?: string;
  objective?: string;
  extraNotes?: string;
  scenes?: Array<{ index?: number; narration?: string; visual_cue?: string; action?: string; media_requirement?: SceneMediaRequirement }>;
  customPhotoUrl?: string | null;
  sceneMediaOverrides?: Array<{ slot?: any; url?: string; media_type?: 'image' | 'video' }>;
}): {
  requiresRealCapture: boolean;
  avoidIllustratedDemo: boolean;
  hasAttachedCapture: boolean;
  missingProductCapture: boolean;
  missingMessage: string | null;
  targetDemoSceneIndex: number | null;
} {
  const norm = (s: string) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const full = norm(`${params.topic || ''} ${params.objective || ''} ${params.extraNotes || ''}`);
  const positiveFull = full.replace(NEGATIVE_CLAUSE_STRIP_RX, ' ');

  const requiresRealCapture =
    /\b(captura\s+real|grabacion\s+real|interfaz\s+real|pantalla\s+real|selector\s+real|tablero\s+real|acercamiento\s+al\s+selector|grabacion\s+de\s+la\s+plataforma|grabacion\s+del\s+selector|captura\s+del\s+(?:sistema|tablero|producto|software)|demo\s+real\s+en\s+pantalla|mostrar\s+(?:la\s+)?interfaz\s+real|en\s+una\s+grabacion\s+real)\b/.test(
      positiveFull,
    ) ||
    (Array.isArray(params.scenes) && params.scenes.some((s) => s?.media_requirement === 'real_screen_capture'));

  const overrides = Array.isArray(params.sceneMediaOverrides) ? params.sceneMediaOverrides : [];
  const hasVideoDevOverride = overrides.some(
    (ov) => ov?.url && ov.media_type === 'video' && (ov.slot === 'development' || Number(ov.slot) >= 2),
  );
  const avoidIllustratedDemo =
    /\b(?:evite|evitar|sin|no\s+mostrar|no\s+cubrir|no\s+usar|nada\s+de)[^\n.;]{0,140}\b(?:pantallas?\s+ilustradas?|panel(?:es)?\s+ilustrad[oa]s?|tablero\s+ilustrado|mockup\s+ilustrado)\b/.test(
      full,
    ) || hasVideoDevOverride;

  const cleanCustom = String(params.customPhotoUrl || '').trim();
  const hasRealUploadedPhoto = Boolean(cleanCustom && !cleanCustom.includes('/creative-stock/') && !cleanCustom.includes('/portraits/'));
  const hasAssignedOverride = overrides.some((ov) => Boolean(ov?.url && String(ov.url).trim().length > 0));
  const hasAttachedCapture = hasRealUploadedPhoto || hasAssignedOverride;

  let targetDemoSceneIndex: number | null = null;
  if (Array.isArray(params.scenes) && params.scenes.length > 0) {
    const uiScene = params.scenes.find((sc, idx) => {
      if (sc?.media_requirement === 'real_screen_capture') return true;
      if (idx === 0 || idx === params.scenes!.length - 1) return false;
      const sh = norm(`${sc?.narration || ''} ${sc?.visual_cue || ''} ${sc?.action || ''}`);
      return /\b(selector|cambie\s+de\s+empresa|tablero|dashboard|pantalla|captura|grabacion|interfaz|plataforma|registro\s+contable|sistema)\b/.test(sh);
    });
    if (uiScene) {
      targetDemoSceneIndex = Number(uiScene.index) || params.scenes.indexOf(uiScene) + 1;
    } else if (requiresRealCapture && params.scenes.length >= 3) {
      targetDemoSceneIndex = Math.min(3, params.scenes.length - 1);
    }
  }

  const missingProductCapture = requiresRealCapture && !hasAttachedCapture;
  return {
    requiresRealCapture,
    avoidIllustratedDemo,
    hasAttachedCapture,
    missingProductCapture,
    missingMessage: missingProductCapture ? 'Falta captura o grabación del producto' : null,
    targetDemoSceneIndex,
  };
}

/**
 * Global Multi-Industry Product-Screen Gate:
 * Ensures physical/service businesses (restaurants, clinics, hotels, real estate, salons, gyms, lawyers,
 * auto shops, tourism, events, retail stores) NEVER have website screenshots forced into their Reels
 * or fail QA just because their Brand Kit auto-saved a web capture.
 * Returns true ONLY when the user explicitly attached a capture, explicitly requested a screen capture,
 * OR the positive brief/Brand Kit is genuinely promoting a software/app/platform showcase.
 */
export function shouldRequireProductScreenCapture(params: {
  topic?: string;
  objective?: string;
  extraNotes?: string;
  brandKit?: Partial<BrandKitLike> | null;
  scenes?: Array<{ index?: number; narration?: string; visual_cue?: string; action?: string; media_requirement?: SceneMediaRequirement }>;
  sceneMediaOverrides?: Array<{ slot?: any; url?: string; media_type?: 'image' | 'video'; label?: string }>;
  hasBrandCaptures?: boolean;
}): boolean {
  const overrides = Array.isArray(params.sceneMediaOverrides) ? params.sceneMediaOverrides : [];
  if (overrides.some((ov) => ov?.url && ov.media_type === 'image' && (ov.slot === 'development' || Number(ov.slot) >= 2))) {
    return true;
  }

  const req = detectProductCaptureRequirement({
    topic: params.topic,
    objective: params.objective,
    extraNotes: params.extraNotes,
    scenes: params.scenes,
    sceneMediaOverrides: overrides,
  });
  if (req.requiresRealCapture) return true;
  if (!params.hasBrandCaptures) return false;

  const positiveBrief = stripNegativeClauses(
    `${params.topic || ''} ${params.objective || ''} ${params.extraNotes || ''}`,
  )
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const explicitSoftwareBrief =
    /\b(app|aplicacion|software|plataforma|sistema|interfaz|panel|tablero|dashboard|crm|erp|saas|portal|automatiz\w*|modulo|facturacion\s+electronica|inventario\s+en\s+tiempo\s+real|registro\s+de\s+asistencia|confirmaciones\s+automaticas|turnos\s+de\s+voluntarios|seguimiento\s+por\s+sms|qr)\b/.test(
      positiveBrief,
    );
  if (explicitSoftwareBrief) return true;

  const brandInd = String(params.brandKit?.industry || '').toLowerCase().trim();
  const physicalServiceIndustries = new Set([
    'dental',
    'health',
    'veterinary',
    'restaurant',
    'real_estate',
    'beauty',
    'fitness',
    'automotive',
    'construction',
    'legal',
    'retail',
  ]);
  if (physicalServiceIndustries.has(brandInd)) return false;

  const brandMeta = `${params.brandKit?.tagline || ''} ${(params.brandKit?.value_props || []).join(' ')}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(software|saas|plataforma|crm|erp|app\s+movil|aplicacion)\b/.test(brandMeta);
}

export function inferSceneActionIntent(params: {
  narration?: string;
  visualCue?: string;
  subject?: string;
  action?: string;
  searchQuery?: string;
  sceneIndex: number;
  totalScenes: number;
  industry: string;
}): SceneActionIntent {
  const visualFirst = `${params.subject || ''} ${params.action || ''} ${params.visualCue || ''} ${params.searchQuery || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const hay = `${visualFirst} ${params.narration || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:se\s+lea\s+(?:bien\s+)?en\s+(?:el\s+)?celular|legible\s+en\s+(?:el\s+)?celular)\b/g, ' ');

  if (/\b(mirando su celular|revisando su celular|checking phone|smartphone|texting|whatsapp|mensaje en celular|sabado por la noche)\b/.test(hay)) {
    return 'checking_phone';
  }
  if (/\b(captura real|grabacion real|selector real|selector en la plataforma|interfaz real|cambie de empresa|tablero real)\b/.test(hay)) {
    return 'product_screen_demo';
  }
  if (
    /\b(existencia|bodega|inventario|stock)\b/.test(hay) &&
    /\b(factura|facturacion|sistema|emitir|emita)\b/.test(hay)
  ) {
    return 'inventory_system_demo';
  }
  if (/\b(bodega|almacen|montacargas|forklift|warehouse|estanteria|pallet|mercaderia|despacho|logistica|inventario fisico|bodeguero)\b/.test(hay)) {
    return 'warehouse_logistics';
  }
  if (/\b(contador(?:es|a|as)?|contabilidad|contable|registros?\s+contables?|accountant|accounting|bookkeeper|ledger|tax|payroll|abogad[oa]|lawyer|oficina|escritorio|office\s+desk|laptop|archivos?\s+y\s+sistemas?|finanzas|financiero|declaracion)\b/.test(visualFirst) ||
      (params.industry === 'accounting' && /\b(contador|contab|registros?|empresa|sistema|tiempo|horas|finanzas|cobrado|cartera)\b/.test(hay))) {
    return params.sceneIndex >= params.totalScenes - 1 ? 'warm_outcome' : 'office_desk_work';
  }
  if (/\b(taller|mecanico|mechanic|garage|vehiculo|auto\s+repair|obra|construccion|construction|architect|blueprint|solar|engineer|electrician|plumber|tecnico)\b/.test(hay)) {
    return 'field_technical';
  }
  if (/\b(academia|escuela|colegio|clase|aula|curso|estudiante|alumno|docente|maestro|teacher|classroom|students|training)\b/.test(hay)) {
    return 'education_training';
  }
  if (/\b(inmobiliaria|propiedad|vivienda|casa|apartamento|bienes\s+raices|real\s+estate|realtor|house\s+tour)\b/.test(hay)) {
    return 'real_estate_property';
  }
  if (/\b(tienda|mostrador|caja|punto\s+de\s+venta|pos\b|cashier|checkout|retail|boutique|supermercado|vendio\s+un\s+producto)\b/.test(hay)) {
    return 'retail_pos';
  }
  if (/\b(turno|turnos|voluntari|equipo|coordin|asignar|asignando|reunion|planific|servir|sirve|organiza|relevo|volunteer|team|meeting|planning|collaborat|schedule|shift)\b/.test(hay)) {
    return 'team_planning';
  }
  if (/\b(paciente|pacientes|doctor|dentista|dentist|odontolog|clinica|clinic|veterinari|vet|comensal|cocina|chef|barista|restaurante|restaurant|salon\s+de\s+belleza|peluqueria|spa|gimnasio|entrenador|fitness|atencion\s+al\s+cliente|consulta)\b/.test(hay)) {
    return 'customer_service_care';
  }
  if (params.sceneIndex >= params.totalScenes - 1) {
    return 'warm_outcome';
  }
  if (params.industry === 'church') {
    return params.sceneIndex === 0 ? 'checking_phone' : 'team_planning';
  }
  if (params.industry === 'accounting' || params.industry === 'legal') return 'office_desk_work';
  if (params.industry === 'warehouse') return 'warehouse_logistics';
  if (params.industry === 'retail') return 'retail_pos';
  if (params.industry === 'automotive' || params.industry === 'construction') return 'field_technical';
  if (params.industry === 'education') return 'education_training';
  if (params.industry === 'real_estate') return 'real_estate_property';
  if (['health', 'dental', 'veterinary', 'restaurant', 'beauty', 'fitness'].includes(params.industry)) {
    return 'customer_service_care';
  }
  return 'office_desk_work';
}

const UNIVERSAL_LOW_CLARITY_CLIPS_RX =
  /\b(silhouette|silhouettes|blur|blurred|blurry|out[\s-]?of[\s-]?focus|bokeh[\s-]?only|shadow[\s-]?only|backlit[\s-]?silhouette|back[\s-]?view|rear[\s-]?view|from[\s-]?behind|back[\s-]?of[\s-]?head|behind[\s-]?view|turned[\s-]?away|looking[\s-]?away|mask|face[\s-]?mask|surgical[\s-]?mask|medical[\s-]?mask|covid|covid-?19|coronavirus|pandemic|quarantine|respirator|spreadsheet|spreadsheet[\s-]?review|financial[\s-]?report|tax[\s-]?documents|paperwork|accounting[\s-]?sheet|balance[\s-]?sheet|number[\s-]?analysis|printed[\s-]?table|newspaper|invoice[\s-]?paper|homeless|scars|beggar|funchal|madeira|landmark|monument|statue|fountain|tourist|tourism|castle|drone|aerial|skyline|cityscape|time[\s-]?lapse|pedestrian|pedestrian[\s-]?zone|traffic[\s-]?jam|empty[\s-]?street|mental[\s-]?health|emotional[\s-]?distress|loneliness|sadness|hoodie)\b/i;

const UNIVERSAL_CONFLICT_CLASSROOM_RX =
  /\b(classroom|chalkboard|blackboard|schoolroom|school[\s-]?desk|lecture[\s-]?hall|schoolchildren|teacher[\s-]?board|chalk)\b/i;

const UNIVERSAL_CONFLICT_WAREHOUSE_RX =
  /\b(forklift|forklift[\s-]?driver|forklift[\s-]?truck|pallet|pallets|dry[\s-]?mortar|building[\s-]?supply|construction[\s-]?material|cargo|warehouse|warehouse[\s-]?worker|loading[\s-]?dock|shipping[\s-]?container|freight|textile|factory[\s-]?worker|industrial[\s-]?hall|sack)\b/i;

const UNIVERSAL_CONFLICT_BEAUTY_FASHION_RX =
  /\b(hairdresser|hairstylist|beauty[\s-]?salon|hair[\s-]?styling|hair[\s-]?care|hairstyle|curly[\s-]?hair|salon[\s-]?cape|makeover|manicure|pedicure|makeup|cosmetics|barber|barbershop|fashion|runway|thailand|model[\s-]?posing)\b/i;

const UNIVERSAL_CONFLICT_VINYL_MUSIC_RX =
  /\b(vinyl|turntable|phonograph|record[\s-]?player|stylus|tonearm|gramophone|dj|disco)\b/i;

const UNIVERSAL_CONFLICT_MEDICAL_RX =
  /\b(doctor|physician|medical[\s-]?professional|stethoscope|hospital|clinic|scrubs|lab[\s-]?coat|nurse|surgeon|pharmacy|pharmacist|patient|dentist|dental)\b/i;

export function evaluateClipActionFit(params: {
  tags: string;
  actionIntent: SceneActionIntent;
  industry: string;
  query?: string;
}): { ok: boolean; bonus: number; reason: string | null } {
  const tagsRaw = String(params.tags || '').trim();
  const tagsNorm = tagsRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const qNorm = String(params.query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ind = String(params.industry || 'business').toLowerCase();
  if (!tagsNorm) return { ok: false, bonus: 0, reason: 'missing_tags' };

  if (UNIVERSAL_LOW_CLARITY_CLIPS_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `low_action_or_blurry_clip (${tagsRaw.slice(0, 56)})` };
  }
  if (ind !== 'education' && UNIVERSAL_CONFLICT_CLASSROOM_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_classroom (${tagsRaw.slice(0, 56)})` };
  }

  // Universal Cross-Setting Conflict Guards (work for ANY brief without per-client exception lists!)
  const wantsWarehouseOrConstruction =
    params.actionIntent === 'warehouse_logistics' ||
    ind === 'warehouse' ||
    ind === 'construction' ||
    /\b(warehouse|forklift|pallet|cargo|logistics|factory|construction|inventory|bodega|almacen)\b/.test(qNorm);
  if (!wantsWarehouseOrConstruction && UNIVERSAL_CONFLICT_WAREHOUSE_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_warehouse (${tagsRaw.slice(0, 56)})` };
  }

  const wantsBeautyOrFashion =
    ind === 'beauty' || /\b(hair|salon|beauty|barber|spa|makeup|fashion|stylist|estetica|peluqueria)\b/.test(qNorm);
  if (!wantsBeautyOrFashion && UNIVERSAL_CONFLICT_BEAUTY_FASHION_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_beauty_fashion (${tagsRaw.slice(0, 56)})` };
  }

  const wantsMusicVinyl = /\b(vinyl|turntable|music|dj|phonograph|concert)\b/.test(qNorm);
  if (!wantsMusicVinyl && UNIVERSAL_CONFLICT_VINYL_MUSIC_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_vinyl_music (${tagsRaw.slice(0, 56)})` };
  }

  const wantsMedical =
    ['health', 'dental', 'veterinary'].includes(ind) ||
    /\b(doctor|clinic|hospital|medical|health|dental|dentist|vet|nurse|pharmacy|paciente|medico|clinica|salud)\b/.test(qNorm);
  if (!wantsMedical && UNIVERSAL_CONFLICT_MEDICAL_RX.test(tagsNorm)) {
    return { ok: false, bonus: 0, reason: `setting_conflict_medical (${tagsRaw.slice(0, 56)})` };
  }

  const hasHuman = /\b(people|person|man|woman|men|women|team|group|family|families|friends|smiling|volunteer|volunteers|worker|owner|manager|doctor|dentist|chef|customer|client|patient|staff|colleagues|coworkers|pastor|preacher|student|teacher|children|kids|accountant|lawyer|architect|engineer|mechanic|trainer|coach|agent|employee|businessman|businesswoman|professional|consultant|executive)\b/.test(tagsNorm);
  if (!hasHuman) {
    return { ok: false, bonus: 0, reason: `no_human_action (${tagsRaw.slice(0, 56)})` };
  }
  const handsCheck = isHandsOnlyOrSymbolicTags(tagsNorm);
  if (handsCheck) {
    return { ok: false, bonus: 0, reason: `${handsCheck} (${tagsRaw.slice(0, 56)})` };
  }

  switch (params.actionIntent) {
    case 'checking_phone': {
      const hasPhoneAction = /\b(phone|smartphone|mobile|cellphone|texting|typing|screen|message|call)\b/.test(tagsNorm);
      if (!hasPhoneAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:checking_phone (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'office_desk_work':
    case 'product_screen_demo': {
      const hasOfficeAction =
        /\b(laptop|computer|monitor|screen|typing|desk|office|workplace|accounting|finance|financial|calculator|documents?|paperwork|notebook|writing|tablet|business|corporate|executive|employee|manager|professional|working|payroll|chart|analytics|report)\b/.test(
          tagsNorm,
        );
      if (hasOfficeAction) {
        return { ok: true, bonus: 4, reason: null };
      }
      // Global multi-industry escape hatch: for ANY unlisted/custom industry (hotel, tourism, bakery,
      // insurance, florist, events, photography, moving, etc.) where the query itself is NOT an office query,
      // allow any clean human clip whose tags match the query's real-world subject instead of forcing office/laptop!
      const queryExpectsOffice =
        /\b(office|desk|laptop|computer|accountant|accounting|finance|financial|lawyer|attorney|corporate|executive|business)\b/.test(
          qNorm,
        );
      if (!queryExpectsOffice && params.actionIntent === 'office_desk_work') {
        const qContentTokens = qNorm
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3 && !/^(the|and|for|with|from|smiling|happy|modern|bright|people|person|man|woman)$/.test(w));
        if (qContentTokens.some((tok) => new RegExp(`\\b${tok}`, 'i').test(tagsNorm))) {
          return { ok: true, bonus: 3, reason: null };
        }
      }
      return { ok: false, bonus: 0, reason: `action_mismatch:${params.actionIntent} (${tagsRaw.slice(0, 56)})` };
    }
    case 'warehouse_logistics': {
      const hasWarehouseAction =
        /\b(warehouse|inventory|boxes|shelf|shelves|storage|logistics|cargo|pallet|forklift|shipping|delivery|package|clipboard|tablet|worker|stock)\b/.test(
          tagsNorm,
        );
      if (!hasWarehouseAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:warehouse_logistics (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'retail_pos': {
      const hasRetailAction =
        /\b(store|shop|retail|cashier|checkout|register|pos|payment|counter|customer|boutique|shopping|barcode|tablet|merchant|owner)\b/.test(
          tagsNorm,
        );
      if (!hasRetailAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:retail_pos (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'field_technical': {
      const hasFieldAction =
        /\b(mechanic|garage|car|vehicle|repair|workshop|tools|wrench|construction|engineer|architect|blueprint|hardhat|helmet|solar|technician|builder|site|inspecting|worker)\b/.test(
          tagsNorm,
        );
      if (!hasFieldAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:field_technical (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'education_training': {
      const hasEduAction =
        /\b(teacher|student|students|classroom|school|university|learning|study|studying|lecture|course|training|workshop|notebook|laptop|books|academy)\b/.test(
          tagsNorm,
        );
      if (!hasEduAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:education_training (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'real_estate_property': {
      const hasEstateAction =
        /\b(house|home|apartment|property|real[\s-]?estate|realtor|agent|keys|couple|architect|interior|living[\s-]?room|building|tour|buying|consultation)\b/.test(
          tagsNorm,
        );
      if (!hasEstateAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:real_estate_property (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'team_planning': {
      const hasTeamAction =
        /\b(team|teamwork|meeting|discussion|planning|collaborat|group|volunteer|volunteers|colleagues|coworkers|talking|laptop|tablet|notes|notebook|table|working|helping|organizing|fellowship|workshop|brainstorm)\b/.test(
          tagsNorm,
        );
      const isSolemnPrayerNotPlanning = /\b(kneeling|church[\s-]?pew|crucifix|altar|candle|cemetery|funeral|devotion|contemplation)\b/.test(tagsNorm);
      const isPassivePortraitOnly =
        /\b(portrait|selfie|posing|looking at camera|close[\s-]?up face)\b/.test(tagsNorm) &&
        !/\b(meeting|teamwork|planning|laptop|tablet|discussion|working|volunteer|group|helping)\b/.test(tagsNorm);
      if (!hasTeamAction || isPassivePortraitOnly || isSolemnPrayerNotPlanning) {
        return { ok: false, bonus: 0, reason: `action_mismatch:team_planning (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'inventory_system_demo': {
      const hasSystemOrInventoryAction =
        /\b(laptop|computer|tablet|screen|typing|desk|office|warehouse|inventory|boxes|shelf|shelves|storage|logistics|cashier|checkout|register|pos|payment|counter|store|shop|barcode|scanner|accounting|dashboard|monitor|working)\b/.test(
          tagsNorm,
        );
      const isJustWalking =
        /\b(walking|corridor|hallway|stairs|lobby|commute|street)\b/.test(tagsNorm) &&
        !/\b(laptop|tablet|boxes|inventory|warehouse|counter|checkout|working|desk|computer)\b/.test(tagsNorm);
      if (!hasSystemOrInventoryAction || isJustWalking) {
        return { ok: false, bonus: 0, reason: `action_mismatch:inventory_system_demo (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 4, reason: null };
    }
    case 'customer_service_care': {
      const hasServiceAction =
        /\b(customer|client|patient|doctor|dentist|dental|clinic|hospital|vet|veterinarian|store|shop|retail|counter|cashier|chef|kitchen|waiter|restaurant|salon|spa|fitness|trainer|gym|helping|service|consultation|smiling|smile|happy|teeth|confident|friendly|laughing|talking|handshake|care)\b/.test(
          tagsNorm,
        );
      if (!hasServiceAction) {
        return { ok: false, bonus: 0, reason: `action_mismatch:customer_service_care (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 3, reason: null };
    }
    case 'warm_outcome':
    default: {
      const hasWarmth =
        /\b(smiling|smile|happy|joy|team|teamwork|family|community|handshake|welcoming|together|success|celebrat|worship|fellowship|friendly|meeting|office|laptop|consultation)\b/.test(
          tagsNorm,
        );
      if (!hasWarmth) {
        return { ok: false, bonus: 0, reason: `action_mismatch:warm_outcome (${tagsRaw.slice(0, 56)})` };
      }
      return { ok: true, bonus: 2, reason: null };
    }
  }
}

export function buildWorkflowDemoFromBrief(params: {
  brandName: string;
  industry: string;
  topic: string;
  objective: string;
  extraNotes?: string;
  bullets: string[];
  rawWorkflowDemo?: Partial<ReelWorkflowDemo> | null;
  approvedClaims: string[];
  openingHook: { openingMessage: string; openingContextLabel: string };
  realScreenUrl?: string | null;
  avoidIllustratedDemo?: boolean;
  missingProductCapture?: boolean;
  missingProductCaptureMessage?: string | null;
}): ReelWorkflowDemo {
  const cleanBrand = requireValidBrandName(params.brandName);
  const sanitize = (s: string, maxLen: number) =>
    truncateWholeWords(
      enforceExactBrandSpelling(stripUnapprovedNumericClaims(String(s || ''), params.approvedClaims), params.brandName),
      maxLen,
    );

  const briefHay = `${params.topic} ${params.objective} ${params.extraNotes || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Check if LLM supplied valid, concrete workflow steps (stripped of unbacked stats!)
  const llmSteps: ReelWorkflowDemoStep[] = Array.isArray(params.rawWorkflowDemo?.steps)
    ? params.rawWorkflowDemo!.steps
        .map((st) => ({
          label: sanitize(st?.label || '', 40),
          detail: sanitize(st?.detail || '', 60),
          status_badge: sanitize(st?.status_badge || 'Listo', 20) || 'Listo',
        }))
        .filter((st) => st.label.length >= 4 && st.detail.length >= 6)
        .slice(0, 3)
    : [];

  let defaultTitle = `Así trabaja ${cleanBrand}`;
  let defaultSteps: ReelWorkflowDemoStep[];

  if (params.industry === 'church' && /\b(turno|voluntari|servir|equipo|domingo|sabado|coordin)\b/.test(briefHay)) {
    defaultTitle = 'Asignación de turnos para el domingo';
    defaultSteps = [
      { label: 'Turno · Alabanza y Sonido', detail: 'Asignado y confirmado desde el celular', status_badge: 'Confirmado' },
      { label: 'Turno · Ujieres y Bienvenida', detail: 'Horario claro para todo el equipo', status_badge: 'Asignado' },
      { label: 'Turno · Ministerio Infantil', detail: 'Relevo inmediato sin mensajes sueltos', status_badge: 'Cubierto' },
    ];
  } else if (params.industry === 'church') {
    defaultTitle = 'Coordinación ministerial en un solo lugar';
    defaultSteps = [
      { label: 'Equipos y voluntarios', detail: 'Cada área sabe quién sirve cada domingo', status_badge: 'Al día' },
      { label: 'Recordatorios automáticos', detail: 'Confirmación clara antes del servicio', status_badge: 'Enviado' },
      { label: 'Seguimiento pastoral', detail: 'Familias y visitantes atendidos a tiempo', status_badge: 'Activo' },
    ];
  } else if (
    params.industry === 'accounting' &&
    /\b(contador(?:es|a|as)?|contabilidad|contable|multiempresa|registros?\s+contables?|cambie\s+de\s+empresa)\b/.test(briefHay)
  ) {
    defaultTitle = 'Contabilidad multiempresa en un solo lugar';
    defaultSteps = [
      { label: 'Selector de empresas', detail: 'Cambie de empresa en segundos sin cerrar sesión', status_badge: 'Multiempresa' },
      { label: 'Registros organizados', detail: 'Partidas, libros y cuentas al día por cliente', status_badge: 'Al día' },
      { label: 'Asesoría sin atrasos', detail: 'Más tiempo para atender y asesorar clientes', status_badge: 'Listo' },
    ];
  } else if (
    /\b(existencia|stock|inventario|vendio|producto)\b/.test(briefHay) &&
    /\b(factura|facturacion|tribut)\b/.test(briefHay)
  ) {
    defaultTitle = 'Consulta de existencia y facturación';
    defaultSteps = [
      { label: '1. Consultar existencia real', detail: 'Disponibilidad por bodega y sucursal al instante', status_badge: 'Disponible' },
      { label: '2. Registrar venta exacta', detail: 'Descuento automático de inventario en caja', status_badge: 'Verificado' },
      { label: '3. Emitir factura electrónica', detail: 'Documento fiscal validado al momento', status_badge: 'Emitido' },
    ];
  } else if (params.industry === 'accounting' || params.industry === 'warehouse' || params.industry === 'retail') {
    defaultTitle = 'Control de inventario, ventas y facturación';
    defaultSteps = [
      { label: 'Existencia en tiempo real', detail: 'Consulte stock disponible antes de vender', status_badge: 'En vivo' },
      { label: 'Venta y caja conectados', detail: 'Sin vender productos agotados ni doble captura', status_badge: 'Sincronizado' },
      { label: 'Facturación electrónica', detail: 'Emisión directa al cerrar la venta', status_badge: 'Emitido' },
    ];
  } else if (params.industry === 'health') {
    defaultTitle = 'Agenda clínica y atención ordenada';
    defaultSteps = [
      { label: 'Confirmación de citas', detail: 'Recordatorio claro antes de cada consulta', status_badge: 'Confirmada' },
      { label: 'Expediente a la mano', detail: 'Historial del paciente listo en pantalla', status_badge: 'Al día' },
      { label: 'Seguimiento oportuno', detail: 'Próxima cita programada sin pérdidas', status_badge: 'Agendada' },
    ];
  } else if (params.industry === 'restaurant') {
    defaultTitle = 'Pedidos y cocina sincronizados';
    defaultSteps = [
      { label: 'Disponibilidad de platos', detail: 'Insumos verificados antes de tomar orden', status_badge: 'Disponible' },
      { label: 'Comanda directa a cocina', detail: 'Sin errores ni demoras en horas pico', status_badge: 'En cocina' },
      { label: 'Cobro claro al cierre', detail: 'Cuenta exacta lista para entregar', status_badge: 'Listo' },
    ];
  } else {
    const cleanBullets = (params.bullets || [])
      .map((b) => sanitize(b, 42))
      .filter((b) => b.length >= 4);
    defaultTitle = `Cómo ${cleanBrand} resuelve su operación`;
    defaultSteps = [
      {
        label: cleanBullets[0] || 'Diagnóstico y orden inmediato',
        detail: `Flujo claro adaptado a su equipo con ${cleanBrand}`,
        status_badge: 'Activo',
      },
      {
        label: cleanBullets[1] || 'Ejecución guiada sin errores',
        detail: 'Cada responsable ve su tarea al instante',
        status_badge: 'Verificado',
      },
      {
        label: cleanBullets[2] || 'Control total antes del cierre',
        detail: 'Seguimiento ordenado y atención a tiempo',
        status_badge: 'Listo',
      },
    ];
  }

  // Only allow an approved_stat if backed by approvedClaims from brief or Brand Kit value_props!
  let approvedStat: { label: string; value: string } | null = null;
  if (
    params.approvedClaims.length > 0 &&
    params.rawWorkflowDemo?.approved_stat?.value &&
    params.rawWorkflowDemo?.approved_stat?.label
  ) {
    const candidateVal = String(params.rawWorkflowDemo.approved_stat.value).trim();
    const matchedClaim = (candidateVal.match(NUMERIC_CLAIM_RX) || []).some((tok) =>
      params.approvedClaims.includes(normalizeNumericToken(tok)),
    );
    if (matchedClaim) {
      approvedStat = {
        label: sanitize(params.rawWorkflowDemo.approved_stat.label, 34),
        value: truncateWholeWords(candidateVal, 18),
      };
    }
  }

  const demoTitle =
    params.rawWorkflowDemo?.demo_title && sanitize(params.rawWorkflowDemo.demo_title, 50).length >= 8
      ? sanitize(params.rawWorkflowDemo.demo_title, 50)
      : defaultTitle;

  // Always prefer our clean deterministic situational badge (zero parenthetical LLM filler or mid-word clips!)
  const rawCtxLabel = String(params.rawWorkflowDemo?.opening_context_label || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const resolvedContextLabel =
    params.openingHook.openingContextLabel !== 'SITUACIÓN REAL'
      ? params.openingHook.openingContextLabel
      : rawCtxLabel.length >= 6 && rawCtxLabel.length <= 30
        ? rawCtxLabel.toUpperCase()
        : params.openingHook.openingContextLabel;

  return {
    opening_context_label: sanitize(resolvedContextLabel, 32),
    opening_message: sanitize(params.openingHook.openingMessage, 68),
    demo_badge: sanitize(`ASÍ LO RESUELVE ${cleanBrand.toUpperCase()}`, 40),
    demo_title: demoTitle,
    steps: llmSteps.length === 3 ? llmSteps : defaultSteps,
    approved_stat: approvedStat,
    real_screen_url: params.realScreenUrl || params.rawWorkflowDemo?.real_screen_url || null,
    ...(params.avoidIllustratedDemo ? { avoid_illustrated_demo: true } : {}),
    ...(params.missingProductCapture
      ? {
          missing_product_capture: true,
          missing_product_capture_message: params.missingProductCaptureMessage || 'Falta captura o grabación del producto',
        }
      : {}),
  };
}

/**
 * Universal Automatic Motion-Cue & Commercial SFX Director:
 * Scans ANY brand's script scenes and automatically proposes synchronized visual entrances,
 * word-anchored visual cues (e.g. Calendar on "cierre", sequential cards on "ventas" -> "administración"),
 * and commercial SFX events — while ALWAYS preserving any manual user override per scene!
 */
export function buildAutomaticSceneDirectives(params: {
  scenes: Array<{
    index: number;
    narration: string;
    visual_cue: string;
    video_search_query?: string;
    visual_entrance?: SceneVisualEntrance;
    sfx?: SceneSfxDirective;
    motion_cues?: TimedMotionCue[];
    focus_highlight_mode?: FocusHighlightMode;
    focus_highlights?: SceneFocusHighlight[];
  }>;
  creativeFinish?: CreativeFinish;
  brandName?: string;
  ctaSfx?: SceneSfxDirective;
}): {
  scenes: Array<{
    index: number;
    narration: string;
    visual_cue: string;
    video_search_query?: string;
    visual_entrance: SceneVisualEntrance;
    sfx: SceneSfxDirective;
    motion_cues: TimedMotionCue[];
    focus_highlight_mode?: FocusHighlightMode;
    focus_highlights?: SceneFocusHighlight[];
  }>;
  motionCues: TimedMotionCue[];
  ctaSfx: SceneSfxDirective;
} {
  const finish = resolveCreativeFinish(params.creativeFinish);
  const finishMeta = CREATIVE_FINISH_CONFIG[finish];
  const allCues: TimedMotionCue[] = [];
  const total = params.scenes.length;

  const normAscii = (s: string) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const enrichedScenes = (params.scenes || []).map((sc, idx) => {
    const sceneIdx1 = idx + 1;
    const isLast = idx === total - 1 && total > 1;
    const narrNorm = normAscii(sc.narration);

    // 1. Visual entrance (preserve manual choice, else match finish & scene rhythm)
    const defaultEntrance: SceneVisualEntrance =
      finish === 'dinamico_comercial'
        ? idx === 0
          ? 'highlight'
          : idx % 2 === 1
            ? 'slide'
            : 'highlight'
        : finish === 'sobrio'
          ? 'fade'
          : idx === 0
            ? 'fade'
            : idx % 2 === 1
              ? 'slide'
              : finishMeta.defaultEntrance;
    const visual_entrance: SceneVisualEntrance =
      sc.visual_entrance && ['fade', 'slide', 'highlight'].includes(sc.visual_entrance)
        ? sc.visual_entrance
        : defaultEntrance;

    // 2. Word-anchored visual motion cues (preserve manual cues if already supplied!)
    const cues: TimedMotionCue[] = Array.isArray(sc.motion_cues) && sc.motion_cues.length > 0 ? [...sc.motion_cues] : [];

    if (cues.length === 0 && !isLast) {
      // A) Calendar cue whenever narration mentions closing / calendar / schedule / deadline
      const calMatch = narrNorm.match(/\b(cierre|calendario|mensual|fecha|plazo|agenda|cita|citas|domingo|jornada)\b/);
      if (calMatch?.[1]) {
        const trigger = calMatch[1];
        const isClosing = trigger === 'cierre' || trigger === 'mensual' || trigger === 'jornada';
        cues.push({
          id: `cue_cal_s${sceneIdx1}`,
          kind: 'calendar',
          title: isClosing ? 'Cierre del mes' : trigger === 'domingo' ? 'Agenda domingo' : 'Calendario al día',
          subtitle: isClosing ? 'Sin atrasos ni cuadros manuales' : 'Fechas y turnos confirmados',
          badge: isClosing ? 'CIERRE' : 'AGENDA',
          trigger_word: trigger,
          scene_index: sceneIdx1,
          order: 1,
          entrance: finish === 'sobrio' ? 'fade' : 'slide',
          sfx_id: 'click',
          accent_variant: 'brand',
        });
      }

      // B) Ordered department / operational cards in EXACT spoken order! (e.g., Ventas -> Administración)
      const roleCatalog: Array<{ rx: RegExp; trigger: string; title: string; subtitle: string; badge: string }> = [
        { rx: /\bventas?\b/, trigger: 'ventas', title: 'Ventas', subtitle: 'Pedidos, reservas y cotizaciones', badge: 'ÁREA 01' },
        { rx: /\badministracion\b/, trigger: 'administracion', title: 'Administración', subtitle: 'Contratos, cuotas y cierre', badge: 'ÁREA 02' },
        { rx: /\bcobranza\b|\bcuotas?\b|\bcobros?\b/, trigger: 'cobranza', title: 'Cobranza', subtitle: 'Seguimiento de cartera al día', badge: 'CARTERA' },
        { rx: /\binventario\b|\bexistencias?\b|\bstock\b/, trigger: 'existencia', title: 'Inventario', subtitle: 'Existencia real en vivo', badge: 'STOCK' },
        { rx: /\bfactura(?:cion)?\b/, trigger: 'facturacion', title: 'Facturación', subtitle: 'Emisión validada al instante', badge: 'FACTURA' },
        { rx: /\bvoluntarios?\b|\bturnos?\b/, trigger: 'turnos', title: 'Turnos', subtitle: 'Voluntarios confirmados', badge: 'EQUIPO' },
        { rx: /\bequipo\b/, trigger: 'equipo', title: 'Equipo', subtitle: 'Coordinación en un solo lugar', badge: 'EQUIPO' },
      ];
      const matchedRoles: Array<{ pos: number; trigger: string; title: string; subtitle: string; badge: string }> = [];
      for (const rc of roleCatalog) {
        const m = rc.rx.exec(narrNorm);
        if (m && typeof m.index === 'number') {
          matchedRoles.push({ pos: m.index, trigger: m[0], title: rc.title, subtitle: rc.subtitle, badge: rc.badge });
        }
      }
      matchedRoles.sort((a, b) => a.pos - b.pos);
      if (matchedRoles.length >= 2) {
        matchedRoles.slice(0, 3).forEach((mr, rIdx) => {
          cues.push({
            id: `cue_role_s${sceneIdx1}_${rIdx + 1}`,
            kind: 'role_card',
            title: mr.title,
            subtitle: mr.subtitle,
            badge: `0${rIdx + 1} · ${mr.title.toUpperCase()}`,
            trigger_word: mr.trigger,
            scene_index: sceneIdx1,
            order: rIdx + 1,
            entrance: finish === 'sobrio' ? 'fade' : 'slide',
            sfx_id: rIdx === 0 ? 'click' : 'notification',
            accent_variant: 'brand',
          });
        });
      }
    }

    // 3. Per-scene SFX directive (preserve manual override completely!)
    let sfx: SceneSfxDirective;
    if (sc.sfx && typeof sc.sfx === 'object' && sc.sfx.sfx_id) {
      sfx = {
        sfx_id: sc.sfx.sfx_id,
        trigger_word: sc.sfx.trigger_word ?? null,
        offset_ms: typeof sc.sfx.offset_ms === 'number' ? sc.sfx.offset_ms : 0,
        volume: typeof sc.sfx.volume === 'number' ? sc.sfx.volume : 0.72,
        enabled: sc.sfx.enabled !== false && sc.sfx.sfx_id !== 'none',
      };
    } else if (cues.length > 0 && cues[0].sfx_id && cues[0].sfx_id !== 'none') {
      sfx = {
        sfx_id: cues[0].sfx_id,
        trigger_word: cues[0].trigger_word,
        offset_ms: 0,
        volume: cues[0].kind === 'calendar' ? 0.78 : 0.68,
        enabled: true,
      };
    } else if (idx === 0) {
      sfx = {
        sfx_id: finish === 'sobrio' ? 'click' : 'transition',
        trigger_word: null,
        offset_ms: 80,
        volume: 0.58,
        enabled: true,
      };
    } else if (isLast) {
      sfx = {
        sfx_id: 'transition',
        trigger_word: null,
        offset_ms: -180,
        volume: 0.62,
        enabled: true,
      };
    } else {
      sfx = {
        sfx_id: finish === 'dinamico_comercial' ? 'notification' : 'click',
        trigger_word: null,
        offset_ms: 60,
        volume: 0.56,
        enabled: true,
      };
    }

    allCues.push(...cues);
    const preservedFocusMode: FocusHighlightMode | undefined =
      sc.focus_highlight_mode === 'manual' || sc.focus_highlight_mode === 'off' || sc.focus_highlight_mode === 'auto'
        ? sc.focus_highlight_mode
        : undefined;
    const preservedFocusHighlights = Array.isArray(sc.focus_highlights)
      ? sc.focus_highlights
          .map((h, hIdx) => sanitizeFocusHighlight(h, sceneIdx1, hIdx + 1))
          .filter((h): h is SceneFocusHighlight => Boolean(h))
      : undefined;
    return {
      ...sc,
      index: sceneIdx1,
      visual_entrance,
      sfx,
      motion_cues: cues,
      ...(preservedFocusMode ? { focus_highlight_mode: preservedFocusMode } : {}),
      ...(preservedFocusHighlights ? { focus_highlights: preservedFocusHighlights } : {}),
    };
  });

  const ctaSfx: SceneSfxDirective =
    params.ctaSfx && typeof params.ctaSfx === 'object' && params.ctaSfx.sfx_id
      ? {
          sfx_id: params.ctaSfx.sfx_id,
          offset_ms: typeof params.ctaSfx.offset_ms === 'number' ? params.ctaSfx.offset_ms : 0,
          volume: typeof params.ctaSfx.volume === 'number' ? params.ctaSfx.volume : 0.74,
          enabled: params.ctaSfx.enabled !== false && params.ctaSfx.sfx_id !== 'none',
        }
      : {
          sfx_id: 'confirm',
          offset_ms: 0,
          volume: 0.74,
          enabled: true,
        };

  return { scenes: enrichedScenes, motionCues: allCues, ctaSfx };
}

export function sanitizeFocusHighlight(
  raw: any,
  fallbackSceneIndex = 1,
  fallbackOrder = 1,
): SceneFocusHighlight | null {
  if (!raw || typeof raw !== 'object') return null;
  const z = raw.zone && typeof raw.zone === 'object' ? raw.zone : raw;
  const rx = Number(z.x);
  const ry = Number(z.y);
  const rw = Number(z.w);
  const rh = Number(z.h);
  const x = Number.isFinite(rx) ? Math.max(0, Math.min(92, Number(rx.toFixed(2)))) : 15;
  const y = Number.isFinite(ry) ? Math.max(0, Math.min(92, Number(ry.toFixed(2)))) : 16;
  const w = Number.isFinite(rw) ? Math.max(6, Math.min(100 - x, Number(rw.toFixed(2)))) : Math.min(28, 100 - x);
  const h = Number.isFinite(rh) ? Math.max(6, Math.min(100 - y, Number(rh.toFixed(2)))) : Math.min(22, 100 - y);

  const label = String(raw.label || raw.title || raw.trigger_word || `Zona ${fallbackOrder}`)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 38);
  const sceneIdx = Number(raw.scene_index);
  const orderNum = Number(raw.order);
  const rawOffset = raw.start_offset_ms === null || raw.start_offset_ms === undefined || raw.start_offset_ms === ''
    ? null
    : Number(raw.start_offset_ms);
  const rawZoom = raw.zoom_scale === null || raw.zoom_scale === undefined || raw.zoom_scale === ''
    ? undefined
    : Number(raw.zoom_scale);
  const rawPanelStep =
    raw.panel_step_index === null || raw.panel_step_index === undefined || raw.panel_step_index === ''
      ? undefined
      : Number(raw.panel_step_index);
  const rawStyle = String(raw.border_style || '').trim();
  const border_style: SceneFocusHighlight['border_style'] =
    rawStyle === 'pulse_frame' || rawStyle === 'corner_brackets' || rawStyle === 'trace_glow'
      ? rawStyle
      : 'trace_glow';
  const rawSource = String(raw.source || '').trim();
  const source: SceneFocusHighlight['source'] =
    rawSource === 'manual' || rawSource === 'vision' || rawSource === 'auto' ? rawSource : 'auto';

  return {
    id: String(raw.id || `fh_s${Number.isFinite(sceneIdx) && sceneIdx >= 1 ? Math.round(sceneIdx) : fallbackSceneIndex}_${fallbackOrder}`).slice(0, 48),
    label: label || `Zona ${fallbackOrder}`,
    scene_index: Number.isFinite(sceneIdx) && sceneIdx >= 1 ? Math.round(sceneIdx) : fallbackSceneIndex,
    order: Number.isFinite(orderNum) && orderNum >= 1 ? Math.round(orderNum) : fallbackOrder,
    zone: { x, y, w, h },
    ...(Number.isFinite(rawPanelStep) && (rawPanelStep as number) >= 0
      ? { panel_step_index: Math.min(5, Math.round(rawPanelStep as number)) }
      : {}),
    trigger_word:
      typeof raw.trigger_word === 'string' && raw.trigger_word.trim()
        ? raw.trigger_word.trim().slice(0, 48)
        : null,
    start_offset_ms:
      rawOffset !== null && Number.isFinite(rawOffset)
        ? Math.max(0, Math.min(20000, Math.round(rawOffset)))
        : null,
    zoom_pan: raw.zoom_pan !== false,
    ...(rawZoom !== undefined && Number.isFinite(rawZoom)
      ? { zoom_scale: Math.max(1.0, Math.min(4.0, Number(rawZoom.toFixed(2)))) }
      : {}),
    border_style,
    enabled: raw.enabled !== false,
    source,
  };
}

/**
 * Universal Sequential Animated Focus Highlight Builder (v5.3):
 * Works identically for ANY brand/industry on BOTH user-uploaded real screenshots
 * AND illustrated WorkflowDemoPanels:
 *  - Respects manual user edits (`focus_highlight_mode === 'manual'` or `source === 'manual'`) 100%.
 *  - Respects explicit opt-out (`focus_highlight_mode === 'off'`) per scene.
 *  - In Automatic mode on a real screenshot: attaches Vision-detected UI zones (or deterministic
 *    spoken-element fallback if Vision was unavailable) synced to exact spoken words/phrases.
 *  - In Automatic mode on an illustrated panel: binds sequential animated borders to `workflowDemo.steps`
 *    cards matching words/phrases mentioned in the demo scene's narration.
 */
export function buildAutomaticFocusHighlights(params: {
  scenes: Array<{
    index: number;
    narration: string;
    visual_cue?: string;
    focus_highlight_mode?: FocusHighlightMode;
    focus_highlights?: SceneFocusHighlight[];
    [key: string]: any;
  }>;
  workflowDemo?: {
    steps?: Array<{ label: string; detail?: string; status_badge?: string }>;
    real_screen_url?: string | null;
  } | null;
  hasRealScreen?: boolean;
  visionHighlights?: SceneFocusHighlight[];
  extraNotes?: string;
  brandName?: string;
}): {
  scenes: Array<any>;
  focusHighlights: SceneFocusHighlight[];
} {
  const scenes = Array.isArray(params.scenes) ? params.scenes : [];
  const total = scenes.length;
  const hasRealScreen = Boolean(params.hasRealScreen || params.workflowDemo?.real_screen_url);
  const normAscii = (s: string) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const visionByScene = new Map<number, SceneFocusHighlight[]>();
  for (const vh of params.visionHighlights || []) {
    const clean = sanitizeFocusHighlight({ ...vh, source: 'vision' }, vh.scene_index || 1, vh.order || 1);
    if (!clean || clean.enabled === false) continue;
    const list = visionByScene.get(clean.scene_index) || [];
    list.push(clean);
    visionByScene.set(clean.scene_index, list);
  }

  // Pick the primary demo/showcase scene index (first middle scene mentioning product UI/elements, else middle scene)
  const detectDemoSceneIdx1 = (): number => {
    if (total <= 1) return 1;
    const uiRx = /\b(cobrad|por cobrar|vencid|cartera|tablero|dashboard|pantalla|captura|existencia|inventario|stock|factur|turno|confirmad|voluntari|lotes?|mapa|panel|boton|reporte)\b/;
    for (let i = 1; i < total - 1; i++) {
      if (uiRx.test(normAscii(`${scenes[i]?.narration || ''} ${scenes[i]?.visual_cue || ''}`))) {
        return scenes[i].index || i + 1;
      }
    }
    return scenes[Math.min(Math.max(1, Math.floor(total / 2)), total - 2)]?.index || Math.min(2, total);
  };
  const primaryDemoSceneIdx1 = detectDemoSceneIdx1();

  // Universal spoken-element detector for deterministic fallback on real screenshots
  const detectSpokenElementsInOrder = (narration: string): Array<{ label: string; trigger: string; slotHint?: number }> => {
    const n = normAscii(narration);
    const catalog: Array<{ rx: RegExp; label: string; trigger: string; slotHint?: number }> = [
      { rx: /\bcartera(?:\s+total)?\b/, label: 'Cartera total', trigger: 'cartera', slotHint: 0 },
      { rx: /\bcobrado\b/, label: 'Cobrado', trigger: 'cobrado', slotHint: 1 },
      { rx: /\bpor\s+cobrar\b/, label: 'Por cobrar', trigger: 'por cobrar', slotHint: 2 },
      { rx: /\bvencid[oa]s?\b/, label: 'Vencido', trigger: 'vencido', slotHint: 3 },
      { rx: /\bpendientes?\b/, label: 'Pendiente', trigger: 'pendiente', slotHint: 2 },
      { rx: /\bexistencias?\b|\bstock\b|\binventario\b/, label: 'Existencia', trigger: 'existencia', slotHint: 1 },
      { rx: /\b(?:emitir|factura(?:cion)?)\b/, label: 'Facturación', trigger: 'factura', slotHint: 3 },
      { rx: /\bturnos?\s+confirmad[oa]s?\b|\bconfirmad[oa]s?\b/, label: 'Turno confirmado', trigger: 'confirmado', slotHint: 1 },
      { rx: /\bturnos?\b|\bvoluntarios?\b/, label: 'Turnos del equipo', trigger: 'turnos', slotHint: 0 },
      { rx: /\bventas?\b/, label: 'Ventas', trigger: 'ventas', slotHint: 1 },
      { rx: /\badministracion\b/, label: 'Administración', trigger: 'administracion', slotHint: 2 },
    ];
    const found: Array<{ pos: number; label: string; trigger: string; slotHint?: number }> = [];
    const seen = new Set<string>();
    for (const item of catalog) {
      const m = item.rx.exec(n);
      if (m && typeof m.index === 'number' && !seen.has(item.label)) {
        // Avoid double-matching "cobrado" inside "por cobrar" or overlapping "pendiente" if "por cobrar" already matched
        if (item.label === 'Pendiente' && /\bpor\s+cobrar\b/.test(n)) continue;
        seen.add(item.label);
        found.push({ pos: m.index, label: item.label, trigger: m[0], slotHint: item.slotHint });
      }
    }
    found.sort((a, b) => a.pos - b.pos);
    return found.slice(0, 4).map(({ label, trigger, slotHint }) => ({ label, trigger, slotHint }));
  };

  // Standard 4-KPI top row geometry (used ONLY as deterministic fallback when Vision did not run)
  const defaultTopKpiSlots: FocusZoneRect[] = [
    { x: 13.5, y: 15.7, w: 20.0, h: 16.5 },
    { x: 35.0, y: 15.7, w: 20.0, h: 16.5 },
    { x: 56.2, y: 15.7, w: 20.1, h: 16.5 },
    { x: 77.4, y: 15.7, w: 20.1, h: 16.5 },
  ];

  const allHighlights: SceneFocusHighlight[] = [];
  const enrichedScenes = scenes.map((sc, idx) => {
    const sceneIdx1 = Number(sc.index) || idx + 1;
    const isLast = idx === total - 1 && total > 1;
    const mode: FocusHighlightMode =
      sc.focus_highlight_mode === 'off' || sc.focus_highlight_mode === 'manual' || sc.focus_highlight_mode === 'auto'
        ? sc.focus_highlight_mode
        : 'auto';

    if (mode === 'off') {
      return { ...sc, index: sceneIdx1, focus_highlight_mode: 'off' as FocusHighlightMode, focus_highlights: [] };
    }

    const existingCleaned = Array.isArray(sc.focus_highlights)
      ? sc.focus_highlights
          .map((h, hIdx) => sanitizeFocusHighlight(h, sceneIdx1, hIdx + 1))
          .filter((h): h is SceneFocusHighlight => Boolean(h))
      : [];

    // Preserve explicit manual user highlights verbatim
    if (mode === 'manual' || existingCleaned.some((h) => h.source === 'manual')) {
      const enabledList = existingCleaned.filter((h) => h.enabled !== false);
      allHighlights.push(...enabledList);
      return {
        ...sc,
        index: sceneIdx1,
        focus_highlight_mode: mode,
        focus_highlights: existingCleaned,
      };
    }

    // Automatic mode — 1) Use Vision-detected real screenshot zones for this scene if available
    const visionList = visionByScene.get(sceneIdx1);
    if (hasRealScreen && visionList && visionList.length > 0) {
      const sorted = [...visionList].sort((a, b) => a.order - b.order);
      allHighlights.push(...sorted);
      return { ...sc, index: sceneIdx1, focus_highlight_mode: 'auto' as FocusHighlightMode, focus_highlights: sorted };
    }

    // Automatic mode — 2) Preserve existing auto/vision highlights if already populated
    if (existingCleaned.length > 0) {
      allHighlights.push(...existingCleaned.filter((h) => h.enabled !== false));
      return { ...sc, index: sceneIdx1, focus_highlight_mode: 'auto' as FocusHighlightMode, focus_highlights: existingCleaned };
    }

    // Automatic mode — 3) Deterministic generation on the primary showcase scene (or any body scene mentioning UI targets)
    if (isLast) {
      return { ...sc, index: sceneIdx1, focus_highlight_mode: 'auto' as FocusHighlightMode, focus_highlights: [] };
    }

    if (hasRealScreen && sceneIdx1 === primaryDemoSceneIdx1) {
      const spoken = detectSpokenElementsInOrder(`${sc.narration || ''} ${params.extraNotes ? '' : ''}`);
      const targets =
        spoken.length > 0
          ? spoken
          : [{ label: 'Indicador principal', trigger: '', slotHint: 1 }];
      const generated: SceneFocusHighlight[] = targets.map((t, tIdx) => {
        const slotIdx = typeof t.slotHint === 'number' ? Math.max(0, Math.min(3, t.slotHint)) : Math.min(3, tIdx);
        return {
          id: `fh_auto_s${sceneIdx1}_${tIdx + 1}`,
          label: t.label,
          scene_index: sceneIdx1,
          order: tIdx + 1,
          zone: { ...defaultTopKpiSlots[slotIdx] },
          trigger_word: t.trigger || null,
          start_offset_ms: null,
          zoom_pan: true,
          border_style: 'trace_glow',
          enabled: true,
          source: 'auto',
        };
      });
      allHighlights.push(...generated);
      return { ...sc, index: sceneIdx1, focus_highlight_mode: 'auto' as FocusHighlightMode, focus_highlights: generated };
    }

    // Automatic mode — 4) Illustrated WorkflowDemoPanel: bind sequential animated borders to panel step cards
    if (!hasRealScreen && sceneIdx1 === primaryDemoSceneIdx1) {
      const steps = Array.isArray(params.workflowDemo?.steps) ? params.workflowDemo!.steps.slice(0, 3) : [];
      const narrNorm = normAscii(sc.narration || '');
      const generated: SceneFocusHighlight[] = steps.map((st, sIdx) => {
        // Pick the most informative word (>3 chars) from the step label that appears in the narration
        const stepWords = normAscii(`${st.label || ''} ${st.status_badge || ''}`)
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 4 && !['para', 'como', 'todo', 'este', 'esta', 'paso', 'listo'].includes(w));
        const matchedWord = stepWords.find((w) => narrNorm.includes(w.slice(0, Math.min(w.length, 6)))) || stepWords[0] || null;
        return {
          id: `fh_panel_s${sceneIdx1}_${sIdx + 1}`,
          label: String(st.label || `Paso ${sIdx + 1}`).slice(0, 34),
          scene_index: sceneIdx1,
          order: sIdx + 1,
          panel_step_index: sIdx,
          zone: { x: 4, y: 24 + sIdx * 24, w: 92, h: 21 },
          trigger_word: matchedWord,
          start_offset_ms: null,
          zoom_pan: false,
          border_style: 'trace_glow',
          enabled: true,
          source: 'auto',
        };
      });
      allHighlights.push(...generated);
      return { ...sc, index: sceneIdx1, focus_highlight_mode: 'auto' as FocusHighlightMode, focus_highlights: generated };
    }

    return { ...sc, index: sceneIdx1, focus_highlight_mode: 'auto' as FocusHighlightMode, focus_highlights: [] };
  });

  return { scenes: enrichedScenes, focusHighlights: allHighlights };
}

export function inferSceneSearchQueryFromText(params: {
  narration?: string;
  visualCue?: string;
  subject?: string;
  action?: string;
  sceneIndex: number;
  totalScenes: number;
  industry: string;
  topic?: string;
  extraNotes?: string;
  avoidTerms?: string[];
  brandVisualKeywords?: string[];
}): string {
  const hay = `${params.subject || ''} ${params.action || ''} ${params.visualCue || ''} ${params.narration || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:se\s+lea\s+(?:bien\s+)?en\s+(?:el\s+)?celular|legible\s+en\s+(?:el\s+)?celular)\b/g, ' ');
  const briefHay = stripNegativeClauses(`${params.topic || ''} ${params.extraNotes || ''}`)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const avoid = Array.isArray(params.avoidTerms) ? params.avoidTerms : extractAvoidTermsFromBrief(params.extraNotes || '');
  const effInd = resolveEffectiveVisualIndustry(params.industry, avoid);
  const finalize = (q: string) => sanitizeStockQueryAgainstAvoid(q, avoid, effInd, params.brandVisualKeywords);

  if (effInd === 'church') {
    if (/\b(celular|telefono|whatsapp|mensaje|sabado|noche|preocup|revisando|mirando)\b/.test(hay)) {
      return finalize('pastor checking phone');
    }
    if (/\b(voluntari|equipo|coordin|reunion|turno|servir|sirve|organiza|lideres|planific|asign)\b/.test(hay)) {
      return finalize('church volunteer team meeting');
    }
    if (/\b(nino|ninos|infantil|padres|hijos|check|segur)\b/.test(hay)) {
      return finalize('church family welcoming children smiling');
    }
    if (/\b(domingo|culto|congregacion|comunidad|bienvenida|alabanza|servicio)\b/.test(hay)) {
      return finalize('church community welcoming people sunday');
    }
    if (params.sceneIndex === 0 && /\b(celular|sabado|pastor)\b/.test(briefHay)) {
      return finalize('pastor checking phone');
    }
    if (params.sceneIndex >= params.totalScenes - 1) {
      return finalize('church community smiling together');
    }
    return finalize('church volunteer team meeting');
  }

  if (effInd === 'consulting') {
    if (params.sceneIndex === 0) return finalize('executive woman laptop modern office');
    if (params.sceneIndex >= params.totalScenes - 1) return finalize('business team smiling handshake office');
    return finalize('business consultant team meeting laptop office');
  }

  if (effInd === 'accounting' || /\b(contador(?:es|a|as)?|contabilidad|contable|multiempresa|registros?\s+contables?|cierre\s+contable|declaracion|impuesto)\b/.test(hay)) {
    if (/\b(asesor|clientes?|reunion|equipo|crecer|tranquilidad)\b/.test(hay) && params.sceneIndex > 0) {
      return finalize('accountant advisor meeting client office laptop');
    }
    if (/\b(selector|plataforma|sistema|dashboard|tablero|computadora|laptop|cambie\s+de\s+empresa)\b/.test(hay)) {
      return finalize('accountant typing laptop modern office desk');
    }
    if (/\b(archivos|documentos|registros?|hojas|horas|frustrad|cambiando|revisando)\b/.test(hay)) {
      return finalize('accountant reviewing financial documents desk laptop');
    }
    return finalize('accountant working laptop office finance');
  }

  if (effInd === 'dental' || /\b(dentista|odontolog|dental|ortodoncia|sonrisa)\b/.test(hay)) {
    const dentalQueries = [
      'smiling woman happy teeth portrait',
      'doctor talking patient modern clinic',
      'dentist smiling patient bright clinic',
      'happy smiling woman confident portrait',
      'smiling couple happy teeth bright',
    ];
    return finalize(dentalQueries[params.sceneIndex % dentalQueries.length]);
  }
  if (effInd === 'veterinary' || /\b(veterinari|mascota|perro|gato)\b/.test(hay)) {
    return finalize('veterinarian examining dog clinic smiling');
  }
  if (effInd === 'health' || /\b(doctor|medico|clinica|paciente|hospital|consultorio)\b/.test(hay)) {
    return finalize('doctor consulting patient modern clinic');
  }
  if (effInd === 'automotive' || /\b(taller|mecanico|vehiculo|automotriz|frenos|llantas|motor)\b/.test(hay)) {
    return finalize(
      params.sceneIndex >= params.totalScenes - 1
        ? 'auto mechanic smiling customer car keys garage'
        : 'auto mechanic inspecting car repair garage',
    );
  }
  if (effInd === 'construction' || /\b(arquitect|obra|construccion|planos|ingenier|solar)\b/.test(hay)) {
    return finalize('architect engineer reviewing blueprint construction site');
  }
  if (effInd === 'legal' || /\b(abogad|legal|juridic|notari|bufete|contrato)\b/.test(hay)) {
    return finalize('lawyer reviewing documents office client meeting');
  }
  if (effInd === 'education' || /\b(academia|escuela|colegio|clase|curso|estudiante|maestro|docente)\b/.test(hay)) {
    return finalize('teacher students classroom laptop learning');
  }
  if (effInd === 'real_estate' || /\b(inmobiliaria|propiedad|vivienda|casa|apartamento|bienes\s+raices)\b/.test(hay)) {
    return finalize('real estate agent showing house smiling couple');
  }
  if (effInd === 'beauty' || /\b(salon\s+de\s+belleza|peluqueria|estetica|barberia|spa|skincare)\b/.test(hay)) {
    return finalize('beauty salon stylist smiling client');
  }
  if (effInd === 'fitness' || /\b(gimnasio|fitness|entrenador|entrenamiento|yoga|crossfit)\b/.test(hay)) {
    return finalize('fitness trainer coaching client modern gym');
  }
  if (effInd === 'restaurant' || /\b(restaurante|chef|cocina|barista|cafeteria|mesero|comensal)\b/.test(hay)) {
    return finalize('smiling chef restaurant kitchen team service');
  }
  if (effInd === 'warehouse' || /\b(bodega|almacen|montacargas|despacho|logistica|inventario\s+fisico|estanteria)\b/.test(hay)) {
    return finalize('warehouse worker checking inventory tablet boxes');
  }
  if (effInd === 'retail' || /\b(tienda|pos|punto\s+de\s+venta|caja|mostrador|boutique|vendio\s+un\s+producto)\b/.test(hay)) {
    return finalize('retail store owner customer tablet checkout');
  }

  if (/\b(mirando su celular|revisando su celular|whatsapp|mensaje|notificacion|confirmacion)\b/.test(hay)) {
    return finalize('business person checking smartphone modern office');
  }
  if (/\b(equipo|reunion|colabor|junta|coordin|voluntari|turno)\b/.test(hay)) {
    return finalize('business team meeting laptop modern office');
  }
  return finalize('business professional working laptop modern office');
}

export function buildSceneFallbackQueriesFromScene(params: {
  primaryQuery: string;
  industry: string;
  actionIntent: SceneActionIntent;
  subject?: string;
  action?: string;
  narration?: string;
  visualCue?: string;
  avoidTerms?: string[];
  brandVisualKeywords?: string[];
  strictHispanicOnly?: boolean;
}): string[] {
  const avoid = params.avoidTerms || [];
  const ind = resolveEffectiveVisualIndustry(params.industry || 'business', avoid);
  const sanitizedPrimary = sanitizeStockQueryAgainstAvoid(
    params.primaryQuery || '',
    avoid,
    ind,
    params.brandVisualKeywords,
  );
  const qL = sanitizedPrimary.toLowerCase();
  const fallbacks: string[] = [sanitizedPrimary];

  // v5: phrase-specific BROADER variants of the scene's own query FIRST (drop ethnicity/adjectives so Pixabay
  // returns more of the SAME action). Vision still enforces Hispanic talent and the phrase match.
  const coreWords = qL
    .split(/\s+/)
    .filter((w) => w && !/^(hispanic|latino|latina|latin|latinx|modern|bright|happy|young|professional|beautiful)$/.test(w));
  if (coreWords.length >= 2) {
    const broad = coreWords.join(' ');
    if (broad !== qL) fallbacks.push(broad);
    if (coreWords.length >= 4) fallbacks.push(coreWords.slice(0, 3).join(' '));
    if (coreWords.length >= 3) fallbacks.push(coreWords.slice(-3).join(' '));
  }

  // v6.3: universal action-driven concrete fallbacks for ANY industry (ZERO ethnicity prefixes that starve Pixabay!)
  const sceneTextNorm = `${params.subject || ''} ${params.action || ''} ${params.visualCue || ''} ${params.narration || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/\b(papel|anotando|anotar|libreta|cuaderno|escrib|lista|formulario|hoja|writing|notebook|clipboard)\b/.test(sceneTextNorm)) {
    fallbacks.push('person writing notebook pen', 'man writing clipboard notes', 'woman writing paper desk');
  }
  if (/\b(estres|confus|frustra|caos|preocup|abrumad|perdiendo|problema|demora|stressed|worried)\b/.test(sceneTextNorm)) {
    fallbacks.push('worried person checking smartphone', 'stressed person working desk', 'thoughtful person looking phone');
  }
  if (/\b(qr|escan|mensaje|sms|whatsapp|notificaci|bienvenida|celular|telefono|movil|phone|smartphone)\b/.test(sceneTextNorm)) {
    fallbacks.push('smiling woman reading smartphone', 'person scanning smartphone screen', 'man smiling looking phone');
  }
  if (/\b(reporte|tablero|metrica|tiempo real|computadora|laptop|sistema|plataforma|control|dashboard)\b/.test(sceneTextNorm)) {
    fallbacks.push('man working laptop smiling', 'colleagues looking laptop table', 'woman smiling tablet computer');
  }
  if (/\b(bienvenid|visitante|comunidad|equipo|voluntario|servicio|atencion|cliente|sonri|feliz|cierre|demo|prueba)\b/.test(sceneTextNorm)) {
    fallbacks.push('smiling people greeting warmly', 'happy team talking together', 'friendly person smiling camera');
  }

  if (ind === 'church') {
    if (params.actionIntent === 'checking_phone' || /\bpastor\b/.test(qL)) {
      fallbacks.push('man looking at smartphone evening', 'person checking phone night');
    } else {
      fallbacks.push('friendly people greeting smiling', 'smiling team talking tablet', 'church volunteer team helping');
    }
  } else if (ind === 'consulting') {
    fallbacks.push(
      'business consultant team meeting laptop office',
      'executive woman working laptop bright office',
      'colleagues reviewing strategy tablet office',
      'business leader smiling modern office',
    );
  } else if (ind === 'accounting') {
    fallbacks.push('accountant working laptop office desk', 'office worker computer desk documents', 'business person typing laptop office');
  } else if (ind === 'legal') {
    fallbacks.push('lawyer office meeting documents laptop', 'business professional desk laptop office');
  } else if (params.actionIntent === 'office_desk_work' || params.actionIntent === 'product_screen_demo') {
    fallbacks.push(
      'business team meeting laptop modern office',
      'office colleagues smiling laptop desk',
      'professional working laptop bright office',
    );
  } else if (params.actionIntent === 'warehouse_logistics' || ind === 'warehouse') {
    fallbacks.push('warehouse worker tablet inventory', 'logistics worker checking boxes');
  } else if (params.actionIntent === 'retail_pos' || ind === 'retail') {
    fallbacks.push('retail shop owner smiling customer', 'store cashier tablet payment');
  } else if (ind === 'dental') {
    fallbacks.push(
      'smiling woman happy teeth portrait',
      'doctor talking patient modern clinic',
      'happy smiling person confident portrait',
      'smiling man portrait bright modern',
      'doctor smiling modern clinic',
      'happy family smiling teeth portrait',
    );
  } else if (ind === 'veterinary') {
    fallbacks.push('veterinarian dog clinic care', 'vet examining pet clinic');
  } else if (ind === 'health') {
    fallbacks.push('doctor patient medical consultation clinic', 'nurse doctor hospital tablet');
  } else if (ind === 'automotive') {
    fallbacks.push('auto mechanic repairing car garage', 'mechanic workshop tools vehicle');
  } else if (ind === 'construction') {
    fallbacks.push('architect engineer blueprint construction', 'construction workers reviewing plan');
  } else if (ind === 'education') {
    fallbacks.push('teacher students classroom laptop', 'university students studying together');
  } else if (ind === 'real_estate') {
    fallbacks.push('real estate agent modern home couple', 'architect showing house plans');
  } else if (ind === 'restaurant') {
    fallbacks.push('chef cooking restaurant kitchen', 'restaurant waiter serving smiling customer');
  } else if (ind === 'beauty') {
    fallbacks.push('beauty salon stylist client', 'spa facial skincare relaxing');
  } else if (ind === 'fitness') {
    fallbacks.push('fitness coach gym training', 'people exercising modern gym');
  } else if (params.actionIntent === 'checking_phone') {
    fallbacks.push('person checking smartphone office', 'business woman typing smartphone', 'team coordinator checking mobile phone');
  } else {
    fallbacks.push(
      'business team meeting laptop office',
      'office worker laptop desk smiling',
      'colleagues collaborating tablet bright office',
      'team leader coordinating group modern office',
    );
  }

  return Array.from(
    new Set(
      fallbacks
        .map((f) => sanitizeStockQueryAgainstAvoid(f, avoid, ind, params.brandVisualKeywords))
        .filter((f) => f.length >= 4),
    ),
  );
}

export function enforceBriefCoherenceOnReel(params: {
  brief: CreativeBriefPayload;
  topic: string;
  objective: string;
  extraNotes?: string;
  explicitCta?: string | null;
  creativeFinish?: CreativeFinish;
  brandKit: BrandKitLike;
  durationSeconds?: ReelDurationSeconds;
}): CreativeBriefPayload {
  const { brief, topic, objective, extraNotes, brandKit } = params;
  const dur: ReelDurationSeconds =
    params.durationSeconds === 120
      ? 120
      : params.durationSeconds === 60
        ? 60
        : params.durationSeconds === 30
          ? 30
          : 15;

  const ctaResolution = extractExplicitCtaFromBrief({
    topic,
    objective,
    extraNotes,
    explicitCta: params.explicitCta,
    brandDefaultCta: brandKit.default_cta,
    brandName: brandKit.name,
  });
  const avoidTerms = extractAvoidTermsFromBrief(extraNotes, brandKit.default_avoid_terms);
  const resolvedCta = ctaResolution.cta;
  const resolvedFinish = resolveCreativeFinish(params.creativeFinish || brief.creative_finish, brief.reel_style);
  const cleanBrand = requireValidBrandName(brandKit.name);

  // Approved numeric claims come STRICTLY from the positive user brief or Brand Kit value_props / tagline
  const approvedClaims = extractApprovedNumericClaims([
    topic,
    objective,
    extraNotes,
    brandKit.tagline,
    ...(Array.isArray(brandKit.value_props) ? brandKit.value_props : []),
  ]);

  const openingHook = extractOpeningHookFromBrief({
    topic,
    objective,
    extraNotes,
    brandName: brandKit.name,
  });

  const cleanText = (txt: string): string => {
    let out = String(txt || '');
    if (!ctaResolution.allowFreeTrial) {
      out = out.replace(FREE_TRIAL_LEAK_RX, resolvedCta);
    }
    out = stripUnapprovedNumericClaims(out, approvedClaims);
    if (avoidTerms.length > 0) {
      out = stripAvoidTermsFromNarration(out, avoidTerms, brandKit.name).text;
    }
    return enforceExactBrandSpelling(out, brandKit.name).replace(/\s{2,}/g, ' ').trim();
  };

  const cleanSpokenOrCopy = (txt: string): string => {
    const cleaned = cleanText(txt);
    const stripped = stripLeakedStageDirectionSentences(cleaned);
    return stripped || cleaned;
  };

  // Detect industry strictly from Brand Kit `industry` + POSITIVE brief text (NEVER from "Qué evitar"!)
  const industry = detectBriefIndustry(
    `${topic} ${objective} ${extraNotes || ''}`,
    `${cleanBrand} ${brandKit.tagline || ''}`,
    { brandIndustry: brandKit.industry, avoidTerms },
  );
  const visualIndustry = resolveEffectiveVisualIndustry(industry, avoidTerms);
  const mentionedDurationS = detectMentionedDurationSeconds(extraNotes);
  const captureReq = detectProductCaptureRequirement({
    topic,
    objective,
    extraNotes,
    scenes: brief.reel_script?.scenes,
    customPhotoUrl: brief.workflow_demo?.real_screen_url || brief.background_image_url || null,
    sceneMediaOverrides: brief.scene_media_overrides,
  });

  const nextBullets = (Array.isArray(brief.bullets) ? brief.bullets : []).map(cleanText).filter(Boolean);

  // If user assigned a real product screenshot image to 'development' slot, wire it into workflow_demo!
  const devScreenOverride = (Array.isArray(brief.scene_media_overrides) ? brief.scene_media_overrides : []).find(
    (ov) => ov && ov.media_type === 'image' && (ov.slot === 'development' || ov.slot === 3 || ov.slot === 2),
  );

  const workflowDemo = buildWorkflowDemoFromBrief({
    brandName: cleanBrand,
    industry,
    topic,
    objective,
    extraNotes,
    bullets: nextBullets,
    rawWorkflowDemo: brief.workflow_demo,
    approvedClaims,
    openingHook,
    realScreenUrl: devScreenOverride?.url || null,
    avoidIllustratedDemo: captureReq.avoidIllustratedDemo,
    missingProductCapture: captureReq.missingProductCapture,
    missingProductCaptureMessage: captureReq.missingMessage,
  });

  const nextBrief: CreativeBriefPayload = {
    ...brief,
    headline: openingHook.isExplicitQuoteOrQuestion
      ? truncateWholeWords(openingHook.openingMessage, 68)
      : cleanText(brief.headline || topic),
    subheadline: cleanText(brief.subheadline || ''),
    kicker: cleanText(brief.kicker || cleanBrand.toUpperCase()),
    bullets: nextBullets,
    cta:
      ctaResolution.source === 'cta_field' || ctaResolution.source === 'brief_override'
        ? resolvedCta
        : isMetaOrVisualStageDirectionCta(brief.cta || '')
          ? resolvedCta
          : cleanText(brief.cta || resolvedCta) || resolvedCta,
    creative_finish: resolvedFinish,
    social_caption: cleanSpokenOrCopy(brief.social_caption || ''),
    meta_ad_headline: cleanSpokenOrCopy(brief.meta_ad_headline || brief.headline || topic),
    meta_ad_primary_text: cleanSpokenOrCopy(brief.meta_ad_primary_text || brief.social_caption || ''),
    workflow_demo: workflowDemo,
    duration_seconds: dur,
    detected_industry: industry,
    missing_product_capture: captureReq.missingProductCapture,
    missing_product_capture_message: captureReq.missingMessage,
    avoid_illustrated_demo: captureReq.avoidIllustratedDemo,
    mentioned_duration_s: mentionedDurationS,
    resolved_cta_source: ctaResolution.source,
    ...(extraNotes && extraNotes.trim() ? { creative_direction: extraNotes.trim().slice(0, 2000) } : {}),
    ...(avoidTerms.length > 0 ? { avoid_terms: avoidTerms } : {}),
  };

  // Make sure social_caption & meta_ad_primary_text reflect the explicit CTA if overridden
  if (ctaResolution.source === 'brief_override') {
    const ctaLower = nextBrief.cta.toLowerCase();
    if (nextBrief.social_caption && !nextBrief.social_caption.toLowerCase().includes(ctaLower)) {
      nextBrief.social_caption = `${nextBrief.social_caption}\n\n${nextBrief.cta}.`;
    }
    if (nextBrief.meta_ad_primary_text && !nextBrief.meta_ad_primary_text.toLowerCase().includes(ctaLower)) {
      nextBrief.meta_ad_primary_text = `${nextBrief.meta_ad_primary_text}\n\n${nextBrief.cta}.`;
    }
  }

  if (nextBrief.reel_script && Array.isArray(nextBrief.reel_script.scenes) && nextBrief.reel_script.scenes.length > 0) {
    const total = nextBrief.reel_script.scenes.length;
    const syncedScenes = nextBrief.reel_script.scenes.map((sc, idx) => {
      let narration = cleanSpokenOrCopy(sc.narration || '');
      const visualCue = cleanText(sc.visual_cue || '');

      // Scene 1 (0-3s): MUST immediately surface the brief's opening problem/question verbatim so the viewer understands the situation right away!
      if (idx === 0 && openingHook.isExplicitQuoteOrQuestion) {
        const openingNorm = openingHook.openingMessage
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[¿?¡!.,«»"']/g, '')
          .trim();
        const narrNorm = narration
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[¿?¡!.,«»"']/g, '')
          .trim();
        if (!narrNorm.includes(openingNorm)) {
          const briefNormAll = `${topic} ${extraNotes || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          if (industry === 'church' && /\bsabado\b/.test(briefNormAll)) {
            narration = `Sábado por la noche en su celular: ${openingHook.openingMessage}`;
          } else {
            narration = openingHook.openingMessage;
          }
        }
      }

      // Rule #5 CTA Fidelity:
      // - The closing button ALWAYS renders exact nextBrief.cta (from CTA field / brief / Brand Kit).
      // - The voice ONLY speaks the CTA if it is part of the approved script (or explicitly requested via
      //   "Cierre: ..." in extraNotes when the LLM drifted away or leaked an unrequested free trial!).
      // - When CTA came strictly from the CTA field (ctaResolution.source === 'cta_field'), NEVER overwrite
      //   the approved closing narration!
      if (idx === total - 1 && ctaResolution.source === 'brief_override') {
        const hasExactCta = narration.toLowerCase().includes(nextBrief.cta.toLowerCase());
        const hasExplicitKw = ctaResolution.explicitKeyword
          ? narration.toUpperCase().includes(ctaResolution.explicitKeyword)
          : true;
        if (!hasExactCta || !hasExplicitKw) {
          narration = `Coordine con claridad usando ${cleanBrand}. ${nextBrief.cta}.`;
          if (industry !== 'church') {
            narration = `Dé el siguiente paso con ${cleanBrand}. ${nextBrief.cta}.`;
          }
        }
      }

      const rawQuery = String(sc.video_search_query || '').trim();
      const rawQueryNorm = rawQuery.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const rawWordCount = rawQueryNorm.split(/\s+/).filter(Boolean).length;
      const queryHitsAvoid = avoidTerms.some((t) => t.length >= 3 && rawQueryNorm.includes(t));
      const queryIsAmbiguousPastor = /\bpastor\b/.test(rawQueryNorm) && !/\b(phone|smartphone|church|sermon|bible|preach|community|volunteer|team)\b/.test(rawQueryNorm);
      const queryIsOffTopicCoffee = industry !== 'restaurant' && /\b(coffee|cafe|barista|espresso|mug)\b/.test(rawQueryNorm);
      // Reject non-visual or Pixabay-ambiguous queries ("records" -> vinyl turntables, "switching" -> CPUs/switches, "software demo/logo/cta")
      const queryIsAmbiguousOrAbstract =
        /\b(records|switching|software\s+demo|systems?|logo|button|cta|end\s+card|closing\s+scene|banner|graphic)\b/.test(rawQueryNorm);
      const queryIsWeak =
        !rawQuery ||
        rawQuery.length < 6 ||
        rawWordCount < 2 ||
        queryHitsAvoid ||
        queryIsAmbiguousPastor ||
        queryIsOffTopicCoffee ||
        queryIsAmbiguousOrAbstract ||
        /3-4 english words|real hd video clip|scene \d+/i.test(rawQuery);
      const inferredQuery = inferSceneSearchQueryFromText({
        narration,
        visualCue,
        subject: sc.subject,
        action: sc.action,
        sceneIndex: idx,
        totalScenes: total,
        industry: visualIndustry,
        topic,
        extraNotes,
        avoidTerms,
        brandVisualKeywords: brandKit.visual_keywords,
      });

      const sceneNeedsRealCapture =
        sc.media_requirement === 'real_screen_capture' ||
        (captureReq.requiresRealCapture && captureReq.targetDemoSceneIndex === idx + 1);
      const mediaRequirement: SceneMediaRequirement = sceneNeedsRealCapture
        ? 'real_screen_capture'
        : sc.media_requirement || 'real_footage';

      const defaultSubjectByIndustry: Record<string, string> = {
        church: idx === 0 ? 'Pastor o líder ministerial' : 'Equipo de voluntarios',
        consulting: 'Consultor y equipo directivo',
        accounting: 'Contador y equipo financiero',
        dental: 'Dentista y paciente en clínica',
        veterinary: 'Veterinario atendiendo mascota',
        health: 'Profesional médico y paciente',
        restaurant: 'Chef y equipo de servicio',
        automotive: 'Técnico mecánico en taller',
        construction: 'Arquitecto e ingeniero en obra',
        legal: 'Abogado en despacho legal',
        education: 'Docente y estudiantes',
        real_estate: 'Asesor inmobiliario y cliente',
        beauty: 'Estilista atendiendo cliente',
        fitness: 'Entrenador y alumno en gimnasio',
        warehouse: 'Operador de bodega e inventario',
        retail: 'Comerciante y cliente en mostrador',
      };
      const resolvedSubject =
        cleanText(sc.subject || '') ||
        (mediaRequirement === 'real_screen_capture'
          ? `Interfaz real de ${cleanBrand}`
          : defaultSubjectByIndustry[visualIndustry] || `Equipo y clientes de ${cleanBrand}`);
      const resolvedAction =
        cleanText(sc.action || '') ||
        visualCue ||
        truncateWholeWords(narration, 72) ||
        'Escena operativa real del servicio';
      const safeFinalQuery = sanitizeStockQueryAgainstAvoid(
        queryIsWeak ? inferredQuery : rawQuery,
        avoidTerms,
        visualIndustry,
        brandKit.visual_keywords,
      );

      return {
        ...sc,
        index: idx + 1,
        narration,
        subject: resolvedSubject,
        action: resolvedAction,
        visual_cue: visualCue || resolvedAction,
        media_requirement: mediaRequirement,
        video_search_query: safeFinalQuery,
      };
    });

    const balancedOpening = openingHook.isExplicitQuoteOrQuestion
      ? splitBalancedHookLines(openingHook.openingMessage, 30)
      : [
          cleanText(nextBrief.reel_script.hook_overlay?.[0] || truncateWholeWords(nextBrief.headline, 24)),
          cleanText(nextBrief.reel_script.hook_overlay?.[1] || truncateWholeWords(cleanBrand.toUpperCase(), 24)),
        ] as [string, string];

    // Deduplicate identical consecutive scene narrations (prevents LLM echoing the same closing line twice!)
    const dedupedSyncedScenes = syncedScenes
      .filter((sc, idx, arr) => {
        if (idx === 0) return true;
        const curr = sc.narration.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
        const prev = arr[idx - 1].narration.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
        return curr !== prev;
      })
      .map((sc, idx) => ({ ...sc, index: idx + 1 }));

    const autoDirectives = buildAutomaticSceneDirectives({
      scenes: dedupedSyncedScenes,
      creativeFinish: resolvedFinish,
      brandName: cleanBrand,
      ctaSfx: brief.cta_sfx,
    });

    nextBrief.reel_script = {
      ...nextBrief.reel_script,
      estimated_duration_s: dur,
      hook_overlay: balancedOpening,
      scenes: autoDirectives.scenes,
    };
    nextBrief.motion_cues = autoDirectives.motionCues;
    nextBrief.cta_sfx = autoDirectives.ctaSfx;
  }

  return nextBrief;
}

export function buildFallbackCreativeBrief(
  topic: string,
  objective: string,
  format: CreativeFormat,
  brandKit: BrandKitLike,
  durationSeconds: ReelDurationSeconds = 15,
  extraNotes = '',
): CreativeBriefPayload {
  const brand = requireValidBrandName(brandKit.name);
  const cleanTopic = enforceExactBrandSpelling(String(topic || 'Tome el control de su negocio').trim(), brand);
  const ctaRes = extractExplicitCtaFromBrief({
    topic: cleanTopic,
    objective,
    extraNotes,
    brandDefaultCta: brandKit.default_cta,
    brandName: brand,
  });
  const cta = ctaRes.cta;
  const addr = brandKit.audience_address || 'usted';
  const pronoun = addr === 'tu' ? 'tu empresa' : addr === 'vos' ? 'tu negocio' : 'su empresa';

  const contextHay = `${brand} ${brandKit.tagline || ''} ${cleanTopic} ${objective} ${extraNotes}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const detectedInd = detectBriefIndustry(
    `${cleanTopic} ${objective} ${extraNotes}`,
    `${brand} ${brandKit.tagline || ''}`,
    { brandIndustry: brandKit.industry },
  );
  const isChurch =
    detectedInd === 'church' ||
    /\b(iglesia|church|pastor|pastores|pastoral|ministerio|culto|voluntario|voluntarios|domingo|congregacion)\b/.test(contextHay);
  const isErpCommerce =
    !isChurch &&
    (detectedInd === 'accounting' ||
      detectedInd === 'warehouse' ||
      /\b(erp|inventario|facturacion|pos\b|bodega|contabilidad|ventas\s+e\s+inventario)\b/.test(contextHay));

  const cleanValueProps = (Array.isArray(brandKit.value_props) ? brandKit.value_props : [])
    .map((v) => String(v || '').trim())
    .filter((v) => v.length >= 4)
    .slice(0, 3);
  const cleanTagline = String(brandKit.tagline || '').trim();

  const headline = truncateWholeWords(cleanTopic, 44);
  const subheadline = isChurch
    ? `Organice equipos, voluntarios y turnos del domingo en minutos con ${brand}.`
    : isErpCommerce
      ? `Centralice la operación de ${pronoun} con ${brand} y obtenga control real cada día.`
      : cleanTagline.length >= 12
        ? truncateWholeWords(`${cleanTagline} con ${brand}.`, 92)
        : `Descubra una experiencia profesional y resultados reales con ${brand}.`;
  const bullets = isChurch
    ? ['Turnos de voluntarios claros', 'Confirmaciones automáticas', 'Domingo sin improvisaciones']
    : isErpCommerce
      ? ['Control en tiempo real', 'Menos errores manuales', 'Acompañamiento local']
      : cleanValueProps.length >= 3
        ? cleanValueProps
        : ['Atención profesional dedicada', 'Calidad comprobada en cada detalle', 'Resultados claros desde el inicio'];

  const social_caption =
    `${headline}\n\n` +
    (isChurch
      ? `Con ${brand}, su equipo ministerial sabe exactamente quién sirve el domingo sin estrés ni mensajes perdidos el sábado por la noche.\n\n`
      : isErpCommerce
        ? `Con ${brand}, transforme la operación diaria de ${pronoun}: procesos ordenados, cifras claras al instante y resultados medibles.\n\n`
        : `Con ${brand}, disfrute una solución pensada a la medida de lo que necesita: atención cercana, confianza y resultados reales.\n\n`) +
    `${cta}.\n\n` +
    (isChurch
      ? `#${brand.replace(/[^a-zA-Z0-9]/g, '')} #Iglesias #LiderazgoPastoral #Voluntarios`
      : isErpCommerce
        ? `#${brand.replace(/[^a-zA-Z0-9]/g, '')} #Empresas #Negocios #Productividad`
        : `#${brand.replace(/[^a-zA-Z0-9]/g, '')} #Calidad #Servicios #Confianza`);

  const base: CreativeBriefPayload = {
    headline,
    subheadline,
    kicker: brand.toUpperCase(),
    bullets,
    cta,
    social_caption,
    hashtags: isChurch
      ? [`#${brand.replace(/[^a-zA-Z0-9]/g, '')}`, '#Iglesias', '#LiderazgoPastoral', '#Voluntarios']
      : isErpCommerce
        ? [`#${brand.replace(/[^a-zA-Z0-9]/g, '')}`, '#Empresas', '#Negocios', '#Productividad']
        : [`#${brand.replace(/[^a-zA-Z0-9]/g, '')}`, '#Calidad', '#Servicios', '#Confianza'],
    meta_ad_headline: truncateWholeWords(`${truncateWholeWords(headline, 26)} — ${brand}`, 40),
    meta_ad_primary_text: social_caption,
    layout_variant: format === 'carousel_4_5' ? 'editorial_cards' : 'hero_split',
    resolved_cta_source: ctaRes.source,
    ...(extraNotes.trim() ? { creative_direction: extraNotes.trim().slice(0, 2000) } : {}),
  };

  if (format === 'carousel_4_5') {
    base.slides = [
      {
        slide_number: 1,
        kicker: brand.toUpperCase(),
        headline,
        body: isChurch
          ? `Descubra cómo ${brand} elimina el estrés de coordinar voluntarios cada fin de semana.`
          : `Descubra cómo ${brand} elimina el desorden operativo desde el primer día.`,
        highlight: 'Deslice para ver cómo funciona →',
      },
      {
        slide_number: 2,
        kicker: 'EL PROBLEMA ACTUAL',
        headline: isChurch ? 'Mensajes sueltos el sábado por la noche' : 'Procesos manuales frenan sus ventas',
        body: isChurch
          ? 'Confirmar turnos uno por uno por chat genera desgaste y vacíos el domingo.'
          : 'Hojas sueltas, demoras y falta de visibilidad cuestan dinero cada semana.',
        highlight: isChurch ? 'Ordene su equipo hoy' : 'Recupere el control hoy',
      },
      {
        slide_number: 3,
        kicker: 'LA SOLUCIÓN INTEGRADA',
        headline: isChurch ? 'Todo su equipo confirmado antes del domingo' : 'Todo conectado en una sola plataforma',
        body: isChurch
          ? 'Roles claros, recordatorios automáticos y reemplazos rápidos en un solo lugar.'
          : 'Operación, reportes en vivo y seguimiento automatizado sin doble trabajo.',
        highlight: 'Todo claro en 1 clic',
      },
      {
        slide_number: 4,
        kicker: 'EMPIECE HOY',
        headline: `Dé el siguiente paso con ${brand}`,
        body: isChurch
          ? `Acompañamiento cercano para pastores y líderes de ministerio con ${brand}.`
          : `Implementación guiada y soporte real para el equipo de ${pronoun}.`,
        highlight: cta,
      },
    ];
  }

  if (format === 'reel_9_16') {
    const shortHook = truncateWholeWords(headline, 30);
    const dur: ReelDurationSeconds =
      durationSeconds === 120 ? 120 : durationSeconds === 60 ? 60 : durationSeconds === 30 ? 30 : 15;
    base.duration_seconds = dur;

    // 7 punchy commercial scenes (~56–60 words total => ~29–31 s real spoken MP4!)
    const churchScenes7 = [
      {
        index: 1,
        narration: `${shortHook}. Es sábado por la noche revisando su celular.`,
        visual_cue: 'Pastor revisando su celular el sábado por la noche en ambiente cálido.',
        video_search_query: 'pastor checking phone',
      },
      {
        index: 2,
        narration: `Mensajes dispersos y cambios de último minuto desgastan antes del domingo.`,
        visual_cue: 'Líder revisando mensajes en el teléfono buscando confirmar voluntarios.',
        video_search_query: 'man checking smartphone evening',
      },
      {
        index: 3,
        narration: `Con ${brand}, su equipo ordena turnos y voluntarios en minutos.`,
        visual_cue: 'Equipo de voluntarios de iglesia coordinando en reunión con sonrisa.',
        video_search_query: 'church volunteer team meeting',
      },
      {
        index: 4,
        narration: `Cada servidor confirma su turno desde el celular.`,
        visual_cue: 'Voluntarios revisando horario y confirmando con alegría en equipo.',
        video_search_query: 'church team planning together',
      },
      {
        index: 5,
        narration: `Si alguien falta, asigna relevo al instante.`,
        visual_cue: 'Líderes ministeriales coordinando logística del domingo con tranquilidad.',
        video_search_query: 'church volunteer team meeting',
      },
      {
        index: 6,
        narration: `Domingo en paz y un equipo listo para servir.`,
        visual_cue: 'Comunidad y equipo de iglesia dando la bienvenida el domingo con alegría.',
        video_search_query: 'church community welcoming sunday',
      },
      {
        index: 7,
        narration: `Ordene su iglesia con ${brand}. ${cta}.`,
        visual_cue: `Cierre luminoso con logo oficial de ${brand} y botón CTA.`,
        video_search_query: 'church community smiling together',
      },
    ];

    const businessScenes7 = [
      {
        index: 1,
        narration: `${shortHook}.`,
        visual_cue: 'Apertura luminosa con equipo empresarial hispano en movimiento.',
        video_search_query: 'business owner modern office smiling',
      },
      {
        index: 2,
        narration: `Deje atrás procesos sueltos que frenan sus ventas.`,
        visual_cue: 'Toma dinámica de oficina moderna con luz natural.',
        video_search_query: 'business executive laptop office',
      },
      {
        index: 3,
        narration: `Con ${brand}, centraliza ventas, inventario y facturación.`,
        visual_cue: 'Transición brillante hacia tablero ejecutivo 3D.',
        video_search_query: 'business team meeting modern office',
      },
      {
        index: 4,
        narration: `Revise indicadores reales al instante cada día.`,
        visual_cue: 'Ejecutivo revisando indicadores clave en laptop.',
        video_search_query: 'executive reviewing financial charts laptop',
      },
      {
        index: 5,
        narration: `Elimine errores manuales y conecte a su equipo.`,
        visual_cue: 'Equipo empresarial colaborando en oficina moderna.',
        video_search_query: 'hispanic business team collaboration',
      },
      {
        index: 6,
        narration: `Más orden, ahorro de tiempo y soporte local.`,
        visual_cue: 'Profesionales hispanos sonriendo viendo crecimiento.',
        video_search_query: 'happy business team smiling office',
      },
      {
        index: 7,
        narration: `Dé el siguiente paso con ${brand}. ${cta}.`,
        visual_cue: 'Cierre comercial luminoso con logo oficial y botón CTA.',
        video_search_query: 'business owner smiling office',
      },
    ];

    const universalFallbackQuery =
      DEFAULT_CLEAN_QUERY_BY_INDUSTRY[detectedInd] || 'happy customer smiling service';
    const universalScenes7 = [
      {
        index: 1,
        narration: `${shortHook}.`,
        visual_cue: `Escena real de apertura enfocada en ${cleanTopic.slice(0, 60)}.`,
        video_search_query: universalFallbackQuery,
      },
      {
        index: 2,
        narration: `Deje atrás la incertidumbre y el tiempo perdido buscando soluciones a medias.`,
        visual_cue: `Persona real evaluando opciones antes de elegir a ${brand}.`,
        video_search_query: universalFallbackQuery,
      },
      {
        index: 3,
        narration: `Con ${brand}, recibe ${bullets[0].toLowerCase()} desde el primer día.`,
        visual_cue: `Equipo profesional de ${brand} en acción real.`,
        video_search_query: universalFallbackQuery,
      },
      {
        index: 4,
        narration: `${bullets[1]} pensada para sus necesidades reales.`,
        visual_cue: `Detalle real del servicio y acompañamiento cercano.`,
        video_search_query: universalFallbackQuery,
      },
      {
        index: 5,
        narration: `${bullets[2]} con atención personalizada en cada paso.`,
        visual_cue: `Cliente recibiendo atención cálida y profesional.`,
        video_search_query: universalFallbackQuery,
      },
      {
        index: 6,
        narration: `Tranquilidad, confianza y resultados visibles con ${brand}.`,
        visual_cue: `Clientes y equipo sonriendo satisfechos con el resultado.`,
        video_search_query: universalFallbackQuery,
      },
      {
        index: 7,
        narration: `Dé el siguiente paso con ${brand}. ${cta}.`,
        visual_cue: `Cierre luminoso con logo oficial de ${brand} y botón CTA.`,
        video_search_query: universalFallbackQuery,
      },
    ];

    const base7 = isChurch ? churchScenes7 : isErpCommerce ? businessScenes7 : universalScenes7;
    let scenes = base7;
    if (dur === 15) {
      scenes = [
        base7[0],
        base7[2],
        base7[5],
        { ...base7[6], narration: `${cta}.` },
      ].map((s, i) => ({ ...s, index: i + 1 }));
    } else if (dur === 60) {
      const extraMid = [
        {
          index: 4,
          narration: isChurch
            ? `Vea en tiempo real qué áreas ya están cubiertas: bienvenida, niños, alabanza y multimedia.`
            : `Conecte ventas, inventario, facturación y cobros sin depender de archivos duplicados.`,
          visual_cue: isChurch ? 'Equipo ministerial revisando áreas de servicio en domingo.' : 'Equipo comercial revisando operación unificada.',
          video_search_query: isChurch ? 'church volunteer team meeting' : 'business team reviewing tablet',
        },
        {
          index: 5,
          narration: isChurch
            ? `Ahorre horas administrativas cada semana y dedique su energía al cuidado pastoral.`
            : `Detecte fugas de efectivo y oportunidades de venta antes de que afecten su rentabilidad.`,
          visual_cue: isChurch ? 'Pastor conversando tranquilo con líderes de la iglesia.' : 'Director financiero analizando resultados positivos.',
          video_search_query: isChurch ? 'church community talking smiling' : 'business executive smiling laptop',
        },
        {
          index: 6,
          narration: isChurch
            ? `Cada voluntario sabe su horario con anticipación y llega preparado con alegría.`
            : `Implementación guiada con soporte cercano y capacitación para todo su equipo.`,
          visual_cue: isChurch ? 'Voluntarios saludando a las familias al entrar el domingo.' : 'Equipo capacitado celebrando resultados en oficina.',
          video_search_query: isChurch ? 'church welcoming families sunday' : 'office teamwork smiling celebration',
        },
      ];
      scenes = [base7[0], base7[1], base7[2], ...extraMid, base7[3], base7[4], base7[5], base7[6]].map((s, i) => ({
        ...s,
        index: i + 1,
      }));
    } else if (dur === 120) {
      const base10 = buildFallbackCreativeBrief(topic, objective, 'reel_9_16', brandKit, 60, extraNotes).reel_script!.scenes;
      const ext4 = [
        {
          index: 10,
          narration: isChurch
            ? `Supervise múltiples ministerios y horarios de servicio con visibilidad completa desde su celular.`
            : `Controle varias sucursales, bodegas y equipos comerciales desde un solo tablero ejecutivo.`,
          visual_cue: isChurch ? 'Líder revisando agenda de ministerios desde su teléfono.' : 'Gerente revisando sucursales en laptop.',
          video_search_query: isChurch ? 'church volunteer team meeting' : 'business manager office laptop',
        },
        {
          index: 11,
          narration: isChurch
            ? `Mantenga historial de participación y cuide que ningún voluntario se sobrecargue.`
            : `Genere reportes gerenciales claros en segundos para tomar decisiones con datos reales.`,
          visual_cue: isChurch ? 'Comunidad ministerial compartiendo en armonía.' : 'Reunión ejecutiva revisando indicadores.',
          video_search_query: isChurch ? 'church community smiling together' : 'business meeting presentation',
        },
        {
          index: 12,
          narration: isChurch
            ? `Configure su iglesia en pocos días con acompañamiento directo de nuestro equipo.`
            : `Acompañamiento paso a paso en migración, configuración y entrenamiento de usuarios.`,
          visual_cue: isChurch ? 'Equipo de iglesia capacitado y sonriente.' : 'Capacitación empresarial en oficina luminosa.',
          video_search_query: isChurch ? 'church team planning together' : 'office training smiling team',
        },
        {
          index: 13,
          narration: isChurch
            ? `Viva cada domingo con orden, paz y excelencia al servicio de su congregación.`
            : `Lleve su empresa al siguiente nivel con control financiero y comercial todos los días.`,
          visual_cue: isChurch ? 'Congregación y voluntarios celebrando el domingo.' : 'Empresarios celebrando metas cumplidas.',
          video_search_query: isChurch ? 'church welcoming families sunday' : 'business success team smiling',
        },
      ];
      scenes = [...base10.slice(0, 9), ...ext4, base10[base10.length - 1]].map((s, i) => ({ ...s, index: i + 1 }));
    }

    base.reel_script = {
      voice_locale: brandKit.voice_locale || 'es-GT-AndresNeural',
      estimated_duration_s: dur,
      hook_overlay: [shortHook.toUpperCase(), brand.toUpperCase().slice(0, 22)],
      scenes,
    };
  }

  return base;
}

export function isValidWorkerSecret(provided: string | null | undefined, expected: string | null | undefined): boolean {
  const a = String(provided || '').trim();
  const b = String(expected || '').trim();
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface PlatformCloudBudgetRow {
  monthly_cloud_cap_usd?: number | null;
  warning_threshold_pct?: number | null;
  hard_stop_enabled?: boolean | null;
  email_alerts_enabled?: boolean | null;
  alert_email?: string | null;
  trial_credits_usd?: number | null;
  trial_expires_at?: string | null;
  gcp_project_id?: string | null;
  gcp_billing_account_id?: string | null;
  gcp_budget_id?: string | null;
  last_warning_month?: string | null;
  last_hard_stop_month?: string | null;
}

export interface PlatformCloudSpendMetrics {
  reelsRenderedThisMonth: number;
  cloudRunUsdThisMonth: number;
  aiUsdThisMonth: number;
}

export interface PlatformCloudBudgetEvaluation {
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
}

// Conservative real-world Cloud Run compute + AI brief estimate per 30s 1080x1920 render after free tier
export const EST_REAL_COST_PER_CLOUD_REEL_USD = 0.025;

export function evaluatePlatformCloudBudget(
  row: PlatformCloudBudgetRow | null | undefined,
  metrics: PlatformCloudSpendMetrics,
  nowMs = Date.now(),
): PlatformCloudBudgetEvaluation {
  const monthlyCapUsd = Math.max(1, Math.min(5000, Number(row?.monthly_cloud_cap_usd ?? 5)));
  const warningThresholdPct = Math.max(50, Math.min(95, Number(row?.warning_threshold_pct ?? 80)));
  const hardStopEnabled = row?.hard_stop_enabled !== false;
  const emailAlertsEnabled = row?.email_alerts_enabled !== false;
  const alertEmail = String(row?.alert_email || '').trim();

  const usedCloudRunUsd = Math.max(0, Number((metrics.cloudRunUsdThisMonth || 0).toFixed(4)));
  const usedAiUsd = Math.max(0, Number((metrics.aiUsdThisMonth || 0).toFixed(4)));
  const usedTotalUsd = Number((usedCloudRunUsd + usedAiUsd).toFixed(4));
  const remainingUsd = Number(Math.max(0, monthlyCapUsd - usedTotalUsd).toFixed(4));
  const pctUsed = Math.min(100, Math.round((usedTotalUsd / monthlyCapUsd) * 100));

  const trialCreditsUsd = Number(row?.trial_credits_usd ?? 300);
  const trialExpiresAt = String(row?.trial_expires_at || '2027-03-08T06:00:00Z');
  const expiryMs = Date.parse(trialExpiresAt);
  const trialDaysRemaining = Number.isFinite(expiryMs)
    ? Math.max(0, Math.ceil((expiryMs - nowMs) / 86400_000))
    : 0;
  const trialActive = trialDaysRemaining > 0;

  let status: PlatformCloudBudgetEvaluation['status'] = 'healthy';
  if (usedTotalUsd >= monthlyCapUsd) status = 'hard_stopped';
  else if (pctUsed >= warningThresholdPct) status = 'warning';

  const canDispatchVideo = !(hardStopEnabled && usedTotalUsd >= monthlyCapUsd);

  return {
    monthlyCapUsd,
    warningThresholdPct,
    hardStopEnabled,
    emailAlertsEnabled,
    alertEmail,
    usedCloudRunUsd,
    usedAiUsd,
    usedTotalUsd,
    remainingUsd,
    pctUsed,
    reelsRenderedThisMonth: Math.max(0, Number(metrics.reelsRenderedThisMonth || 0)),
    estReelsRemainingUnderCap: Math.floor((remainingUsd + 1e-9) / EST_REAL_COST_PER_CLOUD_REEL_USD),
    trialCreditsUsd,
    trialExpiresAt,
    trialDaysRemaining,
    trialActive,
    status,
    canDispatchVideo,
  };
}

const PORTRAIT_DIVERSITY_PERSONAS = [
  'confident smiling Latin American woman in her early 30s with warm eye contact, smart-casual tailored blazer',
  'friendly smiling Latin American man in his late 30s with authentic warm expression, crisp modern shirt',
  'charismatic smiling Latin American businesswoman in her 40s with natural expression, modern executive attire',
  'approachable smiling Latin American entrepreneur man in his early 30s, contemporary business-casual outfit',
  'warm smiling young Latin American professional woman in her late 20s, natural daylight glow and authentic smile',
  'trustworthy smiling Latin American senior advisor in his mid-40s with modern glasses and polished look',
];

export function summarizeMetaWinningSignals(cacheRows: any[] | null | undefined): string {
  if (!Array.isArray(cacheRows) || cacheRows.length === 0) return '';
  const highlights: string[] = [];
  for (const row of cacheRows) {
    const p = row?.payload;
    if (!p || typeof p !== 'object') continue;
    const campaigns = Array.isArray(p.campaigns) ? p.campaigns : [];
    const winners = campaigns
      .filter((c: any) => Number(c?.leads || c?.results || 0) > 0)
      .sort((a: any, b: any) => (Number(a?.cost_per_lead || 999) - Number(b?.cost_per_lead || 999)))
      .slice(0, 2);
    for (const c of winners) {
      const name = String(c.campaign_name || c.name || '').trim();
      const cpl = Number(c.cost_per_lead || 0);
      const leads = Number(c.leads || c.results || 0);
      if (name) {
        highlights.push(
          cpl > 0
            ? `Campaña ganadora Meta "${name}" (${leads} leads, $${cpl.toFixed(2)} CPL)`
            : `Campaña activa Meta "${name}" (${leads} resultados)`,
        );
      }
    }
    const recs = Array.isArray(p.recommendations) ? p.recommendations.slice(0, 2) : [];
    for (const r of recs) {
      const title = String(r?.title || '').trim();
      if (title) highlights.push(`Recomendación Meta: ${title}`);
    }
    if (highlights.length >= 3) break;
  }
  return highlights.slice(0, 3).join(' | ');
}

export function inferDefaultVideoTags(topic: string, brandName = '', tagline = ''): string[] {
  const hay = `${topic} ${brandName} ${tagline}`.toLowerCase();
  if (/\b(iglesia|church|pastor|pastores|pastoral|ministerio|culto|diezmo|parroquia|cristian[ao]?|congregaci[oó]n)\b/.test(hay)) {
    return ['church', 'community', 'family', 'teamwork', 'smiling'];
  }
  if (/\b(dental|dentist|odont\w*|cl[ií]nica|m[eé]dic\w*|doctor\w*|salud|hospital|farmacia|paciente\w*|laborat\w*)\b/.test(hay)) {
    return ['doctor', 'dentist', 'family', 'office', 'smiling'];
  }
  if (/\b(restaur\w*|caf[eé]|cafeter[ií]a|comida|cocina|chef|men[uú]|barista|panader[ií]a|pasteler[ií]a|reposter[ií]a)\b/.test(hay)) {
    return ['restaurant', 'coffee', 'store', 'smiling', 'teamwork'];
  }
  if (/\b(bodega\w*|ferreter\w*|inventar\w*|almac[eé]n\w*|log[ií]stica|env[ií]o\w*|despacho\w*|stock|distrib\w*)\b/.test(hay)) {
    return ['warehouse', 'store', 'office', 'teamwork', 'smiling'];
  }
  if (/\b(tienda\w*|pos|punto de venta|caja|comercio\w*|boutique|moda|ropa|supermercado\w*|retail)\b/.test(hay)) {
    return ['store', 'shopping', 'office', 'smiling', 'teamwork'];
  }
  if (/\b(contab\w*|contador\w*|factura\w*|impuesto\w*|fiscal\w*|finanz\w*|cobro\w*|cobranza\w*|liquidez|efectivo|cartera|abogad\w*|legal|inmobil\w*|seguro\w*)\b/.test(hay)) {
    return ['office', 'meeting', 'teamwork', 'business', 'smiling'];
  }
  if (/\b(gimnasio|fitness|deporte\w*|entren\w*|escuela|academ\w*|colegio|curso\w*|educac\w*)\b/.test(hay)) {
    return ['teamwork', 'community', 'office', 'smiling', 'family'];
  }
  return ['office', 'store', 'teamwork', 'meeting', 'smiling'];
}

function inferPureVisualEnvironment(topic: string, brandName = '', tagline = ''): string {
  const hay = `${topic} ${brandName} ${tagline}`.toLowerCase();
  if (/\b(iglesia|church|pastor|pastores|pastoral|ministerio|culto|diezmo|parroquia|cristian[ao]?|congregaci[oó]n)\b/.test(hay)) {
    return 'sunlit modern church welcome lobby with warm wooden paneling, indoor greenery, and soft bokeh golden daylight';
  }
  if (/\b(dental|dentist|odont\w*|cl[ií]nica|m[eé]dic\w*|doctor\w*|salud|hospital|farmacia|paciente\w*|laborat\w*)\b/.test(hay)) {
    return 'bright immaculate modern medical clinic reception with soft natural window light and clean architectural depth';
  }
  if (/\b(restaur\w*|caf[eé]|cafeter[ií]a|comida|cocina|chef|men[uú]|barista|panader[ií]a|pasteler[ií]a|reposter[ií]a)\b/.test(hay)) {
    return 'warm upscale modern specialty cafe interior with soft sunlit bokeh, espresso bar blurred in the distance';
  }
  if (/\b(bodega\w*|ferreter\w*|inventar\w*|almac[eé]n\w*|log[ií]stica|env[ií]o\w*|despacho\w*|stock|distrib\w*)\b/.test(hay)) {
    return 'bright well-organized modern warehouse and retail distribution showroom with softly blurred shelving and natural daylight';
  }
  if (/\b(tienda\w*|pos|punto de venta|caja|comercio\w*|boutique|moda|ropa|supermercado\w*|retail)\b/.test(hay)) {
    return 'bright contemporary retail boutique interior with warm natural sunlight, clean shelves softly blurred in background';
  }
  return 'sunlit contemporary glass-walled executive office with warm wood accents, indoor plants, and creamy shallow depth-of-field bokeh';
}

const PORTRAIT_DIVERSITY_PERSONAS_INTL = [
  'confident smiling modern businesswoman in her early 30s with warm eye contact, smart-casual tailored blazer',
  'friendly smiling contemporary businessman in his late 30s with authentic warm expression, crisp modern shirt',
  'charismatic smiling business executive woman in her 40s with natural expression, modern executive attire',
  'approachable smiling entrepreneur man in his early 30s, contemporary business-casual outfit',
  'warm smiling young professional woman in her late 20s, natural daylight glow and authentic smile',
  'trustworthy smiling senior advisor in his mid-40s with modern glasses and polished look',
];

export function buildDynamicPortraitPrompt(params: {
  topic: string;
  objective?: string;
  brandName?: string;
  tagline?: string;
  primaryColor?: string;
  visualStyle?: string;
  artDirection?: string;
  metaSignals?: string;
  diversitySeed?: number;
  talentRegion?: TalentRegion;
}): string {
  const seed = Math.abs(Math.floor(params.diversitySeed ?? Date.now()));
  const pool = params.talentRegion === 'international' ? PORTRAIT_DIVERSITY_PERSONAS_INTL : PORTRAIT_DIVERSITY_PERSONAS;
  const persona = pool[seed % pool.length];
  const style = String(params.visualStyle || 'bright_wave');

  const framingGuide =
    style === 'glass_cards'
      ? 'COMPOSITION: Place the smiling person clearly on the LEFT 46% of the vertical frame facing the camera directly; keep the RIGHT 54% clean, softly blurred bokeh background with open negative space.'
      : style === 'cinema_ribbon'
        ? 'COMPOSITION: Full-bleed warm cinematic editorial portrait with the smiling person centered looking straight into the camera lens, crisp sharp focus on eyes, warm natural ambient depth, clean darker blurred lower third.'
        : 'COMPOSITION: Place the smiling person clearly on the RIGHT 46% of the vertical frame facing the camera directly; keep the LEFT 54% bright, clean, softly out-of-focus light airy background space.';

  // Sanitize artDirection to ensure NO quoted words, brand titles, or poster/ad words ever trigger rendered text in gpt-image-1/Flux
  const sanitizedArt = String(params.artDirection || '')
    .replace(/["'«»“”]/g, '')
    .replace(/\b(ad|ads|poster|flyer|banner|headline|title|text|logo|watermark|brand|caption|slogan|erp|crm)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const sceneCore = sanitizedArt.length >= 24 && /^[a-zA-Z0-9\s,.\-()/]+$/.test(sanitizedArt)
    ? sanitizedArt.slice(0, 180)
    : inferPureVisualEnvironment(params.topic, params.brandName || '', params.tagline || '');

  return (
    `Pure unedited candid DSLR portrait photograph (Canon EOS R5, 85mm f/1.8 lens, natural skin texture, genuine warm smile, direct eye contact, crisp studio-natural daylight, zero plastic skin). ` +
    `Subject: ${persona}. ` +
    `Background environment: ${sceneCore}. ` +
    `${framingGuide} ` +
    `Subtle ambient wardrobe or background color harmony near ${params.primaryColor || '#0176D3'}. ` +
    `CRITICAL PHOTOGRAPHY RULE: Pure raw photograph ONLY — ABSOLUTELY ZERO text, ZERO letters, ZERO words, ZERO numbers, ZERO subtitles, ZERO overlays, ZERO signs, ZERO screens with text, ZERO graphics, ZERO watermarks anywhere in the frame.`
  );
}

export interface CommercialVoiceProfile {
  openaiVoice: 'ash' | 'onyx' | 'echo' | 'coral' | 'nova';
  elevenLabsVoice: string;
  elevenLabsFallbackPreset: 'Roger' | 'Brian' | 'Chris' | 'Aria' | 'Laura';
  elevenLabsLabel: string;
  isFemale: boolean;
  nativeEdgeVoice: 'es-MX-JorgeNeural' | 'es-CO-GonzaloNeural' | 'es-SV-RodrigoNeural' | 'es-GT-AndresNeural' | 'es-MX-DaliaNeural';
  instructions: string;
  musicMood: 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
  speed: number;
  edgeRate: string;
  edgePitch: string;
  voiceStyle: VoiceDeliveryStyle;
  elevenStability: number;
  elevenStyle: number;
}

// Verified Native Latin American Spanish ElevenLabs Commercial Voice IDs (9 voices — crisp neutral LATAM diction!)
export const NATIVE_LATAM_ELEVENLABS_VOICES: Record<
  string,
  { id: string; label: string; subtitle: string; preset: 'Roger' | 'Brian' | 'Chris' | 'Aria' | 'Laura'; isFemale: boolean; recommended?: boolean }
> = {
  alberto_latam:  { id: 'l1zE9xgNpUTaQCZzpNJa', label: 'Alberto Rodríguez', subtitle: 'LATAM Ejecutivo Neutro · Dicción impecable', preset: 'Brian', isFemale: false, recommended: true },
  miguel_latam:   { id: 'k8cFOyAg7B9qwBlDDNTC', label: 'Miguel', subtitle: 'LATAM Grave Cinematográfico · Comercial TV', preset: 'Brian', isFemale: false, recommended: true },
  mateo_latam:    { id: 'y1ORRnLsPhYkUEggxyAY', label: 'Mateo', subtitle: 'LATAM Corporativo Limpio · Explicativo claro', preset: 'Roger', isFemale: false, recommended: true },
  valentina_latam:{ id: 'CUpuXTxjB4hhpAJNei6V', label: 'Valentina', subtitle: 'LATAM Femenina Profesional · Cálida y nítida', preset: 'Aria', isFemale: true, recommended: true },
  santiago_latam: { id: 'w7IU2bIH6xHcyfkUUWi3', label: 'Santiago', subtitle: 'LATAM Comercial Seguro · Dinámico moderno', preset: 'Chris', isFemale: false },
  fernando_latam: { id: 'dlGxemPxFMTY7iXagmOj', label: 'Fernando Martínez', subtitle: 'LATAM Persuasivo Ágil · Anuncios rápidos', preset: 'Roger', isFemale: false },
  enrique_mx:     { id: 'iDEmt5MnqUotdwCIVplo', label: 'Enrique Mondragón', subtitle: 'México Comercial Dinámico', preset: 'Chris', isFemale: false },
  cristina_latam: { id: 'ODO4sbmD3pTjhgRVVRP6', label: 'Cristina Campos', subtitle: 'LATAM Femenina Cálida Cercana', preset: 'Aria', isFemale: true },
  lina_co:        { id: 'VmejBeYhbrcTPwDniox7', label: 'Lina', subtitle: 'Colombia Femenina Fresca Comercial', preset: 'Laura', isFemale: true },
};

// Spanish Commercial TTS Phonetic Normalizer: applies tenant Brand Kit pronunciation_rules FIRST,
// followed only by universal non-brand Spanish acronyms & symbols.
export function formatScriptForSpanishTts(
  text: string,
  pronunciationRules?: BrandPronunciationRule[] | null,
): string {
  const withBrandRules = applyBrandPronunciationRules(String(text || ''), pronunciationRules);
  return withBrandRules
    .replace(/\bERP\b/g, 'e erre pe')
    .replace(/\bCRM\b/g, 'ce erre eme')
    .replace(/\bPOS\b/g, 'punto de venta')
    .replace(/\bKPIs\b/gi, 'indicadores clave')
    .replace(/\bKPI\b/gi, 'indicador clave')
    .replace(/\bROI\b/gi, 'retorno de inversión')
    .replace(/\bCAPI\b/g, 'capi')
    .replace(/\bSaaS\b/gi, 'sas')
    .replace(/\bQR\b/g, 'cu erre')
    .replace(/\bIA\b/g, 'inteligencia artificial')
    .replace(/\bWhatsApp\b/gi, 'Guatsap')
    .replace(/\b24\s*\/\s*7\b/g, 'veinticuatro siete')
    .replace(/(\d+)\s*%/g, '$1 por ciento')
    .replace(/\+\s*(\d+)/g, 'más de $1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveCommercialVoiceProfile(params: {
  voiceLocale?: string | null;
  explicitVoiceId?: string | null;
  explicitMusicMood?: string | null;
  brandDefaultMusicMood?: string | null;
  creativeFinish?: CreativeFinish | string | null;
  brandIndustry?: string | null;
  brandLanguage?: string | null;
  explicitVoiceSpeed?: number | null;
  explicitVoiceStyle?: string | null;
  topic?: string;
  brandName?: string;
  tagline?: string;
  tone?: string;
}): CommercialVoiceProfile {
  const explicit = String(params.explicitVoiceId || '').trim();
  const brandLang = String(params.brandLanguage || 'es').trim().toLowerCase();
  const defaultLocForLang =
    brandLang === 'en'
      ? 'en-US-AndrewNeural'
      : brandLang === 'pt'
        ? 'pt-BR-AntonioNeural'
        : 'es-SV-RodrigoNeural';
  const loc = (explicit || String(params.voiceLocale || defaultLocForLang)).toLowerCase();
  const hay = `${params.topic || ''} ${params.brandName || ''} ${params.tagline || ''} ${params.brandIndustry || ''}`.toLowerCase();
  const isChurchOrCommunity = /iglesia|church|pastor|ministerio|comunidad|culto|diezmo|fe|familia/.test(hay);
  const isHealthOrEdu = /clinic|medic|doctor|dental|dentist|farmacia|salud|escuela|academ|educac/.test(hay);
  const isRetailOrFood = /tienda|restaur|cafe|café|cocina|comida|boutique|panader|reposter/.test(hay);

  let openaiVoice: CommercialVoiceProfile['openaiVoice'] = 'ash';
  let elKey: keyof typeof NATIVE_LATAM_ELEVENLABS_VOICES = 'fernando_latam';
  let nativeEdgeVoice: CommercialVoiceProfile['nativeEdgeVoice'] = 'es-SV-RodrigoNeural';

  if (NATIVE_LATAM_ELEVENLABS_VOICES[explicit]) {
    elKey = explicit as keyof typeof NATIVE_LATAM_ELEVENLABS_VOICES;
    nativeEdgeVoice = NATIVE_LATAM_ELEVENLABS_VOICES[elKey].isFemale ? 'es-MX-DaliaNeural' : 'es-SV-RodrigoNeural';
    openaiVoice = NATIVE_LATAM_ELEVENLABS_VOICES[elKey].isFemale ? 'coral' : 'ash';
  } else if (loc.includes('andrew')) {
    openaiVoice = 'ash';
    elKey = 'fernando_latam';
    nativeEdgeVoice = 'en-US-AndrewNeural' as any;
  } else if (loc.includes('antonio')) {
    openaiVoice = 'ash';
    elKey = 'fernando_latam';
    nativeEdgeVoice = 'pt-BR-AntonioNeural' as any;
  } else if (loc.includes('francisca')) {
    openaiVoice = 'nova';
    elKey = 'lina_co';
    nativeEdgeVoice = 'pt-BR-FranciscaNeural' as any;
  } else if (loc.includes('marta') || loc.includes('lorena') || loc.includes('cristina') || loc.includes('coral')) {
    openaiVoice = 'coral';
    elKey = 'cristina_latam';
    nativeEdgeVoice = 'es-MX-DaliaNeural';
  } else if (loc.includes('dalia') || loc.includes('paloma') || loc.includes('lina') || loc.includes('ava') || loc.includes('nova')) {
    openaiVoice = 'nova';
    elKey = 'lina_co';
    nativeEdgeVoice = loc.includes('ava') ? ('en-US-AvaNeural' as any) : 'es-MX-DaliaNeural';
  } else if (loc.includes('gonzalo') || loc.includes('alberto')) {
    openaiVoice = 'onyx';
    elKey = 'alberto_latam';
    nativeEdgeVoice = 'es-CO-GonzaloNeural';
  } else if (loc.includes('jorge') || loc.includes('enrique') || loc.includes('onyx')) {
    openaiVoice = 'onyx';
    elKey = 'enrique_mx';
    nativeEdgeVoice = 'es-MX-JorgeNeural';
  } else if (loc.includes('rodrigo') || loc.includes('fernando') || loc.includes('echo')) {
    openaiVoice = 'echo';
    elKey = 'fernando_latam';
    nativeEdgeVoice = 'es-SV-RodrigoNeural';
  } else if (loc.includes('andres')) {
    openaiVoice = 'ash';
    elKey = 'fernando_latam';
    nativeEdgeVoice = 'es-GT-AndresNeural';
  } else {
    openaiVoice = 'ash';
    elKey = 'fernando_latam';
    nativeEdgeVoice = defaultLocForLang as any;
  }

  const elSpec = NATIVE_LATAM_ELEVENLABS_VOICES[elKey];
  const explicitMood = String(params.explicitMusicMood || '').trim().toLowerCase();
  const brandMood = String(params.brandDefaultMusicMood || '').trim().toLowerCase();
  const rawFinish = String(params.creativeFinish || '').trim().toLowerCase();
  const validMoods = ['corporate_pop', 'upbeat_acoustic', 'warm_inspiring', 'clean_piano'];
  const finishDrivenMood: CommercialVoiceProfile['musicMood'] | null =
    rawFinish === 'sobrio'
      ? 'clean_piano'
      : rawFinish === 'limpio'
        ? 'upbeat_acoustic'
        : rawFinish === 'dinamico_comercial'
          ? 'corporate_pop'
          : null;
  const musicMood: CommercialVoiceProfile['musicMood'] = validMoods.includes(explicitMood)
    ? (explicitMood as CommercialVoiceProfile['musicMood'])
    : validMoods.includes(brandMood)
      ? (brandMood as CommercialVoiceProfile['musicMood'])
      : finishDrivenMood
        ? finishDrivenMood
        : isChurchOrCommunity
          ? 'warm_inspiring'
          : isHealthOrEdu
            ? 'clean_piano'
            : isRetailOrFood
              ? 'upbeat_acoustic'
              : 'corporate_pop';

  const deliveryStyle = isChurchOrCommunity
    ? 'Voz cálida, inspiradora, cercana y esperanzadora con sonrisa genuina, ideal para comunidad y ministerio moderno.'
    : 'Voz comercial latinoamericana cercana, segura, dinámica y persuasiva tipo anuncio moderno de televisión e Instagram Reels.';

  const instructions =
    `Actúa como locutor comercial profesional de estudio en Latinoamérica (acento español neutro centroamericano/mexicano natural). ` +
    `${deliveryStyle} ` +
    `Microfonía cercana con calidez de radio, ritmo ágil y fluido sin pausas robóticas, entonación ascendente natural en preguntas retóricas y energía amigable y convincente en el llamado a la acción final. ` +
    `Cero tono monótono, cero tono de noticiero ni de GPS.`;

  const resolvedSpeed =
    typeof params.explicitVoiceSpeed === 'number' && Number.isFinite(params.explicitVoiceSpeed)
      ? Math.max(0.85, Math.min(1.15, Number(params.explicitVoiceSpeed)))
      : 0.98;
  const resolvedVoiceStyle = resolveVoiceDeliveryStyle(params.explicitVoiceStyle);
  const styleCfg = VOICE_DELIVERY_STYLE_CONFIG[resolvedVoiceStyle];
  const edgePct = Math.round((resolvedSpeed - 1.0) * 100);
  const edgeRate = `${edgePct >= 0 ? '+' : ''}${edgePct}%`;

  return {
    openaiVoice,
    elevenLabsVoice: elSpec.id,
    elevenLabsFallbackPreset: elSpec.preset,
    elevenLabsLabel: elSpec.label,
    isFemale: elSpec.isFemale,
    nativeEdgeVoice,
    instructions,
    musicMood,
    speed: resolvedSpeed,
    edgeRate,
    edgePitch: styleCfg.edgePitch,
    voiceStyle: resolvedVoiceStyle,
    elevenStability: styleCfg.elevenStability,
    elevenStyle: styleCfg.elevenStyle,
  };
}

export function alignScenesToContinuousWords(
  scenes: Array<{ index?: number; narration: string }>,
  whisperWords: Array<{ text: string; start: number; end: number }>,
  totalDurationS: number,
): {
  sentences: Array<{ index: number; text: string; start: number; end: number }>;
  words: Array<{ s: number; text: string; start: number; end: number }>;
} {
  const cleanScenes = scenes
    .map((sc, i) => ({ index: i, text: String(sc?.narration || '').replace(/\s+/g, ' ').trim() }))
    .filter((s) => s.text.length > 0);
  if (cleanScenes.length === 0) return { sentences: [], words: [] };

  const normTok = (s: string) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  const sceneTokens = cleanScenes.map((s) => s.text.split(/\s+/).filter(Boolean));
  const totalWordCount = Math.max(1, sceneTokens.reduce((acc, t) => acc + t.length, 0));
  const dur = Math.max(
    4,
    Number(totalDurationS) ||
      (whisperWords.length > 0 ? Number(whisperWords[whisperWords.length - 1].end) || 16 : 16),
  );

  // If no Whisper words returned, fall back smoothly to proportional timing by character weight
  if (!Array.isArray(whisperWords) || whisperWords.length < cleanScenes.length) {
    const totalChars = Math.max(1, cleanScenes.reduce((acc, s) => acc + s.text.length, 0));
    let cursor = 0;
    const sentences: Array<{ index: number; text: string; start: number; end: number }> = [];
    const words: Array<{ s: number; text: string; start: number; end: number }> = [];
    cleanScenes.forEach((sc, idx) => {
      const span = (sc.text.length / totalChars) * dur;
      const st = cursor;
      const en = idx === cleanScenes.length - 1 ? dur : cursor + span;
      sentences.push({ index: idx, text: sc.text, start: Number(st.toFixed(4)), end: Number(en.toFixed(4)) });
      const toks = sceneTokens[idx];
      const step = (en - st) / Math.max(1, toks.length);
      toks.forEach((tk, wi) => {
        words.push({
          s: idx,
          text: tk,
          start: Number((st + wi * step).toFixed(4)),
          end: Number((st + (wi + 1) * step).toFixed(4)),
        });
      });
      cursor = en;
    });
    return { sentences, words };
  }

  // Monotonic token-boundary matching against Whisper word timings
  const wNorms = whisperWords.map((w) => normTok(w.text));
  const startWordIndices: number[] = [0];
  let cursorIdx = 0;
  let wordsSoFar = 0;

  for (let sIdx = 0; sIdx < cleanScenes.length - 1; sIdx++) {
    wordsSoFar += sceneTokens[sIdx].length;
    const expectedIdx = Math.min(
      whisperWords.length - (cleanScenes.length - 1 - sIdx),
      Math.max(cursorIdx + 1, Math.round((wordsSoFar / totalWordCount) * whisperWords.length)),
    );
    const nextFirst = normTok(sceneTokens[sIdx + 1][0] || '');
    const nextSecond = normTok(sceneTokens[sIdx + 1][1] || '');

    let bestIdx = expectedIdx;
    let bestScore = -1;
    const lo = Math.max(cursorIdx + 1, expectedIdx - 4);
    const hi = Math.min(whisperWords.length - (cleanScenes.length - 1 - sIdx), expectedIdx + 4);

    for (let cand = lo; cand <= hi; cand++) {
      let score = 0;
      if (nextFirst && wNorms[cand] === nextFirst) score += 3;
      else if (nextFirst && nextFirst.length >= 3 && wNorms[cand].startsWith(nextFirst.slice(0, 3))) score += 1.5;
      if (nextSecond && cand + 1 < whisperWords.length && wNorms[cand + 1] === nextSecond) score += 2;
      // Prefer candidates closer to expected position on ties
      score -= Math.abs(cand - expectedIdx) * 0.15;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = cand;
      }
    }
    startWordIndices.push(bestIdx);
    cursorIdx = bestIdx;
  }

  const sentences: Array<{ index: number; text: string; start: number; end: number }> = [];
  const words: Array<{ s: number; text: string; start: number; end: number }> = [];

  for (let sIdx = 0; sIdx < cleanScenes.length; sIdx++) {
    const wStart = startWordIndices[sIdx];
    const wEnd = sIdx + 1 < cleanScenes.length ? startWordIndices[sIdx + 1] : whisperWords.length;
    const slice = whisperWords.slice(wStart, Math.max(wStart + 1, wEnd));
    const st = sIdx === 0 ? Math.max(0, Number(slice[0]?.start) || 0) : Math.max(0, Number(slice[0]?.start) || 0);
    const en =
      sIdx === cleanScenes.length - 1
        ? Math.max(st + 0.5, dur, Number(slice[slice.length - 1]?.end) || dur)
        : Math.max(st + 0.35, Number(whisperWords[wEnd]?.start) || Number(slice[slice.length - 1]?.end) || st + 1.5);

    sentences.push({
      index: sIdx,
      text: cleanScenes[sIdx].text,
      start: Number(st.toFixed(4)),
      end: Number(en.toFixed(4)),
    });
    // CRITICAL: ALWAYS keep the EXACT original script words for subtitles
    // and borrow ONLY timestamps from Whisper so ASR NEVER corrupts custom brand names!
    const origToks = sceneTokens[sIdx] || [];
    if (origToks.length > 0 && slice.length === origToks.length) {
      for (let wi = 0; wi < origToks.length; wi++) {
        const w = slice[wi];
        words.push({
          s: sIdx,
          text: origToks[wi],
          start: Number((Number(w.start) || st).toFixed(4)),
          end: Number((Number(w.end) || (Number(w.start) || st) + 0.15).toFixed(4)),
        });
      }
    } else if (origToks.length > 0) {
      const spanStart = Number(slice[0]?.start) || st;
      const spanEnd = Math.max(spanStart + 0.25, Number(slice[slice.length - 1]?.end) || en);
      const step = (spanEnd - spanStart) / origToks.length;
      for (let wi = 0; wi < origToks.length; wi++) {
        const mappedW = slice[Math.min(slice.length - 1, Math.floor((wi / origToks.length) * slice.length))];
        const ws = slice.length >= origToks.length && mappedW ? Number(mappedW.start) || (spanStart + wi * step) : spanStart + wi * step;
        const we = Math.max(ws + 0.08, spanStart + (wi + 1) * step);
        words.push({
          s: sIdx,
          text: origToks[wi],
          start: Number(ws.toFixed(4)),
          end: Number(we.toFixed(4)),
        });
      }
    } else {
      for (const w of slice) {
        words.push({
          s: sIdx,
          text: w.text,
          start: Number((Number(w.start) || st).toFixed(4)),
          end: Number((Number(w.end) || (Number(w.start) || st) + 0.15).toFixed(4)),
        });
      }
    }
  }

  return { sentences, words };
}

// ── Fase 4.3: Universal Live Real-Media Filter (Pixabay/Pexels) & Meta+CRM Winning Angle Chips ──

const BANNED_SYNTHETIC_MEDIA_TAGS_RX =
  /\b(ai[\s-]?generated|artificial intelligence|midjourney|dall-?e|illustration|vector|clipart|clip[\s-]?art|cartoon|anime|3d|3d[\s-]?render|3d[\s-]?model|blender|avatar|drawing|sketch|comic|painting|watercolor|digital[\s-]?art|silhouette|wallpaper|abstract|icon|logo|mockup|template|graphic|cgi|render|fantasy|sci-?fi|robot|cyberpunk|neon|fractal|background[\s-]?pattern|burlap|canvas|fabric[\s-]?texture|texture|pattern|craft|handmade|origami|collage|paper[\s-]?craft|flat[\s-]?lay|painted[\s-]?hands|handprint|handprints|doodle|infographic|stick[\s-]?figure|statue|mannequin|dummy|figurine|sculpture|plastic[\s-]?figure|doll|toy|wooden[\s-]?figure|wooden[\s-]?blocks|scrabble|chalkboard|blackboard)\b/i;

const HANDS_ONLY_OR_SYMBOLIC_RX =
  /\b(hands?|palm|palms|fingers?|fist|reaching[\s-]?hands|helping[\s-]?hands|colored[\s-]?hands|colorful[\s-]?hands|painted[\s-]?hands|handprint|handprints|tree|leaves|leaf|puzzle|lightbulb|gears?|heart[\s-]?shape|wooden|burlap|ribbon)\b/i;

const REAL_FULL_PERSON_ANCHOR_RX =
  /\b(man|woman|men|women|face|smiling|smile|portrait|colleagues|coworkers|businesswoman|businessman|businessperson|doctor|dentist|chef|teacher|student|students|family|families|friends|pastor|preacher|worker|accountant|lawyer|mechanic|architect|engineer|customer|client|patient|manager|executive|consultant|leader|employee)\b/i;

/**
 * Rejects hands-only photos/clips, painted-hand trees, burlap craft icons, and abstract visual metaphors
 * that lack real camera-captured human beings.
 */
export function isHandsOnlyOrSymbolicTags(tagsNorm: string): string | null {
  if (!tagsNorm) return 'missing_tags';
  if (HANDS_ONLY_OR_SYMBOLIC_RX.test(tagsNorm) && !REAL_FULL_PERSON_ANCHOR_RX.test(tagsNorm)) {
    return 'hands_only_or_symbolic_not_real_people';
  }
  // Even if "people" or "volunteer" is tagged, reject tree/burlap/craft + hands combinations!
  if (/\bhands?\b/.test(tagsNorm) && /\b(tree|heart|puzzle|earth|globe|world|paint|painted|colorful|colored|burlap|paper|craft|circle|star)\b/.test(tagsNorm)) {
    return 'symbolic_hands_artwork_rejected';
  }
  return null;
}

export function isCleanRealStockPhotoHit(hit: {
  tags?: string;
  type?: string;
  imageWidth?: number;
  imageHeight?: number;
  largeImageURL?: string;
  webformatURL?: string;
}): boolean {
  if (!hit) return false;
  const imgUrl = String(hit.largeImageURL || hit.webformatURL || '').trim();
  if (!imgUrl.startsWith('https://')) return false;
  const typeLower = String(hit.type || 'photo').toLowerCase();
  if (typeLower !== 'photo') return false;
  const w = Number(hit.imageWidth || 0);
  const h = Number(hit.imageHeight || 0);
  if (w > 0 && w < 800) return false;
  if (h > 0 && h < 500) return false;
  const tags = String(hit.tags || '');
  if (BANNED_SYNTHETIC_MEDIA_TAGS_RX.test(tags)) return false;
  const tagsNorm = tags.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (isHandsOnlyOrSymbolicTags(tagsNorm)) return false;
  return true;
}

const OFF_TOPIC_ANIMAL_TAGS_RX =
  /\b(dog|dogs|puppy|puppies|german[\s-]?shepherd|shepherd[\s-]?dog|cat|cats|kitten|animal|animals|wildlife|sheep|lamb|flock|pasture|cow|cattle|horse|bird|birds|fish|insect|lion|tiger|wolf|bear|deer|pet|pets|zoo|livestock|farm[\s-]?animal|duck|swan|owl|eagle|butterfly|monkey|elephant)\b/i;

const OFF_TOPIC_COFFEE_FOOD_TAGS_RX =
  /\b(coffee|coffee[\s-]?cup|espresso|latte|cappuccino|mug|tea[\s-]?cup|barista|cafe|pouring[\s-]?coffee|food|pizza|burger|cake|dessert|cooking|breakfast|drink|beverage|wine|beer|cocktail)\b/i;

const OFF_TOPIC_ROMANCE_WEATHER_TAGS_RX =
  /\b(kiss|kissing|romance|romantic|lovers|honeymoon|bikini|swimwear|lingerie|nightclub|snow|winter|skiing|snowboard|beach|surfing|baby|newborn|toddler|sunglasses)\b/i;

const OFF_TOPIC_SLEEP_OUTDOOR_TAGS_RX =
  /\b(bedroom|sleepwear|pajamas|pyjamas|pillow|bedside|lying[\s-]?in[\s-]?bed|woman[\s-]?in[\s-]?bed|man[\s-]?in[\s-]?bed|candlelight|picnic|camping|tent|campsite|forest|woods|hiking|trail)\b/i;

const OFF_TOPIC_CORPORATE_FOR_CHURCH_RX =
  /\b(corporate|startup|marketing|skyscraper|stock[\s-]?market|boardroom|forex|crypto|office[\s-]?building|office|conference|congress|seminar|convention|lanyard|name[\s-]?badge|networking|presentation|podcast|microphone|radio|payroll|business|businessman|businesswoman|businessperson|suit|necktie|tie|cubicle|briefcase|accounting|finance|employee|coworker|workplace|executive|tired|exhausted|overtime|interview|job|sport|sports|fitness|workout|exercise|running|runner|jogging|marathon|race|athlete|gymnastics|stretching|sportswear|yoga|cycling|swimming|fountain|tourism|tourist|landmark|monument|statue|castle|drone|aerial|skyline|cityscape)\b/i;

const OFF_TOPIC_HARD_CHURCH_JUNK_RX =
  /\b(skyscraper|stock[\s-]?market|boardroom|forex|crypto|conference|congress|seminar|convention|lanyard|name[\s-]?badge|podcast|microphone|radio|payroll|sport|sports|fitness|workout|exercise|running|runner|jogging|marathon|race|athlete|gymnastics|stretching|sportswear|yoga|cycling|swimming|fountain|tourism|tourist|landmark|monument|statue|castle|drone|aerial|skyline|cityscape)\b/i;

const OFF_TOPIC_STREET_FOR_CHURCH_PHONE_RX =
  /\b(city[\s-]?street|traffic|sidewalk|pedestrian|sunglasses|man[\s-]?bun|shopping|beach|driving|nightclub|party|bar|alcohol)\b/i;

const CHURCH_MINISTRY_ANCHOR_RX =
  /\b(church|christian|worship|bible|pray|prayer|chapel|pastor|preacher|ministry|congregation|volunteer|volunteers|charity|fellowship|sunday|faith|choir|gospel|churchgoers)\b/i;

const CHURCH_HUMAN_PRESENCE_RX =
  /\b(people|person|man|woman|men|women|family|families|group|smiling|children|kids|friends|team|congregation|volunteer|volunteers|pastor|worship|choir)\b/i;

export function evaluatePixabayMediaRelevance(params: {
  tags: string;
  query: string;
  industry: string;
  actionIntent?: SceneActionIntent;
  avoidTerms?: string[];
}): { accepted: boolean; score: number; rejectReason: string | null } {
  const tagsRaw = String(params.tags || '').trim();
  const tagsNorm = tagsRaw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const queryNorm = String(params.query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ind = resolveEffectiveVisualIndustry(params.industry || 'business', params.avoidTerms);

  if (!tagsNorm) {
    return { accepted: false, score: 0, rejectReason: 'missing_tags' };
  }
  if (BANNED_SYNTHETIC_MEDIA_TAGS_RX.test(tagsRaw)) {
    return { accepted: false, score: 0, rejectReason: `synthetic_or_non_camera (${tagsRaw.slice(0, 60)})` };
  }
  const handsCheck = isHandsOnlyOrSymbolicTags(tagsNorm);
  if (handsCheck) {
    return { accepted: false, score: 0, rejectReason: `${handsCheck} (${tagsRaw.slice(0, 60)})` };
  }

  const allowsAnimals = ind === 'veterinary' || /\b(dog|cat|pet|vet|animal)\b/.test(queryNorm);
  if (!allowsAnimals && OFF_TOPIC_ANIMAL_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_animal (${tagsRaw.slice(0, 60)})` };
  }

  const allowsCoffeeFood = ind === 'restaurant' || /\b(coffee|cafe|chef|barista|food|restaurant|kitchen)\b/.test(queryNorm);
  if (!allowsCoffeeFood && OFF_TOPIC_COFFEE_FOOD_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_coffee_or_food (${tagsRaw.slice(0, 60)})` };
  }

  const allowsRomanceWeather = /\b(wedding|romance|couple|snow|winter|beach|baby)\b/.test(queryNorm);
  if (!allowsRomanceWeather && OFF_TOPIC_ROMANCE_WEATHER_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_romance_or_weather (${tagsRaw.slice(0, 60)})` };
  }

  const allowsSleepOutdoor =
    ind === 'hotel' ||
    ind === 'tourism' ||
    /\b(bedroom|bed|sleep|mattress|hotel|picnic|camping|forest|woods|hike|hiking|nature)\b/.test(queryNorm);
  if (!allowsSleepOutdoor && OFF_TOPIC_SLEEP_OUTDOOR_TAGS_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `off_topic_bedroom_or_forest (${tagsRaw.slice(0, 60)})` };
  }

  // Universal cross-setting conflict rejection (prevents forklifts in accounting, hairdressers in ERP, vinyl records, etc.)
  const wantsWarehouseOrConstruction =
    params.actionIntent === 'warehouse_logistics' ||
    ind === 'warehouse' ||
    ind === 'construction' ||
    /\b(warehouse|forklift|pallet|cargo|logistics|factory|construction|inventory|bodega|almacen)\b/.test(queryNorm);
  if (!wantsWarehouseOrConstruction && UNIVERSAL_CONFLICT_WAREHOUSE_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `setting_conflict_warehouse (${tagsRaw.slice(0, 60)})` };
  }

  const wantsBeautyOrFashion =
    ind === 'beauty' || /\b(hair|salon|beauty|barber|spa|makeup|fashion|stylist|estetica|peluqueria)\b/.test(queryNorm);
  if (!wantsBeautyOrFashion && UNIVERSAL_CONFLICT_BEAUTY_FASHION_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `setting_conflict_beauty_fashion (${tagsRaw.slice(0, 60)})` };
  }

  const wantsMusicVinyl = /\b(vinyl|turntable|music|dj|phonograph|concert)\b/.test(queryNorm);
  if (!wantsMusicVinyl && UNIVERSAL_CONFLICT_VINYL_MUSIC_RX.test(tagsNorm)) {
    return { accepted: false, score: 0, rejectReason: `setting_conflict_vinyl_music (${tagsRaw.slice(0, 60)})` };
  }

  // Action-fit validation when scene actionIntent is supplied (Auto Real)
  let actionBonus = 0;
  if (params.actionIntent) {
    const fit = evaluateClipActionFit({
      tags: tagsRaw,
      actionIntent: params.actionIntent,
      industry: ind,
      query: queryNorm,
    });
    if (!fit.ok) {
      return { accepted: false, score: 0, rejectReason: fit.reason };
    }
    actionBonus = fit.bonus;
  }

  // Strict church-only scene-fit gate (never applied to business/accounting)
  if (ind === 'church') {
    const isExplicitDeskOrActionQuery =
      /\b(writing|notebook|clipboard|notes|pen|paper|desk|stressed|worried|frustrated|thoughtful|qr|scan|report|reports|dashboard|laptop|computer|tablet|working)\b/.test(queryNorm) &&
      !/\b(church|volunteer|volunteers|worship|chapel|bible|pray|prayer|sermon)\b/.test(queryNorm);
    const avoidsOfficeExplicitly = (params.avoidTerms || []).some((t) => /\b(oficina|office)\b/i.test(String(t || '')));
    if (isExplicitDeskOrActionQuery && !avoidsOfficeExplicitly) {
      if (OFF_TOPIC_HARD_CHURCH_JUNK_RX.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `off_topic_corporate_for_church (${tagsRaw.slice(0, 60)})` };
      }
    } else if (OFF_TOPIC_CORPORATE_FOR_CHURCH_RX.test(tagsNorm)) {
      return { accepted: false, score: 0, rejectReason: `off_topic_corporate_for_church (${tagsRaw.slice(0, 60)})` };
    }
    const isPhoneScene =
      /\b(phone|smartphone|mobile|cellphone)\b/.test(queryNorm) &&
      !/\b(laptop|computer|writing|notebook|paper|volunteer|volunteers|team|meeting|community|family|worship|sunday|service)\b/.test(queryNorm);
    const isExplicitPeopleOrLaptopQuery =
      /\b(writing|notebook|clipboard|notes|pen|paper|desk|stressed|worried|frustrated|thoughtful|qr|scan|report|reports|dashboard|greeting|friends|family|laptop|tablet|computer|smiling|talking|welcome|friendly|team|people|person|man|woman|working)\b/.test(queryNorm) &&
      !/\b(church|volunteer|volunteers|ministry|worship|chapel|bible|pray|pastor)\b/.test(queryNorm);
    if (isPhoneScene) {
      if (!/\b(phone|smartphone|mobile|cellphone|texting)\b/i.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `church_phone_scene_mismatch (${tagsRaw.slice(0, 60)})` };
      }
      if (OFF_TOPIC_STREET_FOR_CHURCH_PHONE_RX.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `church_phone_off_topic_setting (${tagsRaw.slice(0, 60)})` };
      }
    } else if (isExplicitPeopleOrLaptopQuery || isExplicitDeskOrActionQuery) {
      if (!CHURCH_HUMAN_PRESENCE_RX.test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `church_scene_mismatch (${tagsRaw.slice(0, 60)})` };
      }
    } else if (!CHURCH_MINISTRY_ANCHOR_RX.test(tagsNorm) || !CHURCH_HUMAN_PRESENCE_RX.test(tagsNorm)) {
      return { accepted: false, score: 0, rejectReason: `church_scene_mismatch (${tagsRaw.slice(0, 60)})` };
    }
  }

  for (const av of params.avoidTerms || []) {
    const cleanAv = String(av || '').toLowerCase().trim();
    if (cleanAv.length >= 3) {
      const escapedAv = cleanAv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escapedAv}\\b`, 'i').test(tagsNorm)) {
        return { accepted: false, score: 0, rejectReason: `avoid_term:${cleanAv} (${tagsRaw.slice(0, 60)})` };
      }
    }
  }

  // Positive semantic match against query tokens & visual synonyms (prevents unrelated nature/scenery filler!)
  const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'real', 'modern', 'bright', 'checking', 'looking', 'happy', 'smiling', 'working']);
  const SYNONYMS: Record<string, string[]> = {
    pastor: ['man', 'person', 'leader', 'preacher', 'church', 'minister', 'christian', 'people'],
    phone: ['phone', 'smartphone', 'mobile', 'cellphone', 'texting', 'call', 'screen', 'message', 'hand'],
    smartphone: ['phone', 'smartphone', 'mobile', 'cellphone', 'texting', 'screen'],
    church: ['church', 'christian', 'worship', 'bible', 'pray', 'prayer', 'chapel', 'community', 'people', 'family', 'congregation'],
    volunteer: ['volunteer', 'team', 'teamwork', 'group', 'community', 'people', 'meeting', 'friends', 'helping', 'planning'],
    team: ['team', 'teamwork', 'meeting', 'group', 'people', 'office', 'colleagues', 'coworkers', 'discussion', 'planning'],
    meeting: ['meeting', 'discussion', 'team', 'teamwork', 'office', 'conference', 'talking', 'people', 'planning'],
    accountant: ['accountant', 'accounting', 'finance', 'financial', 'payroll', 'tax', 'audit', 'calculator', 'office', 'desk', 'laptop', 'computer', 'business', 'documents', 'workplace'],
    accounting: ['accounting', 'accountant', 'finance', 'financial', 'payroll', 'calculator', 'office', 'desk', 'laptop', 'documents'],
    finance: ['finance', 'financial', 'accounting', 'accountant', 'calculator', 'office', 'laptop', 'chart', 'business', 'desk'],
    financial: ['financial', 'finance', 'accounting', 'accountant', 'office', 'laptop', 'documents', 'business', 'desk'],
    documents: ['documents', 'document', 'paperwork', 'papers', 'folder', 'notebook', 'desk', 'office', 'writing', 'reviewing', 'laptop'],
    business: ['business', 'office', 'executive', 'manager', 'laptop', 'computer', 'work', 'team', 'meeting', 'corporate'],
    consultant: ['consultant', 'consulting', 'executive', 'advisor', 'business', 'meeting', 'team', 'office', 'laptop', 'strategy'],
    consulting: ['consulting', 'consultant', 'executive', 'advisor', 'business', 'meeting', 'team', 'office', 'laptop'],
    executive: ['executive', 'manager', 'leader', 'business', 'office', 'laptop', 'meeting', 'team', 'corporate'],
    hispanic: ['people', 'person', 'man', 'woman', 'team', 'colleagues', 'office', 'smiling', 'meeting'],
    office: ['office', 'desk', 'laptop', 'work', 'business', 'meeting', 'computer', 'corporate', 'workplace'],
    laptop: ['laptop', 'computer', 'screen', 'work', 'desk', 'office', 'typing', 'monitor'],
    desk: ['desk', 'office', 'workplace', 'laptop', 'computer', 'table', 'working'],
    warehouse: ['warehouse', 'logistics', 'boxes', 'inventory', 'storage', 'delivery', 'worker', 'shipping', 'pallet', 'forklift'],
    inventory: ['inventory', 'warehouse', 'boxes', 'shelf', 'shelves', 'storage', 'logistics', 'stock'],
    retail: ['store', 'shop', 'shopping', 'customer', 'cashier', 'boutique', 'retail', 'payment'],
    doctor: ['doctor', 'clinic', 'hospital', 'medical', 'dentist', 'health', 'patient', 'nurse'],
    dentist: ['dentist', 'dental', 'clinic', 'doctor', 'tooth', 'teeth', 'patient', 'medical', 'orthodontist'],
    dental: ['dental', 'dentist', 'clinic', 'tooth', 'teeth', 'patient', 'medical'],
    veterinarian: ['veterinarian', 'vet', 'clinic', 'dog', 'cat', 'pet', 'animal', 'doctor'],
    mechanic: ['mechanic', 'garage', 'car', 'auto', 'vehicle', 'repair', 'workshop', 'tools', 'engine'],
    garage: ['garage', 'workshop', 'mechanic', 'car', 'auto', 'vehicle', 'repair'],
    architect: ['architect', 'blueprint', 'construction', 'engineer', 'plan', 'building', 'site', 'helmet'],
    construction: ['construction', 'builder', 'engineer', 'architect', 'site', 'hardhat', 'helmet', 'blueprint'],
    lawyer: ['lawyer', 'legal', 'attorney', 'office', 'contract', 'documents', 'desk', 'meeting', 'suit'],
    teacher: ['teacher', 'classroom', 'school', 'students', 'education', 'learning', 'university', 'course'],
    students: ['students', 'student', 'classroom', 'school', 'university', 'learning', 'study', 'teacher'],
    realtor: ['realtor', 'real', 'estate', 'house', 'home', 'property', 'agent', 'keys', 'couple'],
    house: ['house', 'home', 'property', 'apartment', 'interior', 'living', 'real', 'estate'],
    chef: ['chef', 'kitchen', 'cooking', 'restaurant', 'food', 'culinary', 'waiter'],
    restaurant: ['restaurant', 'kitchen', 'chef', 'waiter', 'cafe', 'dining', 'food'],
    fitness: ['fitness', 'gym', 'workout', 'trainer', 'exercise', 'training', 'sport'],
    salon: ['salon', 'hairdresser', 'hairstylist', 'beauty', 'spa', 'stylist', 'skincare'],
  };

  const qTokens = queryNorm
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t));

  let score = actionBonus;
  let matchedDistinctConcepts = 0;
  for (const tok of qTokens) {
    const expansions = SYNONYMS[tok] || [tok];
    if (expansions.some((exp) => new RegExp(`\\b${exp}`, 'i').test(tagsNorm))) {
      matchedDistinctConcepts += 1;
      score += tagsNorm.includes(tok) ? 4 : 2;
    }
  }
  if (/\b(people|person|man|woman|men|women|team|group|family|families|friends|smiling|human|colleagues)\b/.test(tagsNorm)) {
    score += 1;
  }

  // Require at least 1 strong semantic concept match (score >= 3) so random landscapes/objects NEVER slip through
  if (matchedDistinctConcepts === 0 || score < 3) {
    return {
      accepted: false,
      score,
      rejectReason: `low_relevance(score=${score}, query="${queryNorm}", tags="${tagsRaw.slice(0, 60)}")`,
    };
  }

  return { accepted: true, score, rejectReason: null };
}

export function isCleanRealStockVideoHit(hit: {
  tags?: string;
  type?: string;
  duration?: number;
  videos?: Record<string, { url?: string; width?: number; height?: number }>;
}): boolean {
  if (!hit) return false;
  const typeLower = String(hit.type || 'film').toLowerCase();
  if (typeLower !== 'film') return false;
  const dur = Number(hit.duration || 0);
  if (dur > 0 && dur < 4) return false;
  const tags = String(hit.tags || '');
  if (BANNED_SYNTHETIC_MEDIA_TAGS_RX.test(tags)) return false;
  const tagsNorm = tags.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (isHandsOnlyOrSymbolicTags(tagsNorm)) return false;
  const bestUrl = String(hit.videos?.large?.url || hit.videos?.medium?.url || '').trim();
  return bestUrl.startsWith('https://');
}

/**
 * Dedicated Manual Gallery Search Query Builder (v5.4):
 * Strictly separated from Auto Real and NEVER hijacked by brandKit.tagline!
 * Translates Spanish plural/singular search queries into clean English camera concepts
 * so typing "contadores" under any multi-product Brand Kit searches accountants (NEVER warehouses!).
 */
export function buildManualMediaSearchQuery(
  rawQuery: string,
  contextHint = '',
): { query: string; industry: string; rawNormalized: string; wasTranslated: boolean } {
  const cleanRaw = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\sáéíóúñÁÉÍÓÚÑ-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const qNorm = cleanRaw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!qNorm) {
    return { query: 'business team office laptop', industry: 'business', rawNormalized: '', wasTranslated: true };
  }

  const DIRECT_SPANISH_CONCEPTS: Array<{ rx: RegExp; en: string; industry: string }> = [
    { rx: /\b(contador(?:es|a|as)?|contabilidad|contable|auditor(?:es|a|as)?|finanzas|impuestos?|declaracion(?:es)?|tributari\w*|libros?\s+contables?|registros?\s+contables?)\b/, en: 'accountant office laptop finance', industry: 'accounting' },
    { rx: /\b(consultor(?:es|a|ia)?|lean|kaizen|estrategia|liderazgo|mejora\s+continua|procesos\s+empresariales)\b/, en: 'business consultant executive team meeting laptop', industry: 'consulting' },
    { rx: /\b(almacen(?:es)?|bodega(?:s)?|bodeguer[oa]s?|inventario|montacargas|logistica|despacho|mercaderia|ferreteria)\b/, en: 'warehouse worker inventory logistics', industry: 'warehouse' },
    { rx: /\b(dentista(?:s)?|dental|odontolog\w*|ortodoncia)\b/, en: 'dentist patient dental clinic', industry: 'dental' },
    { rx: /\b(veterinari\w*|mascota(?:s)?|perro(?:s)?|gato(?:s)?)\b/, en: 'veterinarian dog pet clinic', industry: 'veterinary' },
    { rx: /\b(doctor(?:es|a|as)?|medic[oa]s?|clinica(?:s)?|hospital(?:es)?|paciente(?:s)?|enfermer[oa]s?|consultorio)\b/, en: 'doctor patient modern clinic', industry: 'health' },
    { rx: /\b(mecanico(?:s)?|taller(?:es)?|automotriz|vehiculo(?:s)?|carro(?:s)?|auto(?:s)?|frenos|llantas)\b/, en: 'auto mechanic car repair garage', industry: 'automotive' },
    { rx: /\b(arquitect[oa]s?|construccion|obra(?:s)?|ingenier[oa]s?|planos?|panel(?:es)?\s+solares?)\b/, en: 'architect engineer construction blueprint', industry: 'construction' },
    { rx: /\b(abogad[oa]s?|bufete|legal|juridic[oa]|notari[oa]s?)\b/, en: 'lawyer office legal consultation', industry: 'legal' },
    { rx: /\b(iglesia(?:s)?|pastor(?:es)?|voluntari[oa]s?|ministerio|culto|alabanza|congregacion)\b/, en: /\b(celular|telefono|noche|sabado)\b/.test(qNorm) ? 'pastor checking phone' : 'church volunteer community team', industry: 'church' },
    { rx: /\b(restaurante(?:s)?|chef(?:s)?|cocina|barista|cafeteria|mesero(?:s)?|comida|panaderia)\b/, en: 'chef restaurant kitchen service', industry: 'restaurant' },
    { rx: /\b(inmobiliaria|bienes\s+raices|propiedad(?:es)?|casa(?:s)?|apartamento(?:s)?|vivienda|lote(?:s)?)\b/, en: 'real estate agent modern house', industry: 'real_estate' },
    { rx: /\b(escuela|colegio|academia|curso(?:s)?|clase(?:s)?|maestr[oa]s?|docente(?:s)?|estudiante(?:s)?|alumno(?:s)?)\b/, en: 'teacher students classroom laptop', industry: 'education' },
    { rx: /\b(tienda(?:s)?|comercio|boutique|mostrador|cajer[oa]s?|punto\s+de\s+venta|supermercado)\b/, en: 'retail store owner customer checkout', industry: 'retail' },
    { rx: /\b(peluqueria|salon\s+de\s+belleza|estetica|estilista|spa|barberia|manicure)\b/, en: 'beauty salon stylist client', industry: 'beauty' },
    { rx: /\b(gimnasio|fitness|entrenador(?:es)?|entrenamiento|yoga|crossfit)\b/, en: 'fitness trainer gym workout', industry: 'fitness' },
    { rx: /\b(celular|telefono|smartphone|whatsapp|mensajes?)\b/, en: 'person checking smartphone office', industry: 'business' },
    { rx: /\b(reunion(?:es)?|oficina|escritorio|computadora|laptop|empresari[oa]s?|gerente(?:s)?|ejecutiv[oa]s?|equipo|oficinista)\b/, en: 'business team office laptop meeting', industry: 'business' },
  ];

  // Match strictly against the user's typed query FIRST!
  for (const rule of DIRECT_SPANISH_CONCEPTS) {
    if (rule.rx.test(qNorm)) {
      // Disambiguate generic "equipo" ONLY using contextHint if user literally only typed "equipo"
      if (qNorm === 'equipo' && /\b(iglesia|church|pastor|ministerio)\b/i.test(contextHint)) {
        return { query: 'church volunteer team meeting', industry: 'church', rawNormalized: qNorm, wasTranslated: true };
      }
      return { query: rule.en, industry: rule.industry, rawNormalized: qNorm, wasTranslated: true };
    }
  }

  // If user already typed clean English or an unlisted concrete term, pass it straight through cleanly!
  const safeEnglish = qNorm
    .replace(/\b(ai|generated|illustration|vector|3d|render|logo|text|ad|poster|flyer|banner|general)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 5)
    .join(' ');

  const inferredInd = detectBriefIndustry(safeEnglish, '');
  return {
    query: safeEnglish || qNorm,
    industry: inferredInd,
    rawNormalized: qNorm,
    wasTranslated: false,
  };
}

export function buildStockPhotoSearchQuery(
  topic: string,
  brandName = '',
  tagline = '',
  explicitQuery?: string | null,
): string {
  const cleanExplicit = String(explicitQuery || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\b(ai|generated|illustration|vector|3d|render|logo|text|ad|poster|flyer|banner|general)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanExplicit.length >= 4 && cleanExplicit.split(' ').length >= 2) {
    return cleanExplicit.split(' ').slice(0, 5).join(' ');
  }

  // Brief/Topic FIRST — NEVER let Brand Kit tagline (e.g. "Inventario") hijack a topic about "contadores"!
  const ind = detectBriefIndustry(topic, `${brandName} ${tagline}`);
  const topicNorm = String(topic || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (ind === 'church') {
    if (/\b(nino|ninos|infantil|escuela|hijos|padres)\b/.test(topicNorm)) return 'children family smiling church community';
    if (/\b(alabanza|musica|adoracion|culto|domingo)\b/.test(topicNorm)) return 'church worship community smiling people';
    return 'church community welcoming families smiling';
  }
  if (ind === 'accounting') return 'accountant office laptop financial desk';
  if (ind === 'consulting') return 'business consultant team meeting laptop bright office';
  if (ind === 'dental') return 'dentist smiling patient bright clinic';
  if (ind === 'veterinary') return 'veterinarian smiling happy dog clinic';
  if (ind === 'health') return 'doctor smiling patient modern clinic';
  if (ind === 'real_estate') return 'happy couple real estate modern home';
  if (ind === 'restaurant') return 'smiling chef barista cafe customer';
  if (ind === 'fitness') return 'fitness coach smiling gym workout';
  if (ind === 'beauty') return 'beauty salon smiling woman bright';
  if (ind === 'legal') return 'lawyer consultation office smiling client';
  if (ind === 'automotive') return 'auto mechanic smiling modern garage';
  if (ind === 'construction') return 'architect engineer blueprint construction site';
  if (ind === 'education') return 'students teacher smiling modern classroom';
  if (ind === 'warehouse') return 'warehouse manager tablet inventory smiling';
  if (ind === 'retail') return 'retail store owner smiling customer payment';
  return 'business owner smiling modern office team';
}

export interface WinningAngleChip {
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

const QUALIFIED_STATUSES = new Set(['lead calificado', 'negociación', 'negociacion', 'en seguimiento']);
const CLOSED_STATUSES = new Set(['cerrado', 'cliente']);

function normalizeChipKey(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCampaignLabel(rawName: string): string {
  return String(rawName || '')
    .replace(/_/g, ' ')
    .replace(/\b(clientes|potencial|leads|always|on|sv|campana|campaign|meta|ads|fb|ig|v\d+)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildWinningAngleChips(params: {
  leads?: Array<{
    status?: string | null;
    interested_product_id?: string | null;
    meta_campaign_name?: string | null;
    closing_amount?: number | null;
    source?: string | null;
  }>;
  metaCacheRows?: any[];
  products?: Array<{ id: string; name: string }>;
}): WinningAngleChip[] {
  const productMap = new Map<string, string>();
  for (const p of params.products || []) {
    if (p?.id && p?.name) productMap.set(String(p.id), String(p.name).trim());
  }

  // 1) Aggregate REAL qualified & closed leads by product and by Meta campaign
  const byProduct = new Map<
    string,
    { name: string; qualified: number; closed: number; revenue: number; metaTagged: number }
  >();
  const byCampaign = new Map<
    string,
    { rawName: string; qualified: number; closed: number; revenue: number; topProduct: string | null; prodCounts: Map<string, number> }
  >();

  for (const lead of params.leads || []) {
    const st = String(lead?.status || '').trim().toLowerCase();
    const isClosed = CLOSED_STATUSES.has(st);
    const isQualified = isClosed || QUALIFIED_STATUSES.has(st);
    if (!isQualified) continue;

    const rev = Math.max(0, Number(lead?.closing_amount || 0));
    const prodName = lead?.interested_product_id ? productMap.get(String(lead.interested_product_id)) || null : null;
    const campName = String(lead?.meta_campaign_name || '').trim();
    const isMetaSource = Boolean(campName) || /meta|facebook|instagram|fb|ig/i.test(String(lead?.source || ''));

    if (prodName) {
      const k = normalizeChipKey(prodName);
      const cur = byProduct.get(k) || { name: prodName, qualified: 0, closed: 0, revenue: 0, metaTagged: 0 };
      cur.qualified += 1;
      if (isClosed) cur.closed += 1;
      cur.revenue += rev;
      if (isMetaSource) cur.metaTagged += 1;
      byProduct.set(k, cur);
    }

    if (campName) {
      const ck = normalizeChipKey(campName);
      const cur = byCampaign.get(ck) || {
        rawName: campName,
        qualified: 0,
        closed: 0,
        revenue: 0,
        topProduct: null,
        prodCounts: new Map(),
      };
      cur.qualified += 1;
      if (isClosed) cur.closed += 1;
      cur.revenue += rev;
      if (prodName) {
        const nextC = (cur.prodCounts.get(prodName) || 0) + 1;
        cur.prodCounts.set(prodName, nextC);
        let bestP: string | null = cur.topProduct;
        let bestN = bestP ? cur.prodCounts.get(bestP) || 0 : 0;
        if (nextC > bestN) cur.topProduct = prodName;
      }
      byCampaign.set(ck, cur);
    }
  }

  // 2) Extract active winning Meta Ads campaigns (leads > 0 sorted by best CPL)
  const metaCampaignStats = new Map<string, { name: string; leads: number; cpl: number }>();
  for (const row of params.metaCacheRows || []) {
    const campaigns = Array.isArray(row?.payload?.campaigns) ? row.payload.campaigns : [];
    for (const c of campaigns) {
      const name = String(c?.campaign_name || c?.name || '').trim();
      const leadsCount = Number(c?.leads || c?.results || 0);
      const cpl = Number(c?.cost_per_lead || 0);
      if (!name || leadsCount <= 0) continue;
      const ck = normalizeChipKey(name);
      const prev = metaCampaignStats.get(ck);
      if (!prev || leadsCount > prev.leads) {
        metaCampaignStats.set(ck, { name, leads: leadsCount, cpl: cpl > 0 ? cpl : 0 });
      }
    }
  }

  const chips: WinningAngleChip[] = [];
  const emittedKeys = new Set<string>();

  // 3) Emit Meta Campaigns backed by real Meta leads and/or CRM qualified/closed leads
  for (const [ck, mc] of metaCampaignStats.entries()) {
    const crmMatch = byCampaign.get(ck);
    const closed = crmMatch?.closed || 0;
    const qualified = crmMatch?.qualified || 0;
    const cleaned = cleanCampaignLabel(mc.name) || mc.name.slice(0, 34);
    const label = crmMatch?.topProduct
      ? `${crmMatch.topProduct} · ${cleaned.slice(0, 22)}`.trim()
      : cleaned.slice(0, 32);
    const dedupeKey = normalizeChipKey(crmMatch?.topProduct || cleaned);
    if (emittedKeys.has(dedupeKey)) continue;
    emittedKeys.add(dedupeKey);

    const badgeParts: string[] = [];
    if (closed > 0) badgeParts.push(`${closed} cerr.`);
    else if (qualified > 0) badgeParts.push(`${qualified} calif.`);
    else badgeParts.push(`${mc.leads} leads`);
    if (mc.cpl > 0) badgeParts.push(`$${mc.cpl.toFixed(2)} CPL`);

    const score = closed * 30 + qualified * 10 + mc.leads * 2 + (mc.cpl > 0 ? Math.max(0, 15 - mc.cpl) : 0);
    chips.push({
      id: `meta:${ck.slice(0, 32)}`,
      label,
      source: crmMatch ? 'meta_and_crm' : 'meta_winner',
      badge: badgeParts.join(' · '),
      topicPrompt: crmMatch?.topProduct
        ? `Centralice y controle su operación con ${crmMatch.topProduct}: resuelva los retrasos diarios, mejore sus ventas en tiempo real y solicite su demostración.`
        : `Resuelva el principal cuello de botella de su empresa con ${cleaned}: resultados medibles en tiempo real y demostración guiada.`,
      matchKeywords: Array.from(
        new Set(
          `${mc.name} ${cleaned} ${crmMatch?.topProduct || ''}`
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length >= 3),
        ),
      ),
      qualifiedCount: qualified,
      closedCount: closed,
      metaLeads: mc.leads,
      cplUsd: mc.cpl > 0 ? Number(mc.cpl.toFixed(2)) : null,
      score,
    });
  }

  // 4) Emit CRM Products that ACTUALLY have qualified or closed leads (ZERO dead catalog items!)
  const sortedProducts = Array.from(byProduct.values())
    .filter((p) => p.closed > 0 || p.qualified >= 2)
    .sort((a, b) => b.closed * 25 + b.qualified * 6 - (a.closed * 25 + a.qualified * 6));

  for (const prod of sortedProducts) {
    const pk = normalizeChipKey(prod.name);
    if (emittedKeys.has(pk)) continue;
    emittedKeys.add(pk);

    const badge =
      prod.closed > 0
        ? `${prod.closed} cerr.${prod.qualified > prod.closed ? ` · ${prod.qualified} calif.` : ''}`
        : `${prod.qualified} calif.`;

    const score = prod.closed * 25 + prod.qualified * 6 + prod.metaTagged * 4;
    chips.push({
      id: `crm:${pk.slice(0, 32)}`,
      label: prod.name,
      source: prod.metaTagged > 0 ? 'meta_and_crm' : 'crm_closed',
      badge,
      topicPrompt: `Impulse su empresa con ${prod.name}: ahorre tiempo operativo, tenga control claro en tiempo real y solicite su demostración hoy mismo.`,
      matchKeywords: Array.from(
        new Set(
          pk.split(/\s+/).filter((w) => w.length >= 2),
        ),
      ),
      qualifiedCount: prod.qualified,
      closedCount: prod.closed,
      metaLeads: prod.metaTagged,
      cplUsd: null,
      score,
    });
  }

  return chips.sort((a, b) => b.score - a.score).slice(0, 5);
}

// =============================================================================
// SOCIAL PLANNING DRAFT & BRAND-SAFE ACCOUNT MATCHING (ZERO CROSS-BRAND LEAK)
// =============================================================================

export interface PlanningTargetAccountRef {
  platform: string;
  account_id: string;
  account_name?: string | null;
}

export interface PlanningSocialAccountLike {
  id?: string | null;
  platform: string;
  account_id?: string | null;
  account_name?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  is_default?: boolean | null;
  is_active?: boolean | null;
}

export interface ResolvedPlanningTargetsResult {
  brandName: string;
  editorialLine: string;
  targetAccounts: PlanningTargetAccountRef[];
  platforms: string[];
  matchedBy: 'explicit' | 'brand_match' | 'none_for_brand';
  hasOtherBrandAccounts: boolean;
}

const PLANNING_BRAND_STOPWORDS = new Set([
  'the',
  'and',
  'del',
  'los',
  'las',
  'para',
  'con',
  'inc',
  'llc',
  'sas',
  'ltd',
  'srl',
  'de',
  'el',
  'la',
  'por',
  'com',
  'sv',
  'ai',
  'erp',
  'crm',
  'app',
  'saas',
  'oficial',
  'official',
  'group',
  'grupo',
  'defense',
]);

const PLANNING_PLATFORM_ORDER: Record<string, number> = {
  facebook: 1,
  instagram: 2,
  youtube: 3,
  tiktok: 4,
};

function normalizePlanningBrandText(text?: string | null): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokenizePlanningBrandCore(text?: string | null): string[] {
  const norm = normalizePlanningBrandText(text);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter((t) => t.length >= 2);
  const core = rawTokens.filter((t) => t.length >= 3 && !PLANNING_BRAND_STOPWORDS.has(t));
  return core.length > 0 ? core : rawTokens.filter((t) => t.length >= 3);
}

/**
 * Brand matcher aligned with src/lib/socialBrandMatcher.ts plus core-stem matching
 * so brand variants match their own official accounts while NEVER cross-matching unrelated brands.
 */
export function matchBrandNameForPlanning(brandName?: string | null, accountName?: string | null): boolean {
  const aNorm = normalizePlanningBrandText(brandName);
  const bNorm = normalizePlanningBrandText(accountName);
  if (!aNorm || !bNorm) return false;

  if (aNorm.length >= 4 && bNorm.length >= 4) {
    if (aNorm === bNorm || bNorm.includes(aNorm) || aNorm.includes(bNorm)) {
      return true;
    }
  }

  const aCompact = aNorm.replace(/\s+/g, '');
  const bCompact = bNorm.replace(/\s+/g, '');
  if (aCompact.length >= 6 && bCompact.length >= 6) {
    if (aCompact.includes(bCompact) || bCompact.includes(aCompact)) {
      return true;
    }
  }

  const aCore = tokenizePlanningBrandCore(brandName);
  const bCore = tokenizePlanningBrandCore(accountName);
  if (aCore.length === 0 || bCore.length === 0) return false;

  const bSet = new Set(bCore);
  const shared = aCore.filter((t) => bSet.has(t));
  if (shared.length === 0) return false;

  if (aCore.length === 1 || bCore.length === 1) {
    return shared.some((t) => t.length >= 4);
  }
  return shared.length >= 2 || shared.some((t) => t.length >= 5);
}

export function resolvePlanningPostMode(input: {
  mode?: string | null;
  status?: string | null;
  scheduledFor?: string | null;
}): { ok: true; status: 'draft' | 'scheduled'; scheduledAt: string | null } | { ok: false; error: string } {
  const rawMode = String(input.mode || input.status || '').trim().toLowerCase();
  if (rawMode === 'publishing' || rawMode === 'publish_now' || rawMode === 'published' || rawMode === 'now') {
    return {
      ok: false,
      error: 'Por seguridad, Creative Agent nunca publica de inmediato: guarda como borrador o programa fecha en Social Planning.',
    };
  }

  const cleanSched = String(input.scheduledFor || '').trim();
  if (rawMode === 'draft' || rawMode === 'borrador' || (!rawMode && !cleanSched)) {
    return { ok: true, status: 'draft', scheduledAt: null };
  }

  if (rawMode === 'scheduled' || rawMode === 'schedule' || (!rawMode && Boolean(cleanSched))) {
    if (!cleanSched) {
      return {
        ok: false,
        error: 'Selecciona fecha y hora de programación o cambia a modo Borrador.',
      };
    }
    return { ok: true, status: 'scheduled', scheduledAt: cleanSched };
  }

  return {
    ok: false,
    error: 'Modo de envío a Planning inválido. Usa «draft» (borrador) o «scheduled» (programado).',
  };
}

export function resolvePlanningBrandTargets(params: {
  brandName?: string | null;
  activeAccounts: PlanningSocialAccountLike[];
  explicitTargets?: Array<string | PlanningTargetAccountRef> | null;
  requestedPlatforms?: string[] | null;
}): ResolvedPlanningTargetsResult {
  const brandName = String(params.brandName || '').trim();
  const editorialLine = brandName && brandName.toLowerCase() !== 'general' ? brandName.slice(0, 60) : 'General';
  const requestedPlatforms = Array.isArray(params.requestedPlatforms)
    ? params.requestedPlatforms
        .map((p) => String(p || '').trim().toLowerCase())
        .filter((p) => p && p !== 'meta_ads')
    : [];

  const publishable = (params.activeAccounts || [])
    .filter((a) => a && a.is_active !== false && String(a.platform || '').toLowerCase() !== 'meta_ads' && Boolean(a.account_id))
    .sort((a, b) => {
      const pa = PLANNING_PLATFORM_ORDER[String(a.platform || '').toLowerCase()] ?? 99;
      const pb = PLANNING_PLATFORM_ORDER[String(b.platform || '').toLowerCase()] ?? 99;
      if (pa !== pb) return pa - pb;
      return Number(Boolean(b.is_default)) - Number(Boolean(a.is_default));
    });

  const toRef = (acc: PlanningSocialAccountLike): PlanningTargetAccountRef => ({
    platform: String(acc.platform || '').toLowerCase().trim(),
    account_id: String(acc.account_id || '').trim(),
    account_name: String(acc.display_name || acc.account_name || acc.platform || '').trim() || null,
  });

  // 1. Explicit user-selected accounts (validated strictly against active company accounts)
  if (Array.isArray(params.explicitTargets) && params.explicitTargets.length > 0) {
    const picked: PlanningTargetAccountRef[] = [];
    const seen = new Set<string>();
    for (const item of params.explicitTargets) {
      const targetId = typeof item === 'string' ? item.trim() : String(item?.account_id || '').trim();
      const targetPlat = typeof item === 'string' ? '' : String(item?.platform || '').toLowerCase().trim();
      if (!targetId) continue;
      const match = publishable.find(
        (acc) =>
          (String(acc.account_id) === targetId || String(acc.id || '') === targetId) &&
          (!targetPlat || String(acc.platform).toLowerCase() === targetPlat),
      );
      if (!match) continue;
      const ref = toRef(match);
      const key = `${ref.platform}:${ref.account_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(ref);
    }
    if (picked.length > 0) {
      const platforms = Array.from(new Set(picked.map((t) => t.platform)));
      return {
        brandName: brandName || 'General',
        editorialLine,
        targetAccounts: picked,
        platforms,
        matchedBy: 'explicit',
        hasOtherBrandAccounts: publishable.length > picked.length,
      };
    }
  }

  // 2. Automatic brand-safe resolution: ONLY match accounts belonging to this exact brand
  const brandMatched = brandName
    ? publishable.filter((acc) => {
        const label = String(acc.display_name || acc.account_name || '').trim();
        return Boolean(label && matchBrandNameForPlanning(brandName, label));
      })
    : [];

  if (brandMatched.length > 0) {
    const platFiltered =
      requestedPlatforms.length > 0
        ? brandMatched.filter((acc) => requestedPlatforms.includes(String(acc.platform || '').toLowerCase()))
        : brandMatched;
    const chosen = platFiltered.length > 0 ? platFiltered : brandMatched;
    const refs: PlanningTargetAccountRef[] = [];
    const seen = new Set<string>();
    for (const acc of chosen) {
      const ref = toRef(acc);
      const key = `${ref.platform}:${ref.account_id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      refs.push(ref);
    }
    return {
      brandName: brandName || 'General',
      editorialLine,
      targetAccounts: refs,
      platforms: Array.from(new Set(refs.map((r) => r.platform))),
      matchedBy: 'brand_match',
      hasOtherBrandAccounts: publishable.length > brandMatched.length,
    };
  }

  // 3. ZERO cross-brand fallback: if this brand has no connected social account yet,
  // NEVER hijack another brand's accounts! Preserve clean brand editorial_line only.
  return {
    brandName: brandName || 'General',
    editorialLine,
    targetAccounts: [],
    platforms: requestedPlatforms.length > 0 ? requestedPlatforms : ['facebook', 'instagram'],
    matchedBy: 'none_for_brand',
    hasOtherBrandAccounts: publishable.length > 0,
  };
}

export interface SpanishQaGateResult {
  passed: boolean;
  score: number;
  spanish_summary: string;
  blocking_reasons_es: string[];
  warnings_es: string[];
  checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
  vision_cost_usd?: number;
  cache_hits?: number;
}

/**
 * Plain-Spanish QA gate for Pre-Export Reel Preview (never shows cryptic error codes).
 */
export function evaluatePreviewQaGate(params: {
  brief: Record<string, any>;
  brandKit: { name?: string | null; default_cta?: string | null; default_avoid_terms?: string[] | null };
  extraNotes?: string;
  missingProductCapture: boolean;
  missingProductCaptureMessage?: string | null;
  scenesNeedingReview: number;
  visionAudit?: VisionCostAudit | null;
}): SpanishQaGateResult {
  const checks: Array<{ id: string; label: string; ok: boolean; detail: string }> = [];
  const blocking: string[] = [];
  const warnings: string[] = [];
  let score = 100;

  const brandName = String(params.brandKit?.name || '').trim();
  const hasBrand = isValidBrandName(brandName);
  checks.push({
    id: 'brand_name',
    label: 'Identidad de marca configurada',
    ok: hasBrand,
    detail: hasBrand ? brandName : 'Falta nombre real de marca',
  });
  if (!hasBrand) {
    score -= 30;
    blocking.push('Falta configurar el nombre real de la empresa en el Brand Kit seleccionado.');
  }

  const ctaText = String(params.brief?.cta || params.brandKit?.default_cta || '').trim();
  const hasCta = ctaText.length >= 4;
  checks.push({
    id: 'exact_cta',
    label: 'Llamado a la acción (CTA) definido',
    ok: hasCta,
    detail: hasCta ? ctaText : 'Sin texto de botón',
  });
  if (!hasCta) {
    score -= 20;
    blocking.push('Falta escribir el texto del llamado a la acción (CTA) para el cierre.');
  }

  const scenes: any[] = Array.isArray(params.brief?.reel_script?.scenes)
    ? params.brief.reel_script.scenes
    : [];
  const hasEnoughScenes = scenes.length >= 3;
  checks.push({
    id: 'script_structure',
    label: 'Guion con estructura gancho → valor → CTA',
    ok: hasEnoughScenes,
    detail: `${scenes.length} escenas`,
  });
  if (!hasEnoughScenes) {
    score -= 25;
    blocking.push('El guion quedó demasiado corto (se necesitan al menos 3 escenas con gancho, desarrollo y cierre).');
  }

  // Check for missing real product capture when brief requested product screen
  checks.push({
    id: 'real_product_capture',
    label: 'Pantallas reales del producto (sin maquetas genéricas)',
    ok: !params.missingProductCapture,
    detail: params.missingProductCapture ? 'Falta subir captura real' : 'Sin pantallas pendientes',
  });
  if (params.missingProductCapture) {
    score -= 20;
    blocking.push(
      params.missingProductCaptureMessage ||
        'Tu tema pide mostrar la pantalla del producto, pero todavía no subiste una captura real. Súbela en la escena marcada antes de exportar.',
    );
  }

  // Check for duplicate scene URLs in preview plan
  const sceneUrls = scenes
    .map((s) => String(s?.planned_media?.url || '').trim())
    .filter((u) => u.length > 0);
  const uniqueUrls = new Set(sceneUrls);
  const noDuplicateClips = sceneUrls.length <= 1 || uniqueUrls.size === sceneUrls.length;
  checks.push({
    id: 'no_duplicate_clips',
    label: 'Clips únicos sin repeticiones en el mismo reel',
    ok: noDuplicateClips,
    detail: noDuplicateClips ? `${uniqueUrls.size} clips distintos` : 'Hay clips repetidos',
  });
  if (!noDuplicateClips) {
    score -= 18;
    blocking.push('Detectamos un clip repetido en más de una escena. Cambia el clip duplicado antes de exportar.');
  }

  // Check scenes needing visual review against "Qué evitar"
  const reviewOk = params.scenesNeedingReview === 0;
  checks.push({
    id: 'visual_match_verified',
    label: 'Escenas verificadas con personas reales',
    ok: reviewOk,
    detail: reviewOk ? 'Todas aprobadas' : `${params.scenesNeedingReview} escena(s) por revisar`,
  });
  if (!reviewOk) {
    const reviewIndices = scenes
      .filter((s) => s?.planned_media?.needs_user_media_review && s?.planned_media?.source !== 'missing_product_capture')
      .map((s, idx) => Number(s?.index) || idx + 1);
    const label = reviewIndices.length > 0 ? `escena(s) ${reviewIndices.join(', ')}` : 'algunas escenas';
    score -= 10;
    warnings.push(
      `No encontramos una coincidencia exacta en stock para ${label} respetando tus exclusiones; puedes elegir otro clip en la galería o subir una foto/video propio.`,
    );
  }

  // Check if any explicit "Qué evitar" Spanish word leaked into spoken narration
  const avoidTerms = extractAvoidTermsFromBrief(params.extraNotes, params.brandKit?.default_avoid_terms);
  const fullNarrationNorm = scenes
    .map((s) => String(s?.narration || ''))
    .join(' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const leakedAvoid = avoidTerms.filter((t) => {
    const cleanT = String(t || '').trim();
    if (cleanT.length < 5) return false;
    return new RegExp(`\\b${cleanT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(fullNarrationNorm);
  });
  const avoidRespected = leakedAvoid.length === 0;
  checks.push({
    id: 'avoid_terms_respected',
    label: 'Respeto a "Qué evitar" en guion',
    ok: avoidRespected,
    detail: avoidRespected ? 'Sin términos prohibidos' : `Aparece: ${leakedAvoid.slice(0, 2).join(', ')}`,
  });
  if (!avoidRespected) {
    score -= 22;
    blocking.push(
      `El guion todavía menciona palabras que pediste evitar (${leakedAvoid.slice(0, 3).join(', ')}). Ajusta esa frase antes de exportar.`,
    );
  }

  // Check exact Brand Kit name spelling (zero casing drift or unauthorized "AI" suffix)
  const brandDrift = detectBrandNameDrift(
    [
      params.brief?.headline,
      params.brief?.subheadline,
      params.brief?.cta,
      ...(Array.isArray(params.brief?.reel_script?.hook_overlay) ? params.brief.reel_script.hook_overlay : []),
      ...scenes.map((s) => s?.narration),
    ],
    brandName,
  );
  checks.push({
    id: 'exact_brand_spelling',
    label: 'Nombre exacto del Brand Kit en textos y guion',
    ok: brandDrift.ok,
    detail: brandDrift.ok ? brandName || 'OK' : `Mal escrito: ${brandDrift.driftedMatches.join(', ')}`,
  });
  if (!brandDrift.ok) {
    score = Math.min(score - 18, 84);
    blocking.push(
      `El nombre de la marca aparece escrito como "${brandDrift.driftedMatches.join(', ')}" en lugar del nombre exacto "${brandName}".`,
    );
  }

  // Check complete sentences across scenes (NEVER split one sentence mid-phrase across 2 scenes!)
  const splitCheck = detectMidSentenceSceneSplits(scenes);
  checks.push({
    id: 'complete_sentences',
    label: 'Frases completas sin cortes a mitad entre escenas',
    ok: splitCheck.ok,
    detail: splitCheck.ok ? 'Oraciones completas' : splitCheck.badSplits[0]?.detail || 'Frase cortada',
  });
  if (!splitCheck.ok) {
    score = Math.min(score - 18, 84);
    blocking.push(
      `Hay una frase cortada a mitad entre escenas (${splitCheck.badSplits[0]?.detail || 'revisa el guion'}). Cada escena debe cerrar una idea completa.`,
    );
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const passed = blocking.length === 0 && score >= 80;
  const spanish_summary = passed
    ? warnings.length > 0
      ? `Vista previa lista (${score}/100) con ${warnings.length} recomendación(es) opcional(es) antes de exportar.`
      : `Vista previa aprobada (${score}/100): guion, escenas reales y CTA listos para renderizar.`
    : blocking[0] || 'Revisa los puntos marcados antes de exportar el video.';

  return {
    passed,
    score,
    spanish_summary,
    blocking_reasons_es: blocking,
    warnings_es: warnings,
    checks,
    vision_cost_usd: Number((params.visionAudit?.estimated_cost_usd || 0).toFixed(5)),
    cache_hits: params.visionAudit?.cache_hits || 0,
  };
}

/**
 * Plain-Spanish QA gate for rendered 4:5 Flyers & Carousels (never blind qa_score=100).
 */
export function evaluateFlyerQaGate(params: {
  brief: Record<string, any>;
  brandKit: { name?: string | null; default_cta?: string | null; default_avoid_terms?: string[] | null } | null;
  outputUrls: string[];
  imageChecks: Array<{ url: string; ok: boolean; bytes: number; contentType: string }>;
  visionResult?: { evaluated: boolean; approved: boolean; score: number | null; blocking_es: string[]; warnings_es: string[] } | null;
}): SpanishQaGateResult {
  const checks: Array<{ id: string; label: string; ok: boolean; detail: string }> = [];
  const blocking: string[] = [];
  const warnings: string[] = [];
  let score = 100;

  const hasOutputs = params.outputUrls.length > 0;
  const validImages = params.imageChecks.filter((c) => c.ok && c.bytes >= 12_000);
  const allImagesValid = hasOutputs && validImages.length === params.imageChecks.length && params.imageChecks.length > 0;
  checks.push({
    id: 'flyer_image_integrity',
    label: 'Imagen HD exportada y legible',
    ok: allImagesValid,
    detail: allImagesValid
      ? `${validImages.length} archivo(s) HD (${Math.round((validImages[0]?.bytes || 0) / 1024)} KB)`
      : 'Archivo dañado o incompleto',
  });
  if (!allImagesValid) {
    score -= 40;
    blocking.push('La imagen del flyer no se exportó correctamente o quedó vacía. Intenta generar nuevamente.');
  }

  const headline = String(params.brief?.headline || '').trim();
  const hasHeadline = headline.length >= 4;
  checks.push({
    id: 'flyer_headline',
    label: 'Titular principal presente',
    ok: hasHeadline,
    detail: hasHeadline ? `${headline.length} caracteres` : 'Sin titular',
  });
  if (!hasHeadline) {
    score -= 25;
    blocking.push('El flyer no tiene titular principal definido.');
  }

  const cta = String(params.brief?.cta || params.brandKit?.default_cta || '').trim();
  const hasCta = cta.length >= 4;
  checks.push({
    id: 'flyer_cta',
    label: 'Botón CTA exacto',
    ok: hasCta,
    detail: hasCta ? cta : 'Sin llamado a la acción',
  });
  if (!hasCta) {
    score -= 20;
    blocking.push('Falta el texto del llamado a la acción (CTA) en el flyer.');
  }

  if (params.visionResult?.evaluated) {
    const vOk = params.visionResult.approved;
    checks.push({
      id: 'flyer_vision_audit',
      label: 'Inspección visual automática del flyer',
      ok: vOk,
      detail: vOk
        ? `Aprobado (${params.visionResult.score ?? 92}/100)`
        : params.visionResult.blocking_es[0] || 'Detectó un defecto visual',
    });
    if (!vOk) {
      blocking.push(...params.visionResult.blocking_es);
    }
    warnings.push(...params.visionResult.warnings_es);
    if (typeof params.visionResult.score === 'number') {
      score = Math.round(score * 0.65 + params.visionResult.score * 0.35);
    }
  }

  const flyerBrandName = String(params.brandKit?.name || '').trim();
  const flyerBrandDrift = detectBrandNameDrift(
    [params.brief?.headline, params.brief?.subheadline, params.brief?.cta],
    flyerBrandName,
  );
  if (!flyerBrandDrift.ok) {
    checks.push({
      id: 'flyer_exact_brand_spelling',
      label: 'Nombre exacto del Brand Kit en flyer',
      ok: false,
      detail: `Mal escrito: ${flyerBrandDrift.driftedMatches.join(', ')}`,
    });
    score = Math.min(score - 18, 84);
    blocking.push(
      `El nombre de la marca aparece escrito como "${flyerBrandDrift.driftedMatches.join(', ')}" en lugar de "${flyerBrandName}".`,
    );
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const passed = blocking.length === 0 && score >= 80;
  const spanish_summary = passed
    ? `Flyer verificado (${score}/100): imagen HD íntegra, titular limpio y CTA exacto.`
    : blocking[0] || 'El flyer no superó el control de calidad automático.';

  return {
    passed,
    score,
    spanish_summary,
    blocking_reasons_es: Array.from(new Set(blocking)),
    warnings_es: Array.from(new Set(warnings)),
    checks,
  };
}

/**
 * SSRF-safe public Brand URL normalizer (Bloque 2):
 * Accepts domain ("miempresa.com") or URL ("https://www.miempresa.com/app"), blocks all private/loopback/metadata hosts.
 */
export function normalizeSafePublicBrandUrl(rawInput: string): { ok: true; url: string; domain: string } | { ok: false; error: string } {
  const raw = String(rawInput || '').trim();
  if (!raw || raw.length > 300) {
    return { ok: false, error: 'Ingresa una URL o dominio válido (ej. miempresa.com).' };
  }
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: 'La dirección web no tiene un formato válido.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Solo se permiten direcciones http o https.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || !host.includes('.')) {
    return { ok: false, error: 'Ingresa un dominio público completo (ej. miempresa.com).' };
  }
  const isPrivateHost =
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.startsWith('0.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.includes(':') ||
    host === 'metadata.google.internal';
  if (isPrivateHost) {
    return { ok: false, error: 'Por seguridad no se permiten direcciones privadas o locales.' };
  }
  const domain = host.replace(/^www\./, '');
  return { ok: true, url: parsed.toString(), domain };
}

function isChromaticBrandHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Ignore near-white, near-black, and neutral grays so we detect actual brand colors
  return delta >= 28 && lum >= 0.08 && lum <= 0.88;
}

function resolveAbsUrl(candidate: string, baseUrl: string): string | null {
  const c = String(candidate || '').trim();
  if (!c || c.startsWith('data:') || c.startsWith('javascript:') || c.startsWith('mailto:')) return null;
  try {
    const u = new URL(c, baseUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export interface ParsedBrandUrlSignals {
  name: string;
  tagline: string;
  website_domain: string;
  logo_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  accent_color: string | null;
  product_image_urls: Array<{ url: string; label: string }>;
}

/**
 * Pure HTML parser for Brand Kit auto-fill from any public website (ZERO hardcoded brands!).
 */
export function parseBrandSignalsFromHtml(html: string, baseUrl: string): ParsedBrandUrlSignals {
  const src = String(html || '');
  const domain = (() => {
    try {
      return new URL(baseUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  })();

  const decodeEntities = (s: string) =>
    String(s || '')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();

  const getMeta = (attr: string, value: string): string => {
    const rx1 = new RegExp(`<meta[^>]*\\b${attr}=["']${value}["'][^>]*\\bcontent=["']([^"']+)["']`, 'i');
    const rx2 = new RegExp(`<meta[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b${attr}=["']${value}["']`, 'i');
    return decodeEntities(src.match(rx1)?.[1] || src.match(rx2)?.[1] || '');
  };

  const titleRaw = decodeEntities(src.match(/<title[^>]*>([^<]{1,180})<\/title>/i)?.[1] || '');
  const ogSiteName = getMeta('property', 'og:site_name') || getMeta('name', 'application-name');
  const titleHead = titleRaw.split(/\s*[|—–·:-]\s*/)[0]?.trim() || '';
  const fallbackDomainName = domain
    ? domain.split('.')[0].replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : '';
  const name = (ogSiteName || titleHead || fallbackDomainName).slice(0, 48);

  const tagline = (
    getMeta('name', 'description') ||
    getMeta('property', 'og:description') ||
    (titleRaw.includes('—') || titleRaw.includes('|') ? titleRaw.split(/\s*[|—–]\s*/).slice(1).join(' · ').trim() : '')
  ).slice(0, 140);

  // Colors: theme-color first, then CSS custom properties & chromatic hex frequency
  const themeColor = getMeta('name', 'theme-color');
  const colorScores = new Map<string, number>();
  const addHex = (rawHex: string, weight: number) => {
    let h = String(rawHex || '').trim().toUpperCase();
    if (/^#[0-9A-F]{3}$/.test(h)) {
      h = `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`;
    }
    if (!/^#[0-9A-F]{6}$/.test(h)) return;
    if (!isChromaticBrandHex(h)) return;
    colorScores.set(h, (colorScores.get(h) || 0) + weight);
  };
  if (themeColor) addHex(themeColor, 18);

  const cssVarRx = /--(?:[a-z0-9_-]*(?:primary|brand|accent|main|theme|secondary|navy|blue|green|red)[a-z0-9_-]*)\s*:\s*(#[0-9a-fA-F]{3,6})\b/gi;
  let vm: RegExpExecArray | null;
  while ((vm = cssVarRx.exec(src)) !== null) {
    addHex(vm[1], 10);
  }
  const allHexRx = /#[0-9a-fA-F]{6}\b/g;
  let hm: RegExpExecArray | null;
  let hexSeen = 0;
  while ((hm = allHexRx.exec(src)) !== null && hexSeen < 400) {
    hexSeen += 1;
    addHex(hm[0], 1);
  }

  const rankedColors = Array.from(colorScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([hex]) => hex);
  const primary_color = rankedColors[0] || null;
  const secondary_color = rankedColors.find((h) => h !== primary_color) || null;
  const accent_color = rankedColors.find((h) => h !== primary_color && h !== secondary_color) || null;

  // Logo & Product Screenshots discovery from <img> and <link> tags
  const logoCandidates: Array<{ url: string; score: number }> = [];
  const productImages: Array<{ url: string; label: string; score: number }> = [];
  const seenProd = new Set<string>();

  const linkRx = /<link\b[^>]*>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRx.exec(src)) !== null) {
    const tag = lm[0];
    const rel = (tag.match(/\brel=["']([^"']+)["']/i)?.[1] || '').toLowerCase();
    const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1] || '';
    const abs = resolveAbsUrl(href, baseUrl);
    if (!abs) continue;
    if (rel.includes('apple-touch-icon')) logoCandidates.push({ url: abs, score: 8 });
    else if (rel.includes('icon') && /\.(png|webp|svg)(\?|$)/i.test(abs)) logoCandidates.push({ url: abs, score: 5 });
  }

  const imgRx = /<img\b[^>]*>/gi;
  let im: RegExpExecArray | null;
  let imgCount = 0;
  while ((im = imgRx.exec(src)) !== null && imgCount < 160) {
    imgCount += 1;
    const tag = im[0];
    const rawSrc =
      tag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ||
      tag.match(/\bdata-src=["']([^"']+)["']/i)?.[1] ||
      '';
    const alt = decodeEntities(tag.match(/\balt=["']([^"']*)["']/i)?.[1] || '');
    const cls = (tag.match(/\bclass=["']([^"']*)["']/i)?.[1] || '').toLowerCase();
    const abs = resolveAbsUrl(rawSrc, baseUrl);
    if (!abs) continue;
    const low = `${abs} ${alt} ${cls}`.toLowerCase();

    if (/\b(logo|brand[-_]?mark|wordmark)\b/.test(low) && !/\b(partner|client|sponsor|payment|visa|mastercard)\b/.test(low)) {
      const bonus = /\.(png|webp)(\?|$)/i.test(abs) ? 14 : /\.svg(\?|$)/i.test(abs) ? 10 : 7;
      logoCandidates.push({ url: abs, score: bonus });
      continue;
    }

    const isRaster = /\.(png|jpe?g|webp)(\?|$)/i.test(abs) || /\/_next\/image\?/i.test(abs);
    if (!isRaster) continue;
    if (/\b(avatar|icon|favicon|badge|sprite|pixel|tracking|flag|social|facebook|instagram|twitter|linkedin|youtube)\b/.test(low)) {
      continue;
    }

    let prodScore = 0;
    if (/\b(showcase|screenshot|screen|captura|interfaz|dashboard|panel|mando|app|ios|android|mobile|desk|desktop|ui|preview|demo|feature|producto|platform|plataforma|software|portal)\b/.test(low)) {
      prodScore += 12;
    }
    if (/\b(hero|vista|modulo|agenda|calendar|chat|asistencia|reporte|inventario|factur|venta|lote)\b/.test(low)) {
      prodScore += 6;
    }
    if (prodScore >= 10 && !seenProd.has(abs)) {
      seenProd.add(abs);
      const fileSlug = abs
        .split('?')[0]
        .split('/')
        .pop()
        ?.replace(/\.(png|jpe?g|webp)$/i, '')
        .replace(/[-_]+/g, ' ') || 'Captura web';
      productImages.push({
        url: abs,
        label: (alt || fileSlug).slice(0, 56),
        score: prodScore,
      });
    }
  }

  logoCandidates.sort((a, b) => b.score - a.score);
  productImages.sort((a, b) => b.score - a.score);

  return {
    name,
    tagline,
    website_domain: domain,
    logo_url: logoCandidates[0]?.url || null,
    primary_color,
    secondary_color,
    accent_color,
    product_image_urls: productImages.slice(0, 6).map(({ url, label }) => ({ url, label })),
  };
}

export interface VerifiedVisualShot {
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

/**
 * Bloque 3 (Tomas Primero): Builds diverse, avoid-safe search queries from the user's topic + Brand Kit
 * BEFORE any script is written, so Pexels & Pixabay return clean real-people footage for any industry.
 */
export function buildShotsFirstTopicQueries(params: {
  topic: string;
  objective?: string;
  extraNotes?: string;
  industry: string;
  brandVisualKeywords?: string[];
  avoidTerms?: string[];
  strictHispanicOnly?: boolean;
}): string[] {
  const avoid = params.avoidTerms || [];
  const effInd = resolveEffectiveVisualIndustry(params.industry || 'business', avoid);
  const normTopic = stripNegativeClauses(`${params.topic || ''} ${params.objective || ''}`)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const raw: string[] = [];

  // 1) Action- & niche-anchored universal English queries (concise 2-3 words, NEVER poisoned by "hispanic"
  //    in the search string so Pixabay/Pexels return 20-100+ real hits while Vision enforces casting!)
  const UNIVERSAL_TOPIC_VISUALS: Array<[RegExp, string[]]> = [
    [/\b(hotel|hospedaje|turismo|viaje|viajes|vacaciones|resort|aeropuerto|playa)\b/, ['hotel reception smiling', 'travel couple smiling', 'tourist family vacation']],
    [/\b(seguro|seguros|poliza|aseguradora|proteccion\s+familiar|patrimonio)\b/, ['happy family home', 'advisor couple meeting', 'family smiling together']],
    [/\b(panaderia|pasteleria|reposteria|cafe|cafeteria|barista|postres|pan\s+artesanal)\b/, ['baker kitchen smiling', 'barista coffee smiling', 'bakery customer smiling']],
    [/\b(floristeria|flores|arreglos\s+florales|boda|bodas|evento|eventos|catering|banquete)\b/, ['florist flower shop', 'event guests smiling', 'celebration friends dinner']],
    [/\b(envio|envios|paqueteria|mensajeria|delivery|transporte|mudanza|flete|flota)\b/, ['delivery driver package', 'logistics worker tablet', 'customer receiving package']],
    [/\b(agencia|marketing|publicidad|redes\s+sociales|diseno|branding|fotografia|video)\b/, ['creative team laptop', 'marketing meeting smiling', 'designer working studio']],
    [/\b(plomeria|electricista|aire\s+acondicionado|limpieza|jardineria|mantenimiento\s+del\s+hogar|panel(?:es)?\s+solares?)\b/, ['technician home repair', 'worker smiling home', 'engineer solar panels']],
    [/\b(farmacia|medicamentos|optica|lentes|psicolog|terapia|fisioterapia|nutricion)\b/, ['pharmacist smiling customer', 'therapist patient talking', 'doctor smiling clinic']],
    [/\b(mensaje|sms|whatsapp|celular|telefono|notificacion|confirmacion|chat|llamada|qr|codigo|escan)\b/, ['woman smartphone smiling', 'person checking phone', 'man smartphone smiling']],
    [/\b(visitante|bienvenida|registro|asistencia|entrada|culto|servicio|reporte|datos|panel|tablero)\b/, ['people greeting smiling', 'man laptop office', 'friends talking smiling']],
    [/\b(equipo|voluntari|turno|coordin|reunion|organiza|lider)\b/, ['team meeting laptop', 'colleagues smiling office']],
  ];
  for (const [rx, qs] of UNIVERSAL_TOPIC_VISUALS) {
    if (rx.test(normTopic)) raw.push(...qs);
  }

  // 2) Industry-native diverse concise queries (2-3 words for high Pixabay & Pexels hit rate across ALL sectors)
  const byIndustry: Record<string, string[]> = {
    dental: [
      'woman smiling teeth',
      'dentist patient clinic',
      'happy smile portrait',
      'doctor talking patient',
      'dental clinic smiling',
    ],
    health: [
      'doctor patient clinic',
      'nurse tablet hospital',
      'happy patient doctor',
      'medical consultation smiling',
    ],
    consulting: [
      'team meeting laptop',
      'executive laptop office',
      'colleagues talking office',
      'business leader smiling',
      'office teamwork laptop',
    ],
    accounting: [
      'accountant laptop office',
      'businesswoman laptop desk',
      'finance meeting laptop',
      'executive smiling office',
    ],
    church: [
      'friends greeting smiling',
      'people talking smiling',
      'community volunteers smiling',
      'man smartphone smiling',
      'team meeting laptop',
      'happy family smiling',
    ],
    restaurant: [
      'chef cooking kitchen',
      'waiter serving customer',
      'friends dining restaurant',
      'restaurant team smiling',
    ],
    retail: [
      'shop owner customer',
      'cashier tablet store',
      'customer shopping smiling',
      'boutique store owner',
    ],
    warehouse: [
      'warehouse worker tablet',
      'logistics worker boxes',
      'supervisor warehouse smiling',
    ],
    real_estate: [
      'real estate agent',
      'couple new house',
      'family smiling home',
      'architect house plans',
    ],
    automotive: [
      'mechanic car garage',
      'auto technician car',
      'happy driver keys',
    ],
    education: [
      'teacher students classroom',
      'students studying laptop',
      'mentor laptop smiling',
    ],
    beauty: [
      'hair stylist salon',
      'woman skincare spa',
      'beauty salon smiling',
    ],
    fitness: [
      'fitness trainer gym',
      'people gym workout',
      'athlete smiling gym',
    ],
    legal: [
      'lawyer client office',
      'attorney laptop desk',
      'business handshake office',
    ],
    veterinary: [
      'veterinarian dog clinic',
      'pet owner dog',
      'vet smiling puppy',
    ],
    construction: [
      'architect blueprint site',
      'engineers tablet construction',
      'builder smiling helmet',
    ],
    business: [
      'team meeting laptop',
      'woman smartphone smiling',
      'colleagues tablet office',
      'professional smiling office',
      'office teamwork laptop',
    ],
  };

  raw.push(...(byIndustry[effInd] || byIndustry.business));

  // 3) Include sanitized Brand Kit visual keywords if provided
  for (const kw of (params.brandVisualKeywords || []).slice(0, 2)) {
    const cleanKw = String(kw || '').trim();
    if (cleanKw.length >= 4) raw.push(cleanKw);
  }

  // 4) Optional supplementary LATAM casting hint at the END (great for Pexels without starving Pixabay!)
  if (params.strictHispanicOnly) {
    raw.push('latina woman smiling', 'latino man smiling');
  }

  return Array.from(
    new Set(
      raw
        .map((q) => sanitizeStockQueryAgainstAvoid(q, avoid, effInd, params.brandVisualKeywords))
        .filter((q) => q.length >= 4),
    ),
  ).slice(0, 8);
}

/**
 * Bloque 3: Deterministically assigns verified unique shots to Scene 1..N BEFORE script writing.
 * Guarantees ZERO duplicate clip_keys, honors user overrides, and reserves product capture slot(s) when relevant.
 */
export function assignVerifiedShotsToSlots(params: {
  sceneCount: number;
  verifiedClips: VerifiedVisualShot[];
  productCaptures: VerifiedVisualShot[];
  includeProductCapture: boolean;
  sceneMediaOverrides?: Array<{ slot: any; url: string; media_type: 'image' | 'video'; label?: string; thumbnail_url?: string }>;
}): {
  assigned: Array<{ scene_index: number; shot: VerifiedVisualShot }>;
  alternatives: VerifiedVisualShot[];
} {
  const total = Math.max(3, Math.min(14, params.sceneCount));
  const usedKeys = new Set<string>();
  const usedUrls = new Set<string>();
  const sceneSlotByIndex = new Map<number, VerifiedVisualShot>();

  // 1) Explicit user slot overrides ALWAYS win
  for (const ov of params.sceneMediaOverrides || []) {
    if (!ov?.url) continue;
    let targetIdx: number | null = null;
    if (typeof ov.slot === 'number' && ov.slot >= 1 && ov.slot <= total) targetIdx = ov.slot;
    else if (ov.slot === 'opening') targetIdx = 1;
    else if (ov.slot === 'closing') targetIdx = total;
    else if (ov.slot === 'development') targetIdx = Math.min(total - 1, Math.max(2, Math.floor(total / 2)));
    else if (/^\d+$/.test(String(ov.slot || ''))) {
      const n = Number(ov.slot);
      if (n >= 1 && n <= total) targetIdx = n;
    }
    if (targetIdx && !sceneSlotByIndex.has(targetIdx)) {
      const ovShot: VerifiedVisualShot = {
        shot_id: `override_s${targetIdx}`,
        clip_key: `url:${ov.url}`,
        provider: 'brand_media',
        media_type: ov.media_type === 'video' ? 'video' : 'image',
        url: ov.url,
        thumbnail_url: ov.thumbnail_url || ov.url,
        label: ov.label || 'Recurso elegido por ti',
        what_is_seen_es: ov.label || 'Recurso visual elegido directamente por el usuario',
        suggested_role: targetIdx === 1 ? 'opening' : targetIdx === total ? 'outcome' : 'solution',
        is_product_capture: ov.media_type === 'image',
      };
      sceneSlotByIndex.set(targetIdx, ovShot);
      usedKeys.add(ovShot.clip_key);
      usedUrls.add(ovShot.url);
    }
  }

  // 2) Product capture slot(s): Scene 3 (solution/demo) on 15s, plus a 2nd capture on 30s/60s/120s when available
  const cleanCaptures = (params.productCaptures || []).filter((c) => c.url && !usedUrls.has(c.url));
  if (params.includeProductCapture && cleanCaptures.length > 0) {
    const primaryDemoSlot = Math.min(total - 1, 3);
    if (!sceneSlotByIndex.has(primaryDemoSlot)) {
      const cap = cleanCaptures[0];
      sceneSlotByIndex.set(primaryDemoSlot, cap);
      usedKeys.add(cap.clip_key);
      usedUrls.add(cap.url);
    }
    if (total >= 7 && cleanCaptures.length >= 2) {
      const secondDemoSlot = Math.min(total - 1, 5);
      if (!sceneSlotByIndex.has(secondDemoSlot)) {
        const cap2 = cleanCaptures[1];
        sceneSlotByIndex.set(secondDemoSlot, cap2);
        usedKeys.add(cap2.clip_key);
        usedUrls.add(cap2.url);
      }
    }
  }

  // 3) Role-prioritized filling of remaining slots with unique Vision-verified clips
  const available = (params.verifiedClips || []).filter(
    (c) => c.url && !usedKeys.has(c.clip_key) && !usedUrls.has(c.url),
  );
  const pickByPreferredRoles = (roles: Array<VerifiedVisualShot['suggested_role']>): VerifiedVisualShot | null => {
    for (const r of roles) {
      const idx = available.findIndex((c) => c.suggested_role === r && !usedKeys.has(c.clip_key) && !usedUrls.has(c.url));
      if (idx >= 0) {
        const [picked] = available.splice(idx, 1);
        usedKeys.add(picked.clip_key);
        usedUrls.add(picked.url);
        return picked;
      }
    }
    while (available.length > 0) {
      const picked = available.shift()!;
      if (usedKeys.has(picked.clip_key) || usedUrls.has(picked.url)) continue;
      usedKeys.add(picked.clip_key);
      usedUrls.add(picked.url);
      return picked;
    }
    return null;
  };

  for (let sIdx = 1; sIdx <= total; sIdx++) {
    if (sceneSlotByIndex.has(sIdx)) continue;
    const pref: Array<VerifiedVisualShot['suggested_role']> =
      sIdx === 1
        ? ['opening', 'pain', 'general', 'solution', 'outcome']
        : sIdx === 2
          ? ['pain', 'opening', 'general', 'solution', 'outcome']
          : sIdx === total
            ? ['outcome', 'solution', 'general', 'opening']
            : ['solution', 'general', 'outcome', 'opening', 'pain'];
    const picked = pickByPreferredRoles(pref);
    if (picked) sceneSlotByIndex.set(sIdx, picked);
  }

  // 4) If any middle slot STILL has no stock clip AND the Brand Kit has additional unique real product captures,
  //    fill it with a distinct real product capture (NEVER duplicate URLs and NEVER leave a middle scene empty!).
  if (params.includeProductCapture && cleanCaptures.length > 0) {
    for (let sIdx = 2; sIdx <= total; sIdx++) {
      if (sceneSlotByIndex.has(sIdx)) continue;
      const unusedCap = cleanCaptures.find((c) => !usedUrls.has(c.url) && !usedKeys.has(c.clip_key));
      if (!unusedCap) break;
      sceneSlotByIndex.set(sIdx, unusedCap);
      usedKeys.add(unusedCap.clip_key);
      usedUrls.add(unusedCap.url);
    }
  }

  const assigned: Array<{ scene_index: number; shot: VerifiedVisualShot }> = [];
  for (let sIdx = 1; sIdx <= total; sIdx++) {
    const shot = sceneSlotByIndex.get(sIdx);
    if (shot) assigned.push({ scene_index: sIdx, shot });
  }

  const alternatives: VerifiedVisualShot[] = [
    ...available,
    ...cleanCaptures.filter((c) => !usedUrls.has(c.url)),
  ].slice(0, 18);

  return { assigned, alternatives };
}
