// Pure, zero-dependency domain helpers for CRM Creative Agent SaaS
// Shared between Edge Function runtime (Deno) and automated regression tests (Node).

export type CreativeFormat = 'brief_copy' | 'flyer_4_5' | 'carousel_4_5' | 'reel_9_16';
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
  video_tags?: string[];
  ai_photo_provider?: 'openai_gpt_image' | 'fal_flux' | 'openai_dalle3' | 'fallback_stock' | null;
  slides?: Array<{
    slide_number: number;
    kicker: string;
    headline: string;
    body: string;
    highlight: string;
  }>;
  reel_script?: {
    voice_locale: string;
    estimated_duration_s: number;
    hook_overlay: [string, string];
    scenes: Array<{
      index: number;
      narration: string;
      visual_cue: string;
    }>;
  };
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

export function sanitizeAndScoreCreativeBrief(
  raw: CreativeBriefPayload,
  brandKit: BrandKitLike,
  format: CreativeFormat,
): { brief: CreativeBriefPayload; qa: QaReport } {
  const guardOn = brandKit.privacy_guard_enabled !== false;
  let piiRedactedCount = 0;

  const cleanStr = (s: string, maxLen: number): string => {
    const trimmed = String(s || '').replace(/\s+/g, ' ').trim();
    if (!guardOn) return trimmed.slice(0, maxLen);
    const res = stripSensitivePii(trimmed);
    piiRedactedCount += res.redactedCount;
    return res.clean.slice(0, maxLen);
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
  const cta = cleanStr(raw.cta || brandKit.default_cta || 'Solicite su demostración', 42);
  const bullets = (Array.isArray(raw.bullets) ? raw.bullets : [])
    .map((b) => cleanStr(String(b), 52))
    .filter(Boolean)
    .slice(0, 3);

  const cleanLong = (s: string): string => {
    const trimmed = String(s || '').trim();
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
      }))
    : undefined;

  const reel_script = raw.reel_script
    ? {
        voice_locale: raw.reel_script.voice_locale || 'es-GT-AndresNeural',
        estimated_duration_s: Math.min(45, Math.max(15, Number(raw.reel_script.estimated_duration_s) || 30)),
        hook_overlay: [
          cleanStr(raw.reel_script.hook_overlay?.[0] || headline.slice(0, 26), 28),
          cleanStr(raw.reel_script.hook_overlay?.[1] || cta.slice(0, 26), 28),
        ] as [string, string],
        scenes: (raw.reel_script.scenes || []).slice(0, 6).map((sc, idx) => ({
          index: idx + 1,
          narration: cleanStr(sc.narration, 175),
          visual_cue: cleanStr(sc.visual_cue, 120),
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
    ...(raw.photo_art_direction ? { photo_art_direction: cleanStr(raw.photo_art_direction, 240) } : {}),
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
): CreativeBriefPayload {
  const rawBrand = String(brandKit.name || '').trim();
  const brand = !rawBrand || rawBrand.toLowerCase() === 'general' ? 'Arias CRM' : rawBrand;
  const cleanTopic = String(topic || 'Tome el control de su negocio').trim();
  const cta = brandKit.default_cta || 'Solicite su demostración';
  const addr = brandKit.audience_address || 'usted';
  const pronoun = addr === 'tu' ? 'tu empresa' : addr === 'vos' ? 'tu negocio' : 'su empresa';

  const headline = cleanTopic.length <= 44 ? cleanTopic : `${cleanTopic.slice(0, 41)}…`;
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
    meta_ad_headline: `${headline.slice(0, 28)} — ${brand}`.slice(0, 40),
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
    base.reel_script = {
      voice_locale: 'es-GT-AndresNeural',
      estimated_duration_s: 30,
      hook_overlay: [headline.toUpperCase().slice(0, 24), brand.toUpperCase().slice(0, 22)],
      scenes: [
        {
          index: 1,
          narration: `Empresario, ¿todavía pierde tiempo y ventas por no tener el control completo de ${pronoun}?`,
          visual_cue: 'Toma comercial vertical de gerente revisando operación en movimiento (PunchZoom).',
        },
        {
          index: 2,
          narration: 'Cuando la información vive en archivos separados, los errores y los atrasos le cuestan dinero cada día.',
          visual_cue: 'Transición dinámica hacia equipo buscando datos en escritorio.',
        },
        {
          index: 3,
          narration: `Con ${brand}, centralice toda su operación en una sola plataforma clara y en tiempo real.`,
          visual_cue: 'Tablet 3D con interfaz limpia ilustrativa de la marca + recuadro de enfoque.',
        },
        {
          index: 4,
          narration: `Tome decisiones con datos confiables, ahorre horas cada semana y haga crecer ${pronoun} con orden.`,
          visual_cue: 'Zoom en indicadores clave + equipo sonriendo con resultados.',
        },
        {
          index: 5,
          narration: `${cta} hoy mismo y conozca cómo implementarlo en ${pronoun}.`,
          visual_cue: 'Cierre de marca con logo oficial, paleta corporativa y botón CTA.',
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
  if (/iglesia|iclesia|church|pastor|ministerio|fe|comunidad|culto|diezmo|congregac|cristian/.test(hay)) {
    return ['church', 'community', 'family', 'teamwork', 'smiling'];
  }
  if (/dental|dentist|odont|clinic|medic|doctor|salud|hospital|farmacia|paciente|laborat/.test(hay)) {
    return ['doctor', 'dentist', 'family', 'office', 'smiling'];
  }
  if (/restaur|cafe|café|comida|cocina|chef|menu|bar|panader|pastel|reposter/.test(hay)) {
    return ['restaurant', 'coffee', 'store', 'smiling', 'teamwork'];
  }
  if (/bodega|ferreter|inventar|almacen|almacén|logistica|envio|despacho|stock|distrib/.test(hay)) {
    return ['warehouse', 'store', 'office', 'teamwork', 'smiling'];
  }
  if (/tienda|pos|punto de venta|caja|comercio|boutique|moda|ropa|supermercado|retail/.test(hay)) {
    return ['store', 'shopping', 'office', 'smiling', 'teamwork'];
  }
  if (/contab|contador|dte|hacienda|factura|impuesto|fiscal|finanz|abogad|legal|inmobil|seguro/.test(hay)) {
    return ['office', 'meeting', 'teamwork', 'business', 'smiling'];
  }
  if (/gimnasio|fitness|deporte|entren|escuela|academ|colegio|curso|educac/.test(hay)) {
    return ['teamwork', 'community', 'office', 'smiling', 'family'];
  }
  return ['office', 'store', 'teamwork', 'meeting', 'smiling'];
}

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
}): string {
  const seed = Math.abs(Math.floor(params.diversitySeed ?? Date.now()));
  const persona = PORTRAIT_DIVERSITY_PERSONAS[seed % PORTRAIT_DIVERSITY_PERSONAS.length];
  const style = String(params.visualStyle || 'bright_wave');
  const brand = String(params.brandName || '').trim();
  const cleanBrand = brand && brand.toLowerCase() !== 'general' ? brand : 'Latin American modern business';

  const framingGuide =
    style === 'glass_cards'
      ? 'COMPOSITION: Place the smiling person clearly on the LEFT 46% of the vertical frame facing the camera directly; keep the RIGHT 54% clean, softly blurred bokeh background with plenty of open space for floating UI cards.'
      : style === 'cinema_ribbon'
        ? 'COMPOSITION: Full-bleed warm cinematic editorial portrait with the smiling person centered-right looking straight into the camera lens, crisp sharp focus on eyes, warm natural ambient depth, darker unobstructed lower third.'
        : 'COMPOSITION: Place the smiling person clearly on the RIGHT 46% of the vertical frame facing the camera directly; keep the LEFT 54% bright, clean, softly out-of-focus light airy background space for graphic typography.';

  const sceneCore = params.artDirection && params.artDirection.trim().length > 16
    ? params.artDirection.trim()
    : `Authentic high-converting commercial advertising photography for "${cleanBrand}" promoting "${params.topic}"${params.tagline ? ` (${params.tagline})` : ''}. Setting matches the exact real-world business environment of this topic.`;

  return (
    `Ultra-realistic editorial commercial DSLR photograph (85mm f/1.8 lens, natural skin texture, genuine warm smile, direct eye contact, crisp lighting, NO plastic AI skin). ` +
    `Subject: ${persona}. ` +
    `Scene & industry context: ${sceneCore}. ` +
    `${params.metaSignals ? `Commercial campaign focus: ${params.metaSignals.slice(0, 140)}. ` : ''}` +
    `${framingGuide} ` +
    `Subtle color harmony complementary to brand color ${params.primaryColor || '#0176D3'} in environment/accents without looking artificial. ` +
    `STRICT RULES: ABSOLUTELY ZERO text, ZERO letters, ZERO words, ZERO numbers, ZERO logos, ZERO watermarks, ZERO readable screens or signage anywhere in the image.`
  );
}

export interface CommercialVoiceProfile {
  openaiVoice: 'ash' | 'onyx' | 'echo' | 'coral' | 'nova';
  instructions: string;
  musicMood: 'corporate_pop' | 'upbeat_acoustic' | 'warm_inspiring' | 'clean_piano';
  speed: number;
}

export function resolveCommercialVoiceProfile(params: {
  voiceLocale?: string | null;
  topic?: string;
  brandName?: string;
  tagline?: string;
  tone?: string;
}): CommercialVoiceProfile {
  const loc = String(params.voiceLocale || 'es-GT-AndresNeural').toLowerCase();
  const hay = `${params.topic || ''} ${params.brandName || ''} ${params.tagline || ''}`.toLowerCase();
  const isChurchOrCommunity = /iglesia|iclesia|church|pastor|ministerio|comunidad|culto|diezmo|fe|familia/.test(hay);
  const isHealthOrEdu = /clinic|medic|doctor|dental|dentist|farmacia|salud|escuela|academ|educac/.test(hay);
  const isRetailOrFood = /tienda|restaur|cafe|café|cocina|comida|boutique|panader|reposter/.test(hay);

  let openaiVoice: CommercialVoiceProfile['openaiVoice'] = 'ash';
  if (loc.includes('marta') || loc.includes('lorena') || loc.includes('dalia') || loc.includes('coral')) {
    openaiVoice = 'coral';
  } else if (loc.includes('paloma') || loc.includes('ava') || loc.includes('nova')) {
    openaiVoice = 'nova';
  } else if (loc.includes('jorge') || loc.includes('onyx')) {
    openaiVoice = 'onyx';
  } else if (loc.includes('rodrigo') || loc.includes('echo')) {
    openaiVoice = 'echo';
  } else {
    openaiVoice = 'ash';
  }

  const musicMood: CommercialVoiceProfile['musicMood'] = isChurchOrCommunity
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

  return {
    openaiVoice,
    instructions,
    musicMood,
    speed: isChurchOrCommunity ? 1.02 : 1.06,
  };
}
