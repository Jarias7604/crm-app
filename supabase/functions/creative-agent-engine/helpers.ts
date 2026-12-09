// Pure, zero-dependency domain helpers for CRM Creative Agent SaaS
// Shared between Edge Function runtime (Deno) and automated regression tests (Node).

export type CreativeFormat = 'brief_copy' | 'flyer_4_5' | 'carousel_4_5' | 'reel_9_16';
export type ReelVoiceEngine = 'edge_tts' | 'elevenlabs';
export type ReelVisualStyle = 'executive_focus_reel' | 'glass_cards_reel' | 'cinema_kpi_reel';
export type ReelMusicMood = 'auto' | 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
export type ReelDurationSeconds = 15 | 30 | 60 | 120;
export type TalentRegion = 'latam' | 'international';
export type LogoPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right';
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
  reel_9_16:    { credits: 10, estUsd: 0.25, label: 'Reel 9:16 HD (30 s)',      dimensions: '1080 × 1920 px' },
};

// Super Admin ONLY pricing reference (20% more competitive for El Salvador / LATAM SMB market)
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
    name: 'Interno (Arias Group)',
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

export interface BrandKitLike {
  name: string;
  primary_color?: string | null;
  secondary_color?: string | null;
  accent_color?: string | null;
  logo_url?: string | null;
  logo_white_url?: string | null;
  tone?: string | null;
  audience_address?: string | null;
  default_cta?: string | null;
  privacy_guard_enabled?: boolean | null;
  tagline?: string | null;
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
      visual_cue: string;
      video_search_query?: string;
    }>;
  };
  duration_seconds?: ReelDurationSeconds;
  talent_region?: TalentRegion;
  logo_position?: LogoPosition;
  logo_scale?: number;
  reel_style?: ReelVisualStyle;
  voice_engine?: ReelVoiceEngine;
  voice_id?: string;
  voice_speed?: number;
  music_mood?: ReelMusicMood;
  background_image_url?: string | null;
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
  // Always fix deformed Iclesia casing (e.g. "iClesia" / "iClesia AI" -> "Iclesia", "iClesia.ai" -> "iclesia.ai")
  out = out.replace(/\biclesia\.ai\b/gi, 'iclesia.ai');
  out = out.replace(/\biclesia\s+ai\b/gi, 'Iclesia');
  out = out.replace(/(^|[^.])\biclesia\b(?!\.ai)/gi, (_m, prefix: string) => {
    return `${prefix}Iclesia`;
  });
  const cleanBrand = String(brandName || '').replace(/™|®/g, '').trim();
  if (
    cleanBrand.length >= 3 &&
    cleanBrand.toLowerCase() !== 'general' &&
    !cleanBrand.toLowerCase().includes('iclesia')
  ) {
    const escaped = cleanBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`\\b${escaped}\\b`, 'gi');
    out = out.replace(rx, (match) => (match === match.toUpperCase() ? match : cleanBrand));
  }
  return out;
}

export function truncateWholeWords(text: string, maxLen: number, ellipsis = ''): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const budget = Math.max(4, maxLen - ellipsis.length);
  const sliced = clean.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(budget * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,:;.\-–—]+$/, '').trim()}${ellipsis}`;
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

  const cleanBrandName =
    brandKit.name && brandKit.name.trim().toLowerCase() !== 'general'
      ? brandKit.name.trim()
      : 'Arias CRM';

  const headline = cleanStr(raw.headline || cleanBrandName, 58);
  const subheadline = cleanStr(raw.subheadline || brandKit.tagline || '', 130);
  const kicker = cleanStr(
    raw.kicker && raw.kicker.trim().toLowerCase() !== 'general' ? raw.kicker : cleanBrandName.toUpperCase(),
    44,
  );
  const cta = cleanStr(raw.cta || brandKit.default_cta || 'Solicite una demo', 42);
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
  const maxDurationS = targetDurS === 120 ? 132 : targetDurS === 60 ? 68 : targetDurS === 30 ? 34 : 26;
  const maxSceneChars = targetDurS >= 60 ? 185 : 118;
  const reel_script = raw.reel_script
    ? {
        voice_locale: raw.reel_script.voice_locale || 'es-GT-AndresNeural',
        estimated_duration_s: Math.min(maxDurationS, Math.max(15, Number(raw.reel_script.estimated_duration_s) || targetDurS)),
        hook_overlay: [
          cleanStr(raw.reel_script.hook_overlay?.[0] || truncateWholeWords(headline, 24), 28),
          cleanStr(raw.reel_script.hook_overlay?.[1] || truncateWholeWords(cta, 24), 28),
        ] as [string, string],
        scenes: (raw.reel_script.scenes || []).slice(0, maxReelScenes).map((sc, idx) => ({
          index: idx + 1,
          narration: cleanStr(sc.narration, maxSceneChars),
          visual_cue: cleanStr(sc.visual_cue, 120),
          ...(sc.video_search_query ? { video_search_query: cleanStr(sc.video_search_query, 80) } : {}),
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
    ...(raw.duration_seconds ? { duration_seconds: raw.duration_seconds } : {}),
    ...(raw.talent_region ? { talent_region: raw.talent_region } : {}),
    ...(raw.logo_position ? { logo_position: raw.logo_position } : {}),
    ...(typeof raw.logo_scale === 'number' ? { logo_scale: Math.max(0.75, Math.min(1.8, raw.logo_scale)) } : {}),
    ...(raw.reel_style ? { reel_style: raw.reel_style } : {}),
    ...(raw.voice_engine ? { voice_engine: raw.voice_engine } : {}),
    ...(raw.voice_id ? { voice_id: raw.voice_id } : {}),
    ...(typeof raw.voice_speed === 'number' ? { voice_speed: Math.max(0.85, Math.min(1.15, Number(raw.voice_speed))) } : {}),
    ...(raw.music_mood ? { music_mood: raw.music_mood } : {}),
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
      ok: brief.cta.length >= 6 && brief.cta.length <= 42,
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

export function buildFallbackCreativeBrief(
  topic: string,
  objective: string,
  format: CreativeFormat,
  brandKit: BrandKitLike,
  durationSeconds: ReelDurationSeconds = 15,
): CreativeBriefPayload {
  const rawBrand = String(brandKit.name || '').trim();
  const brand = !rawBrand || rawBrand.toLowerCase() === 'general' ? 'Arias CRM' : rawBrand;
  const cleanTopic = String(topic || 'Tome el control de su negocio').trim();
  const cta = brandKit.default_cta || 'Solicite una demo';
  const addr = brandKit.audience_address || 'usted';
  const pronoun = addr === 'tu' ? 'tu empresa' : addr === 'vos' ? 'tu negocio' : 'su empresa';

  const headline = truncateWholeWords(cleanTopic, 44);
  const subheadline = `Centralice la operación de ${pronoun} con ${brand} y obtenga control real cada día.`;
  const bullets = [
    'Control en tiempo real',
    'Menos errores manuales',
    'Acompañamiento local',
  ];

  const social_caption =
    `${headline}\n\n` +
    `Con ${brand}, transforme la operación diaria de ${pronoun}: procesos ordenados, cifras claras al instante y resultados medibles.\n\n` +
    `${cta}. Imagen ilustrativa.\n\n` +
    `#${brand.replace(/[^a-zA-Z0-9]/g, '')} #EmpresasSV #ElSalvador #Crecimiento`;

  const base: CreativeBriefPayload = {
    headline,
    subheadline,
    kicker: brand.toUpperCase(),
    bullets,
    cta,
    social_caption,
    hashtags: [`#${brand.replace(/[^a-zA-Z0-9]/g, '')}`, '#EmpresasSV', '#ElSalvador', '#Productividad'],
    meta_ad_headline: truncateWholeWords(`${truncateWholeWords(headline, 26)} — ${brand}`, 40),
    meta_ad_primary_text: social_caption,
    layout_variant: format === 'carousel_4_5' ? 'editorial_cards' : 'hero_split',
  };

  if (format === 'carousel_4_5') {
    base.slides = [
      {
        slide_number: 1,
        kicker: brand.toUpperCase(),
        headline,
        body: `Descubra cómo ${brand} elimina el desorden operativo desde el primer día.`,
        highlight: 'Deslice para ver cómo funciona →',
      },
      {
        slide_number: 2,
        kicker: 'EL PROBLEMA ACTUAL',
        headline: 'Procesos manuales frenan sus ventas',
        body: 'Hojas sueltas, demoras y falta de visibilidad cuestan dinero cada semana.',
        highlight: 'Recupere el control hoy',
      },
      {
        slide_number: 3,
        kicker: 'LA SOLUCIÓN INTEGRADA',
        headline: 'Todo conectado en una sola plataforma',
        body: 'Operación, reportes en vivo y seguimiento automatizado sin doble trabajo.',
        highlight: 'Cifras claras en 1 clic',
      },
      {
        slide_number: 4,
        kicker: 'EMPIECE HOY',
        headline: `Dé el siguiente paso con ${brand}`,
        body: `Implementación guiada y soporte real para el equipo de ${pronoun}.`,
        highlight: cta,
      },
    ];
  }

  if (format === 'reel_9_16') {
    const shortHook = truncateWholeWords(headline, 26);
    const is30s = durationSeconds === 30;
    base.duration_seconds = is30s ? 30 : 15;
    base.reel_script = {
      voice_locale: 'es-GT-AndresNeural',
      estimated_duration_s: is30s ? 30 : 19,
      hook_overlay: [shortHook.toUpperCase(), brand.toUpperCase().slice(0, 22)],
      scenes: is30s
        ? [
            {
              index: 1,
              narration: `${shortHook}.`,
              visual_cue: 'Apertura luminosa con equipo hispano en movimiento.',
            },
            {
              index: 2,
              narration: `Hoy muchos negocios pierden horas y ventas por operar con procesos sueltos y sin visibilidad.`,
              visual_cue: 'Toma dinámica de oficina moderna con luz natural.',
            },
            {
              index: 3,
              narration: `Con ${brand}, centraliza la operación diaria de ${pronoun} en una sola plataforma en vivo.`,
              visual_cue: 'Transición brillante hacia tablero ejecutivo 3D.',
            },
            {
              index: 4,
              narration: `Revise indicadores clave al instante y tome decisiones claras sin esperar al cierre del mes.`,
              visual_cue: 'Zoom con caja de enfoque sobre KPIs en tiempo real.',
            },
            {
              index: 5,
              narration: `Automatice tareas repetitivas, elimine errores manuales y mantenga a todo su equipo conectado.`,
              visual_cue: 'Tarjetas de ventajas con íconos vectoriales y enfoque.',
            },
            {
              index: 6,
              narration: `Empresas en toda la región ya ahorran tiempo y hacen crecer sus resultados cada semana.`,
              visual_cue: 'Profesionales hispanos sonriendo viendo crecimiento.',
            },
            {
              index: 7,
              narration: `Dé el siguiente paso con ${brand}. ${cta} hoy mismo.`,
              visual_cue: 'Cierre comercial luminoso con logo oficial y botón CTA.',
            },
          ]
        : [
            {
              index: 1,
              narration: `${shortHook}.`,
              visual_cue: 'Toma comercial vertical de persona real sonriendo en movimiento.',
            },
            {
              index: 2,
              narration: `¿Cómo llevar el control real de ${pronoun} sin perder tiempo en procesos manuales?`,
              visual_cue: 'Tarjeta traslúcida sobre escena real de operación en movimiento.',
            },
            {
              index: 3,
              narration: `Con ${brand}, todo se integra en vivo con orden, rapidez y cero errores.`,
              visual_cue: 'Tarjeta traslúcida sobre equipo trabajando con resultados claros.',
            },
            {
              index: 4,
              narration: `Descubre ${brand}. ${cta} hoy mismo.`,
              visual_cue: 'Cierre en movimiento con logo oficial y botón CTA brillante.',
            },
          ],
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
  const alertEmail = String(row?.alert_email || 'jimmy@ariasdefense.com').trim();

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
  if (/\b(iglesia|iclesia|church|pastor|pastores|pastoral|ministerio|culto|diezmo|parroquia|cristian[ao]?|congregaci[oó]n)\b/.test(hay)) {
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
  if (/\b(contab\w*|contador\w*|dte|hacienda|factura\w*|impuesto\w*|fiscal\w*|finanz\w*|cobro\w*|cobranza\w*|liquidez|efectivo|cartera|abogad\w*|legal|inmobil\w*|seguro\w*)\b/.test(hay)) {
    return ['office', 'meeting', 'teamwork', 'business', 'smiling'];
  }
  if (/\b(gimnasio|fitness|deporte\w*|entren\w*|escuela|academ\w*|colegio|curso\w*|educac\w*)\b/.test(hay)) {
    return ['teamwork', 'community', 'office', 'smiling', 'family'];
  }
  return ['office', 'store', 'teamwork', 'meeting', 'smiling'];
}

function inferPureVisualEnvironment(topic: string, brandName = '', tagline = ''): string {
  const hay = `${topic} ${brandName} ${tagline}`.toLowerCase();
  if (/\b(iglesia|iclesia|church|pastor|pastores|pastoral|ministerio|culto|diezmo|parroquia|cristian[ao]?|congregaci[oó]n)\b/.test(hay)) {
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
    .replace(/\b(ad|ads|poster|flyer|banner|headline|title|text|logo|watermark|brand|caption|slogan|erp|crm|dte)\b/gi, '')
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

// Spanish Commercial TTS Phonetic Normalizer (prevents mispronunciation of brands, acronyms & symbols in ElevenLabs & Edge-TTS!)
export function formatScriptForSpanishTts(text: string): string {
  return String(text || '')
    .replace(/\biclesia\.ai\b/gi, 'Íklesia punto a i')
    .replace(/\biclesia\b/gi, 'Íklesia')
    .replace(/\bARIAS\s+ERP\b/gi, 'Arias e erre pe')
    .replace(/\bARIAS\s+CRM\b/gi, 'Arias ce erre eme')
    .replace(/\bERP\b/g, 'e erre pe')
    .replace(/\bCRM\b/g, 'ce erre eme')
    .replace(/\bDTE\b/g, 'de te e')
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
  explicitVoiceSpeed?: number | null;
  topic?: string;
  brandName?: string;
  tagline?: string;
  tone?: string;
}): CommercialVoiceProfile {
  const explicit = String(params.explicitVoiceId || '').trim();
  const loc = (explicit || String(params.voiceLocale || 'es-SV-RodrigoNeural')).toLowerCase();
  const hay = `${params.topic || ''} ${params.brandName || ''} ${params.tagline || ''}`.toLowerCase();
  const isChurchOrCommunity = /iglesia|iclesia|church|pastor|ministerio|comunidad|culto|diezmo|fe|familia/.test(hay);
  const isHealthOrEdu = /clinic|medic|doctor|dental|dentist|farmacia|salud|escuela|academ|educac/.test(hay);
  const isRetailOrFood = /tienda|restaur|cafe|café|cocina|comida|boutique|panader|reposter/.test(hay);

  let openaiVoice: CommercialVoiceProfile['openaiVoice'] = 'ash';
  let elKey: keyof typeof NATIVE_LATAM_ELEVENLABS_VOICES = 'fernando_latam';
  let nativeEdgeVoice: CommercialVoiceProfile['nativeEdgeVoice'] = 'es-SV-RodrigoNeural';

  if (NATIVE_LATAM_ELEVENLABS_VOICES[explicit]) {
    elKey = explicit as keyof typeof NATIVE_LATAM_ELEVENLABS_VOICES;
    nativeEdgeVoice = NATIVE_LATAM_ELEVENLABS_VOICES[elKey].isFemale ? 'es-MX-DaliaNeural' : 'es-SV-RodrigoNeural';
    openaiVoice = NATIVE_LATAM_ELEVENLABS_VOICES[elKey].isFemale ? 'coral' : 'ash';
  } else if (loc.includes('marta') || loc.includes('lorena') || loc.includes('cristina') || loc.includes('coral')) {
    openaiVoice = 'coral';
    elKey = 'cristina_latam';
    nativeEdgeVoice = 'es-MX-DaliaNeural';
  } else if (loc.includes('dalia') || loc.includes('paloma') || loc.includes('lina') || loc.includes('ava') || loc.includes('nova')) {
    openaiVoice = 'nova';
    elKey = 'lina_co';
    nativeEdgeVoice = 'es-MX-DaliaNeural';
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
    nativeEdgeVoice = 'es-SV-RodrigoNeural';
  }

  const elSpec = NATIVE_LATAM_ELEVENLABS_VOICES[elKey];
  const explicitMood = String(params.explicitMusicMood || '').trim().toLowerCase();
  const validMoods = ['corporate_pop', 'upbeat_acoustic', 'warm_inspiring', 'clean_piano'];
  const musicMood: CommercialVoiceProfile['musicMood'] = validMoods.includes(explicitMood)
    ? (explicitMood as CommercialVoiceProfile['musicMood'])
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
    // CRITICAL (Claude assemble_ic.py rule): ALWAYS keep the EXACT original script words for subtitles
    // and borrow ONLY timestamps from Whisper so ASR NEVER corrupts brand names (e.g. "Iclesia" -> "Iglesia")!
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
  /\b(ai[\s-]?generated|artificial intelligence|midjourney|dall-?e|illustration|vector|clipart|cartoon|anime|3d[\s-]?render|drawing|sketch|comic|painting|watercolor|digital[\s-]?art|silhouette|wallpaper|abstract|icon|logo|mockup|template|graphic|cgi|render|fantasy|sci-?fi|robot|cyberpunk|neon|fractal|background[\s-]?pattern)\b/i;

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
  return true;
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
  const bestUrl = String(hit.videos?.large?.url || hit.videos?.medium?.url || '').trim();
  return bestUrl.startsWith('https://');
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

  const hay = `${topic} ${brandName} ${tagline}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(iglesia|iclesia|church|pastor|pastores|pastoral|ministerio|culto|diezmo|parroquia|congregacion|cristian[ao]?)\b/.test(hay)) {
    if (/\b(nino|ninos|infantil|escuela|hijos|padres)\b/.test(hay)) return 'children family smiling church community';
    if (/\b(alabanza|musica|adoracion|culto|domingo)\b/.test(hay)) return 'church worship community smiling people';
    return 'church community welcoming families smiling';
  }
  if (/\b(dental|dentista|odont\w*|ortodoncia|implante)\b/.test(hay)) return 'dentist smiling patient bright clinic';
  if (/\b(clinica|medico|medica|doctor|doctora|salud|hospital|paciente|laboratorio|farmacia)\b/.test(hay)) return 'doctor smiling patient modern clinic';
  if (/\b(inmobiliaria|bienes raices|casa|apartamento|propiedad|vivienda|hipoteca|lote)\b/.test(hay)) return 'happy couple real estate modern home';
  if (/\b(restaurante|cafe|cafeteria|cocina|chef|comida|menu|barista|panaderia|pasteleria)\b/.test(hay)) return 'smiling chef barista cafe customer';
  if (/\b(gimnasio|fitness|entrenamiento|nutricion|deporte|yoga|crossfit)\b/.test(hay)) return 'fitness coach smiling gym workout';
  if (/\b(belleza|salon|estetica|spa|peluqueria|barberia|piel|skincare)\b/.test(hay)) return 'beauty salon smiling woman bright';
  if (/\b(abogado|legal|notario|juridico|bufete)\b/.test(hay)) return 'lawyer consultation office smiling client';
  if (/\b(veterinaria|mascota|perro|gato)\b/.test(hay)) return 'veterinarian smiling happy dog clinic';
  if (/\b(taller|mecanico|auto|vehiculo|carro|llanta|repuesto)\b/.test(hay)) return 'auto mechanic smiling modern garage';
  if (/\b(academia|escuela|colegio|curso|educacion|universidad|capacitacion|diplomado)\b/.test(hay)) return 'students teacher smiling modern classroom';
  if (/\b(bodega|ferreteria|inventario|almacen|logistica|despacho|distribuidora)\b/.test(hay)) return 'warehouse manager tablet inventory smiling';
  if (/\b(tienda|pos|punto de venta|caja|comercio|boutique|retail|supermercado)\b/.test(hay)) return 'retail store owner smiling customer payment';
  if (/\b(contabilidad|contador|dte|hacienda|factura|impuesto|finanzas|cobranza|erp)\b/.test(hay)) return 'business executive smiling office laptop';
  if (/\b(marketing|agencia|redes|publicidad|crm|ventas|whatsapp|leads)\b/.test(hay)) return 'marketing team smiling modern office';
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
