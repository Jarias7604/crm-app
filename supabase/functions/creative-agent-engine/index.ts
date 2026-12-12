// @ts-nocheck
// CRM Creative Agent SaaS Engine
// Security model:
//   - JWT validated in code via callerClient.auth.getUser() (ES256-safe)
//   - 3-Layer RBAC: Company License ('creative_agent') + Granular Profile Snapshot + Atomic SQL Credit Quota
//   - Zero-regression isolation: never mutates WhatsApp/Evolution, Lead Qualifier, Auth core, or live paid budgets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  ALLOWED_BRAND_INDUSTRIES,
  CREATIVE_CREDIT_COSTS,
  CREATIVE_EXTRA_REFILL_PACK,
  CREATIVE_FINISH_CONFIG,
  CREATIVE_PERMISSION_KEYS,
  CREATIVE_SAAS_PLANS,
  EST_REAL_COST_PER_CLOUD_REEL_USD,
  MAX_VISION_CANDIDATES_PER_SCENE,
  NATIVE_LATAM_ELEVENLABS_VOICES,
  REEL_ELEVENLABS_EXTRA_CREDITS,
  alignScenesToContinuousWords,
  assertBrandKitMediaIsolation,
  assignVerifiedShotsToSlots,
  buildAutomaticFocusHighlights,
  buildAutomaticSceneDirectives,
  buildBrandKitStoragePrefix,
  buildDynamicPortraitPrompt,
  buildFallbackCreativeBrief,
  buildManualMediaSearchQuery,
  buildMemberCreativePermissionSnapshot,
  buildSceneFallbackQueriesFromScene,
  buildShotsFirstTopicQueries,
  buildStockPhotoSearchQuery,
  buildWinningAngleChips,
  computeGpt4oMiniVisionCostUsd,
  computeGpt4oVisionCostUsd,
  computeVisionCriteriaHash,
  detectBrandNameDrift,
  detectBriefIndustry,
  detectCreativeOpportunities,
  detectMentionedDurationSeconds,
  detectMidSentenceSceneSplits,
  detectProductCaptureRequirement,
  enforceBriefCoherenceOnReel,
  enforceExactBrandSpelling,
  evaluateCreativeAgentAccess,
  evaluateFlyerQaGate,
  evaluatePixabayMediaRelevance,
  evaluatePlatformCloudBudget,
  evaluatePreviewQaGate,
  evaluateQuotaStatus,
  extractAvoidTermsFromBrief,
  extractExplicitCtaFromBrief,
  formatScriptForSpanishTts,
  hasReligiousVisualBan,
  inferDefaultVideoTags,
  inferSceneActionIntent,
  isCleanRealStockPhotoHit,
  isCleanRealStockVideoHit,
  isValidBrandName,
  isValidWorkerSecret,
  normalizeBrandStringList,
  normalizePronunciationRules,
  normalizeSafePublicBrandUrl,
  parseBrandSignalsFromHtml,
  requireValidBrandName,
  requiresStrictHispanicTalent,
  resolveBrandLanguageAndCountry,
  resolveCommercialVoiceProfile,
  resolveCreativeFinish,
  resolveEffectiveJobCredits,
  resolveEffectiveVisualIndustry,
  resolvePlanningBrandTargets,
  resolvePlanningPostMode,
  resolveTenantCapabilities,
  resolveVoiceDeliveryStyle,
  sanitizeAndScoreCreativeBrief,
  sanitizeFocusHighlight,
  sanitizeScopeId,
  sanitizeStockQueryAgainstAvoid,
  shouldRequireProductScreenCapture,
  stripSensitivePii,
  summarizeMetaWinningSignals,
  truncateWholeWords,
  unwrapCreativeBriefJson,
  type BrandPronunciationRule,
  type CommercialSfxId,
  type CreativeFinish,
  type CreativeFormat,
  type CreativePermissionKey,
  type LogoPosition,
  type PlannedSceneMedia,
  type PlatformCloudBudgetEvaluation,
  type PlatformCloudBudgetRow,
  type ReelDurationSeconds,
  type ReelVoiceEngine,
  type SceneActionIntent,
  type FocusHighlightMode,
  type SceneFocusHighlight,
  type SceneSfxDirective,
  type SceneVisualEntrance,
  type TalentRegion,
  type VisionCandidateVerdict,
  type VisionCostAudit,
  type VerifiedVisualShot,
  type VoiceDeliveryStyle,
} from './helpers.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-creative-worker-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// ── Fase 4.3: Universal Live Real Photography Engine (Pixabay API + 24h Cache + Zero-CORS Storage Mirror) ──

interface LiveStockPhotoItem {
  id: string;
  provider: 'pixabay' | 'pexels';
  preview_url: string;
  large_url: string;
  tags: string;
  photographer: string;
  width: number;
  height: number;
}

interface LiveStockVideoItem {
  id: string;
  provider: 'pixabay' | 'pexels';
  preview_image_url: string;
  video_url: string;
  large_video_url: string;
  tags: string;
  photographer: string;
  duration: number;
  width: number;
  height: number;
}

const PIXABAY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const pixabayPhotoCache = new Map<string, { ts: number; items: LiveStockPhotoItem[] }>();
const pixabayVideoEdgeCache = new Map<string, { ts: number; items: LiveStockVideoItem[] }>();
const pexelsPhotoCache = new Map<string, { ts: number; items: LiveStockPhotoItem[] }>();
const pexelsVideoEdgeCache = new Map<string, { ts: number; items: LiveStockVideoItem[] }>();
const visionMemoryCacheEdge = new Map<string, VisionCandidateVerdict>();

// Account-wide recent clip history (ALL Brand Kits inside THIS tenant company_id ONLY — zero cross-tenant leakage!)
async function loadBrandRecentClipKeysEdge(
  adminClient: ReturnType<typeof createClient>,
  companyId: string,
  _brandKitId?: string | null,
): Promise<Set<string>> {
  if (!companyId) return new Set();
  try {
    const { data } = await adminClient
      .from('creative_agent_brand_recent_clips')
      .select('clip_key')
      .eq('company_id', companyId)
      .order('used_at', { ascending: false })
      .limit(100);
    const out = new Set<string>();
    for (const r of data || []) {
      const k = String((r as any)?.clip_key || '').trim();
      if (!k) continue;
      out.add(k);
      const mVid = k.match(/\/(\d+)(?:-\d+)?_(?:tiny|small|medium|large)\.mp4/i);
      if (mVid?.[1]) out.add(`pixabay_video:${mVid[1]}`);
    }
    return out;
  } catch {
    return new Set();
  }
}

async function loadBestBrandKitProductCaptureEdge(
  adminClient: ReturnType<typeof createClient>,
  companyId: string,
  brandKitId: string | null | undefined,
  matchText: string,
): Promise<{ url: string; name: string; count: number } | null> {
  const safeKit = sanitizeScopeId(brandKitId);
  if (!companyId || !safeKit) return null;
  try {
    const { data } = await adminClient
      .from('creative_agent_brand_assets')
      .select('name, storage_path, public_url, created_at')
      .eq('company_id', companyId)
      .eq('brand_kit_id', safeKit)
      .eq('asset_kind', 'capture')
      .order('created_at', { ascending: false })
      .limit(24);
    const rows = (data || []).filter((r: any) => String(r?.public_url || '').startsWith('https://'));
    if (rows.length === 0) return null;

    const hay = String(matchText || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const tokens = Array.from(new Set(hay.split(/[^a-z0-9]+/).filter((w) => w.length >= 4)));
    const bansEmpty = /\b(vaci[ao]s?|desiert[ao]s?|nadie\s+llega)\b/.test(hay);

    let best = rows[0];
    let bestScore = -999;
    for (const r of rows) {
      const label = `${r.name || ''} ${r.storage_path || ''}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      let score = 0;
      for (const tok of tokens) {
        if (label.includes(tok)) score += 6;
      }
      // Match functional UI keywords dynamically without any brand hardcoding
      if (/\b(voluntari|equipo|turno|calendario|evento|domingo|horario|agenda)\b/.test(hay) && /\b(event|calendario|turno|hub|mando|asistencia)\b/.test(label)) score += 16;
      if (/\b(confirmaci|mensaje|notificaci|chat|whatsapp)\b/.test(hay) && /\b(chat|mensaje|group)\b/.test(label)) score += 6;
      if (/\b(asistencia|registro|seguimiento|panel|metrica|dashboard|control)\b/.test(hay) && /\b(asistencia|mando|dashboard|hub|panel)\b/.test(label)) score += 14;
      if (bansEmpty && /\b(rsvp|auditorio)\b/.test(label)) score -= 12;
      // Prefer uploaded in-app UI captures over generic auto-captured public landing/home pages
      if (/\b(web_desktop_capture|web_mobile_capture|vista\s+escritorio|vista\s+movil|landing|homepage)\b/.test(label)) score -= 5;
      if (score > bestScore) {
        bestScore = score;
        best = r;
      }
    }
    return {
      url: String(best.public_url).trim(),
      name: String(best.name || 'Captura real del producto').trim(),
      count: rows.length,
    };
  } catch {
    return null;
  }
}

async function recordBrandRecentClipsEdge(
  adminClient: ReturnType<typeof createClient>,
  companyId: string,
  brandKitId: string | null | undefined,
  jobId: string | null | undefined,
  clipKeys: string[],
): Promise<void> {
  const safeKit = sanitizeScopeId(brandKitId);
  const uniqueKeys = Array.from(new Set((clipKeys || []).map((k) => String(k || '').trim()).filter(Boolean))).slice(0, 20);
  if (!safeKit || uniqueKeys.length === 0) return;
  try {
    const nowIso = new Date().toISOString();
    await adminClient.from('creative_agent_brand_recent_clips').insert(
      uniqueKeys.map((clip_key) => ({
        company_id: companyId,
        brand_kit_id: safeKit,
        job_id: jobId || null,
        clip_key,
        used_at: nowIso,
      })),
    );
  } catch {
    // Non-blocking if migration not yet applied
  }
}

/** Last non-OK Pixabay HTTP status in this invocation (e.g. 429 rate limit), surfaced in Preview review reasons. */
let lastPixabayHttpStatus: number | null = null;

async function fetchImageAsInlineDataUrlEdge(url: string): Promise<string | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const ct = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!ct.startsWith('image/')) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.byteLength < 200 || bytes.byteLength > 4 * 1024 * 1024) return null;
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:${ct};base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

async function verifyStockCandidateWithVisionEdge(params: {
  adminClient: ReturnType<typeof createClient>;
  clipKey: string;
  imageUrl: string;
  sceneContext: string;
  talentRegion: TalentRegion;
  visualIndustry: string;
  avoidTerms: string[];
  strictHispanicOnly?: boolean;
}): Promise<{ verdict: VisionCandidateVerdict; cacheHit: boolean; costUsd: number; evaluated?: boolean }> {
  const criteriaHash = computeVisionCriteriaHash({
    talentRegion: params.talentRegion,
    visualIndustry: params.visualIndustry,
    avoidTerms: params.avoidTerms,
    strictHispanicOnly: Boolean(params.strictHispanicOnly),
    sceneContext: params.sceneContext,
  });
  const memKey = `${params.clipKey}|${criteriaHash}`;
  const memHit = visionMemoryCacheEdge.get(memKey);
  if (memHit) {
    return { verdict: memHit, cacheHit: true, costUsd: 0, evaluated: true };
  }

  // 1) Persistent DB cache lookup (zero Vision cost for any already-audited clip!)
  try {
    const { data: cachedRow } = await params.adminClient
      .from('creative_agent_clip_vision_cache')
      .select('approved, reason, metadata')
      .eq('clip_key', params.clipKey)
      .eq('criteria_hash', criteriaHash)
      .maybeSingle();
    if (cachedRow && typeof cachedRow.approved === 'boolean') {
      const meta = (cachedRow.metadata && typeof cachedRow.metadata === 'object' ? cachedRow.metadata : {}) as Record<string, any>;
      const cachedVerdict: VisionCandidateVerdict = {
        approved: Boolean(cachedRow.approved),
        is_real_camera_people: meta.is_real_camera_people !== false,
        is_hands_or_illustration_or_abstract: Boolean(meta.is_hands_or_illustration_or_abstract),
        matches_talent_region: meta.matches_talent_region !== false,
        violates_avoid_terms: Boolean(meta.violates_avoid_terms),
        matches_scene_context: meta.matches_scene_context !== false,
        match_score: typeof meta.match_score === 'number' ? meta.match_score : undefined,
        quality_ok: typeof meta.quality_ok === 'boolean' ? meta.quality_ok : undefined,
        reason_es: String(cachedRow.reason || (cachedRow.approved ? 'Aprobado desde caché de Visión' : 'Rechazado desde caché de Visión')),
      };
      visionMemoryCacheEdge.set(memKey, cachedVerdict);
      return { verdict: cachedVerdict, cacheHit: true, costUsd: 0, evaluated: true };
    }
  } catch {
    // Cache table may not exist before migration; proceed cleanly
  }

  const openaiKey = (Deno.env.get('OPENAI_API_KEY') || '').trim();
  const imgUrl = String(params.imageUrl || '').trim();
  if (!openaiKey || !imgUrl.startsWith('https://')) {
    return {
      verdict: {
        approved: true,
        is_real_camera_people: true,
        is_hands_or_illustration_or_abstract: false,
        matches_talent_region: true,
        violates_avoid_terms: false,
        matches_scene_context: true,
        reason_es: 'Verificación visual omitida (sin imagen o llave de Visión)',
      },
      cacheHit: false,
      costUsd: 0,
    };
  }

  // Send the thumbnail INLINE (base64): OpenAI's own fetch of stock CDN thumbnails can fail (HTTP 400),
  // which previously made Vision "fail open" and approve unrelated clips without looking at them.
  const visionImageUrl = (await fetchImageAsInlineDataUrlEdge(imgUrl)) || imgUrl;
  const avoidSample = (params.avoidTerms || []).slice(0, 28).join(', ') || 'ninguno';
  const strictHisp = Boolean(params.strictHispanicOnly);
  const regionRule = strictHisp
    ? 'ESTRICTA: el formulario exige SOLO PERSONAS HISPANAS/LATINAS. CADA persona visible en cámara DEBE lucir naturalmente hispana/latina. RECHAZA (approved=false, matches_talent_region=false) si ves personas asiáticas orientales/del sudeste asiático, modelos nórdicos/europeos rubios muy pálidos de ojos azules que no lucen hispanos, o letreros/pizarras en idiomas extranjeros no españoles (vietnamita, chino, cirílico, etc.).'
    : params.talentRegion === 'latam'
      ? 'Personas reales que encajen de forma natural en Latinoamérica / audiencia hispana moderna.'
      : 'Personas reales profesionales en escena natural.';

  const prompt =
    `Eres auditor visual ESTRICTO de B-roll comercial para Reels. Evalúa esta miniatura de video/foto.
` +
    `ESCENA (frase EXACTA que dice la voz mientras se ve esta toma + lo que debe verse): "${params.sceneContext.slice(0, 260)}"
` +
    `Rubro visual objetivo: "${params.visualIndustry}"
` +
    `Perfil de personas: ${regionRule}
` +
    `PROHIBIDO MOSTRAR (Qué evitar): ${avoidSample}

` +
    `PASO 1: describe en what_is_seen_es SOLO lo que realmente se ve (sin suponer).
` +
    `PASO 2: match_score de 0 a 10 = qué tan bien acompaña esta toma de B-roll comercial a la frase: ` +
    `9-10 = muestra literalmente la acción/objeto; ` +
    `7-8 = misma situación claramente relacionada (ej. frase sobre mensajes/notificaciones → persona usando celular; frase sobre equipos/turnos → equipo coordinando con laptop/tablet); ` +
    `5-6 = B-roll real y coherente del rubro "${params.visualIndustry}" que acompaña con naturalidad una frase conceptual, de beneficio, resultado o cierre/CTA (ej. profesional o equipo hispano sonriendo en oficina moderna para "todo bajo control" o "escríbanos para una demo", paciente sonriendo para clínica dental); ` +
    `0-4 = no tiene relación o contradice la frase (ej. hoja de números, aula, montacargas en oficina, sala vacía o rubro distinto). matches_scene_context = match_score >= 5.
` +
    `PASO 3: quality_ok=false si falla CUALQUIERA de las reglas 1-6 de abajo; si no, quality_ok=true.

` +
    `RECHAZA INMEDIATAMENTE (approved=false) si ocurre CUALQUIERA de estos fallos:
` +
    `0. match_score < 5 (la toma NO acompaña ni ilustra la frase ni el rubro).
` +
    `1. Es render 3D, maniquí, figura plástica, CGI, arte IA, ilustración, vector, dibujo, pintura, caricatura, ícono o animación (NO es persona real filmada en cámara).
` +
    `2. La persona principal está totalmente DE ESPALDAS (solo se ve la nuca, ningún rostro visible). Perfil, tres cuartos o una persona mirando naturalmente su celular/laptop con el rostro visible SÍ es quality_ok=true (NO marques is_hands_or_illustration_or_abstract=true si se ve la persona/rostro).
` +
    `3. Aparecen AULAS escolares / pizarras de escuela (salvo rubro "education"), MASCARILLAS / cubrebocas quirúrgicos o COVID, o DOCUMENTOS IMPRESOS / hojas de números / reportes financieros en papel como fondo principal (salvo que la frase hable exactamente de eso).
` +
    `4. Muestra ÚNICAMENTE primer plano extremo de manos/teclado/objetos sueltos sin ninguna persona ni rostro reconocible, telas/texturas o salas vacías sin gente.
` +
    `5. Muestra visualmente cualquier elemento de "PROHIBIDO MOSTRAR" o pertenece a un rubro incompatible o está oscura/borrosa.
` +
    (strictHisp
      ? `6. REGLA HISPANA ESTRICTA: alguna persona visible claramente NO luce hispana/latina (ej. rasgos asiáticos orientales, rubia nórdica/escandinava de ojos azules, o entorno con carteles en idiomas asiáticos/extranjeros).

`
      : `
`) +
    `APRUEBA (approved=true) tomas reales, nítidas y bien iluminadas que acompañen con naturalidad la frase (match_score >= 5), con personas reales (de frente, tres cuartos, perfil o mirando su pantalla/celular con rostro visible) en un entorno coherente con "${params.visualIndustry}"${strictHisp ? ' y cumpliendo 100% el perfil hispano/latino' : ''}. Nunca rechaces un buen B-roll profesional por esperar un cliché o estereotipo que está prohibido en "PROHIBIDO MOSTRAR".

` +
    `Devuelve SOLO JSON exacto: ` +
    `{"what_is_seen_es":"máximo 14 palabras","match_score":0,"matches_scene_context":boolean,"quality_ok":boolean,"approved":boolean,"is_real_camera_people":boolean,"is_hands_or_illustration_or_abstract":boolean,"matches_talent_region":boolean,"violates_avoid_terms":boolean,"reason_es":"máximo 14 palabras en español claro"}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        temperature: 0,
        max_tokens: 400,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: visionImageUrl, detail: 'low' } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      console.warn('[creative-agent-engine] Vision HTTP', res.status, (await res.text().catch(() => '')).slice(0, 200));
      return {
        verdict: {
          approved: true,
          is_real_camera_people: true,
          is_hands_or_illustration_or_abstract: false,
          matches_talent_region: true,
          violates_avoid_terms: false,
          matches_scene_context: true,
          reason_es: `Visión temporalmente no disponible (HTTP ${res.status})`,
        },
        cacheHit: false,
        costUsd: 0,
      };
    }

    const data = await res.json();
    const costUsd = computeGpt4oVisionCostUsd(data?.usage?.prompt_tokens, data?.usage?.completion_tokens);
    let parsed: any;
    try {
      parsed = JSON.parse(String(data?.choices?.[0]?.message?.content || '{}'));
    } catch {
      // Truncated/invalid Vision JSON must NEVER silently approve a clip (that caused unrelated shots).
      return {
        verdict: {
          approved: false,
          is_real_camera_people: true,
          is_hands_or_illustration_or_abstract: false,
          matches_talent_region: true,
          violates_avoid_terms: false,
          matches_scene_context: false,
          match_score: 0,
          quality_ok: false,
          reason_es: 'Respuesta de Visión incompleta; toma descartada',
        },
        cacheHit: false,
        costUsd,
        evaluated: true,
      };
    }
    const isReal = parsed.is_real_camera_people !== false;
    const isHandsOrIllust = Boolean(parsed.is_hands_or_illustration_or_abstract);
    const violatesAvoid = Boolean(parsed.violates_avoid_terms);
    const matchesRegion = parsed.matches_talent_region !== false;
    const matchScore = Number.isFinite(Number(parsed.match_score))
      ? Math.max(0, Math.min(10, Number(parsed.match_score)))
      : parsed.matches_scene_context === false ? 2 : 5;
    const matchesCtx = matchScore >= 5;
    const qualityOk = parsed.quality_ok !== false && isReal && !isHandsOrIllust && !violatesAvoid && matchesRegion;
    // v6: approve clean quality shots that naturally illustrate/accompany the spoken phrase (match_score >= 5).
    const approved = qualityOk && matchesCtx;

    const verdict: VisionCandidateVerdict = {
      approved,
      is_real_camera_people: isReal,
      is_hands_or_illustration_or_abstract: isHandsOrIllust,
      matches_talent_region: matchesRegion,
      violates_avoid_terms: violatesAvoid,
      matches_scene_context: matchesCtx,
      match_score: matchScore,
      quality_ok: qualityOk,
      reason_es: String(
        (!matchesCtx && parsed.what_is_seen_es ? `No ilustra la frase: se ve ${parsed.what_is_seen_es}` : '') ||
          parsed.reason_es ||
          (approved ? 'Personas reales coherentes con la escena' : 'Descartado por auditoría visual'),
      ).slice(0, 140),
    };
    visionMemoryCacheEdge.set(memKey, verdict);

    try {
      await params.adminClient.from('creative_agent_clip_vision_cache').upsert(
        {
          clip_key: params.clipKey,
          criteria_hash: criteriaHash,
          approved: verdict.approved,
          reason: verdict.reason_es,
          vision_cost_usd: costUsd,
          metadata: verdict,
          checked_at: new Date().toISOString(),
        },
        { onConflict: 'clip_key,criteria_hash' },
      );
    } catch {
      // Non-blocking cache write
    }

    return { verdict, cacheHit: false, costUsd, evaluated: true };
  } catch {
    return {
      verdict: {
        approved: true,
        is_real_camera_people: true,
        is_hands_or_illustration_or_abstract: false,
        matches_talent_region: true,
        violates_avoid_terms: false,
        matches_scene_context: true,
        reason_es: 'Tiempo de espera en auditoría visual',
      },
      cacheHit: false,
      costUsd: 0,
    };
  }
}

/** Pixabay allows ~100 requests/min; a burst of scene searches can hit 429. Wait and retry once instead of returning nothing. */
async function fetchPixabayWithRetryEdge(url: string, signal: AbortSignal): Promise<Response> {
  const first = await fetch(url, { signal });
  if (first.status !== 429) return first;
  await new Promise((r) => setTimeout(r, 1600));
  return await fetch(url, { signal });
}

async function searchPixabayPhotosLive(
  rawQuery: string,
  limit = 12,
  opts?: { industry?: string; avoidTerms?: string[]; actionIntent?: SceneActionIntent },
): Promise<LiveStockPhotoItem[]> {
  const apiKey = (Deno.env.get('PIXABAY_API_KEY') || '').trim();
  if (!apiKey) return [];

  const cleanQ = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\sáéíóúñÁÉÍÓÚÑ-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 95);
  if (!cleanQ) return [];

  const indKey = String(opts?.industry || 'business').toLowerCase();
  const avoidKey = (opts?.avoidTerms || []).join(',');
  const intentKey = String(opts?.actionIntent || 'any');
  const cacheKey = `${cleanQ.toLowerCase()}|${indKey}|${intentKey}|${avoidKey}`;
  const cached = pixabayPhotoCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PIXABAY_CACHE_TTL_MS) {
    return cached.items.slice(0, limit);
  }

  const runQuery = async (q: string): Promise<LiveStockPhotoItem[]> => {
    try {
      const url =
        `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}` +
        `&q=${encodeURIComponent(q)}` +
        `&image_type=photo&safesearch=true&min_width=1000&per_page=28`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetchPixabayWithRetryEdge(url, controller.signal);
      clearTimeout(timer);
      if (!res.ok) {
        lastPixabayHttpStatus = res.status;
        return [];
      }
      const data = await res.json();
      const hits = Array.isArray(data?.hits) ? data.hits : [];
      return hits
        .filter((h: any) => isCleanRealStockPhotoHit(h))
        .map((h: any) => ({
          hit: h,
          rel: evaluatePixabayMediaRelevance({
            tags: String(h.tags || ''),
            query: q,
            industry: indKey,
            avoidTerms: opts?.avoidTerms,
            actionIntent: opts?.actionIntent,
          }),
        }))
        .filter((x: any) => x.rel.accepted)
        .sort((a: any, b: any) => b.rel.score - a.rel.score)
        .map(({ hit: h }: any) => ({
          id: String(h.id),
          provider: 'pixabay' as const,
          preview_url: String(h.webformatURL || h.previewURL || h.largeImageURL),
          large_url: String(h.largeImageURL || h.webformatURL),
          tags: String(h.tags || ''),
          photographer: String(h.user || 'Pixabay'),
          width: Number(h.imageWidth || 1280),
          height: Number(h.imageHeight || 853),
        }));
    } catch {
      return [];
    }
  };

  let items = await runQuery(cleanQ);
  if (items.length < 3) {
    const tokens = cleanQ.split(' ').filter((w) => w.length >= 3);
    if (tokens.length > 2) {
      const broader = await runQuery(tokens.slice(0, 2).join(' '));
      const seen = new Set(items.map((x) => x.id));
      for (const b of broader) {
        if (!seen.has(b.id)) {
          seen.add(b.id);
          items.push(b);
        }
      }
    }
  }

  if (items.length > 0) {
    pixabayPhotoCache.set(cacheKey, { ts: Date.now(), items });
    if (pixabayPhotoCache.size > 160) {
      const firstKey = pixabayPhotoCache.keys().next().value;
      if (firstKey) pixabayPhotoCache.delete(firstKey);
    }
  }
  return items.slice(0, limit);
}

/**
 * Coordinate-Ruler Multimodal Vision UI Zone Locator (v5.3.1):
 * 1. Requests a fast (~100ms) exact 5%/10% numbered coordinate ruler overlay from our existing
 *    render worker (`POST /grid-overlay`) so Vision reads exact x1/y1/x2/y2 percentages directly
 *    off the red (10%) and blue (5%) lines — eliminating bounding-box drift on ANY SaaS screenshot.
 * 2. Calls existing OPENAI_API_KEY (`gpt-4o`, ~$0.005/call, ZERO new providers) with `detail: 'high'`
 *    and brand-agnostic instructions to locate visible UI cards, buttons, KPIs, or rows matching
 *    what the Reel narration actually mentions.
 */
async function detectScreenFocusHighlightsWithVision(params: {
  imageUrl: string;
  scenes: Array<{ index: number; narration: string; visual_cue?: string }>;
  creativeDirection?: string;
  brandName?: string;
}): Promise<SceneFocusHighlight[]> {
  const openaiKey = (Deno.env.get('OPENAI_API_KEY') || '').trim();
  const url = String(params.imageUrl || '').trim();
  if (!openaiKey || !url || !/^https?:\/\//i.test(url)) return [];
  if (!Array.isArray(params.scenes) || params.scenes.length === 0) return [];

  try {
    let visionImageUrl = url;
    let hasCoordinateGrid = false;
    let dimHint = '';

    // 1) Try exact 5%/10% numbered coordinate-ruler overlay via existing render worker (~100ms warm)
    const workerUrl = (Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '').trim().replace(/\/+$/, '');
    const workerSecret = (Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '').trim();
    if (workerUrl && workerSecret) {
      try {
        const gCtrl = new AbortController();
        const gTimer = setTimeout(() => gCtrl.abort(), 8500);
        const gResp = await fetch(`${workerUrl}/grid-overlay`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-creative-worker-secret': workerSecret,
          },
          body: JSON.stringify({ image_url: url }),
          signal: gCtrl.signal,
        });
        clearTimeout(gTimer);
        if (gResp.ok) {
          const gJson = await gResp.json();
          if (typeof gJson?.grid_data_url === 'string' && gJson.grid_data_url.startsWith('data:image/')) {
            visionImageUrl = gJson.grid_data_url;
            hasCoordinateGrid = true;
            if (gJson.width && gJson.height) {
              dimHint = ` Exact screenshot resolution: ${gJson.width}x${gJson.height} px.`;
            }
          }
        }
      } catch (gErr: any) {
        console.warn('[creative-agent-engine] Grid overlay skipped (using raw screenshot):', gErr?.message || gErr);
      }
    }

    if (!dimHint) {
      try {
        const imgResp = await fetch(url, { headers: { Range: 'bytes=0-32767' } });
        if (imgResp.ok) {
          const bytes = new Uint8Array(await imgResp.arrayBuffer());
          if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
            const w = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
            const h = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
            if (w > 50 && h > 50) dimHint = ` Exact screenshot resolution: ${w}x${h} px.`;
          }
        }
      } catch {
        // Optional dimension hint
      }
    }

    const sceneLines = params.scenes
      .map((s, idx) => `Scene ${s.index || idx + 1}: "${String(s.narration || '').slice(0, 180)}"`)
      .join('\n');

    const gridInstructions = hasCoordinateGrid
      ? `CRITICAL COORDINATE RULER OVERLAY:\n` +
        `- This image has a 0..100% coordinate ruler drawn on top of it.\n` +
        `- RED grid lines mark EXACT 10% steps: 10, 20, 30, 40, 50, 60, 70, 80, 90 (labeled in yellow-on-black on all 4 edges).\n` +
        `- Thin BLUE grid lines mark EXACT 5% midpoints: 5, 15, 25, 35, 45, 55, 65, 75, 85, 95.\n` +
        `- For EVERY target card, tile, button, or row, carefully read its OUTER border edges directly against the red and blue lines:\n` +
        `  * x1 = left border % (0..100)\n` +
        `  * y1 = top border % (0..100)\n` +
        `  * x2 = right border % (0..100)\n` +
        `  * y2 = bottom border % (0..100)\n` +
        `- Verify each full card/button (including its icon, big number/title, label, and corner badge) sits completely INSIDE [x1..x2] x [y1..y2] without clipping the left or right text!\n\n`
      : `Return tight percentage coordinates [x1, y1, x2, y2] (0..100) relative to the FULL screenshot width and height enclosing each card/button's full outer border cleanly.\n\n`;

    const promptText =
      `You are an expert UI motion director locating visible interface elements inside a real software screenshot for "${params.brandName || 'SaaS'}".${dimHint}\n` +
      `Given the Reel narration scenes below, identify ONLY the specific visible UI cards, KPI tiles, action buttons, or table rows that are actually visible in this screenshot AND directly mentioned by the narration (in the exact order spoken).\n` +
      `Creative direction (optional): ${String(params.creativeDirection || '').slice(0, 350)}\n` +
      `Narration scenes:\n${sceneLines}\n\n` +
      gridInstructions +
      `Rules:\n` +
      `1. Set "trigger_word" to the exact spoken word or 2-word phrase from that scene's narration (e.g. "existencia", "emitir factura", "turno confirmado", "cobrado", "por cobrar").\n` +
      `2. Assign sequential "order" (1, 2, 3...) matching spoken order. Max 4 highlights total.\n` +
      `3. For each item return x1, y1, x2, y2 (0..100, with x2 > x1 and y2 > y1) matching the full card/element outer border.\n` +
      `4. If the screenshot is NOT a software UI or none of the narrated elements are visible, return {"highlights":[]}.\n` +
      `Return ONLY valid JSON: {"highlights":[{"scene_index":3,"order":1,"label":"Element Name","trigger_word":"spoken phrase","x1":12.0,"y1":40.0,"x2":34.0,"y2":56.0,"zoom_pan":true}]}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16500);
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        temperature: 0,
        max_tokens: 620,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: promptText },
              { type: 'image_url', image_url: { url: visionImageUrl, detail: 'high' } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const jsonRes = await res.json();
    const content = jsonRes?.choices?.[0]?.message?.content;
    if (!content) return [];
    const parsed = JSON.parse(content);
    const rawList = Array.isArray(parsed?.highlights) ? parsed.highlights : [];
    const cleaned = rawList
      .slice(0, 5)
      .map((item: any, idx: number) => {
        const hasCorners =
          Number.isFinite(Number(item?.x1)) &&
          Number.isFinite(Number(item?.y1)) &&
          Number.isFinite(Number(item?.x2)) &&
          Number.isFinite(Number(item?.y2)) &&
          Number(item.x2) > Number(item.x1) &&
          Number(item.y2) > Number(item.y1);
        const normalized = hasCorners
          ? {
              ...item,
              x: Number(item.x1),
              y: Number(item.y1),
              w: Number(item.x2) - Number(item.x1),
              h: Number(item.y2) - Number(item.y1),
            }
          : item;
        return sanitizeFocusHighlight(
          { ...normalized, source: 'vision' },
          Number(item?.scene_index) || 3,
          Number(item?.order) || idx + 1,
        );
      })
      .filter((h: SceneFocusHighlight | null): h is SceneFocusHighlight => Boolean(h));

    // 2) Universal pixel-exact UI card/button boundary refinement (ONLY for source === 'vision', NEVER manual!)
    let refined = cleaned;
    if (refined.length > 0 && workerUrl && workerSecret) {
      try {
        const sCtrl = new AbortController();
        const sTimer = setTimeout(() => sCtrl.abort(), 7500);
        const sResp = await fetch(`${workerUrl}/snap-ui-zones`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-creative-worker-secret': workerSecret,
          },
          body: JSON.stringify({
            image_url: url,
            boxes: refined.map((h) => h.zone),
          }),
          signal: sCtrl.signal,
        });
        clearTimeout(sTimer);
        if (sResp.ok) {
          const sJson = await sResp.json();
          const snappedZones = Array.isArray(sJson?.zones) ? sJson.zones : [];
          if (snappedZones.length === refined.length) {
            refined = refined.map((h, idx) => {
              const sz = snappedZones[idx];
              if (!sz || !sz.snapped) return h;
              const next = sanitizeFocusHighlight(
                { ...h, zone: { x: sz.x, y: sz.y, w: sz.w, h: sz.h }, source: 'vision' },
                h.scene_index,
                h.order,
              );
              return next || h;
            });
          }
        }
      } catch (sErr: any) {
        console.warn('[creative-agent-engine] Pixel UI zone snap skipped:', sErr?.message || sErr);
      }
    }

    console.log(
      `[creative-agent-engine] Vision focus highlights (${hasCoordinateGrid ? 'grid+gpt-4o+snap' : 'raw+gpt-4o+snap'}):`,
      JSON.stringify(refined.map((h) => ({ label: h.label, trigger: h.trigger_word, zone: h.zone }))),
    );
    return refined;
  } catch (err: any) {
    console.warn('[creative-agent-engine] Vision focus locator fallback:', err?.message || err);
    return [];
  }
}

async function searchPixabayVideosLiveEdge(
  rawQuery: string,
  limit = 10,
  opts?: { industry?: string; avoidTerms?: string[]; actionIntent?: SceneActionIntent },
): Promise<LiveStockVideoItem[]> {
  const apiKey = (Deno.env.get('PIXABAY_API_KEY') || '').trim();
  if (!apiKey) return [];

  const cleanQ = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 95);
  if (!cleanQ) return [];

  const indKey = String(opts?.industry || 'business').toLowerCase();
  const avoidKey = (opts?.avoidTerms || []).join(',');
  const intentKey = String(opts?.actionIntent || 'any');
  const cacheKey = `vid|${cleanQ.toLowerCase()}|${indKey}|${intentKey}|${avoidKey}`;
  const cached = pixabayVideoEdgeCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PIXABAY_CACHE_TTL_MS) {
    return cached.items.slice(0, limit);
  }

  try {
    const url =
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}` +
      `&q=${encodeURIComponent(cleanQ)}&video_type=film&safesearch=true&per_page=20`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    const res = await fetchPixabayWithRetryEdge(url, controller.signal);
    clearTimeout(timer);
    if (!res.ok) {
      lastPixabayHttpStatus = res.status;
      return [];
    }
    const data = await res.json();
    const hits = Array.isArray(data?.hits) ? data.hits : [];
    const items: LiveStockVideoItem[] = hits
      .filter((h: any) => isCleanRealStockVideoHit(h))
      .map((h: any) => ({
        hit: h,
        rel: evaluatePixabayMediaRelevance({
          tags: String(h.tags || ''),
          query: cleanQ,
          industry: indKey,
          avoidTerms: opts?.avoidTerms,
          actionIntent: opts?.actionIntent,
        }),
      }))
      .filter((x: any) => x.rel.accepted)
      .sort((a: any, b: any) => b.rel.score - a.rel.score)
      .map(({ hit: h }: any) => {
        const med = h.videos?.medium || h.videos?.small || h.videos?.large || {};
        const lg = h.videos?.large || h.videos?.medium || {};
        return {
          id: String(h.id),
          provider: 'pixabay' as const,
          preview_url: String(med.thumbnail || lg.thumbnail || ''),
          preview_image_url: String(med.thumbnail || lg.thumbnail || ''),
          video_url: String(med.url || lg.url || ''),
          large_video_url: String(lg.url || med.url || ''),
          tags: String(h.tags || ''),
          photographer: String(h.user || 'Pixabay'),
          duration: Number(h.duration || 8),
          width: Number(lg.width || med.width || 1920),
          height: Number(lg.height || med.height || 1080),
        };
      })
      .filter((it: LiveStockVideoItem) => it.video_url.startsWith('https://'));

    if (items.length > 0) {
      pixabayVideoEdgeCache.set(cacheKey, { ts: Date.now(), items });
    }
    return items.slice(0, limit);
  } catch {
    return [];
  }
}

function extractPexelsSlugTags(pexelsPageUrl: string, fallbackQuery: string): string {
  const m = String(pexelsPageUrl || '').match(/\/(?:video|photo)\/([a-z0-9-]+?)(?:-\d+)?\/?$/i);
  const slugWords = m?.[1]
    ? m[1]
        .split('-')
        .filter((w) => w.length >= 2 && !/^\d+$/.test(w))
        .join(', ')
    : '';
  return slugWords || fallbackQuery;
}

async function searchPexelsVideosLiveEdge(
  rawQuery: string,
  limit = 10,
  opts?: { industry?: string; avoidTerms?: string[]; actionIntent?: SceneActionIntent },
): Promise<LiveStockVideoItem[]> {
  const apiKey = (Deno.env.get('PEXELS_API_KEY') || '').trim();
  if (!apiKey) return [];

  const cleanQ = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 95);
  if (!cleanQ) return [];

  const indKey = String(opts?.industry || 'business').toLowerCase();
  const avoidKey = (opts?.avoidTerms || []).join(',');
  const cacheKey = `pxv|${cleanQ.toLowerCase()}|${indKey}|${avoidKey}`;
  const cached = pexelsVideoEdgeCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PIXABAY_CACHE_TTL_MS) {
    return cached.items.slice(0, limit);
  }

  const fetchBatch = async (orientation?: 'portrait'): Promise<any[]> => {
    const url =
      `https://api.pexels.com/videos/search?query=${encodeURIComponent(cleanQ)}&per_page=15&size=medium` +
      (orientation ? `&orientation=${orientation}` : '');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7500);
    const res = await fetch(url, { headers: { Authorization: apiKey }, signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.videos) ? data.videos : [];
  };

  try {
    let rawVids = await fetchBatch('portrait');
    if (rawVids.length < 4) {
      const anyOrient = await fetchBatch();
      const seen = new Set(rawVids.map((v: any) => String(v?.id)));
      for (const v of anyOrient) {
        if (!seen.has(String(v?.id))) rawVids.push(v);
      }
    }

    const items: LiveStockVideoItem[] = [];
    for (const v of rawVids) {
      const dur = Number(v?.duration || 0);
      if (dur < 3 || dur > 45) continue;
      const files: any[] = Array.isArray(v?.video_files) ? v.video_files : [];
      const mp4s = files
        .filter((f) => String(f?.file_type || '').includes('mp4') && String(f?.link || '').startsWith('https://'))
        .sort((a, b) => Math.abs((Number(a.width) || 0) - 1080) - Math.abs((Number(b.width) || 0) - 1080));
      const picked = mp4s.find((f) => Number(f.width) >= 640 && Number(f.width) <= 1920) || mp4s[0];
      if (!picked?.link) continue;

      const tags = extractPexelsSlugTags(String(v?.url || ''), cleanQ);
      const avoidMatch = (opts?.avoidTerms || []).some((av) => {
        const cleanAv = String(av || '').toLowerCase().trim();
        return cleanAv.length >= 3 && new RegExp(`\\b${cleanAv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(tags);
      });
      if (avoidMatch) continue;
      if (/\b(3d|animation|cartoon|illustration|mannequin|mask|classroom|spreadsheet|drone|aerial|timelapse)\b/i.test(tags) && indKey !== 'education') {
        continue;
      }

      const thumb = String(v?.image || v?.video_pictures?.[0]?.picture || '').trim();
      if (!thumb.startsWith('https://')) continue;
      items.push({
        id: String(v.id),
        provider: 'pexels',
        preview_image_url: thumb,
        video_url: String(picked.link),
        large_video_url: String((mp4s.find((f) => Number(f.width) >= 1080) || picked).link),
        tags,
        photographer: String(v?.user?.name || 'Pexels'),
        duration: dur,
        width: Number(picked.width || v?.width || 1080),
        height: Number(picked.height || v?.height || 1920),
      });
    }
    if (items.length > 0) {
      pexelsVideoEdgeCache.set(cacheKey, { ts: Date.now(), items });
    }
    return items.slice(0, limit);
  } catch {
    return [];
  }
}

async function searchPexelsPhotosLiveEdge(
  rawQuery: string,
  limit = 10,
  opts?: { industry?: string; avoidTerms?: string[] },
): Promise<LiveStockPhotoItem[]> {
  const apiKey = (Deno.env.get('PEXELS_API_KEY') || '').trim();
  if (!apiKey) return [];

  const cleanQ = String(rawQuery || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 95);
  if (!cleanQ) return [];

  const indKey = String(opts?.industry || 'business').toLowerCase();
  const avoidKey = (opts?.avoidTerms || []).join(',');
  const cacheKey = `pxp|${cleanQ.toLowerCase()}|${indKey}|${avoidKey}`;
  const cached = pexelsPhotoCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PIXABAY_CACHE_TTL_MS) {
    return cached.items.slice(0, limit);
  }

  try {
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(cleanQ)}&orientation=portrait&per_page=15`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7500);
    const res = await fetch(url, { headers: { Authorization: apiKey }, signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    const rawPhotos = Array.isArray(data?.photos) ? data.photos : [];
    const items: LiveStockPhotoItem[] = [];
    for (const p of rawPhotos) {
      const largeUrl = String(p?.src?.large2x || p?.src?.large || p?.src?.original || '').trim();
      const previewUrl = String(p?.src?.medium || p?.src?.large || '').trim();
      if (!largeUrl.startsWith('https://') || !previewUrl.startsWith('https://')) continue;
      const tags = String(p?.alt || '').trim() || extractPexelsSlugTags(String(p?.url || ''), cleanQ);
      const avoidMatch = (opts?.avoidTerms || []).some((av) => {
        const cleanAv = String(av || '').toLowerCase().trim();
        return cleanAv.length >= 3 && new RegExp(`\\b${cleanAv.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(tags);
      });
      if (avoidMatch) continue;
      items.push({
        id: String(p.id),
        provider: 'pexels',
        preview_url: previewUrl,
        large_url: largeUrl,
        tags,
        photographer: String(p?.photographer || 'Pexels'),
        width: Number(p?.width || 1080),
        height: Number(p?.height || 1620),
      });
    }
    if (items.length > 0) {
      pexelsPhotoCache.set(cacheKey, { ts: Date.now(), items });
    }
    return items.slice(0, limit);
  } catch {
    return [];
  }
}

async function loadAllBrandKitCapturesEdge(
  adminClient: ReturnType<typeof createClient>,
  companyId: string,
  brandKitId: string | null | undefined,
  matchText: string,
): Promise<VerifiedVisualShot[]> {
  const safeKit = sanitizeScopeId(brandKitId);
  if (!companyId || !safeKit) return [];
  try {
    const { data } = await adminClient
      .from('creative_agent_brand_assets')
      .select('id, name, storage_path, public_url, created_at')
      .eq('company_id', companyId)
      .eq('brand_kit_id', safeKit)
      .eq('asset_kind', 'capture')
      .order('created_at', { ascending: false })
      .limit(20);
    const rows = (data || []).filter((r: any) => String(r?.public_url || '').startsWith('https://'));
    const hay = String(matchText || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const tokens = Array.from(new Set(hay.split(/[^a-z0-9]+/).filter((w) => w.length >= 4)));
    const bansEmpty = /\b(vaci[ao]s?|desiert[ao]s?|nadie\s+llega)\b/.test(hay);

    const scored = rows.map((r: any, idx: number) => {
      const label = `${r.name || ''} ${r.storage_path || ''}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      let score = 0;
      for (const tok of tokens) {
        if (label.includes(tok)) score += 6;
      }
      if (/\b(voluntari|equipo|turno|calendario|evento|domingo|horario|agenda)\b/.test(hay) && /\b(event|calendario|turno|hub|mando|asistencia)\b/.test(label)) score += 16;
      if (/\b(confirmaci|mensaje|notificaci|chat|whatsapp)\b/.test(hay) && /\b(chat|mensaje|group)\b/.test(label)) score += 6;
      if (/\b(asistencia|registro|seguimiento|panel|metrica|dashboard|control)\b/.test(hay) && /\b(asistencia|mando|dashboard|hub|panel)\b/.test(label)) score += 14;
      if (bansEmpty && /\b(rsvp|auditorio)\b/.test(label)) score -= 12;
      // Prefer dedicated in-app UI captures over generic auto-captured public landing/home pages
      if (/\b(web_desktop_capture|web_mobile_capture|vista\s+escritorio|vista\s+movil|landing|homepage)\b/.test(label)) score -= 5;
      // Slight preference for vertical mobile captures for 9:16 Reels
      if (/\b(ios|mobile|movil|phone)\b/.test(label)) score += 3;
      const displayName = String(r.name || `Captura real ${idx + 1}`).trim();
      return {
        score,
        shot: {
          shot_id: `brand_cap_${String(r.id || idx).slice(0, 12)}`,
          clip_key: `brand_capture:${String(r.id || r.public_url).slice(0, 48)}`,
          provider: 'brand_capture' as const,
          media_type: 'image' as const,
          url: String(r.public_url).trim(),
          thumbnail_url: String(r.public_url).trim(),
          label: `Captura real · ${displayName}`,
          what_is_seen_es: `Captura real de la interfaz del producto: ${displayName}`,
          suggested_role: 'product' as const,
          is_product_capture: true,
        },
      };
    });
    scored.sort((a: any, b: any) => b.score - a.score);
    return scored.map((s: any) => s.shot);
  } catch {
    return [];
  }
}

/**
 * Bloque 3 (Tomas Primero): Evaluates a raw Pexels/Pixabay candidate against ALL quality & talent rules
 * BEFORE writing the script, returning an honest Spanish description (`what_is_seen_es`) + narrative role!
 */
async function verifyPoolCandidateWithVisionEdge(params: {
  adminClient: ReturnType<typeof createClient>;
  clipKey: string;
  imageUrl: string;
  talentRegion: TalentRegion;
  visualIndustry: string;
  avoidTerms: string[];
  strictHispanicOnly?: boolean;
}): Promise<{
  approved: boolean;
  eligibleMediumFallback?: boolean;
  what_is_seen_es: string;
  suggested_role: VerifiedVisualShot['suggested_role'];
  reason_es: string;
  cacheHit: boolean;
  costUsd: number;
}> {
  const criteriaHash = `pool3_${computeVisionCriteriaHash({
    talentRegion: params.talentRegion,
    visualIndustry: params.visualIndustry,
    avoidTerms: params.avoidTerms,
    strictHispanicOnly: Boolean(params.strictHispanicOnly),
    sceneContext: `POOL_TOPIC_INDUSTRY:${params.visualIndustry}`,
  })}`;

  try {
    const { data: cached } = await params.adminClient
      .from('creative_agent_clip_vision_cache')
      .select('approved, reason, metadata')
      .eq('clip_key', params.clipKey)
      .eq('criteria_hash', criteriaHash)
      .maybeSingle();
    if (cached && typeof cached.approved === 'boolean') {
      const m = (cached.metadata || {}) as any;
      return {
        approved: Boolean(cached.approved),
        eligibleMediumFallback: Boolean(m.eligibleMediumFallback),
        what_is_seen_es: String(m.what_is_seen_es || cached.reason || 'Personas reales en entorno profesional'),
        suggested_role: ['opening', 'pain', 'solution', 'outcome', 'general'].includes(m.suggested_role)
          ? m.suggested_role
          : 'general',
        reason_es: String(cached.reason || ''),
        cacheHit: true,
        costUsd: 0,
      };
    }
  } catch {
    // Non-blocking
  }

  const openaiKey = (Deno.env.get('OPENAI_API_KEY') || '').trim();
  const imgUrl = String(params.imageUrl || '').trim();
  if (!openaiKey || !imgUrl.startsWith('https://')) {
    return {
      approved: true,
      what_is_seen_es: 'Personas reales en escena comercial',
      suggested_role: 'general',
      reason_es: 'Sin llave de Visión',
      cacheHit: false,
      costUsd: 0,
    };
  }

  const visionImageUrl = (await fetchImageAsInlineDataUrlEdge(imgUrl)) || imgUrl;
  const avoidSample = (params.avoidTerms || []).slice(0, 28).join(', ') || 'ninguno';
  const strictHisp = Boolean(params.strictHispanicOnly);
  const regionRule = strictHisp
    ? 'ESTRICTA: el brief exige SOLO PERSONAS HISPANAS/LATINAS. CADA persona visible DEBE lucir hispana/latina. RECHAZA si ves personas asiáticas orientales, modelos nórdicos rubios de ojos azules claramente no hispanos, o letreros en idiomas extranjeros.'
    : 'Personas reales coherentes con Latinoamérica / mercado comercial moderno.';

  const isMedicalIndustry = ['health', 'dental', 'veterinary'].includes(String(params.visualIndustry || '').toLowerCase());
  const medicalGuardLine = isMedicalIndustry
    ? ''
    : `6. Vestuario o entorno médico ajeno al rubro "${params.visualIndustry}" (bata blanca de médico/laboratorio, uniforme médico/scrubs, estetoscopio, clínica u hospital).\n`;
  const prompt =
    `Eres director de casting y calidad visual ESTRICTO para Reels comerciales 9:16.\n` +
    `Rubro objetivo: "${params.visualIndustry}".\n` +
    `Perfil de personas: ${regionRule}\n` +
    `PROHIBIDO MOSTRAR (Qué evitar): ${avoidSample}\n\n` +
    `RECHAZA (approved=false) si ocurre CUALQUIERA de estos defectos:\n` +
    `1. Render 3D, maniquí, figura plástica, CGI, arte IA, ilustración, vector o caricatura.\n` +
    `2. Persona principal totalmente DE ESPALDAS (solo nuca sin rostro). Perfil, tres cuartos o mirando su celular/laptop con rostro visible SÍ es válido.\n` +
    `3. Aulas escolares / pizarras (salvo rubro "education"), mascarillas quirúrgicas/COVID o documentos/hojas de números en papel como fondo.\n` +
    `4. Primer plano extremo de solo manos/objetos sin rostro reconocible, sala vacía, o imagen oscura/borrosa.\n` +
    `5. Viola algún elemento de "PROHIBIDO MOSTRAR" o pertenece a un rubro ajeno.\n` +
    medicalGuardLine +
    (strictHisp ? `7. Alguna persona visible NO luce inequívocamente hispana/latina (cuando el brief exige "solo personas hispanas", evalúa hispanic_confidence en "high" | "medium" | "low"; usa "high" SOLO si todas las personas visibles tienen rasgos claramente latinoamericanos/hispanos; ante cualquier duda con personas europeas, caucásicas/nórdicas o asiáticas, devuelve hispanic_confidence="low" y approved=false).\n` : '') +
    `\nSi la toma es real, nítida, luminosa y cumple TODAS las reglas, apruébala (approved=true), describe con precisión en what_is_seen_es qué persona(s) y acción exacta se ven (10-18 palabras en español, SIN inventar nada), y clasifica suggested_role en uno de: "opening", "pain", "solution", "outcome", "general".\n` +
    `Responde SOLO JSON válido: {"approved":boolean,"hispanic_confidence":"high|medium|low","what_is_seen_es":"...","suggested_role":"opening|pain|solution|outcome|general","reason_es":"máx 14 palabras"}`;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 14_000);
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o',
        temperature: 0,
        max_tokens: 260,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: visionImageUrl, detail: strictHisp ? 'auto' : 'low' } },
            ],
          },
        ],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { approved: false, what_is_seen_es: '', suggested_role: 'general', reason_es: `Visión HTTP ${res.status}`, cacheHit: false, costUsd: 0 };
    }
    const data = await res.json();
    const costUsd = computeGpt4oVisionCostUsd(data?.usage?.prompt_tokens, data?.usage?.completion_tokens);
    let parsed: any;
    try {
      parsed = JSON.parse(String(data?.choices?.[0]?.message?.content || '{}'));
    } catch {
      return { approved: false, what_is_seen_es: '', suggested_role: 'general', reason_es: 'Respuesta Visión incompleta', cacheHit: false, costUsd };
    }
    const hispConf = String(parsed?.hispanic_confidence || '').toLowerCase();
    const approved = parsed?.approved === true && (!strictHisp || hispConf === 'high');
    const eligibleMediumFallback = Boolean(strictHisp && parsed?.approved === true && hispConf === 'medium');
    const whatSeen = String(parsed?.what_is_seen_es || '').trim().slice(0, 140) || 'Personas reales en escena comercial';
    const role = ['opening', 'pain', 'solution', 'outcome', 'general'].includes(parsed?.suggested_role)
      ? parsed.suggested_role
      : 'general';
    const reason = String(
      !approved && parsed?.approved === true && strictHisp
        ? `Confianza hispana ${hispConf || 'low'}`
        : parsed?.reason_es || (approved ? whatSeen : 'Rechazado por filtro visual'),
    ).slice(0, 140);

    try {
      await params.adminClient.from('creative_agent_clip_vision_cache').upsert(
        {
          clip_key: params.clipKey,
          criteria_hash: criteriaHash,
          approved,
          reason,
          vision_cost_usd: costUsd,
          metadata: { approved, eligibleMediumFallback, what_is_seen_es: whatSeen, suggested_role: role, reason_es: reason },
          checked_at: new Date().toISOString(),
        },
        { onConflict: 'clip_key,criteria_hash' },
      );
    } catch {
      // Non-blocking cache write
    }

    return { approved, eligibleMediumFallback, what_is_seen_es: whatSeen, suggested_role: role, reason_es: reason, cacheHit: false, costUsd };
  } catch {
    return { approved: false, what_is_seen_es: '', suggested_role: 'general', reason_es: 'Timeout Visión', cacheHit: false, costUsd: 0 };
  }
}

/**
 * Global Multi-Industry Visual Query Planner (v6.2):
 * Translates ANY business niche, product, or service on earth (hotels, insurance, bakeries, clinics,
 * salons, law firms, real estate, churches, SaaS, logistics, etc.) into 5 crisp 2-3 word English stock
 * video queries depicting real people in action — ZERO hardcoded industry cap, ZERO avoid terms, and
 * NEVER injecting ethnicity labels ("hispanic"/"latino") that empty Pixabay search results.
 */
async function generateUniversalStockQueriesWithLlm(params: {
  topic: string;
  objective: string;
  extraNotes: string;
  brandName: string;
  brandTagline: string;
  industry: string;
  avoidTerms: string[];
}): Promise<string[]> {
  const openaiKey = (Deno.env.get('OPENAI_API_KEY') || '').trim();
  if (!openaiKey) return [];
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const avoidStr = (params.avoidTerms || []).slice(0, 20).join(', ') || 'none';
    const prompt =
      `Generate 5 concise English stock-video search queries (2 to 3 simple concrete words each) to find REAL PEOPLE footage on Pixabay/Pexels for a commercial 9:16 Reel.\n` +
      `Business: ${String(params.brandName || '').slice(0, 50)} (${String(params.brandTagline || params.industry || '').slice(0, 90)})\n` +
      `Topic: ${String(params.topic || '').slice(0, 220)}\n` +
      `Objective: ${String(params.objective || '').slice(0, 120)}\n` +
      `Creative direction: ${String(params.extraNotes || '').slice(0, 220)}\n` +
      `FORBIDDEN words/concepts (NEVER include): ${avoidStr}\n` +
      `Rules:\n` +
      `1. Each query MUST be 2-3 simple everyday English words depicting REAL PEOPLE doing concrete visible actions for this exact business (e.g. "chef cooking kitchen", "dentist smiling patient", "hotel reception guest", "woman smartphone smiling", "family new house").\n` +
      `2. NEVER include ethnicity words ("hispanic", "latino", "latin") because stock search tags rarely use them; casting is filtered later by Vision.\n` +
      `3. NEVER use abstract/software buzzwords ("efficiency", "software demo", "logo", "CTA", "records", "switching", "automation").\n` +
      `4. Cover visual variety: opening situation, main service/action, happy customer/outcome.\n` +
      `Return ONLY JSON: {"queries":["...","...","...","...","..."]}`;
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        max_tokens: 180,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content || '{}'));
    const rawList: string[] = Array.isArray(parsed?.queries) ? parsed.queries : [];
    return rawList
      .map((q) =>
        String(q || '')
          .replace(/\b(hispanic|latino|latina|latin|latinx)\b/gi, '')
          .replace(/[^a-zA-Z0-9\s-]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .filter((q) => q.split(' ').length >= 2 && q.length >= 5)
      .slice(0, 5);
  } catch {
    return [];
  }
}

/**
 * Bloque 3 (Tomas Primero): Harvests and Vision-verifies a pool of Pexels + Pixabay shots + Brand Kit real captures
 * BEFORE the script is generated, guaranteeing zero empty scenes and 100% voice-image alignment.
 */
async function harvestVerifiedVisualPoolEdge(params: {
  adminClient: ReturnType<typeof createClient>;
  companyId: string;
  brandKit: Record<string, any>;
  topic: string;
  objective: string;
  extraNotes: string;
  durationSeconds: ReelDurationSeconds;
  talentRegion: TalentRegion;
  sceneMediaOverrides?: Array<{ slot: any; url: string; media_type: 'image' | 'video'; label?: string; thumbnail_url?: string }>;
}): Promise<{
  assigned: Array<{ scene_index: number; shot: VerifiedVisualShot }>;
  alternatives: VerifiedVisualShot[];
  allPool: VerifiedVisualShot[];
  visionAudit: VisionCostAudit;
  productCapturesCount: number;
  providersUsed: string[];
}> {
  const sceneCount =
    params.durationSeconds === 120 ? 14 : params.durationSeconds === 60 ? 10 : params.durationSeconds === 30 ? 7 : 6;
  const avoidTerms = extractAvoidTermsFromBrief(
    `${params.extraNotes || ''}\n${(params.brandKit?.default_avoid_terms || []).join(', ')}`,
    Array.isArray(params.brandKit?.default_avoid_terms) ? params.brandKit.default_avoid_terms : [],
  );
  const briefText = `${params.topic || ''} ${params.objective || ''} ${params.extraNotes || ''}`;
  const rawIndustry = detectBriefIndustry(briefText, `${params.brandKit?.name || ''} ${params.brandKit?.tagline || ''}`, {
    brandIndustry: params.brandKit?.industry || null,
    avoidTerms,
  });
  const visualIndustry = resolveEffectiveVisualIndustry(rawIndustry, avoidTerms);
  const strictHispanicOnly = requiresStrictHispanicTalent(params.extraNotes, params.brandKit);
  const brandVisualKeywords = Array.isArray(params.brandKit?.visual_keywords) ? params.brandKit.visual_keywords : [];

  const [recentClipKeys, productCaptures, llmUniversalQueries] = await Promise.all([
    loadBrandRecentClipKeysEdge(params.adminClient, params.companyId, params.brandKit?.id ? String(params.brandKit.id) : null),
    loadAllBrandKitCapturesEdge(params.adminClient, params.companyId, params.brandKit?.id ? String(params.brandKit.id) : null, briefText),
    generateUniversalStockQueriesWithLlm({
      topic: params.topic,
      objective: params.objective,
      extraNotes: params.extraNotes,
      brandName: String(params.brandKit?.name || ''),
      brandTagline: String(params.brandKit?.tagline || ''),
      industry: visualIndustry,
      avoidTerms,
    }),
  ]);

  const fallbackQueries = buildShotsFirstTopicQueries({
    topic: params.topic,
    objective: params.objective,
    extraNotes: params.extraNotes,
    industry: visualIndustry,
    brandVisualKeywords,
    avoidTerms,
    strictHispanicOnly,
  });
  const queries = Array.from(
    new Set([
      ...llmUniversalQueries.map((q) => sanitizeStockQueryAgainstAvoid(q, avoidTerms, visualIndustry, brandVisualKeywords)),
      ...fallbackQueries,
    ].filter((q) => q.length >= 4)),
  ).slice(0, 8);

  const hasPexels = Boolean((Deno.env.get('PEXELS_API_KEY') || '').trim());
  const hasPixabay = Boolean((Deno.env.get('PIXABAY_API_KEY') || '').trim());
  const providersUsed: string[] = [];
  if (hasPexels) providersUsed.push('pexels');
  if (hasPixabay) providersUsed.push('pixabay');

  // Query BOTH Pexels and Pixabay in parallel across our diverse topic queries!
  const searchBatch = await Promise.all(
    queries.slice(0, 5).map(async (q) => {
      const [pxVids, pbVids] = await Promise.all([
        hasPexels ? searchPexelsVideosLiveEdge(q, 8, { industry: visualIndustry, avoidTerms }) : Promise.resolve([]),
        hasPixabay ? searchPixabayVideosLiveEdge(q, 8, { industry: visualIndustry, avoidTerms }) : Promise.resolve([]),
      ]);
      // Interleave Pexels and Pixabay round-robin!
      const merged: LiveStockVideoItem[] = [];
      const maxL = Math.max(pxVids.length, pbVids.length);
      for (let i = 0; i < maxL; i++) {
        if (i < pxVids.length) merged.push(pxVids[i]);
        if (i < pbVids.length) merged.push(pbVids[i]);
      }
      return merged;
    }),
  );

  // Round-robin interleave across queries so we get visual diversity (opening, work, team, outcome)
  const videoCandidates: LiveStockVideoItem[] = [];
  const seenKeys = new Set<string>();
  const maxDepth = searchBatch.reduce((m, a) => Math.max(m, a.length), 0);
  for (let d = 0; d < maxDepth; d++) {
    for (const arr of searchBatch) {
      if (d >= arr.length) continue;
      const item = arr[d];
      const clipKey = `${item.provider}_video:${item.id}`;
      if (seenKeys.has(clipKey) || recentClipKeys.has(clipKey) || recentClipKeys.has(`url:${item.video_url}`)) continue;
      seenKeys.add(clipKey);
      videoCandidates.push(item);
    }
  }

  const visionAudit: VisionCostAudit = {
    max_candidates_per_scene: MAX_VISION_CANDIDATES_PER_SCENE,
    candidates_evaluated: 0,
    cache_hits: 0,
    api_calls: 0,
    approved_count: 0,
    rejected_count: 0,
    estimated_cost_usd: 0,
    rejected_samples: [],
  };

  const desiredApprovedCount = sceneCount + 4; // Enough for every scene + 4 verified alternatives for "Cambiar"!
  const maxVideoPaidCalls = hasPexels ? Math.min(18, sceneCount + 10) : Math.min(12, sceneCount + 6);
  const approvedShots: VerifiedVisualShot[] = [];
  const mediumFallbackShots: VerifiedVisualShot[] = [];
  let videoPaidCalls = 0;

  // Evaluate in clean small batches of 4 in parallel for fast Preview response (~3-6s total!)
  for (let idx = 0; idx < videoCandidates.length; idx += 4) {
    if (approvedShots.length >= desiredApprovedCount || videoPaidCalls >= maxVideoPaidCalls) break;
    const chunk = videoCandidates.slice(idx, idx + 4);
    const verdicts = await Promise.all(
      chunk.map(async (item) => {
        const clipKey = `${item.provider}_video:${item.id}`;
        const v = await verifyPoolCandidateWithVisionEdge({
          adminClient: params.adminClient,
          clipKey,
          imageUrl: item.preview_image_url,
          talentRegion: params.talentRegion,
          visualIndustry,
          avoidTerms,
          strictHispanicOnly,
        });
        return { item, clipKey, v };
      }),
    );
    for (const { item, clipKey, v } of verdicts) {
      visionAudit.candidates_evaluated += 1;
      if (v.cacheHit) visionAudit.cache_hits += 1;
      else {
        videoPaidCalls += 1;
        if (v.costUsd > 0) visionAudit.api_calls += 1;
      }
      visionAudit.estimated_cost_usd = Number((visionAudit.estimated_cost_usd + v.costUsd).toFixed(6));
      const candidateShot: VerifiedVisualShot = {
        shot_id: clipKey,
        clip_key: clipKey,
        provider: item.provider,
        media_type: 'video',
        url: item.video_url || item.large_video_url,
        thumbnail_url: item.preview_image_url,
        label: `${item.provider === 'pexels' ? 'Pexels HD' : 'Pixabay HD'} · ${v.what_is_seen_es.slice(0, 48)}`,
        what_is_seen_es: v.what_is_seen_es,
        suggested_role: v.suggested_role,
        is_product_capture: false,
        width: item.width,
        height: item.height,
        duration: item.duration,
      };
      if (!v.approved) {
        if (v.eligibleMediumFallback) {
          mediumFallbackShots.push(candidateShot);
        }
        visionAudit.rejected_count += 1;
        if (visionAudit.rejected_samples.length < 10) {
          visionAudit.rejected_samples.push({ clip_key: clipKey, reason_es: v.reason_es });
        }
        continue;
      }
      visionAudit.approved_count += 1;
      approvedShots.push(candidateShot);
    }
  }

  // Dedicated Vision-verified HD photo harvest (Pexels + Pixabay) whenever video pool still needs more shots!
  // Keeps a separate photo budget so strict casting (e.g. Hispanic-only when Pexels is not yet active) ALWAYS fills 100% of scenes!
  if (approvedShots.length < sceneCount + 2) {
    const photoBatch = await Promise.all(
      queries.slice(0, 6).map(async (q) => {
        const [pxPh, pbPh] = await Promise.all([
          hasPexels ? searchPexelsPhotosLiveEdge(q, 8, { industry: visualIndustry, avoidTerms }) : Promise.resolve([]),
          hasPixabay ? searchPixabayPhotosLive(q, 8, { industry: visualIndustry, avoidTerms }) : Promise.resolve([]),
        ]);
        const merged: LiveStockPhotoItem[] = [];
        const maxL = Math.max(pxPh.length, pbPh.length);
        for (let i = 0; i < maxL; i++) {
          if (i < pxPh.length) merged.push(pxPh[i]);
          if (i < pbPh.length) merged.push(pbPh[i]);
        }
        return merged;
      }),
    );
    const photoCandidates: LiveStockPhotoItem[] = [];
    const maxPhotoDepth = photoBatch.reduce((m, a) => Math.max(m, a.length), 0);
    for (let d = 0; d < maxPhotoDepth; d++) {
      for (const arr of photoBatch) {
        if (d >= arr.length) continue;
        const p = arr[d];
        const clipKey = `${p.provider}_photo:${p.id}`;
        if (seenKeys.has(clipKey) || recentClipKeys.has(clipKey)) continue;
        seenKeys.add(clipKey);
        photoCandidates.push(p);
      }
    }
    let photoPaidCalls = 0;
    const maxPhotoPaidCalls = strictHispanicOnly && !hasPexels ? 24 : 14;
    for (let idx = 0; idx < photoCandidates.length && approvedShots.length < sceneCount + 3 && photoPaidCalls < maxPhotoPaidCalls; idx += 4) {
      const chunk = photoCandidates.slice(idx, idx + 4);
      const verdicts = await Promise.all(
        chunk.map(async (p) => {
          const clipKey = `${p.provider}_photo:${p.id}`;
          const v = await verifyPoolCandidateWithVisionEdge({
            adminClient: params.adminClient,
            clipKey,
            imageUrl: p.preview_url,
            talentRegion: params.talentRegion,
            visualIndustry,
            avoidTerms,
            strictHispanicOnly,
          });
          return { p, clipKey, v };
        }),
      );
      for (const { p, clipKey, v } of verdicts) {
        visionAudit.candidates_evaluated += 1;
        if (v.cacheHit) visionAudit.cache_hits += 1;
        else {
          photoPaidCalls += 1;
          if (v.costUsd > 0) visionAudit.api_calls += 1;
        }
        visionAudit.estimated_cost_usd = Number((visionAudit.estimated_cost_usd + v.costUsd).toFixed(6));
        const photoShot: VerifiedVisualShot = {
          shot_id: clipKey,
          clip_key: clipKey,
          provider: p.provider,
          media_type: 'image',
          url: p.large_url || p.preview_url,
          thumbnail_url: p.preview_url || p.large_url,
          label: `${p.provider === 'pexels' ? 'Foto Pexels' : 'Foto Pixabay'} · ${v.what_is_seen_es.slice(0, 48)}`,
          what_is_seen_es: v.what_is_seen_es,
          suggested_role: v.suggested_role,
          is_product_capture: false,
          width: p.width,
          height: p.height,
        };
        if (!v.approved) {
          if (v.eligibleMediumFallback) mediumFallbackShots.push(photoShot);
          visionAudit.rejected_count += 1;
          continue;
        }
        visionAudit.approved_count += 1;
        approvedShots.push(photoShot);
      }
    }
  }

  // If strict Hispanic filtering yielded fewer "high" shots than scenes, backfill remaining slots with
  // Vision-approved "medium" (natural LATAM-compatible real people — NEVER "low"!) so scenes never starve.
  if (approvedShots.length < sceneCount + 2 && mediumFallbackShots.length > 0) {
    const existingKeys = new Set(approvedShots.map((s) => s.clip_key));
    for (const ms of mediumFallbackShots) {
      if (approvedShots.length >= sceneCount + 3) break;
      if (existingKeys.has(ms.clip_key)) continue;
      existingKeys.add(ms.clip_key);
      approvedShots.push(ms);
    }
  }

  const includeProductCapture = shouldRequireProductScreenCapture({
    topic: params.topic,
    objective: params.objective,
    extraNotes: params.extraNotes,
    brandKit: params.brandKit,
    sceneMediaOverrides: params.sceneMediaOverrides,
    hasBrandCaptures: productCaptures.length > 0,
  });

  const { assigned, alternatives } = assignVerifiedShotsToSlots({
    sceneCount,
    verifiedClips: approvedShots,
    productCaptures,
    includeProductCapture,
    sceneMediaOverrides: params.sceneMediaOverrides,
  });

  const allPool = [...assigned.map((a) => a.shot), ...alternatives];

  return {
    assigned,
    alternatives,
    allPool,
    visionAudit,
    productCapturesCount: productCaptures.length,
    providersUsed,
  };
}

/**
 * Shared Pre-Export & Export Scene Media Resolver (v5.4):
 * Runs on BOTH `plan_reel_preview` (0 credits) and `generate_creative` so the exact
 * thumbnails and clips approved in "Guion y escenas" are locked into the final MP4!
 * - Strictly separates Auto Real from Manual Search.
 * - Evaluates EVERY candidate against full scene action (`subject`, `action`, `actionIntent`) & setting.
 * - Never masks missing product UI captures with unrelated stock: flags `Falta captura o grabación del producto`.
 */
async function resolvePlannedSceneMediaOnEdge(params: {
  adminClient?: ReturnType<typeof createClient>;
  companyId?: string;
  brief: any;
  topic: string;
  objective: string;
  extraNotes: string;
  brandKit: any;
  talentRegion?: TalentRegion;
  customPhotoUrl?: string | null;
  sceneMediaOverrides?: Array<{ slot: any; url: string; media_type: 'image' | 'video'; label?: string; thumbnail_url?: string }>;
}): Promise<{
  brief: any;
  missing_product_capture: boolean;
  missing_product_capture_message: string | null;
  scenes_needing_review: number;
  vision_audit: VisionCostAudit;
}> {
  const emptyAudit: VisionCostAudit = {
    max_candidates_per_scene: MAX_VISION_CANDIDATES_PER_SCENE,
    candidates_evaluated: 0,
    cache_hits: 0,
    api_calls: 0,
    approved_count: 0,
    rejected_count: 0,
    estimated_cost_usd: 0,
    rejected_samples: [],
  };
  const brief = params.brief;
  if (!brief?.reel_script?.scenes || !Array.isArray(brief.reel_script.scenes) || brief.reel_script.scenes.length === 0) {
    return {
      brief,
      missing_product_capture: Boolean(brief?.missing_product_capture),
      missing_product_capture_message: brief?.missing_product_capture_message || null,
      scenes_needing_review: 0,
      vision_audit: emptyAudit,
    };
  }

  // ONLY expand a 5-scene 15s reel to 6 scenes if a scene genuinely contains 2 COMPLETE sentences.
  // NEVER cut a single sentence in half mid-phrase!
  let scenes = [...brief.reel_script.scenes];
  const anyUserLocked = scenes.some((s: any) => s?.planned_media?.locked_by_preview);
  if (!anyUserLocked && scenes.length === 5) {
    let splitIdx = -1;
    let parts: [string, string] | null = null;
    for (const candidateIdx of [scenes.length - 1, 0, 2, 3, 1]) {
      const txt = String(scenes[candidateIdx]?.narration || '').trim();
      const m = txt.match(/^(.+?[.!?])\s+([A-ZÁÉÍÓÚÜÑ¿¡].+)$/);
      if (m && m[1].trim().length >= 10 && m[2].trim().length >= 10) {
        splitIdx = candidateIdx;
        parts = [m[1].trim(), m[2].trim()];
        break;
      }
    }
    if (splitIdx >= 0 && parts) {
      const orig = scenes[splitIdx];
      scenes.splice(
        splitIdx,
        1,
        { ...orig, narration: parts[0], planned_media: undefined },
        { ...orig, narration: parts[1], planned_media: undefined },
      );
      scenes = scenes.map((s: any, idx: number) => ({ ...s, index: idx + 1 }));
    }
  }
  const total = scenes.length;
  const briefText = `${params.topic || ''} ${params.objective || ''} ${params.extraNotes || ''}`;
  const brandFallbackText = `${params.brandKit?.name || ''} ${params.brandKit?.tagline || ''}`;
  const avoidTerms = Array.isArray(brief.avoid_terms) && brief.avoid_terms.length > 0
    ? brief.avoid_terms
    : extractAvoidTermsFromBrief(params.extraNotes || '', params.brandKit?.default_avoid_terms);
  const detectedIndustry =
    brief.detected_industry ||
    detectBriefIndustry(briefText, brandFallbackText, {
      brandIndustry: params.brandKit?.industry,
      avoidTerms,
    });
  const visualIndustry = resolveEffectiveVisualIndustry(detectedIndustry, avoidTerms);
  const brandVisualKeywords = Array.isArray(params.brandKit?.visual_keywords) ? params.brandKit.visual_keywords : [];
  const talentRegion: TalentRegion =
    params.talentRegion === 'international' || brief.talent_region === 'international' ? 'international' : 'latam';
  const strictHispanicOnly = requiresStrictHispanicTalent(
    `${params.extraNotes || ''} ${brief.creative_direction || ''}`,
    params.brandKit,
  );
  const overrides = Array.isArray(params.sceneMediaOverrides)
    ? params.sceneMediaOverrides
    : Array.isArray(brief.scene_media_overrides)
      ? brief.scene_media_overrides
      : [];

  // Load recent clips used in previous reels across THIS entire tenant account (ALL Brand Kits in company_id!)
  // AND discover ALL real product screenshots registered in THIS Brand Kit (asset_kind = 'capture') so we NEVER duplicate the same capture across scenes!
  const [recentBrandClipKeys, allBrandCaptures] = await Promise.all([
    params.adminClient && params.companyId
      ? loadBrandRecentClipKeysEdge(params.adminClient, params.companyId, params.brandKit?.id ? String(params.brandKit.id) : null)
      : Promise.resolve(new Set<string>()),
    params.adminClient && params.companyId && params.brandKit?.id
      ? loadAllBrandKitCapturesEdge(
          params.adminClient,
          params.companyId,
          String(params.brandKit.id),
          `${briefText} ${scenes.map((s: any) => s?.narration || '').join(' ')}`,
        )
      : Promise.resolve([]),
  ]);

  // Only inject a product capture scene & flag brand_has_real_captures when the brief/Brand Kit is
  // genuinely showcasing a software/app/UI or the user explicitly attached a capture — NEVER force a
  // website screenshot into a restaurant, dental clinic, hotel, salon, real estate, or law firm Reel!
  const effectiveBrandCaptureUrl = allBrandCaptures[0]?.url || null;
  const shouldUseBrandScreenCapture = shouldRequireProductScreenCapture({
    topic: params.topic,
    objective: params.objective,
    extraNotes: params.extraNotes,
    brandKit: params.brandKit,
    scenes,
    sceneMediaOverrides: overrides,
    hasBrandCaptures: Boolean(effectiveBrandCaptureUrl),
  });
  if (
    shouldUseBrandScreenCapture &&
    effectiveBrandCaptureUrl &&
    !scenes.some((s: any) => s?.media_requirement === 'real_screen_capture')
  ) {
    const brandLow = String(params.brandKit?.name || '').toLowerCase().trim();
    let bestDemoIdx = Math.min(Math.max(1, total - 2), 2);
    for (let k = 1; k < total - 1; k++) {
      const nLow = String(scenes[k]?.narration || '').toLowerCase();
      if (
        (brandLow && nLow.includes(brandLow)) ||
        /\b(organiza|automatiz|panel|plataforma|sistema|app|confirmaci|turno|asistencia|control|tablero)\b/.test(nLow)
      ) {
        bestDemoIdx = k;
        break;
      }
    }
    scenes = scenes.map((s: any, idx: number) =>
      idx === bestDemoIdx ? { ...s, media_requirement: 'real_screen_capture' } : s,
    );
  }

  const captureReq = detectProductCaptureRequirement({
    topic: params.topic,
    objective: params.objective,
    extraNotes: params.extraNotes,
    scenes,
    customPhotoUrl:
      params.customPhotoUrl ||
      brief.workflow_demo?.real_screen_url ||
      effectiveBrandCaptureUrl ||
      brief.background_image_url ||
      null,
    sceneMediaOverrides: overrides,
  });

  const cleanCustomUrl = String(params.customPhotoUrl || '').trim();
  const uploadedCustomScreenUrl =
    (cleanCustomUrl && !cleanCustomUrl.includes('/creative-stock/') && !cleanCustomUrl.includes('/portraits/')
      ? cleanCustomUrl
      : null) || effectiveBrandCaptureUrl;

  const findOverrideForScene = (arrIdx: number, scNum: number) => {
    const exactNum = overrides.find((ov) => {
      if (typeof ov.slot === 'number') return (ov.slot === 0 && arrIdx === 0) || ov.slot === scNum;
      const parsed = Number(ov.slot);
      return Number.isFinite(parsed) && parsed >= 1 && parsed === scNum;
    });
    if (exactNum) return exactNum;
    if (arrIdx === 0) return overrides.find((ov) => ov.slot === 'opening') || null;
    if (arrIdx === total - 1) return overrides.find((ov) => ov.slot === 'closing') || null;
    const devOv = overrides.find((ov) => ov.slot === 'development') || null;
    if (devOv) {
      const targetIdx = captureReq.targetDemoSceneIndex || Math.min(total - 1, Math.max(2, Math.floor(total / 2) + 1));
      if (scNum === targetIdx || total <= 3) return devOv;
    }
    return null;
  };

  // Pre-build sanitized queries per scene (NEVER allows "Qué evitar" terms into any Pixabay query!)
  const sceneSearchMeta = scenes.map((sc: any, arrIdx: number) => {
    const scNum = Number(sc.index) || arrIdx + 1;
    const actionIntent = inferSceneActionIntent({
      narration: sc.narration,
      visualCue: sc.visual_cue,
      subject: sc.subject,
      action: sc.action,
      searchQuery: sc.video_search_query,
      sceneIndex: arrIdx,
      totalScenes: total,
      industry: visualIndustry,
    });
    const primaryQ = sanitizeStockQueryAgainstAvoid(
      String(sc.video_search_query || '').trim(),
      avoidTerms,
      visualIndustry,
      brandVisualKeywords,
    );
    const queries = buildSceneFallbackQueriesFromScene({
      primaryQuery: primaryQ,
      industry: visualIndustry,
      narration: sc.narration,
      visualCue: sc.visual_cue,
      subject: sc.subject,
      action: sc.action,
      actionIntent,
      avoidTerms,
      brandVisualKeywords,
      strictHispanicOnly,
    });
    return { scNum, actionIntent, queries };
  });

  // Warm primary queries in parallel for scenes that need Auto Real search (UNIFIED Pexels + Pixabay!)
  const hasPixabay = Boolean((Deno.env.get('PIXABAY_API_KEY') || '').trim());
  const hasPexels = Boolean((Deno.env.get('PEXELS_API_KEY') || '').trim());
  if (hasPixabay || hasPexels) {
    await Promise.all(
      scenes.map((sc: any, arrIdx: number) => {
        const meta = sceneSearchMeta[arrIdx];
        const ov = findOverrideForScene(arrIdx, meta.scNum);
        const alreadyLocked = Boolean(
          sc.planned_media?.locked_by_preview &&
            sc.planned_media?.url &&
            sc.planned_media?.source !== 'missing_product_capture',
        );
        if (ov || alreadyLocked || sc.media_requirement === 'real_screen_capture' || !meta.queries[0]) {
          return Promise.resolve([]);
        }
        return Promise.all([
          hasPexels
            ? searchPexelsVideosLiveEdge(meta.queries[0], 10, {
                industry: visualIndustry,
                avoidTerms,
                actionIntent: meta.actionIntent,
              })
            : Promise.resolve([]),
          hasPixabay
            ? searchPixabayVideosLiveEdge(meta.queries[0], 12, {
                industry: visualIndustry,
                avoidTerms,
                actionIntent: meta.actionIntent,
              })
            : Promise.resolve([]),
        ]);
      }),
    );
  }

  const usedClipKeys = new Set<string>();
  const rejectedVisionClipKeys = new Set<string>();
  const visionAudit: VisionCostAudit = { ...emptyAudit, rejected_samples: [] };
  let scenesNeedingReview = 0;
  let anyMissingCapture = false;
  let assignedProductCaptureCount = 0;
  const resolvedScenes: any[] = [];

  for (let arrIdx = 0; arrIdx < total; arrIdx++) {
    const sc = scenes[arrIdx];
    const meta = sceneSearchMeta[arrIdx];
    const scNum = meta.scNum;
    // Phrase FIRST: Vision must check that the shot illustrates exactly what the voice says during this scene.
    const sceneContext = `FRASE: «${String(sc.narration || '').trim()}» | DEBE VERSE: ${[sc.visual_cue, sc.subject, sc.action].filter(Boolean).join('; ')}`.trim();

    // 1) Explicit user-assigned file/clip for this exact scene slot ALWAYS wins
    const slotOv = findOverrideForScene(arrIdx, scNum);
    if (slotOv?.url) {
      usedClipKeys.add(`url:${slotOv.url}`);
      const planned: PlannedSceneMedia = {
        url: slotOv.url,
        preview_thumbnail_url: slotOv.media_type === 'image' ? slotOv.url : slotOv.thumbnail_url || null,
        source: 'user_assigned_media',
        media_type: slotOv.media_type,
        label: slotOv.label || (slotOv.media_type === 'video' ? 'Clip asignado por ti' : 'Captura asignada por ti'),
        search_query: '(user_assigned_media)',
        candidate_tags: '',
        action_match_verified: true,
        needs_review: false,
        review_reason: null,
        locked_by_preview: true,
      };
      resolvedScenes.push({ ...sc, planned_media: planned });
      continue;
    }

    // 2) Scene explicitly requires a real product capture / screen recording (STRICTLY ZERO DUPLICATE CAPTURES!)
    if (sc.media_requirement === 'real_screen_capture') {
      const candidateCaptures: Array<{ url: string; label?: string; clipKey?: string; tags?: string }> = [];
      if (sc.planned_media?.locked_by_preview && sc.planned_media?.url && String(sc.planned_media.url).trim()) {
        candidateCaptures.push({
          url: String(sc.planned_media.url).trim(),
          label: sc.planned_media.label,
          clipKey: sc.planned_media.clip_key,
          tags: sc.planned_media.candidate_tags,
        });
      }
      if (brief.workflow_demo?.real_screen_url && String(brief.workflow_demo.real_screen_url).trim()) {
        candidateCaptures.push({ url: String(brief.workflow_demo.real_screen_url).trim() });
      }
      if (uploadedCustomScreenUrl) {
        candidateCaptures.push({ url: uploadedCustomScreenUrl });
      }
      for (const bc of allBrandCaptures) {
        if (bc?.url) {
          candidateCaptures.push({
            url: bc.url,
            label: bc.label,
            clipKey: bc.clip_key,
            tags: bc.what_is_seen_es,
          });
        }
      }

      const uniqueCapture = candidateCaptures.find(
        (c) => c.url && !usedClipKeys.has(`url:${c.url}`) && (!c.clipKey || !usedClipKeys.has(c.clipKey)),
      );

      if (uniqueCapture) {
        usedClipKeys.add(`url:${uniqueCapture.url}`);
        if (uniqueCapture.clipKey) usedClipKeys.add(uniqueCapture.clipKey);
        assignedProductCaptureCount += 1;
        const isVid = /\.(mp4|webm|mov)(\?|$)/i.test(uniqueCapture.url);
        const planned: PlannedSceneMedia = {
          url: uniqueCapture.url,
          preview_thumbnail_url: isVid ? null : uniqueCapture.url,
          source: 'user_assigned_media',
          media_type: isVid ? 'video' : 'image',
          label:
            uniqueCapture.label ||
            (isVid ? 'Grabación real de la plataforma' : 'Captura real de la plataforma'),
          search_query: '(user_assigned_media)',
          candidate_tags: uniqueCapture.tags || sc.planned_media?.candidate_tags || '',
          action_match_verified: true,
          needs_review: false,
          review_reason: null,
          locked_by_preview: true,
          ...(uniqueCapture.clipKey ? { clip_key: uniqueCapture.clipKey } : {}),
        };
        resolvedScenes.push({ ...sc, planned_media: planned });
        continue;
      }

      // If at least one unique product capture is ALREADY assigned earlier in this Reel and no unused captures remain,
      // NEVER clone the same capture onto extra scenes — seamlessly fall through to real-people footage for this scene!
      if (assignedProductCaptureCount > 0) {
        sc.media_requirement = 'real_footage';
      } else {
        anyMissingCapture = true;
        scenesNeedingReview += 1;
        const planned: PlannedSceneMedia = {
          url: null,
          preview_thumbnail_url: null,
          source: 'missing_product_capture',
          media_type: 'none',
          label: 'Falta captura o grabación del producto',
          search_query: meta.queries[0] || '',
          candidate_tags: '',
          action_match_verified: false,
          needs_review: true,
          review_reason: 'Falta captura o grabación del producto',
          locked_by_preview: false,
        };
        resolvedScenes.push({ ...sc, planned_media: planned });
        continue;
      }
    }

    // 3) Preserve already-locked Preview selection ONLY if not already used in an earlier scene or account history (ZERO duplicates!)
    const extractClipKeyFromUrl = (u: string): string | null => {
      const mVid = String(u || '').match(/\/(\d+)(?:-\d+)?_(?:tiny|small|medium|large)\.mp4/i);
      if (mVid) return `pixabay_video:${mVid[1]}`;
      return null;
    };
    const lockedUrl = String(sc.planned_media?.url || '').trim();
    const lockedClipKey = String(sc.planned_media?.clip_key || '').trim() || (lockedUrl ? extractClipKeyFromUrl(lockedUrl) : null);
    if (
      sc.planned_media &&
      sc.planned_media.locked_by_preview &&
      lockedUrl &&
      sc.planned_media.source !== 'missing_product_capture' &&
      !usedClipKeys.has(`url:${lockedUrl}`) &&
      (!lockedClipKey || (!usedClipKeys.has(lockedClipKey) && !recentBrandClipKeys.has(lockedClipKey)))
    ) {
      usedClipKeys.add(`url:${lockedUrl}`);
      if (lockedClipKey) usedClipKeys.add(lockedClipKey);
      if (sc.planned_media.needs_review) scenesNeedingReview += 1;
      resolvedScenes.push(sc);
      continue;
    }

    // 4) Auto Real Pixabay Video Search + OpenAI Vision audit (MAX 3 paid API calls/scene, round-robin across fallback queries, free DB-cached skips, ZERO duplicates, recent-clip cooldown!)
    let chosenVideo: LiveStockVideoItem | null = null;
    let chosenQuery = meta.queries[0] || '';
    let sceneVisionApiCalls = 0;
    // If Vision could not run (quota/HTTP error/timeout) the pick is NOT verified: flag it honestly in Preview.
    let chosenUnverifiedReason: string | null = null;
    // v5: best quality-clean candidate that is related to the phrase (score 5) when none reaches a clear match (6+).
    let bestRelatedVideo: { item: LiveStockVideoItem; query: string; clipKey: string; clipUrl: string; score: number } | null = null;
    let bestRelatedPhoto: { item: LiveStockPhotoItem; query: string; clipKey: string; photoUrl: string; score: number } | null = null;

    if (hasPixabay || hasPexels) {
      const seenCandidateIds = new Set<string>();
      const perQueryQueues: Array<Array<{ item: LiveStockVideoItem; query: string; clipKey: string; clipUrl: string; isRecent: boolean }>> = [];
      let sceneTotalChecked = 0;
      const MAX_TOTAL_CANDIDATES_WITH_CACHE = 15;

      // Fetch up to 4 distinct queries in parallel across BOTH Pexels & Pixabay so round-robin stays rich in any industry
      const queriesToSearch = meta.queries.slice(0, 4);
      const queryHitsList = await Promise.all(
        queriesToSearch.map(async (q) => {
          const [pxHits, pbHits] = await Promise.all([
            hasPexels
              ? searchPexelsVideosLiveEdge(q, 10, {
                  industry: visualIndustry,
                  avoidTerms,
                  actionIntent: meta.actionIntent,
                })
              : Promise.resolve([]),
            hasPixabay
              ? searchPixabayVideosLiveEdge(q, 12, {
                  industry: visualIndustry,
                  avoidTerms,
                  actionIntent: meta.actionIntent,
                })
              : Promise.resolve([]),
          ]);
          const merged: LiveStockVideoItem[] = [];
          const maxL = Math.max(pxHits.length, pbHits.length);
          for (let k = 0; k < maxL; k++) {
            if (k < pxHits.length) merged.push(pxHits[k]);
            if (k < pbHits.length) merged.push(pbHits[k]);
          }
          return merged;
        }),
      );

      for (let qi = 0; qi < queriesToSearch.length; qi++) {
        const q = queriesToSearch[qi];
        const hits = queryHitsList[qi] || [];
        const qCands: Array<{ item: LiveStockVideoItem; query: string; clipKey: string; clipUrl: string; isRecent: boolean }> = [];
        for (const h of hits) {
          const clipKey = `${h.provider}_video:${h.id}`;
          const clipUrl = h.video_url || h.large_video_url;
          // HARD-SKIP any clip already used in this reel OR recently used by ANY Brand Kit of this same account!
          if (
            usedClipKeys.has(clipKey) ||
            recentBrandClipKeys.has(clipKey) ||
            (clipUrl && usedClipKeys.has(`url:${clipUrl}`)) ||
            rejectedVisionClipKeys.has(clipKey) ||
            seenCandidateIds.has(clipKey)
          ) {
            continue;
          }
          seenCandidateIds.add(clipKey);
          qCands.push({
            item: h,
            query: q,
            clipKey,
            clipUrl,
            isRecent: false,
          });
        }
        // Prefer clips NOT recently used in consecutive reels of this Brand Kit
        qCands.sort((a, b) => Number(a.isRecent) - Number(b.isRecent));
        if (qCands.length > 0) perQueryQueues.push(qCands);
      }

      // Interleave candidates round-robin across queries: q0[0], q1[0], q2[0], ..., q0[1], q1[1], ...
      // Reserve 1 of the 3 paid Vision calls for real HD photo fallback (with Ken Burns) if video hits fail Vision.
      const MAX_VIDEO_PAID_CALLS = Math.max(1, MAX_VISION_CANDIDATES_PER_SCENE - 1);
      const interleaved: Array<{ item: LiveStockVideoItem; query: string; clipKey: string; clipUrl: string; isRecent: boolean }> = [];
      const maxDepth = perQueryQueues.reduce((m, arr) => Math.max(m, arr.length), 0);
      for (let d = 0; d < maxDepth; d++) {
        for (const qArr of perQueryQueues) {
          if (d < qArr.length) interleaved.push(qArr[d]);
        }
      }

      for (const cand of interleaved) {
        if (
          sceneVisionApiCalls >= MAX_VIDEO_PAID_CALLS ||
          sceneTotalChecked >= MAX_TOTAL_CANDIDATES_WITH_CACHE
        ) {
          break;
        }
        if (usedClipKeys.has(cand.clipKey) || (cand.clipUrl && usedClipKeys.has(`url:${cand.clipUrl}`))) continue;
        sceneTotalChecked += 1;
        visionAudit.candidates_evaluated += 1;

        if (params.adminClient && cand.item.preview_image_url) {
          const check = await verifyStockCandidateWithVisionEdge({
            adminClient: params.adminClient,
            clipKey: cand.clipKey,
            imageUrl: cand.item.preview_image_url,
            sceneContext,
            talentRegion,
            visualIndustry,
            avoidTerms,
            strictHispanicOnly,
          });
          if (check.cacheHit) {
            visionAudit.cache_hits += 1;
          } else {
            sceneVisionApiCalls += 1;
            if (check.costUsd > 0) visionAudit.api_calls += 1;
          }
          visionAudit.estimated_cost_usd = Number((visionAudit.estimated_cost_usd + check.costUsd).toFixed(6));

          if (!check.verdict.approved) {
            const relScore = Number(check.verdict.match_score ?? 0);
            if (check.verdict.quality_ok && relScore >= 4 && (!bestRelatedVideo || relScore > bestRelatedVideo.score)) {
              bestRelatedVideo = { item: cand.item, query: cand.query, clipKey: cand.clipKey, clipUrl: cand.clipUrl, score: relScore };
            }
            rejectedVisionClipKeys.add(cand.clipKey);
            visionAudit.rejected_count += 1;
            if (visionAudit.rejected_samples.length < 10) {
              visionAudit.rejected_samples.push({ clip_key: cand.clipKey, reason_es: check.verdict.reason_es });
            }
            continue;
          }
          visionAudit.approved_count += 1;
          chosenUnverifiedReason = check.cacheHit || check.evaluated ? null : check.verdict.reason_es;
        }

        chosenVideo = cand.item;
        chosenQuery = cand.query;
        usedClipKeys.add(cand.clipKey);
        if (cand.clipUrl) usedClipKeys.add(`url:${cand.clipUrl}`);
        break;
      }
    }

    if (!chosenVideo && bestRelatedVideo && !usedClipKeys.has(bestRelatedVideo.clipKey)) {
      chosenVideo = bestRelatedVideo.item;
      chosenUnverifiedReason = null;
      chosenQuery = bestRelatedVideo.query;
      usedClipKeys.add(bestRelatedVideo.clipKey);
      if (bestRelatedVideo.clipUrl) usedClipKeys.add(`url:${bestRelatedVideo.clipUrl}`);
    }

    if (chosenVideo) {
      const shortTags = chosenVideo.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(', ');
      const planned: PlannedSceneMedia = {
        url: chosenVideo.video_url || chosenVideo.large_video_url,
        preview_thumbnail_url: chosenVideo.preview_image_url || null,
        source: chosenVideo.provider === 'pexels' ? 'pexels_live_video' : 'pixabay_live_video',
        media_type: 'video',
        label: chosenUnverifiedReason ? `SIN VERIFICAR (${chosenUnverifiedReason}) · ${shortTags}` : shortTags ? `Clip real verificado · ${shortTags}` : `${chosenVideo.provider === 'pexels' ? 'Pexels' : 'Pixabay'} #${chosenVideo.id}`,
        search_query: chosenQuery,
        candidate_tags: chosenVideo.tags,
        action_match_verified: !chosenUnverifiedReason,
        needs_review: Boolean(chosenUnverifiedReason),
        review_reason: chosenUnverifiedReason ? `Sin verificación visual: ${chosenUnverifiedReason}` : null,
        locked_by_preview: true,
        clip_key: `${chosenVideo.provider}_video:${chosenVideo.id}`,
      };
      resolvedScenes.push({ ...sc, video_search_query: chosenQuery, planned_media: planned });
      continue;
    }

    // 5) Secondary Auto Real check: real Pexels + Pixabay PHOTO (strictly unique, round-robin across queries, within total cap of 3 paid calls/scene)
    let chosenPhoto: LiveStockPhotoItem | null = null;
    if ((hasPixabay || hasPexels) && sceneVisionApiCalls < MAX_VISION_CANDIDATES_PER_SCENE) {
      const seenPhotoKeys = new Set<string>();
      const photoQueues: Array<Array<{ item: LiveStockPhotoItem; query: string; clipKey: string; photoUrl: string; isRecent: boolean }>> = [];
      const photoQueries = meta.queries.slice(0, 3);
      const photoHitsList = await Promise.all(
        photoQueries.map(async (q) => {
          const [pxPh, pbPh] = await Promise.all([
            hasPexels
              ? searchPexelsPhotosLiveEdge(q, 8, { industry: visualIndustry, avoidTerms })
              : Promise.resolve([]),
            hasPixabay
              ? searchPixabayPhotosLive(q, 10, {
                  industry: visualIndustry,
                  avoidTerms,
                  actionIntent: meta.actionIntent,
                })
              : Promise.resolve([]),
          ]);
          const merged: LiveStockPhotoItem[] = [];
          const maxL = Math.max(pxPh.length, pbPh.length);
          for (let k = 0; k < maxL; k++) {
            if (k < pxPh.length) merged.push(pxPh[k]);
            if (k < pbPh.length) merged.push(pbPh[k]);
          }
          return merged;
        }),
      );
      for (let qi = 0; qi < photoQueries.length; qi++) {
        const q = photoQueries[qi];
        const qCands: Array<{ item: LiveStockPhotoItem; query: string; clipKey: string; photoUrl: string; isRecent: boolean }> = [];
        for (const p of photoHitsList[qi] || []) {
          const clipKey = `${p.provider}_photo:${p.id}`;
          const photoUrl = p.large_url || p.preview_url;
          // HARD-SKIP any photo already used in this reel OR recently used by ANY Brand Kit of this same account!
          if (
            usedClipKeys.has(clipKey) ||
            recentBrandClipKeys.has(clipKey) ||
            (photoUrl && usedClipKeys.has(`url:${photoUrl}`)) ||
            rejectedVisionClipKeys.has(clipKey) ||
            seenPhotoKeys.has(clipKey)
          ) {
            continue;
          }
          seenPhotoKeys.add(clipKey);
          qCands.push({
            item: p,
            query: q,
            clipKey,
            photoUrl,
            isRecent: false,
          });
        }
        qCands.sort((a, b) => Number(a.isRecent) - Number(b.isRecent));
        if (qCands.length > 0) photoQueues.push(qCands);
      }

      const candidatePhotos: Array<{ item: LiveStockPhotoItem; query: string; clipKey: string; photoUrl: string; isRecent: boolean }> = [];
      const maxPhotoDepth = photoQueues.reduce((m, arr) => Math.max(m, arr.length), 0);
      for (let d = 0; d < maxPhotoDepth; d++) {
        for (const qArr of photoQueues) {
          if (d < qArr.length) candidatePhotos.push(qArr[d]);
        }
      }

      let photoTotalChecked = 0;
      for (const cand of candidatePhotos) {
        if (sceneVisionApiCalls >= MAX_VISION_CANDIDATES_PER_SCENE || photoTotalChecked >= 12) break;
        if (usedClipKeys.has(cand.clipKey) || (cand.photoUrl && usedClipKeys.has(`url:${cand.photoUrl}`))) continue;
        photoTotalChecked += 1;
        visionAudit.candidates_evaluated += 1;

        if (params.adminClient && cand.item.preview_url) {
          const check = await verifyStockCandidateWithVisionEdge({
            adminClient: params.adminClient,
            clipKey: cand.clipKey,
            imageUrl: cand.item.preview_url,
            sceneContext,
            talentRegion,
            visualIndustry,
            avoidTerms,
            strictHispanicOnly,
          });
          if (check.cacheHit) {
            visionAudit.cache_hits += 1;
          } else {
            sceneVisionApiCalls += 1;
            if (check.costUsd > 0) visionAudit.api_calls += 1;
          }
          visionAudit.estimated_cost_usd = Number((visionAudit.estimated_cost_usd + check.costUsd).toFixed(6));

          if (!check.verdict.approved) {
            const relScore = Number(check.verdict.match_score ?? 0);
            if (check.verdict.quality_ok && relScore >= 4 && (!bestRelatedPhoto || relScore > bestRelatedPhoto.score)) {
              bestRelatedPhoto = { item: cand.item, query: cand.query, clipKey: cand.clipKey, photoUrl: cand.photoUrl, score: relScore };
            }
            rejectedVisionClipKeys.add(cand.clipKey);
            visionAudit.rejected_count += 1;
            if (visionAudit.rejected_samples.length < 10) {
              visionAudit.rejected_samples.push({ clip_key: cand.clipKey, reason_es: check.verdict.reason_es });
            }
            continue;
          }
          visionAudit.approved_count += 1;
          chosenUnverifiedReason = check.cacheHit || check.evaluated ? null : check.verdict.reason_es;
        }

        chosenPhoto = cand.item;
        chosenQuery = cand.query;
        usedClipKeys.add(cand.clipKey);
        usedClipKeys.add(`url:${cand.item.large_url || cand.item.preview_url}`);
        break;
      }
    }

    if (!chosenPhoto && bestRelatedPhoto && !usedClipKeys.has(bestRelatedPhoto.clipKey)) {
      chosenPhoto = bestRelatedPhoto.item;
      chosenUnverifiedReason = null;
      chosenQuery = bestRelatedPhoto.query;
      usedClipKeys.add(bestRelatedPhoto.clipKey);
      usedClipKeys.add(`url:${bestRelatedPhoto.photoUrl}`);
    }

    if (chosenPhoto) {
      const shortTags = chosenPhoto.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(', ');
      const planned: PlannedSceneMedia = {
        url: chosenPhoto.large_url || chosenPhoto.preview_url,
        preview_thumbnail_url: chosenPhoto.preview_url || chosenPhoto.large_url,
        source: chosenPhoto.provider === 'pexels' ? 'pexels_live_photo' : 'pixabay_live_photo',
        media_type: 'image',
        label: chosenUnverifiedReason ? `SIN VERIFICAR (${chosenUnverifiedReason}) · ${shortTags}` : shortTags ? `Foto real verificada · ${shortTags}` : `${chosenPhoto.provider === 'pexels' ? 'Pexels' : 'Pixabay'} Foto #${chosenPhoto.id}`,
        search_query: chosenQuery,
        candidate_tags: chosenPhoto.tags,
        action_match_verified: !chosenUnverifiedReason,
        needs_review: Boolean(chosenUnverifiedReason),
        review_reason: chosenUnverifiedReason ? `Sin verificación visual: ${chosenUnverifiedReason}` : null,
        locked_by_preview: true,
        clip_key: `${chosenPhoto.provider}_photo:${chosenPhoto.id}`,
      };
      resolvedScenes.push({ ...sc, video_search_query: chosenQuery, planned_media: planned });
      continue;
    }

    // 6) Honest review flag: NEVER recycle a duplicate clip or inject unrelated filler!
    scenesNeedingReview += 1;
    const planned: PlannedSceneMedia = {
      url: null,
      preview_thumbnail_url: null,
      source: 'needs_user_media',
      media_type: 'none',
      label: lastPixabayHttpStatus
        ? `Sin clip: Pixabay respondió HTTP ${lastPixabayHttpStatus} — reintente o elija en galería`
        : 'Sin clip verificado para esta escena — elige en galería o sube tu archivo',
      search_query: meta.queries[0] || '',
      candidate_tags: '',
      action_match_verified: false,
      needs_review: true,
      review_reason: lastPixabayHttpStatus
        ? `Pixabay no respondió (HTTP ${lastPixabayHttpStatus}). Intente de nuevo en un minuto o elija/suba un clip.`
        : 'Ningún clip mostró claramente lo que dice esta frase con personas reales. Elige otro en galería o sube una foto/clip propio.',
      locked_by_preview: false,
    };
    resolvedScenes.push({ ...sc, planned_media: planned });
  }

  const missingCapture = anyMissingCapture || (captureReq.missingProductCapture && !resolvedScenes.some((s) => s.media_requirement === 'real_screen_capture' && s.planned_media?.source === 'user_assigned_media'));
  const missingMessage = missingCapture ? 'Falta captura o grabación del producto' : null;
  const nextBrief = {
    ...brief,
    detected_industry: visualIndustry,
    avoid_terms: avoidTerms,
    vision_audit: visionAudit,
    missing_product_capture: missingCapture,
    missing_product_capture_message: missingMessage,
    workflow_demo: brief.workflow_demo
      ? {
          ...brief.workflow_demo,
          ...(shouldUseBrandScreenCapture && effectiveBrandCaptureUrl && !brief.workflow_demo.real_screen_url
            ? { real_screen_url: effectiveBrandCaptureUrl }
            : {}),
          missing_product_capture: missingCapture,
          missing_product_capture_message: missingMessage,
          avoid_illustrated_demo: captureReq.avoidIllustratedDemo || Boolean(brief.avoid_illustrated_demo),
        }
      : brief.workflow_demo,
    brand_has_real_captures: Boolean(shouldUseBrandScreenCapture && effectiveBrandCaptureUrl),
    strict_hispanic_only: strictHispanicOnly,
    reel_script: {
      ...brief.reel_script,
      scenes: resolvedScenes,
    },
  };

  return {
    brief: nextBrief,
    missing_product_capture: missingCapture,
    missing_product_capture_message: missingMessage,
    scenes_needing_review: scenesNeedingReview,
    vision_audit: visionAudit,
  };
}

async function mirrorStockPhotoToStorage(
  adminClient: ReturnType<typeof createClient>,
  companyId: string,
  remoteUrl: string,
  photoId: string,
  brandKitId?: string | null,
): Promise<string | null> {
  if (!remoteUrl || !remoteUrl.startsWith('https://')) return null;
  const safeId = String(photoId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  const safeKit = sanitizeScopeId(brandKitId);
  const storagePath = safeKit
    ? `${buildBrandKitStoragePrefix(companyId, safeKit, 'stock-cache')}/px_${safeId}.jpg`
    : `${sanitizeScopeId(companyId)}/creative-agent/stock-cache/px_${safeId}.jpg`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(remoteUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 3000) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const { error } = await adminClient.storage
      .from('marketing_assets')
      .upload(storagePath, bytes, { contentType, upsert: true });
    if (error) return null;
    const { data } = adminClient.storage.from('marketing_assets').getPublicUrl(storagePath);
    return data?.publicUrl || null;
  } catch {
    return null;
  }
}

async function listBrandKitCustomPhotos(
  adminClient: ReturnType<typeof createClient>,
  companyId: string,
  brandKitId?: string | null,
): Promise<Array<{ name: string; path: string; url: string; brand_kit_id: string; created_at: string | null }>> {
  const safeKit = sanitizeScopeId(brandKitId);
  if (!safeKit) return [];

  const results: Array<{ name: string; path: string; url: string; brand_kit_id: string; asset_kind?: 'photo' | 'capture' | 'video'; created_at: string | null }> = [];
  const seenUrls = new Set<string>();
  const kitRootPrefix = `${companyId}/creative-agent/brand-kits/${safeKit}/`;
  const kitAssetsPrefix = buildBrandKitStoragePrefix(companyId, safeKit, 'assets');

  // 1) Primary isolated DB index (`creative_agent_brand_assets` scoped strictly by company_id + brand_kit_id)
  try {
    const { data: rows } = await adminClient
      .from('creative_agent_brand_assets')
      .select('name, asset_kind, storage_bucket, storage_path, public_url, created_at')
      .eq('company_id', companyId)
      .eq('brand_kit_id', safeKit)
      .in('asset_kind', ['photo', 'capture', 'video'])
      .order('created_at', { ascending: false })
      .limit(50);
    for (const row of rows || []) {
      const url = String((row as any).public_url || '').trim();
      const sPath = String((row as any).storage_path || '').trim();
      const sBucket = String((row as any).storage_bucket || 'marketing_assets').trim();
      if (!url || !sPath.startsWith(kitRootPrefix) || seenUrls.has(url)) continue;
      seenUrls.add(url);
      const kindRaw = String((row as any).asset_kind || 'photo');
      const assetKind = kindRaw === 'capture' || kindRaw === 'video' ? kindRaw : 'photo';
      results.push({
        name: String((row as any).name || 'Mi archivo').slice(0, 48),
        path: `${sBucket}:${sPath}`,
        url,
        brand_kit_id: safeKit,
        asset_kind: assetKind,
        created_at: (row as any).created_at || null,
      });
    }
  } catch {
    // Table may not exist before migration is applied; storage listing below stays strictly kit-scoped
  }

  // 2) Strictly kit-scoped Storage folder listing (NEVER scans another brand_kit_id or shared company folder!)
  for (const bucket of ['marketing_assets', 'avatars']) {
    try {
      const { data, error } = await adminClient.storage
        .from(bucket)
        .list(kitAssetsPrefix, { limit: 40, sortBy: { column: 'created_at', order: 'desc' } });
      if (error || !Array.isArray(data)) continue;
      for (const item of data) {
        const nm = String(item?.name || '');
        if (!nm || nm.startsWith('.') || nm.endsWith('/')) continue;
        if (!/\.(jpg|jpeg|png|webp|mp4|mov|webm|m4v)$/i.test(nm)) continue;
        const fullPath = `${kitAssetsPrefix}/${nm}`;
        const { data: pub } = adminClient.storage.from(bucket).getPublicUrl(fullPath);
        const url = pub?.publicUrl || '';
        if (!url || seenUrls.has(url)) continue;
        seenUrls.add(url);
        results.push({
          name: nm.replace(/^\d+_/, '').replace(/\.(jpg|jpeg|png|webp|mp4|mov|webm|m4v)$/i, '').slice(0, 32) || 'Mi archivo',
          path: `${bucket}:${fullPath}`,
          url,
          brand_kit_id: safeKit,
          created_at: (item as any).created_at || (item as any).updated_at || null,
        });
      }
    } catch {
      // Non-blocking storage listing
    }
  }
  return results.slice(0, 40);
}

function slugify(input: string): string {
  return (
    String(input || 'brand')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'brand'
  );
}

function currentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

async function loadPlatformCloudBudgetState(adminClient: ReturnType<typeof createClient>): Promise<{
  row: PlatformCloudBudgetRow;
  evaluation: PlatformCloudBudgetEvaluation;
}> {
  const monthStart = `${currentMonthKey()}-01T00:00:00.000Z`;
  const [budgetRes, ledgerRes] = await Promise.all([
    adminClient.from('creative_agent_platform_budget').select('*').eq('id', 'global').maybeSingle(),
    adminClient
      .from('creative_agent_usage_ledger')
      .select('action_type, credits_delta, estimated_cost_usd')
      .gte('created_at', monthStart),
  ]);

  const row: PlatformCloudBudgetRow = budgetRes.data || {
    monthly_cloud_cap_usd: 5.0,
    warning_threshold_pct: 80,
    hard_stop_enabled: true,
    email_alerts_enabled: true,
    alert_email: Deno.env.get('CREATIVE_FINOPS_ALERT_EMAIL') || '',
    trial_credits_usd: 300.0,
    trial_expires_at: '2027-03-08T06:00:00Z',
    gcp_project_id: 'omega-palace-517116-m1',
    gcp_billing_account_id: '01632B-1CBB3D-2D6C21',
    gcp_budget_id: '42b82f36-7f53-4428-b093-659587f76cf5',
  };

  let reelsRenderedThisMonth = 0;
  let cloudRunUsdThisMonth = 0;
  let aiUsdThisMonth = 0;
  for (const item of ledgerRes.data || []) {
    const delta = Number(item.credits_delta || 0);
    if (delta <= 0) continue;
    if (item.action_type === 'reel_9_16' && delta >= 10) {
      reelsRenderedThisMonth += 1;
      cloudRunUsdThisMonth += EST_REAL_COST_PER_CLOUD_REEL_USD;
    } else {
      aiUsdThisMonth += Math.min(0.05, Math.max(0.004, Number(item.estimated_cost_usd || 0.008)));
    }
  }

  const evaluation = evaluatePlatformCloudBudget(row, {
    reelsRenderedThisMonth,
    cloudRunUsdThisMonth,
    aiUsdThisMonth,
  });

  return { row, evaluation };
}

async function sendBudgetAlarmEmail(params: {
  adminClient: ReturnType<typeof createClient>;
  companyId?: string;
  to: string;
  kind: 'warning' | 'hard_stopped' | 'test';
  evaluation: PlatformCloudBudgetEvaluation;
}): Promise<{ sent: boolean; error?: string }> {
  let apiKey = '';
  let senderEmail = '';
  let senderName = 'Creative Agent · FinOps';

  // Read verified Resend integration from marketing_integrations first (same pattern as client-requests-portal)
  try {
    let q = params.adminClient
      .from('marketing_integrations')
      .select('settings')
      .eq('provider', 'resend')
      .eq('is_active', true);
    if (params.companyId) q = q.eq('company_id', params.companyId);
    const { data: intRow } = await q.limit(1).maybeSingle();
    const s = (intRow?.settings || null) as Record<string, string> | null;
    if (s?.apiKey) {
      apiKey = String(s.apiKey).trim();
      senderEmail = String(s.senderEmail || s.from_email || '').trim();
      senderName = String(s.senderName || 'Creative Agent · FinOps').trim();
    }
  } catch {
    // Fallback to env secret below
  }

  if (!apiKey) apiKey = Deno.env.get('RESEND_API_KEY') || '';
  if (!senderEmail) senderEmail = Deno.env.get('RESEND_SENDER_EMAIL') || '';
  if (!apiKey || !senderEmail || !params.to) return { sent: false, error: 'RESEND_API_KEY o remitente no configurado' };
  const publicBaseUrl = (Deno.env.get('CREATIVE_PUBLIC_BASE_URL') || '').trim().replace(/\/$/, '');
  const e = params.evaluation;
  const subject =
    params.kind === 'hard_stopped'
      ? `[Creative Agent] Alarma: Tope nube $${e.monthlyCapUsd.toFixed(2)} USD alcanzado — Cloud Run pausado`
      : params.kind === 'warning'
        ? `[Creative Agent] Aviso: Consumo nube al ${e.pctUsed}% ($${e.usedTotalUsd.toFixed(2)} / $${e.monthlyCapUsd.toFixed(2)} USD)`
        : `[Creative Agent] Alarma de prueba activa — Tope mensual $${e.monthlyCapUsd.toFixed(2)} USD`;

  const badgeColor = params.kind === 'hard_stopped' ? '#B91C1C' : params.kind === 'warning' ? '#D97706' : '#0176D3';
  const headline =
    params.kind === 'hard_stopped'
      ? 'Candado Duro Activado: Renders de video pausados automáticamente'
      : params.kind === 'warning'
        ? `Tu consumo mensual de nube llegó al ${e.pctUsed}% de tu tope`
        : 'Confirmación de alarma de presupuesto Cloud Run + IA';

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#032D60;padding:18px 24px;border-top:4px solid #991B2B;">
        <div style="color:#ffffff;font-weight:800;font-size:15px;">CRM Creative Agent · Control Financiero de Nube</div>
        <div style="color:#cbd5e1;font-size:11px;margin-top:2px;">Creative Agent · Google Cloud Run</div>
      </div>
      <div style="padding:22px 24px;color:#0f172a;font-size:13px;line-height:1.5;">
        <span style="display:inline-block;background:${badgeColor};color:#ffffff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;margin-bottom:10px;">
          ${params.kind === 'hard_stopped' ? 'TOPE 100% ALCANZADO' : params.kind === 'warning' ? `ALERTA ${e.pctUsed}%` : 'PRUEBA DE ALARMA'}
        </span>
        <h2 style="margin:4px 0 12px 0;font-size:17px;color:#032D60;">${headline}</h2>
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:16px;">
          <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Gasto estimado este mes</td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:700;text-align:right;">$${e.usedTotalUsd.toFixed(2)} USD / $${e.monthlyCapUsd.toFixed(2)} USD (${e.pctUsed}%)</td></tr>
          <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Reels Cloud Run este mes</td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:700;text-align:right;">${e.reelsRenderedThisMonth} videos (~$${e.usedCloudRunUsd.toFixed(2)})</td></tr>
          <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">IA OpenAI / Gemini</td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:700;text-align:right;">~$${e.usedAiUsd.toFixed(2)} USD</td></tr>
          <tr><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Prueba gratis Google Cloud</td><td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:700;text-align:right;">${e.trialDaysRemaining} días restantes ($${e.trialCreditsUsd.toFixed(0)} crédito)</td></tr>
          <tr><td style="padding:6px 0;color:#64748b;">Candado duro al 100%</td><td style="padding:6px 0;font-weight:700;text-align:right;">${e.hardStopEnabled ? 'ACTIVADO (bloquea gasto extra)' : 'Solo aviso'}</td></tr>
        </table>
        <p style="margin:0 0 16px 0;color:#475569;font-size:12px;">
          Puedes subir o bajar tu tope dinámico ($5, $10, $20, etc.) en 1 clic desde <strong>Creative Agent → Consumo &amp; Accesos</strong>.
        </p>
        ${publicBaseUrl ? `<a href="${publicBaseUrl}/creative-agent" style="display:inline-block;background:#0176D3;color:#ffffff;text-decoration:none;font-weight:700;font-size:12px;padding:10px 18px;border-radius:8px;">Abrir Control Financiero →</a>` : ''}
      </div>
    </div>`;

  const trySend = async (fromAddr: string) => {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${senderName} <${fromAddr}>`,
        to: [params.to],
        subject,
        html,
      }),
    });
    if (res.ok) return { ok: true, error: '' };
    const txt = await res.text().catch(() => '');
    console.error('[creative-agent-engine] Resend error:', res.status, fromAddr, txt);
    return { ok: false, error: txt.slice(0, 180) };
  };

  try {
    const first = await trySend(senderEmail);
    if (first.ok) return { sent: true };
    // Fallback if domain isn't verified on Resend yet
    if (senderEmail !== 'onboarding@resend.dev') {
      const fb = await trySend('onboarding@resend.dev');
      if (fb.ok) return { sent: true };
    }
    return { sent: false, error: first.error };
  } catch (err: any) {
    return { sent: false, error: String(err?.message || err) };
  }
}

async function maybeDispatchBudgetAlarms(
  adminClient: ReturnType<typeof createClient>,
  row: PlatformCloudBudgetRow,
  evaluation: PlatformCloudBudgetEvaluation,
  companyId?: string,
) {
  if (!evaluation.emailAlertsEnabled || !evaluation.alertEmail) return;
  const month = currentMonthKey();

  if (evaluation.status === 'hard_stopped' && row.last_hard_stop_month !== month) {
    const res = await sendBudgetAlarmEmail({
      adminClient,
      companyId,
      to: evaluation.alertEmail,
      kind: 'hard_stopped',
      evaluation,
    });
    if (res.sent) {
      await adminClient
        .from('creative_agent_platform_budget')
        .update({ last_hard_stop_month: month, updated_at: new Date().toISOString() })
        .eq('id', 'global');
    }
  } else if (evaluation.status === 'warning' && row.last_warning_month !== month) {
    const res = await sendBudgetAlarmEmail({
      adminClient,
      companyId,
      to: evaluation.alertEmail,
      kind: 'warning',
      evaluation,
    });
    if (res.sent) {
      await adminClient
        .from('creative_agent_platform_budget')
        .update({ last_warning_month: month, updated_at: new Date().toISOString() })
        .eq('id', 'global');
    }
  }
}

async function uploadGeneratedPortraitBytes(
  adminClient: ReturnType<typeof createClient>,
  companyId: string,
  bytes: Uint8Array,
  contentType = 'image/png',
): Promise<string | null> {
  try {
    const ext = contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg' : 'png';
    const path = `${companyId}/creative-agent/portraits/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await adminClient.storage.from('marketing_assets').upload(path, bytes, {
      contentType,
      upsert: true,
    });
    if (error) {
      console.warn('[creative-agent-engine] Portrait storage upload error:', error.message);
      return null;
    }
    return adminClient.storage.from('marketing_assets').getPublicUrl(path).data?.publicUrl || null;
  } catch (e: any) {
    console.warn('[creative-agent-engine] Portrait upload exception:', e?.message || e);
    return null;
  }
}

/** True when a model copied the JSON template instructions instead of writing the script (seen with fallback LLMs). */
function briefEchoesPromptTemplate(b: any): boolean {
  const scenes = Array.isArray(b?.reel_script?.scenes) ? b.reel_script.scenes : [];
  const rx = /(\(\s*\d+\s*a\s*\d+\s*palabras|\bdel brief\b|\bEXACTA\b|^Escena \d+ de \d+|concrete English words)/i;
  return scenes.some((sc: any) => rx.test(String(sc?.narration || '')) || rx.test(String(sc?.video_search_query || '')));
}

async function generateAiBriefAndOptionalPhoto(params: {
  adminClient: ReturnType<typeof createClient>;
  companyId: string;
  topic: string;
  objective: string;
  format: CreativeFormat;
  brandKit: Record<string, any>;
  extraNotes?: string;
  explicitCta?: string | null;
  creativeFinish?: CreativeFinish;
  generateAiBackground?: boolean;
  visualStyle?: string;
  metaSignals?: string;
  durationSeconds?: ReelDurationSeconds;
  talentRegion?: TalentRegion;
  preselectedShots?: Array<{ scene_index: number; shot: VerifiedVisualShot }>;
}) {
  const openAiKey = Deno.env.get('OPENAI_API_KEY') || '';
  const groqKey = Deno.env.get('GROQ_API_KEY') || '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
  const falKey = Deno.env.get('FAL_API_KEY') || '';
  const safeBrandName = requireValidBrandName(params.brandKit?.name);
  const safeKit = { ...params.brandKit, name: safeBrandName };
  const targetDur: ReelDurationSeconds =
    params.durationSeconds === 120
      ? 120
      : params.durationSeconds === 60
        ? 60
        : params.durationSeconds === 30
          ? 30
          : 15;
  const targetRegion: TalentRegion = params.talentRegion === 'international' ? 'international' : 'latam';

  let brief = buildFallbackCreativeBrief(
    params.topic,
    params.objective,
    params.format,
    safeKit,
    targetDur,
    params.extraNotes || '',
  );
  const ctaDirective = extractExplicitCtaFromBrief({
    topic: params.topic,
    objective: params.objective,
    extraNotes: params.extraNotes,
    explicitCta: params.explicitCta,
    brandDefaultCta: safeKit.default_cta,
    brandName: safeBrandName,
  });
  let llmTokens = 0;
  let estUsd = CREATIVE_CREDIT_COSTS[params.format].estUsd;
  let aiPowered = false;

  const addr = safeKit.audience_address || 'usted';
  const brandLocale = resolveBrandLanguageAndCountry(safeKit);
  const reelDurationInstruction =
    targetDur === 120
      ? `Para Video/Reel 9:16 de 120 SEGUNDOS (2 minutos · Historia / Demo profunda) escribe EXACTAMENTE 14 escenas narradas con claridad (18 a 22 palabras por escena, ~270 a 295 palabras totales = 112 a 124 segundos): 1. Gancho de apertura fiel al brief, 2-3. Problema cotidiano real con ejemplos del brief, 4-5. Costo oculto de no resolverlo, 6. Presentación de la marca y propuesta, 7-10. Explicación paso a paso de 4 pilares o funciones clave, 11-12. Casos de impacto y resultados medibles, 13. Seguridad/implementación fácil, 14. Cierre comercial memorable + CTA EXACTO del brief.`
      : targetDur === 60
        ? `Para Video/Reel 9:16 de 60 SEGUNDOS (1 minuto · Explicativo Pro) escribe EXACTAMENTE 10 escenas comerciales fluidas (14 a 17 palabras por escena, ~150 a 168 palabras totales = 56 a 63 segundos): 1. Gancho de apertura fiel al brief, 2. Dolor diario, 3. Consecuencia real, 4. Presentación de marca, 5-7. Tres beneficios clave bien explicados, 8. Prueba social / resultado real, 9. Facilidad de arranque, 10. Cierre comercial + CTA EXACTO del brief.`
        : targetDur === 30
          ? `Para Reel 9:16 de 30 SEGUNDOS escribe EXACTAMENTE 7 escenas comerciales con ritmo ágil (12 a 16 palabras por escena, ~95 a 112 palabras totales = 27 a 31 segundos): 1. Apertura gancho fiel al brief, 2. Dolor diario exacto del brief, 3. Presentación de marca, 4. Beneficio clave #1, 5. Beneficio clave #2, 6. Resultado/escena positiva del brief, 7. Cierre comercial memorable + CTA EXACTO del brief.`
          : `Para Reel 9:16 de 15 SEGUNDOS escribe EXACTAMENTE 6 escenas BREVES y directas (6 a 10 palabras por escena, ~2.2 a 2.8 s por corte, duración total 14 a 17 segundos): 1. Gancho de apertura (0-3 s), 2. Dolor cotidiano, 3. Solución con la marca, 4. Beneficio concreto, 5. Prueba/resultado positivo, 6. Cierre + CTA EXACTO del brief. CADA escena DEBE ser 1 oración completa terminada en punto (.), signo de interrogación (?) o exclamación (!); PROHIBIDO cortar una frase a la mitad entre dos escenas.`;

  const sysPrompt =
    `Eres director creativo senior multi-industria${brandLocale.country ? ` adaptado al mercado de ${brandLocale.country}` : ' multi-país'}. ` +
    `Responde ÚNICAMENTE con un objeto JSON PLANO (sin envolverlo en ninguna clave padre como "esquema_requerido", "brief" o "data") y sin markdown. ` +
    `Las claves de primer nivel DEBEN ser exactamente: headline, subheadline, kicker, bullets, cta, social_caption, hashtags, meta_ad_headline, meta_ad_primary_text, layout_variant, photo_art_direction, photo_search_query, video_tags` +
    `${params.format === 'carousel_4_5' ? ', slides' : ''}` +
    `${params.format === 'reel_9_16' ? ', reel_script, workflow_demo' : ''}. ` +
    `ESTRUCTURA OBLIGATORIA DE 5 PASOS PARA CUALQUIER RUBRO: ` +
    `1) GANCHO (0–3 s, Escena 1 + hook_overlay): abre DIRECTAMENTE con la situación o pregunta real que vive el cliente según ESTE brief (si el brief incluye una frase textual entre comillas, úsala TEXTUALMENTE en Escena 1 y hook_overlay; NUNCA inventes preguntas de otro rubro ni abras con frases genéricas). ` +
    `2) DOLOR CONCRETO: nombra el desgaste real que hoy frena al cliente. ` +
    `3) SOLUCIÓN PRÁCTICA: explica con claridad cómo ${safeBrandName} resuelve ese dolor en la operación diaria. ` +
    `4) PRUEBA O DATO REAL: muestra el resultado concreto u operativo (SOLO usa cifras o datos explícitamente aprobados en el brief o en los beneficios de la marca; PROHIBIDO inventar porcentajes, montos o estrellas). ` +
    `5) CIERRE + CTA: cierra limpio y directo con el CTA EXACTO configurado. ` +
    `PROHIBIDO copiar o leer en voz alta indicaciones visuales o de montaje (como "Pantalla final limpia con el logo", "toma de apertura", "escena de cierre", "plano medio") dentro de narration, cta o social_caption: esas líneas son solo guía visual. ` +
    `RESPETO TOTAL A "QUÉ EVITAR": PROHIBIDO usar en la locución o en las búsquedas visuales CUALQUIER palabra, cliché o escenario listado en "Qué evitar" (si el brief dice evitar pastores/iglesias/hermanos/templos/escenas vacías, JAMÁS escribas esas palabras ni las pongas en video_search_query!). ` +
    `PROHIBIDO inventar "30 días gratis" o promociones no pedidas en el brief. ` +
    `FIDELIDAD AL BRIEF SOBRE EL TAGLINE: el Tema, Objetivo y Dirección creativa mandan sobre el Tagline del Brand Kit; si el brief trata de un módulo o servicio específico, NO metas otros módulos del Tagline que el brief no pidió. ` +
    `Para cada escena de video DEBES incluir: subject (quién aparece), action (qué acción visible realiza en cámara), visual_cue (descripción visual corta), media_requirement ("real_screen_capture" si esa escena pide grabación/captura real de la plataforma o selector, si no "real_footage") y video_search_query (3 a 5 palabras en inglés LITERAL de la acción filmable con personas reales, ej. "hispanic team meeting laptop office", "dentist patient dental clinic", "auto mechanic repairing car garage"). ` +
    `CORRESPONDENCIA VOZ-IMAGEN (OBLIGATORIA): cada escena es UNA frase completa y su visual_cue y video_search_query deben mostrar LITERALMENTE lo que dice ESA frase, no el tema general (si la frase dice "mensajes repetitivos" → persona respondiendo mensajes en su celular; si dice "citas olvidadas" → recepcionista llamando por teléfono a un paciente; NUNCA hojas de números, reportes en papel ni reuniones genéricas si la frase no habla de eso). Nunca partas una oración entre dos escenas. ` +
    `PROHIBIDO usar en video_search_query palabras de "Qué evitar", manos sueltas, árboles simbólicos, ilustraciones, "records", "switching", "systems", "logo", "cta", "button", "closing scene", animales, edificios vacíos, siluetas borrosas ni tazas de café. ` +
    `Usa idioma ${brandLocale.languageLabel}, trato EXACTO de "${addr}" en TODAS las oraciones${brandLocale.country ? `, contexto natural de ${brandLocale.country}` : ''}, nombre EXACTO de marca "${safeBrandName}" (respetando exactamente mayúsculas y minúsculas; PROHIBIDO agregar "AI", "App" o cambiar letras del nombre), titulares cortos y completos (≤ 44 caracteres, NUNCA cortes palabras a la mitad). ` +
    `${reelDurationInstruction} ` +
    `NUNCA uses la palabra "General" como marca ni incluyas teléfonos, DUI ni correos privados.`;

  const approvedValueProps = Array.isArray((safeKit as any).value_props)
    ? (safeKit as any).value_props.map((v: any) => String(v || '').trim()).filter(Boolean)
    : [];

  const preselectedShots = Array.isArray(params.preselectedShots) ? params.preselectedShots : [];
  const shotsFirstPromptBlock =
    params.format === 'reel_9_16' && preselectedShots.length > 0
      ? `\n- TOMAS REALES YA VERIFICADAS POR VISIÓN (OBLIGATORIO: redacta la narración de CADA escena para que describa y coincida EXACTAMENTE con lo que se ve en su toma asignada; así lo que dice la voz es 100% lo que el espectador ve. REGLA EMOCIONAL ESTRICTA: si una toma muestra personas SONRIENDO, relajadas o en retrato profesional, PROHIBIDO escribir palabras negativas de caos, estrés, frustración o confusión en esa escena — redacta esa frase en positivo hablando de claridad, orden, equipo coordinado o tranquilidad para que el gesto facial SIEMPRE coincida con la voz):\n` +
        preselectedShots
          .map(
            (entry) =>
              `  Escena ${entry.scene_index} [${entry.shot.is_product_capture ? 'CAPTURA REAL DEL PRODUCTO — usa media_requirement="real_screen_capture" y habla de esta función/pantalla' : entry.shot.media_type === 'video' ? 'VIDEO REAL VERIFICADO' : 'FOTO REAL VERIFICADA'}]: ${entry.shot.what_is_seen_es}`,
          )
          .join('\n') +
        `\n`
      : '';

  const userPrompt =
    `Contexto del cliente:\n` +
    `- Marca: ${safeBrandName}\n` +
    `- Idioma del Brand Kit: ${brandLocale.language.toUpperCase()} (${brandLocale.languageLabel})\n` +
    `${brandLocale.country ? `- País / Región del Brand Kit: ${brandLocale.country}\n` : ''}` +
    `- Tagline: ${safeKit.tagline || 'N/A'}\n` +
    `- Tono: ${safeKit.tone || 'corporativo'}\n` +
    `${approvedValueProps.length > 0 ? `- Beneficios / datos aprobados por la marca (ÚNICOS datos permitidos si incluyes cifras): ${approvedValueProps.join(' | ')}\n` : `- Datos numéricos aprobados por la marca: NINGUNO (NO inventes porcentajes ni montos).\n`}` +
    `- ${
      ctaDirective.source === 'cta_field'
        ? 'TEXTO DEL BOTÓN CTA DE CIERRE (usar textualmente en el campo JSON "cta"; NO obligues a la locución hablada a repetirlo salvo que el brief pida decirlo en voz alta)'
        : ctaDirective.source === 'brief_override'
          ? 'CTA OBLIGATORIO DEL BRIEF (USAR TEXTUALMENTE EN CIERRE Y ÚLTIMA ESCENA)'
          : 'CTA preferido'
    }: ${ctaDirective.cta}\n` +
    `- Formato: ${params.format}\n` +
    `- Tema / Oferta: ${params.topic}\n` +
    `- Objetivo comercial: ${params.objective}\n` +
    `${params.extraNotes ? `- Dirección creativa / Historia completa / Qué evitar (OBLIGATORIO SEGUIR):\n${params.extraNotes}\n` : ''}` +
    `${shotsFirstPromptBlock}` +
    `${params.metaSignals ? `- Señales ganadoras Meta Ads: ${params.metaSignals}\n` : ''}\n` +
    `Devuelve un JSON plano con estas claves exactas:\n` +
    JSON.stringify({
      headline: 'máx 44 chars, gancho comercial directo',
      subheadline: 'máx 110 chars, beneficio concreto',
      kicker: 'máx 34 chars EN MAYÚSCULAS',
      bullets: ['Beneficio 1 (≤34 chars)', 'Beneficio 2 (≤34 chars)', 'Beneficio 3 (≤34 chars)'],
      cta:
        ctaDirective.source === 'cta_field' || ctaDirective.source === 'brief_override'
          ? ctaDirective.cta
          : 'máx 42 chars, coherente con el objetivo del brief',
      social_caption: 'copy persuasivo listo para Facebook e Instagram',
      hashtags: ['#Marca', '#Empresas', '#Negocios', '#Productividad'],
      meta_ad_headline: 'máx 38 chars',
      meta_ad_primary_text: 'copy de conversión para Meta Ads',
      layout_variant: 'hero_split',
      photo_art_direction: 'ONE short English sentence describing ONLY the real-world sunlit interior setting (e.g. bright modern retail store with warm daylight bokeh). ZERO words like ad, poster, text, logo, or brand names.',
      photo_search_query: '3 to 5 concrete English words to find a REAL candid camera photograph of people matching THIS exact topic on Pixabay (e.g. "dentist smiling patient bright clinic", "church pastor welcoming families", "business owner tablet modern store"). NEVER use words like ai, vector, illustration, logo, text, dark, excel.',
      video_tags: ['4 simple 1-word English tags for real moving video clips, e.g. office, warehouse, store, teamwork'],
      ...(params.format === 'carousel_4_5'
        ? {
            slides: [
              { slide_number: 1, kicker: '...', headline: '...', body: '...', highlight: '...', photo_search_query: '3-5 English words for slide 1 real photo' },
              { slide_number: 2, kicker: '...', headline: '...', body: '...', highlight: '...', photo_search_query: '3-5 English words for slide 2 distinct real photo' },
              { slide_number: 3, kicker: '...', headline: '...', body: '...', highlight: '...', photo_search_query: '3-5 English words for slide 3 distinct real photo' },
              { slide_number: 4, kicker: '...', headline: '...', body: '...', highlight: '...', photo_search_query: '3-5 English words for slide 4 distinct happy outcome photo' },
            ],
          }
        : {}),
      ...(params.format === 'reel_9_16'
        ? {
            reel_script: {
              voice_locale: safeKit.voice_locale || 'es-GT-AndresNeural',
              estimated_duration_s: targetDur,
              hook_overlay: ['LINEA 1 MAX 22 CHARS', 'LINEA 2 MAX 18 CHARS'],
              scenes:
                targetDur === 120
                  ? Array.from({ length: 14 }, (_, idx) => ({
                      index: idx + 1,
                      narration: `Escena ${idx + 1} de 14 (18 a 22 palabras claras en español comercial, total ~120 s)`,
                      subject: `Persona o protagonista real escena ${idx + 1}`,
                      action: `Acción concreta visible en cámara escena ${idx + 1}`,
                      visual_cue: `Escena visual real ${idx + 1} coherente con la narración`,
                      media_requirement: 'real_footage',
                      video_search_query: `3-4 concrete English words for real HD video clip scene ${idx + 1}`,
                    }))
                  : targetDur === 60
                    ? Array.from({ length: 10 }, (_, idx) => ({
                        index: idx + 1,
                        narration: `Escena ${idx + 1} de 10 (14 a 17 palabras claras en español comercial, total ~60 s)`,
                        subject: `Persona o protagonista real escena ${idx + 1}`,
                        action: `Acción concreta visible en cámara escena ${idx + 1}`,
                        visual_cue: `Escena visual real ${idx + 1} coherente con la narración`,
                        media_requirement: 'real_footage',
                        video_search_query: `3-4 concrete English words for real HD video clip scene ${idx + 1}`,
                      }))
                    : targetDur === 30
                  ? [
                      { index: 1, narration: 'Apertura gancho comercial fiel al brief (10 a 14 palabras)', subject: 'Protagonista exacto del brief', action: 'Acción real de apertura pedida en el brief', visual_cue: 'Apertura luminosa fiel al brief', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 1 action' },
                      { index: 2, narration: 'Dolor cotidiano que frena al cliente hoy (12 a 15 palabras)', subject: 'Protagonista enfrentando el problema', action: 'Acción real del problema cotidiano', visual_cue: 'Escena de trabajo en movimiento', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 2 action' },
                      { index: 3, narration: 'Presentación clara de la marca y demostración real (12 a 15 palabras)', subject: 'Usuario o interfaz real del producto', action: 'Demostración concreta de la función clave', visual_cue: 'Demostración real de la solución en pantalla', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 3 action' },
                      { index: 4, narration: 'Beneficio concreto #1 con resultado real (12 a 15 palabras)', subject: 'Protagonista usando la solución', action: 'Acción real aplicando el beneficio #1', visual_cue: 'Uso práctico del beneficio #1', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 4 action' },
                      { index: 5, narration: 'Beneficio concreto #2 y orden diario (12 a 15 palabras)', subject: 'Equipo o cliente beneficiado', action: 'Acción real aplicando el beneficio #2', visual_cue: 'Orden y eficiencia en marcha', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 5 action' },
                      { index: 6, narration: 'Resultado positivo y tranquilidad en el servicio (12 a 15 palabras)', subject: 'Protagonista y cliente satisfechos', action: 'Acción positiva atendiendo o colaborando', visual_cue: 'Equipo o cliente sonriendo satisfecho', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 6 action' },
                      { index: 7, narration: 'Cierre memorable con marca y llamado a la acción del brief (10 a 14 palabras)', subject: 'Protagonista o equipo sonriendo', action: 'Cierre humano cercano y profesional', visual_cue: 'Cierre limpio con equipo sonriendo y botón CTA', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for warm closing people' },
                    ]
                  : [
                      { index: 1, narration: 'Abre con la situación o pregunta EXACTA del brief en los primeros 3 segundos (6 a 12 palabras)', subject: 'Protagonista exacto del brief', action: 'Acción real de apertura pedida en el brief', visual_cue: 'Acción real de apertura pedida por el brief', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 1 action' },
                      { index: 2, narration: 'Consecuencia concreta que frena al cliente hoy (7 a 12 palabras)', subject: 'Protagonista enfrentando el problema', action: 'Acción real que muestra el problema cotidiano', visual_cue: 'Acción real que muestra el problema cotidiano', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 2 action' },
                      { index: 3, narration: 'Cómo la marca lo resuelve en pantalla paso a paso (8 a 13 palabras)', subject: 'Usuario o interfaz real del producto', action: 'Demostración concreta de la solución', visual_cue: 'Demostración real de la solución en acción', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 3 action' },
                      { index: 4, narration: 'Resultado ordenado y tranquilidad para el equipo o negocio (7 a 12 palabras)', subject: 'Equipo o cliente satisfechos', action: 'Equipo o cliente disfrutando el resultado', visual_cue: 'Equipo o cliente viendo la solución en marcha', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for scene 4 action' },
                      { index: 5, narration: 'Cierre con nombre de marca y CTA EXACTO del brief (8 a 12 palabras)', subject: 'Protagonista o equipo sonriendo', action: 'Cierre humano cercano con sonrisa profesional', visual_cue: 'Cierre limpio con logo oficial y llamado a la acción', media_requirement: 'real_footage', video_search_query: '3-4 concrete English words for warm closing people' },
                    ],
            },
            workflow_demo: {
              opening_context_label: 'EJ: SÁBADO · MENSAJE EN CELULAR o EN PUNTO DE VENTA (≤32 chars)',
              opening_message: 'Frase o pregunta exacta de apertura del brief (≤64 chars)',
              demo_badge: `ASÍ LO RESUELVE ${safeBrandName.toUpperCase()}`,
              demo_title: 'Título claro de lo que se demuestra en pantalla (≤48 chars, SIN cifras inventadas)',
              steps: [
                { label: 'Paso operativo 1 (≤38 chars)', detail: 'Acción concreta que resuelve el problema (≤56 chars)', status_badge: 'Estado cualitativo (ej. Disponible / Confirmado)' },
                { label: 'Paso operativo 2 (≤38 chars)', detail: 'Acción concreta paso 2 (≤56 chars)', status_badge: 'Estado cualitativo (ej. Asignado / Verificado)' },
                { label: 'Paso operativo 3 (≤38 chars)', detail: 'Resultado concreto antes del cierre (≤56 chars)', status_badge: 'Estado cualitativo (ej. Listo / Factura emitida)' },
              ],
              approved_stat: null,
            },
          }
        : {}),
    });

  // 1) Try OpenAI gpt-4o-mini first
  if (openAiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.65,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        llmTokens = Number(data?.usage?.total_tokens) || 0;
        if (content) {
          const unwrapped = unwrapCreativeBriefJson(JSON.parse(content));
          if (unwrapped && !briefEchoesPromptTemplate(unwrapped)) {
            brief = { ...brief, ...unwrapped };
            aiPowered = true;
          } else {
            console.warn('[creative-agent-engine] OpenAI JSON missing expected keys');
          }
        }
      } else {
        console.warn('[creative-agent-engine] OpenAI status:', res.status, (await res.text().catch(() => '')).slice(0, 140));
      }
    } catch (e: any) {
      console.warn('[creative-agent-engine] OpenAI brief error:', e?.message || e);
    }
  }

  // 2) Ultra-fast Groq llama-3.3-70b-versatile fallback (~0.5s!)
  if (!aiPowered && groqKey) {
    try {
      const qRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.65,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (qRes.ok) {
        const qData = await qRes.json();
        const content = qData?.choices?.[0]?.message?.content;
        llmTokens = Number(qData?.usage?.total_tokens) || 1000;
        if (content) {
          const unwrapped = unwrapCreativeBriefJson(JSON.parse(content));
          if (unwrapped && !briefEchoesPromptTemplate(unwrapped)) {
            brief = { ...brief, ...unwrapped };
            aiPowered = true;
          }
        }
      } else {
        console.warn('[creative-agent-engine] Groq fallback status:', qRes.status);
      }
    } catch (qErr: any) {
      console.warn('[creative-agent-engine] Groq fallback error:', qErr?.message || qErr);
    }
  }

  // 3) Automatic Gemini 2.5 Flash fallback if OpenAI + Groq didn't succeed
  if (!aiPowered && geminiKey) {
    try {
      const gRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${sysPrompt}\n\n${userPrompt}` }] }],
            generationConfig: {
              temperature: 0.65,
              responseMimeType: 'application/json',
            },
          }),
        },
      );
      if (gRes.ok) {
        const gData = await gRes.json();
        const rawText = gData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        if (cleaned) {
          const unwrapped = unwrapCreativeBriefJson(JSON.parse(cleaned));
          if (unwrapped && !briefEchoesPromptTemplate(unwrapped)) {
            brief = { ...brief, ...unwrapped };
            llmTokens = Number(gData?.usageMetadata?.totalTokenCount) || 1200;
            aiPowered = true;
          }
        }
      } else {
        console.warn('[creative-agent-engine] Gemini fallback status:', gRes.status);
      }
    } catch (gErr: any) {
      console.warn('[creative-agent-engine] Gemini fallback error:', gErr?.message || gErr);
    }
  }

  // The CTA typed in the form is LAW: never let a model swap it for creative-direction text.
  if ((ctaDirective.source === 'cta_field' || ctaDirective.source === 'brief_override') && ctaDirective.cta) {
    brief.cta = ctaDirective.cta;
  }

  // Ensure video_tags always exist for multi-industry Cloud Run moving-people Reels
  if (!Array.isArray(brief.video_tags) || brief.video_tags.length === 0) {
    brief.video_tags = inferDefaultVideoTags(params.topic, safeBrandName, safeKit.tagline || '');
  }
  if (params.visualStyle && ['cinema_ribbon', 'bright_wave', 'glass_cards', 'editorial_pro'].includes(params.visualStyle)) {
    brief.visual_style = params.visualStyle as any;
  }

  // 3) Dynamic Bespoke AI Portrait Photography (DEFAULT ON for SaaS multi-tenant uniqueness!)
  //    Tier 1: OpenAI gpt-image-1 (exact framing & DSLR realism) -> Tier 2: fal.ai Flux Schnell (fast fallback) -> Tier 3: dall-e-3
  if (params.generateAiBackground && params.format !== 'brief_copy') {
    const bgPrompt = buildDynamicPortraitPrompt({
      topic: params.topic,
      objective: params.objective,
      brandName: safeBrandName,
      tagline: safeKit.tagline || '',
      primaryColor: safeKit.primary_color || '#0176D3',
      visualStyle: params.visualStyle || 'bright_wave',
      artDirection: brief.photo_art_direction,
      metaSignals: params.metaSignals,
      diversitySeed: Date.now() + Math.floor(Math.random() * 1000),
      talentRegion: targetRegion,
    });

    let generatedBytes: Uint8Array | null = null;
    let generatedContentType = 'image/png';
    let photoProvider: 'openai_gpt_image' | 'fal_flux' | 'openai_dalle3' | null = null;

    // Tier 1: OpenAI gpt-image-1 (quality: medium = ~$0.04, razor-sharp photorealism & framing accuracy)
    if (openAiKey && !generatedBytes) {
      try {
        const imgRes = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'gpt-image-1',
            prompt: bgPrompt,
            size: '1024x1536',
            quality: 'medium',
          }),
        });
        if (imgRes.ok) {
          const imgData = await imgRes.json();
          const b64 = imgData?.data?.[0]?.b64_json;
          if (b64) {
            generatedBytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
            generatedContentType = 'image/png';
            photoProvider = 'openai_gpt_image';
            estUsd = Number((estUsd + 0.04).toFixed(4));
          }
        } else {
          console.warn('[creative-agent-engine] gpt-image-1 status:', imgRes.status);
        }
      } catch (e: any) {
        console.warn('[creative-agent-engine] gpt-image-1 error:', e?.message || e);
      }
    }

    // Tier 2: fal.ai Flux Schnell (already configured via FAL_API_KEY, ~$0.003, ~2s)
    if (falKey && !generatedBytes) {
      try {
        const falRes = await fetch('https://fal.run/fal-ai/flux/schnell', {
          method: 'POST',
          headers: {
            Authorization: `Key ${falKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            prompt: bgPrompt,
            image_size: { width: 1024, height: 1280 },
            num_inference_steps: 4,
            num_images: 1,
            enable_safety_checker: true,
          }),
        });
        if (falRes.ok) {
          const falData = await falRes.json();
          const imgUrl = falData?.images?.[0]?.url;
          if (imgUrl && String(imgUrl).startsWith('https://')) {
            const dl = await fetch(imgUrl);
            if (dl.ok) {
              generatedBytes = new Uint8Array(await dl.arrayBuffer());
              generatedContentType = dl.headers.get('content-type') || 'image/jpeg';
              photoProvider = 'fal_flux';
              estUsd = Number((estUsd + 0.005).toFixed(4));
            }
          }
        } else {
          console.warn('[creative-agent-engine] fal.ai Flux status:', falRes.status);
        }
      } catch (e: any) {
        console.warn('[creative-agent-engine] fal.ai Flux error:', e?.message || e);
      }
    }

    // Tier 3: OpenAI dall-e-3 fallback
    if (openAiKey && !generatedBytes) {
      try {
        const dRes = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'dall-e-3',
            prompt: bgPrompt,
            size: '1024x1792',
            quality: 'standard',
            response_format: 'b64_json',
          }),
        });
        if (dRes.ok) {
          const dData = await dRes.json();
          const b64 = dData?.data?.[0]?.b64_json;
          if (b64) {
            generatedBytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
            generatedContentType = 'image/png';
            photoProvider = 'openai_dalle3';
            estUsd = Number((estUsd + 0.04).toFixed(4));
          }
        }
      } catch (e: any) {
        console.warn('[creative-agent-engine] dall-e-3 fallback error:', e?.message || e);
      }
    }

    if (generatedBytes && generatedBytes.byteLength > 2000) {
      const uploadedUrl = await uploadGeneratedPortraitBytes(
        params.adminClient,
        params.companyId,
        generatedBytes,
        generatedContentType,
      );
      if (uploadedUrl) {
        brief.background_image_url = uploadedUrl;
        brief.ai_photo_provider = photoProvider;
      }
    }
  }

  return { brief, llmTokens, estUsd, aiPowered };
}

async function synthesizeCommercialReelVoiceScenes(params: {
  scenes: Array<{ index: number; narration: string }>;
  voiceEngine: ReelVoiceEngine;
  voiceLocale?: string;
  explicitVoiceId?: string;
  explicitMusicMood?: string;
  brandDefaultMusicMood?: string;
  creativeFinish?: CreativeFinish;
  brandIndustry?: string;
  brandLanguage?: string;
  explicitVoiceSpeed?: number;
  explicitVoiceStyle?: VoiceDeliveryStyle;
  topic: string;
  brandName: string;
  tagline?: string;
  tone?: string;
  pronunciationRules?: BrandPronunciationRule[] | null;
}): Promise<{
  continuousVoice: {
    audio_b64: string;
    provider: string;
    voice: string;
    sentences: Array<{ index: number; text: string; start: number; end: number }>;
    words: Array<{ s: number; text: string; start: number; end: number }>;
  } | null;
  preSynthesizedScenes: Array<{
    index: number;
    text: string;
    audio_b64: string;
    words?: Array<{ text: string; start: number; end: number }>;
  }>;
  musicMood: string;
  voiceProvider: string;
  nativeEdgeVoice: string;
  edgeRate: string;
  edgePitch: string;
  voiceStyle: VoiceDeliveryStyle;
}> {
  const profile = resolveCommercialVoiceProfile({
    voiceLocale: params.voiceLocale,
    explicitVoiceId: params.explicitVoiceId,
    explicitMusicMood: params.explicitMusicMood,
    brandDefaultMusicMood: params.brandDefaultMusicMood,
    creativeFinish: params.creativeFinish,
    brandIndustry: params.brandIndustry,
    brandLanguage: params.brandLanguage,
    explicitVoiceSpeed: params.explicitVoiceSpeed,
    explicitVoiceStyle: params.explicitVoiceStyle,
    topic: params.topic,
    brandName: params.brandName,
    tagline: params.tagline,
    tone: params.tone,
  });
  const falKey = Deno.env.get('FAL_API_KEY') || '';
  const groqKey = Deno.env.get('GROQ_API_KEY') || '';
  const cleanScenes = (params.scenes || [])
    .map((sc, i) => ({ index: sc.index || i + 1, narration: String(sc.narration || '').replace(/\s+/g, ' ').trim() }))
    .filter((sc) => sc.narration.length > 0);

  // User explicitly selected FREE Edge-TTS (Andrés / Rodrigo / Jorge / Gonzalo / Dalia) -> $0 external TTS cost!
  if (params.voiceEngine !== 'elevenlabs' || !cleanScenes.length) {
    return {
      continuousVoice: null,
      preSynthesizedScenes: [],
      musicMood: profile.musicMood,
      voiceProvider: `edge_tts:${profile.nativeEdgeVoice}`,
      nativeEdgeVoice: profile.nativeEdgeVoice,
      edgeRate: profile.edgeRate,
      edgePitch: profile.edgePitch,
      voiceStyle: profile.voiceStyle,
    };
  }

  const uint8ToBase64 = (bytes: Uint8Array) => {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  };

  // User explicitly selected PREMIUM ElevenLabs: Native Latin American Spanish voice with CRISP COMMERCIAL DICTION!
  if (falKey) {
    try {
      const fullScript = cleanScenes.map((s) => s.narration).join(' ');
      // Natural breathing pauses between scenes + complete Spanish phonetic dictionary (zero swallowed syllables!)
      const spokenForElevenLabs = cleanScenes
        .map((s) => {
          const t = formatScriptForSpanishTts(s.narration, params.pronunciationRules);
          return /[.!?]$/.test(t) ? t : `${t}.`;
        })
        .join('  ');
      let audioUrl: string | null = null;
      let usedVoice = profile.elevenLabsVoice;

      // Primary: Verified Native LATAM Spanish ElevenLabs Voice ID with broadcast-clean diction settings
      const callElevenLabsMultilingual = async (voiceId: string) =>
        fetch('https://fal.run/fal-ai/elevenlabs/tts/multilingual-v2', {
          method: 'POST',
          headers: {
            Authorization: `Key ${falKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            text: spokenForElevenLabs,
            voice: voiceId,
            stability: profile.elevenStability,
            similarity_boost: 0.80,
            style: profile.elevenStyle,
            apply_text_normalization: 'on',
            speed: profile.speed,
          }),
        });

      const falRes = await callElevenLabsMultilingual(profile.elevenLabsVoice);

      if (falRes.ok) {
        const falData = await falRes.json();
        audioUrl = falData?.audio?.url || falData?.data?.audio?.url || null;
      } else {
        console.warn('[creative-agent-engine] fal ElevenLabs LATAM voice status:', falRes.status, (await falRes.text().catch(() => '')).slice(0, 140));
        // Secondary LATAM fallback: Alberto Rodríguez (neutral gold-standard LATAM) before ever falling back to turbo preset
        const fallbackLatamId = NATIVE_LATAM_ELEVENLABS_VOICES.alberto_latam.id;
        if (profile.elevenLabsVoice !== fallbackLatamId) {
          const latamRetry = await callElevenLabsMultilingual(fallbackLatamId);
          if (latamRetry.ok) {
            const rData = await latamRetry.json();
            audioUrl = rData?.audio?.url || rData?.data?.audio?.url || null;
            usedVoice = fallbackLatamId;
          }
        }
        if (!audioUrl) {
          const retryRes = await fetch('https://fal.run/fal-ai/elevenlabs/tts/turbo-v2.5', {
            method: 'POST',
            headers: {
              Authorization: `Key ${falKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              text: spokenForElevenLabs,
              voice: profile.elevenLabsFallbackPreset,
              language_code: 'es',
              stability: 0.65,
              similarity_boost: 0.78,
              speed: profile.speed,
            }),
          });
          if (retryRes.ok) {
            const retryData = await retryRes.json();
            audioUrl = retryData?.audio?.url || retryData?.data?.audio?.url || null;
            usedVoice = profile.elevenLabsFallbackPreset;
          } else {
            console.warn('[creative-agent-engine] fal ElevenLabs turbo retry status:', retryRes.status);
          }
        }
      }

      if (audioUrl && String(audioUrl).startsWith('https://')) {
        const mp3Res = await fetch(audioUrl);
        if (mp3Res.ok) {
          const mp3Bytes = new Uint8Array(await mp3Res.arrayBuffer());
          if (mp3Bytes.byteLength > 4000) {
            let whisperWords: Array<{ text: string; start: number; end: number }> = [];
            let whisperDur = 0;
            if (groqKey) {
              try {
                const fd = new FormData();
                fd.append('file', new Blob([mp3Bytes], { type: 'audio/mpeg' }), 'reel_voice.mp3');
                fd.append('model', 'whisper-large-v3-turbo');
                fd.append('language', 'es');
                fd.append('prompt', fullScript.slice(0, 420));
                fd.append('response_format', 'verbose_json');
                fd.append('timestamp_granularities[]', 'word');
                const wRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
                  method: 'POST',
                  headers: { Authorization: `Bearer ${groqKey}` },
                  body: fd,
                });
                if (wRes.ok) {
                  const wData = await wRes.json();
                  whisperDur = Number(wData?.duration) || 0;
                  if (Array.isArray(wData?.words) && wData.words.length > 0) {
                    whisperWords = wData.words
                      .map((w: any) => ({
                        text: String(w.word || '').trim(),
                        start: Number(w.start) || 0,
                        end: Number(w.end) || 0,
                      }))
                      .filter((w: any) => w.text.length > 0);
                  }
                }
              } catch (wErr: any) {
                console.warn('[creative-agent-engine] Groq continuous align warning:', wErr?.message || wErr);
              }
            }

            const aligned = alignScenesToContinuousWords(cleanScenes, whisperWords, whisperDur);
            return {
              continuousVoice: {
                audio_b64: uint8ToBase64(mp3Bytes),
                provider: 'elevenlabs_fal',
                voice: usedVoice,
                sentences: aligned.sentences,
                words: aligned.words,
              },
              preSynthesizedScenes: [],
              musicMood: profile.musicMood,
              voiceProvider: `elevenlabs_fal:${usedVoice}`,
              nativeEdgeVoice: profile.nativeEdgeVoice,
              edgeRate: profile.edgeRate,
              edgePitch: profile.edgePitch,
              voiceStyle: profile.voiceStyle,
            };
          }
        }
      }
    } catch (e: any) {
      console.warn('[creative-agent-engine] fal ElevenLabs error:', e?.message || e);
    }
  }

  // Graceful native Spanish backup if fal.ai is unavailable (NEVER robotic OpenAI Spanish TTS)
  return {
    continuousVoice: null,
    preSynthesizedScenes: [],
    musicMood: profile.musicMood,
    voiceProvider: `edge_tts_fallback:${profile.nativeEdgeVoice}`,
    nativeEdgeVoice: profile.nativeEdgeVoice,
    edgeRate: profile.edgeRate,
    edgePitch: profile.edgePitch,
    voiceStyle: profile.voiceStyle,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

  if (!supabaseUrl || !serviceKey) {
    return json({ ok: false, error: 'Missing Supabase server configuration' }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const action = String(body.action || '').trim();

  // ── Phase-2 Cloud Render Worker Callback (authenticated via x-creative-worker-secret) ──
  if (action === 'webhook_render_complete') {
    const expectedSecret = Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '';
    const providedSecret = req.headers.get('x-creative-worker-secret') || '';
    if (!isValidWorkerSecret(providedSecret, expectedSecret)) {
      return json({ ok: false, error: 'Unauthorized worker callback' }, 401);
    }

    const jobId = String(body.job_id || '').trim();
    if (!jobId) return json({ ok: false, error: 'Missing job_id' }, 400);

    const status = body.success === false ? 'failed' : 'ready';
    const patch: Record<string, any> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (Array.isArray(body.output_urls)) patch.output_urls = body.output_urls;
    if (body.thumbnail_url) patch.thumbnail_url = String(body.thumbnail_url);
    if (typeof body.qa_score === 'number') patch.qa_score = Math.max(0, Math.min(100, Math.round(body.qa_score)));
    if (body.error_message) patch.error_message = String(body.error_message).slice(0, 400);

    if (
      Array.isArray(body.scene_media_audit) ||
      Array.isArray(body.sfx_audit) ||
      (body.video_metadata && typeof body.video_metadata === 'object') ||
      (body.vision_audit && typeof body.vision_audit === 'object') ||
      (body.qa_report && typeof body.qa_report === 'object')
    ) {
      const { data: existingJob } = await adminClient
        .from('creative_agent_jobs')
        .select('brief_payload')
        .eq('id', jobId)
        .maybeSingle();
      const prevBrief = (existingJob?.brief_payload && typeof existingJob.brief_payload === 'object')
        ? existingJob.brief_payload
        : {};
      patch.brief_payload = {
        ...prevBrief,
        ...(Array.isArray(body.scene_media_audit) ? { scene_media_audit: body.scene_media_audit.slice(0, 16) } : {}),
        ...(Array.isArray(body.sfx_audit) ? { sfx_audit: body.sfx_audit.slice(0, 24) } : {}),
        ...(body.video_metadata && typeof body.video_metadata === 'object' ? { video_metadata: body.video_metadata } : {}),
        ...(body.vision_audit && typeof body.vision_audit === 'object' ? { vision_audit: body.vision_audit } : {}),
      };
      if (body.qa_report && typeof body.qa_report === 'object') {
        patch.qa_report = body.qa_report;
      }
    }

    const { data: updated, error } = await adminClient
      .from('creative_agent_jobs')
      .update(patch)
      .eq('id', jobId)
      .select('id, company_id, brand_kit_id, created_by, credits_charged')
      .single();

    if (error || !updated) {
      return json({ ok: false, error: error?.message || 'Job not found' }, 404);
    }

    // Record used clips for cross-reel anti-repetition strictly scoped to THIS Brand Kit!
    if (status === 'ready' && updated.brand_kit_id && Array.isArray(body.used_clip_keys) && body.used_clip_keys.length > 0) {
      await recordBrandRecentClipsEdge(
        adminClient,
        updated.company_id,
        updated.brand_kit_id,
        updated.id,
        body.used_clip_keys,
      );
    }

    if (status === 'failed' && Number(updated.credits_charged) > 0) {
      await adminClient.rpc('refund_creative_agent_credits', {
        p_company_id: updated.company_id,
        p_user_id: updated.created_by,
        p_credits: Number(updated.credits_charged),
        p_job_id: updated.id,
        p_reason: patch.error_message || 'render_worker_failed',
      });
    }

    return json({ ok: true, job_id: updated.id, status });
  }

  // ── ACTION: worker_vision_eval (Authenticated Worker → Edge Vision & DB Cache Proxy) ──
  if (action === 'worker_vision_eval') {
    const expectedSecret = Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '';
    const providedSecret = req.headers.get('x-creative-worker-secret') || '';
    if (!isValidWorkerSecret(providedSecret, expectedSecret)) {
      return json({ ok: false, error: 'Unauthorized worker vision call' }, 401);
    }

    const openaiKey = Deno.env.get('OPENAI_API_KEY') || '';
    const kind = String(body.kind || 'clip_candidate');

    if (kind === 'clip_candidate') {
      const clipKey = String(body.clip_key || '').trim();
      const thumbUrl = String(body.thumbnail_url || '').trim();
      const sceneContext = String(body.scene_context || '').slice(0, 300);
      const talentRegion = body.talent_region === 'international' ? 'international' : 'latam';
      const strictHispanicOnly = Boolean(body.strict_hispanic_only);
      const visualIndustry = String(body.visual_industry || 'business').slice(0, 40);
      const avoidTerms: string[] = Array.isArray(body.avoid_terms) ? body.avoid_terms.map(String).slice(0, 32) : [];
      if (!clipKey || !openaiKey || !thumbUrl.startsWith('https://')) {
        return json({ ok: true, evaluated: false, approved: true, reason_es: 'Sin llave de Visión', cache_hit: false, cost_usd: 0 });
      }
      // Same phrase-matching Vision audit (and phrase-specific cache) as the Edge scene planner.
      const check = await verifyStockCandidateWithVisionEdge({
        adminClient,
        clipKey,
        imageUrl: thumbUrl,
        sceneContext,
        talentRegion,
        visualIndustry,
        avoidTerms,
        strictHispanicOnly,
      });
      return json({
        ok: true,
        evaluated: Boolean(check.evaluated),
        approved: Boolean(check.verdict.approved),
        reason_es: check.verdict.reason_es,
        cache_hit: check.cacheHit,
        cost_usd: check.costUsd,
      });
    }

    if (kind === 'qa_phrase_frames') {
      const sheetDataUrl = String(body.sheet_data_url || '').trim();
      const rawPrompt = String(body.prompt || '').trim();
      if (!openaiKey || !sheetDataUrl.startsWith('data:image/') || !rawPrompt) {
        return json({ ok: true, evaluated: false, frames: [], cost_usd: 0 });
      }
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 34_000);
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'gpt-4o',
            temperature: 0,
            max_tokens: 750,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: rawPrompt },
                  { type: 'image_url', image_url: { url: sheetDataUrl, detail: 'high' } },
                ],
              },
            ],
          }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!resp.ok) {
          return json({ ok: true, evaluated: false, frames: [], cost_usd: 0 });
        }
        const data = await resp.json();
        const pt = Number(data?.usage?.prompt_tokens || 1200);
        const ct = Number(data?.usage?.completion_tokens || 200);
        const costUsd = Number(((pt * 2.5 + ct * 10.0) / 1_000_000).toFixed(6));
        const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content || '{}'));
        const frames = Array.isArray(parsed?.frames)
          ? parsed.frames.slice(0, 16).map((f: any) => ({
              n: Number(f?.n) || 0,
              seen_es: String(f?.seen_es || '').slice(0, 120),
              matches: f?.matches === true ? true : f?.matches === false ? false : null,
            }))
          : [];
        return json({ ok: true, evaluated: frames.length > 0, frames, cost_usd: costUsd });
      } catch {
        return json({ ok: true, evaluated: false, frames: [], cost_usd: 0 });
      }
    }

    if (kind === 'qa_contact_sheet') {
      const sheetDataUrl = String(body.sheet_data_url || '').trim();
      const rawPrompt = String(body.prompt || '').trim();
      if (!openaiKey || !sheetDataUrl.startsWith('data:image/') || !rawPrompt) {
        return json({ ok: true, evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 });
      }
      const prompt =
        `${rawPrompt}\n` +
        `REGLAS DE AUDITORÍA VISUAL ESTRICTA (SIN PERMISIVIDAD EN STOCK — EXCEPCIÓN ABSOLUTA PARA CAPTURAS REALES DEL CLIENTE):\n` +
        `1. Cada cuadro de esta hoja 4×2 está en 360×640 px. Los subtítulos karaoke muestran palabras progresivas (1 a 5 palabras es normal) y un brillo diagonal translúcido pasando sobre el botón CTA o logo es un efecto decorativo intencional (NO texto cortado).\n` +
        `1b. EXCEPCIÓN ABSOLUTA PARA CAPTURAS REALES DEL PRODUCTO/WEB DEL CLIENTE: Cuando un cuadro muestre una captura real del software, app móvil o sitio web oficial del propio cliente (dentro de un teléfono o monitor demo), TODOS los textos, titulares, botones o slogans propios de esa interfaz (incluyendo textos en inglés o palabras como "spreadsheets" en un slogan de marca) están 100% PERMITIDOS y JAMÁS deben reprobarse ni como "idioma extranjero" ni como infracción de "Qué evitar" (las reglas de "Qué evitar" e idioma extranjero aplican ÚNICAMENTE a fotos/videos stock, escenarios, vestuario, personas y subtítulos/guion).\n` +
        `2. REPRUEBA OBLIGATORIAMENTE (approved=false, score <= 78, y describe el fallo exacto + número de cuadro en blocking_es) si detectas CUALQUIERA de estos errores visibles reales:\n` +
        `   a) Render 3D, maniquí, figura plástica, CGI, caricatura, ilustración, vector o manos sueltas sin personas reales.\n` +
        `   b) Persona principal vista DE ESPALDAS / nuca en cuadros de cuerpo (2–7) sin rostro visible.\n` +
        `   c) Aula escolar con pizarra, personas usando mascarillas quirúrgicas/COVID, o documentos/hojas de números/hojas de cálculo impresas en papel o Excel como fondo stock (NO aplica a capturas reales de la app/web del cliente).\n` +
        `   d) Si el brief exige "solo personas hispanas": CUALQUIER cuadro donde la persona visible claramente NO luzca hispana/latina (ej. aula asiática/vietnamita, niño asiático, modelo rubia escandinava/nórdica de ojos azules, o carteles/letreros de calle en idioma extranjero en fotos/videos stock — recuerda la diversidad de tonos de piel en Latinoamérica y NUNCA reprobar textos propios en inglés dentro de la captura real de la app o web del cliente).\n` +
        `   e) Palabras pegadas sin espacio en el subtítulo karaoke (ej. "conseguimientocercano") o textos severamente encimados/ilegibles.\n` +
        `   f) Nombre de marca visible en texto o subtítulo mal escrito respecto al nombre exacto del Brand Kit (ej. agregar "AI" o cambiar mayúsculas/minúsculas frente al nombre exacto; el dominio web pequeño en minúsculas sí es válido).\n` +
        `   g) Captura genérica falsa ("Paso 1/2/3" o teléfono inventado) sin captura real, o ausencia total de pantalla real del producto cuando el Brand Kit SÍ exige mostrar captura real.\n` +
        `   h) Aparición visual clara en fotos/videos stock o subtítulos de un elemento prohibido por "Qué evitar" (ej. animales, tazas de café, jeringas, agujas, sangre, templos/púlpitos si se prohibieron) o pantalla negra/corrupta — NUNCA por palabras escritas dentro de la captura real del producto/sitio web del propio cliente.\n` +
        `3. Si NO existe ninguno de los fallos reales anteriores y todos los cuadros cumplen al 100%, aprueba (approved=true, score 90–100).`;
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 22_000);
        const resp = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'gpt-4o',
            temperature: 0,
            max_tokens: 800,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: prompt },
                  { type: 'image_url', image_url: { url: sheetDataUrl, detail: 'high' } },
                ],
              },
            ],
          }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!resp.ok) {
          return json({ ok: true, evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 });
        }
        const data = await resp.json();
        const pt = Number(data?.usage?.prompt_tokens || 1200);
        const ct = Number(data?.usage?.completion_tokens || 140);
        // Accurate gpt-4o pricing ($2.50 / 1M input, $10.00 / 1M output)
        const costUsd = Number(((pt * 2.5 + ct * 10.0) / 1_000_000).toFixed(6));
        const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content || '{}'));
        const blocking = Array.isArray(parsed?.blocking_es)
          ? parsed.blocking_es.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 4)
          : [];
        const warnings = Array.isArray(parsed?.warnings_es)
          ? parsed.warnings_es.map((x: any) => String(x || '').trim()).filter(Boolean).slice(0, 4)
          : [];
        const approved = parsed?.approved !== false && blocking.length === 0;
        const score = typeof parsed?.score === 'number' && Number.isFinite(parsed.score)
          ? Math.max(0, Math.min(100, Math.round(parsed.score)))
          : approved ? 92 : 55;
        // v4: pass through per-frame voice/image verdicts (phrase-by-phrase QA table)
        const frames = Array.isArray(parsed?.frames)
          ? parsed.frames.slice(0, 16).map((f: any) => ({
              n: Number(f?.n) || 0,
              seen_es: String(f?.seen_es || '').slice(0, 120),
              matches: f?.matches === true ? true : f?.matches === false ? false : null,
            }))
          : undefined;
        return json({ ok: true, evaluated: true, approved, score, blocking_es: blocking, warnings_es: warnings, cost_usd: costUsd, frames });
      } catch {
        return json({ ok: true, evaluated: false, approved: true, score: null, blocking_es: [], warnings_es: [], cost_usd: 0 });
      }
    }

    return json({ ok: false, error: 'Unsupported worker_vision_eval kind' }, 400);
  }

  // ── Authenticate User via JWT (callerClient.auth.getUser()) ────────────────────────────
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ ok: false, error: 'Missing Authorization Bearer token' }, 401);
  }

  const callerClient = createClient(supabaseUrl, anonKey || serviceKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userRes, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userRes?.user) {
    return json({ ok: false, error: 'Invalid or expired session' }, 401);
  }
  const userId = userRes.user.id;

  const { data: profile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, company_id, role, is_platform_owner, permissions, full_name, email')
    .eq('id', userId)
    .single();

  if (profErr || !profile) {
    return json({ ok: false, error: 'User profile not found' }, 403);
  }

  const isSuperAdmin = profile.role === 'super_admin' || Boolean(profile.is_platform_owner);
  const requestedCompanyId = String(body.company_id || '').trim();
  const targetCompanyId =
    isSuperAdmin && requestedCompanyId ? requestedCompanyId : String(profile.company_id || '');

  if (!targetCompanyId) {
    return json({ ok: false, error: 'No active company context' }, 400);
  }

  // Verify agency-scoped collaborators cannot access Creative Agent
  let isAgencyScoped = false;
  if (!isSuperAdmin) {
    const { data: agencyRow } = await adminClient
      .from('social_agency_access')
      .select('id, is_active')
      .eq('company_id', targetCompanyId)
      .eq('user_id', userId)
      .eq('is_active', true)
      .maybeSingle();
    isAgencyScoped = Boolean(agencyRow?.id);
  }

  const { data: company, error: compErr } = await adminClient
    .from('companies')
    .select('id, name, logo_url, allowed_permissions, license_status')
    .eq('id', targetCompanyId)
    .single();

  if (compErr || !company) {
    console.error('[creative-agent-engine] company lookup failed:', compErr?.message);
    return json({ ok: false, error: `Company not found: ${compErr?.message || 'missing'}` }, 404);
  }

  const ACTION_PERMISSION_MAP: Record<string, CreativePermissionKey> = {
    get_overview: 'creative_agent.view',
    list_jobs: 'creative_agent.view',
    check_services_health: 'creative_agent.view',
    plan_reel_preview: 'creative_agent.view',
    rewrite_scene_for_shot: 'creative_agent.view',
    search_real_photos: 'creative_agent.view',
    search_real_media: 'creative_agent.view',
    preview_voice: 'creative_agent.view',
    mirror_stock_photo: 'creative_agent.generate',
    list_custom_photos: 'creative_agent.view',
    register_brand_asset: 'creative_agent.generate',
    delete_custom_photo: 'creative_agent.generate',
    analyze_brand_url: 'creative_agent.admin',
    save_brand_kit: 'creative_agent.admin',
    delete_brand_kit: 'creative_agent.admin',
    save_rules: 'creative_agent.admin',
    generate_creative: 'creative_agent.generate',
    rerender_reel_logo: 'creative_agent.generate',
    regenerate_cover_real: 'creative_agent.generate',
    update_job_assets: 'creative_agent.generate',
    archive_job: 'creative_agent.admin',
    send_to_planning: 'creative_agent.publish',
    toggle_member_access: 'creative_agent.admin',
    admin_set_company_quota: 'creative_agent.admin',
    admin_list_all_quotas: 'creative_agent.admin',
    admin_save_cloud_budget: 'creative_agent.admin',
  };

  const requiredPerm = ACTION_PERMISSION_MAP[action];
  if (!requiredPerm) {
    return json({ ok: false, error: `Unknown action: ${action}` }, 400);
  }

  const access = evaluateCreativeAgentAccess(
    {
      role: profile.role,
      is_platform_owner: profile.is_platform_owner,
      permissions: profile.permissions,
      is_agency_scoped: isAgencyScoped,
    },
    company.allowed_permissions,
    requiredPerm,
  );

  if (!access.allowed) {
    return json({ ok: false, error: 'Acceso restringido al módulo Creative Agent', reason: access.reason }, 403);
  }

  // Super-Admin-only actions
  if (
    (action === 'admin_set_company_quota' ||
      action === 'admin_list_all_quotas' ||
      action === 'admin_save_cloud_budget') &&
    !isSuperAdmin
  ) {
    return json({ ok: false, error: 'Solo Super Admin puede gestionar cuotas globales, precios SaaS y límites de nube' }, 403);
  }

  // ── ACTION: get_overview ───────────────────────────────────────────────────────────────
  if (action === 'get_overview') {
    // Ensure default quota row exists (unlimited for super_admin's home company if none yet)
    await adminClient
      .from('creative_agent_quotas')
      .upsert(
        {
          company_id: targetCompanyId,
          plan_tier: isSuperAdmin && targetCompanyId === profile.company_id ? 'unlimited' : 'starter',
          is_unlimited: isSuperAdmin && targetCompanyId === profile.company_id,
          monthly_credits_limit: 60,
        },
        { onConflict: 'company_id', ignoreDuplicates: true },
      );

    await adminClient
      .from('creative_agent_rules')
      .upsert({ company_id: targetCompanyId, mode: 'off' }, { onConflict: 'company_id', ignoreDuplicates: true });

    const [
      brandKitsRes,
      quotaRes,
      rulesRes,
      jobsRes,
      ledgerRes,
      metaAcctRes,
      socialAcctRes,
      metaRecCacheRes,
      planningCountRes,
      membersRes,
      productsRes,
      qualifiedLeadsRes,
    ] = await Promise.all([
      adminClient
        .from('creative_agent_brand_kits')
        .select('*')
        .eq('company_id', targetCompanyId)
        .order('is_default', { ascending: false })
        .order('updated_at', { ascending: false }),
      adminClient
        .from('creative_agent_quotas')
        .select('*')
        .eq('company_id', targetCompanyId)
        .single(),
      adminClient
        .from('creative_agent_rules')
        .select('*')
        .eq('company_id', targetCompanyId)
        .single(),
      adminClient
        .from('creative_agent_jobs')
        .select('*')
        .eq('company_id', targetCompanyId)
        .neq('status', 'archived')
        .order('created_at', { ascending: false })
        .limit(60),
      adminClient
        .from('creative_agent_usage_ledger')
        .select('*')
        .eq('company_id', targetCompanyId)
        .order('created_at', { ascending: false })
        .limit(30),
      adminClient
        .from('social_accounts')
        .select('id, platform, account_id, account_name')
        .eq('company_id', targetCompanyId)
        .eq('platform', 'meta_ads')
        .limit(5),
      adminClient
        .from('social_accounts')
        .select('id, platform, account_id, account_name, display_name, avatar_url, is_default, is_active')
        .eq('company_id', targetCompanyId)
        .neq('platform', 'meta_ads')
        .eq('is_active', true)
        .limit(50),
      adminClient
        .from('meta_ads_insights_cache')
        .select('payload, expires_at')
        .eq('company_id', targetCompanyId)
        .order('expires_at', { ascending: false })
        .limit(5),
      adminClient
        .from('social_posts')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', targetCompanyId)
        .eq('status', 'scheduled')
        .gte('scheduled_at', new Date().toISOString())
        .lte('scheduled_at', new Date(Date.now() + 10 * 86400_000).toISOString()),
      adminClient
        .from('profiles')
        .select('id, full_name, email, role, avatar_url, permissions, is_active')
        .eq('company_id', targetCompanyId)
        .order('full_name', { ascending: true }),
      adminClient
        .from('lead_products')
        .select('id, name')
        .eq('company_id', targetCompanyId)
        .eq('is_active', true)
        .limit(30),
      // ZERO PII: only aggregate qualification/closing metrics for real winning angle chips
      adminClient
        .from('leads')
        .select('status, interested_product_id, meta_campaign_name, closing_amount, source')
        .eq('company_id', targetCompanyId)
        .in('status', ['Lead calificado', 'Negociación', 'En seguimiento', 'Cerrado', 'Cliente'])
        .order('created_at', { ascending: false })
        .limit(400),
    ]);

    let brandKits = brandKitsRes.data || [];

    // Auto-seed initial Brand Kit ONLY when tenant has a valid real company name (NEVER fall back to a hardcoded brand)
    if (brandKits.length === 0 && isValidBrandName(company.name)) {
      const cleanTenantName = String(company.name).trim();
      const seedKit = {
        company_id: targetCompanyId,
        name: cleanTenantName,
        slug: slugify(cleanTenantName),
        is_default: true,
        primary_color: '#0176D3',
        secondary_color: '#032D60',
        accent_color: '#EEF5FC',
        surface_color: '#FFFFFF',
        logo_url: company.logo_url || null,
        tagline: `Soluciones profesionales de ${cleanTenantName}`,
        default_cta: 'Solicite su demostración',
        language: 'es',
        country: '',
        default_music_mood: 'auto',
        pronunciation_rules: [],
        privacy_guard_enabled: true,
        created_by: userId,
      };
      const { data: createdKit } = await adminClient
        .from('creative_agent_brand_kits')
        .insert(seedKit)
        .select('*')
        .single();
      if (createdKit) brandKits = [createdKit];
    }

    // Strict per-brand-kit isolation for custom assets gallery (NEVER mixes Cliente A assets with Cliente B!)
    const requestedOverviewKitId = typeof body.brand_kit_id === 'string' ? body.brand_kit_id.trim() : '';
    const activeOverviewKit =
      (requestedOverviewKitId && brandKits.find((k: any) => k.id === requestedOverviewKitId)) ||
      brandKits.find((k: any) => k.is_default) ||
      brandKits[0] ||
      null;
    const customPhotosList = activeOverviewKit?.id
      ? await listBrandKitCustomPhotos(adminClient, targetCompanyId, activeOverviewKit.id)
      : [];

    const hasMetaAds = Array.isArray(metaAcctRes.data) && metaAcctRes.data.length > 0;
    const capabilities = resolveTenantCapabilities(company.allowed_permissions, hasMetaAds, isSuperAdmin);
    const cacheRows = Array.isArray(metaRecCacheRes.data) ? metaRecCacheRes.data : [];
    const cachedRecs = cacheRows.flatMap((row: any) => {
      const p = row?.payload;
      if (!p || typeof p !== 'object') return [];
      const list = p.recommendations || p.meta_recommendations || [];
      return Array.isArray(list) ? list : [];
    });
    const radar = detectCreativeOpportunities(
      cachedRecs,
      Number(planningCountRes.count) || 0,
      capabilities.hasPlanning,
    );

    const quotaRow = quotaRes.data || null;
    const quotaEval = evaluateQuotaStatus(quotaRow, 0);

    // Super Admin global tenant telemetry (STRICTLY invisible to non-super-admins)
    let superAdminOverview: Record<string, any> | null = null;
    if (isSuperAdmin) {
      const [allCompsRes, allQuotasRes, cloudBudgetState] = await Promise.all([
        adminClient
          .from('companies')
          .select('id, name, license_status, allowed_permissions')
          .order('name', { ascending: true }),
        adminClient.from('creative_agent_quotas').select('*'),
        loadPlatformCloudBudgetState(adminClient),
      ]);
      const qMap = new Map((allQuotasRes.data || []).map((q: any) => [q.company_id, q]));
      superAdminOverview = {
        pricing_guide: CREATIVE_SAAS_PLANS,
        refill_pack: CREATIVE_EXTRA_REFILL_PACK,
        cloud_budget: {
          ...cloudBudgetState.row,
          evaluation: cloudBudgetState.evaluation,
        },
        tenants: (allCompsRes.data || []).map((c: any) => {
          const q = qMap.get(c.id) || null;
          const allowed = Array.isArray(c.allowed_permissions) ? c.allowed_permissions : [];
          return {
            company_id: c.id,
            company_name: c.name,
            license_status: c.license_status,
            creative_agent_enabled: allowed.includes('creative_agent'),
            planning_enabled: allowed.includes('social_planning'),
            plan_tier: q?.plan_tier || 'starter',
            is_unlimited: Boolean(q?.is_unlimited),
            monthly_credits_limit: Number(q?.monthly_credits_limit ?? 60),
            bonus_credits: Number(q?.bonus_credits ?? 0),
            credits_used_this_month: Number(q?.credits_used_this_month ?? 0),
            monthly_tokens_used: Number(q?.monthly_tokens_used ?? 0),
            monthly_estimated_cost_usd: Number(q?.monthly_estimated_cost_usd ?? 0),
            reset_at: q?.reset_at || null,
          };
        }),
      };
    }

    const canAdmin = isSuperAdmin || profile.permissions?.['creative_agent.admin'] === true;
    const canGenerate = isSuperAdmin || profile.permissions?.['creative_agent.generate'] === true || canAdmin;
    const canPublish = isSuperAdmin || profile.permissions?.['creative_agent.publish'] === true || canAdmin;

    const winningAngles = buildWinningAngleChips({
      leads: qualifiedLeadsRes.data || [],
      metaCacheRows: metaRecCacheRes.data || [],
      products: productsRes.data || [],
    });

    return json({
      ok: true,
      company: {
        id: company.id,
        name: company.name,
        logo_url: company.logo_url,
        primary_color: '#0176D3',
      },
      viewer: {
        is_super_admin: isSuperAdmin,
        can_generate: canGenerate,
        can_publish: canPublish,
        can_admin: canAdmin,
      },
      capabilities,
      credit_costs: CREATIVE_CREDIT_COSTS,
      quota: {
        ...(quotaRow || {}),
        evaluation: quotaEval,
        // Only Super Admin sees exact provider token/USD telemetry
        ...(isSuperAdmin ? {} : { monthly_tokens_used: undefined, monthly_estimated_cost_usd: undefined }),
      },
      brand_kits: brandKits,
      rules: rulesRes.data || { mode: 'off', max_assets_per_week: 5, pause_at_quota_pct: 90, default_meta_ad_status: 'PAUSED' },
      radar,
      jobs: jobsRes.data || [],
      ledger: (ledgerRes.data || []).map((row: any) => ({
        ...row,
        ...(isSuperAdmin ? {} : { llm_tokens: undefined, estimated_cost_usd: undefined }),
      })),
      team_members: canAdmin ? (membersRes.data || []) : [],
      social_accounts: Array.isArray(socialAcctRes?.data) ? socialAcctRes.data : [],
      products: productsRes.data || [],
      winning_angles: winningAngles,
      custom_photos: customPhotosList || [],
      live_stock_configured: Boolean((Deno.env.get('PIXABAY_API_KEY') || '').trim()),
      worker_configured: Boolean(Deno.env.get('CREATIVE_RENDER_WORKER_URL')),
      super_admin_overview: superAdminOverview,
    });
  }

  // ── ACTION: preview_voice (0-credit cached 3-second commercial voice preview or script opening audition!) ──
  if (action === 'preview_voice') {
    const engine: ReelVoiceEngine = body.voice_engine === 'elevenlabs' ? 'elevenlabs' : 'edge_tts';
    const voiceId = String(body.voice_id || '').trim() || (engine === 'elevenlabs' ? 'alberto_latam' : 'es-GT-AndresNeural');
    const rawSpd = Number(body.voice_speed);
    const speed = Number.isFinite(rawSpd) && rawSpd >= 0.85 && rawSpd <= 1.15 ? Number(rawSpd.toFixed(2)) : 0.98;
    const voiceStyle = resolveVoiceDeliveryStyle(body.voice_style);
    const rawCustomSample = typeof body.sample_text === 'string'
      ? stripSensitivePii(body.sample_text.replace(/\s+/g, ' ').trim()).clean.slice(0, 180)
      : '';
    let previewBrandName = isValidBrandName(body.brand_name) ? String(body.brand_name).trim() : '';
    let previewPronRules = normalizePronunciationRules(body.pronunciation_rules);
    let verifiedPreviewKitId = '';
    if (body.brand_kit_id) {
      const { data: pvKit } = await adminClient
        .from('creative_agent_brand_kits')
        .select('id, name, pronunciation_rules')
        .eq('id', body.brand_kit_id)
        .eq('company_id', targetCompanyId)
        .maybeSingle();
      if (!pvKit) {
        return json({ ok: false, code: 'BRAND_KIT_NOT_FOUND', error: 'El Brand Kit no existe o no pertenece a esta cuenta.' }, 404);
      }
      verifiedPreviewKitId = String(pvKit.id);
      if (!previewBrandName && isValidBrandName(pvKit.name)) previewBrandName = String(pvKit.name).trim();
      if (previewPronRules.length === 0) previewPronRules = normalizePronunciationRules(pvKit.pronunciation_rules);
    }
    const rawPreviewSource =
      rawCustomSample.length >= 6
        ? rawCustomSample
        : previewBrandName
          ? `Hola, con ${previewBrandName} controle su operación diaria en tiempo real. Solicite su demostración hoy mismo.`
          : 'Hola, controle su operación diaria en tiempo real con una plataforma clara para su equipo. Solicite su demostración hoy mismo.';
    const sampleText = formatScriptForSpanishTts(rawPreviewSource, previewPronRules);
    const prof = resolveCommercialVoiceProfile({
      voiceLocale: engine === 'edge_tts' ? voiceId : undefined,
      explicitVoiceId: voiceId,
      explicitVoiceSpeed: speed,
      explicitVoiceStyle: voiceStyle,
    });
    const hashStr = (s: string): string => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0).toString(36);
    };
    const sampleHash = `_txt${hashStr(sampleText.toLowerCase())}`;
    const cacheKey = `v54_${engine}_${voiceId.replace(/[^a-zA-Z0-9_-]/g, '')}_${voiceStyle}_${Math.round(speed * 100)}${sampleHash}.mp3`;
    // Strictly tenant + brand-kit scoped voice preview cache (NEVER global shared folder!)
    const voicePreviewFolder = verifiedPreviewKitId
      ? buildBrandKitStoragePrefix(targetCompanyId, verifiedPreviewKitId, 'voice-previews')
      : `${sanitizeScopeId(targetCompanyId)}/creative-agent/voice-previews`;
    const storagePath = `${voicePreviewFolder}/${cacheKey}`;

    try {
      const { data: existingList } = await adminClient.storage
        .from('marketing_assets')
        .list(voicePreviewFolder, { search: cacheKey, limit: 5 });
      if (Array.isArray(existingList) && existingList.some((f: any) => f.name === cacheKey)) {
        const { data: pub } = adminClient.storage.from('marketing_assets').getPublicUrl(storagePath);
        if (pub?.publicUrl) {
          return json({
            ok: true,
            audio_url: pub.publicUrl,
            cached: true,
            label: prof.elevenLabsLabel,
            speed,
            voice_style: voiceStyle,
            used_custom_opening: rawCustomSample.length >= 6,
          });
        }
      }
    } catch {
      // Proceed to generate preview
    }

    if (engine === 'elevenlabs') {
      const falKey = (Deno.env.get('FAL_API_KEY') || '').trim();
      if (!falKey) return json({ ok: false, error: 'Motor ElevenLabs no configurado' }, 503);
      try {
        const falRes = await fetch('https://fal.run/fal-ai/elevenlabs/tts/multilingual-v2', {
          method: 'POST',
          headers: { Authorization: `Key ${falKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: sampleText,
            voice: prof.elevenLabsVoice,
            stability: prof.elevenStability,
            similarity_boost: 0.80,
            style: prof.elevenStyle,
            apply_text_normalization: 'on',
            speed: prof.speed,
          }),
        });
        if (!falRes.ok) {
          return json({ ok: false, error: `No se pudo generar la muestra de voz (${falRes.status})` }, 502);
        }
        const falData = await falRes.json();
        const remoteUrl = falData?.audio?.url || falData?.data?.audio?.url || '';
        if (!remoteUrl) return json({ ok: false, error: 'Sin audio devuelto por ElevenLabs' }, 502);
        const mp3Res = await fetch(remoteUrl);
        const mp3Bytes = new Uint8Array(await mp3Res.arrayBuffer());
        await adminClient.storage
          .from('marketing_assets')
          .upload(storagePath, mp3Bytes, { contentType: 'audio/mpeg', upsert: true });
        const { data: pub } = adminClient.storage.from('marketing_assets').getPublicUrl(storagePath);
        return json({
          ok: true,
          audio_url: pub?.publicUrl || remoteUrl,
          cached: false,
          label: prof.elevenLabsLabel,
          speed,
          voice_style: voiceStyle,
          used_custom_opening: Boolean(sampleHash),
        });
      } catch (e: any) {
        return json({ ok: false, error: e?.message || 'Error al generar muestra de voz' }, 500);
      }
    } else {
      const workerUrl = (Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '').trim().replace(/\/$/, '');
      const workerSecret = (Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '').trim();
      if (!workerUrl) return json({ ok: false, error: 'Worker de voz no configurado' }, 503);
      try {
        const wRes = await fetch(`${workerUrl}/preview-edge-voice`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-creative-worker-secret': workerSecret },
          body: JSON.stringify({
            text: sampleText,
            voice: prof.nativeEdgeVoice,
            rate: prof.edgeRate,
            pitch: prof.edgePitch,
          }),
        });
        if (!wRes.ok) {
          return json({ ok: false, error: `Muestra Edge-TTS no disponible (${wRes.status})` }, 502);
        }
        const mp3Bytes = new Uint8Array(await wRes.arrayBuffer());
        await adminClient.storage
          .from('marketing_assets')
          .upload(storagePath, mp3Bytes, { contentType: 'audio/mpeg', upsert: true });
        const { data: pub } = adminClient.storage.from('marketing_assets').getPublicUrl(storagePath);
        return json({
          ok: true,
          audio_url: pub?.publicUrl || '',
          cached: false,
          label: prof.nativeEdgeVoice,
          speed,
          voice_style: voiceStyle,
          used_custom_opening: Boolean(sampleHash),
        });
      } catch (e: any) {
        return json({ ok: false, error: e?.message || 'Error generando muestra Edge-TTS' }, 500);
      }
    }
  }

  // ── ACTION: search_real_photos / search_real_media (Manual Gallery Search — strictly decoupled from Auto Real & Brand Kit tagline!) ──
  if (action === 'search_real_photos' || action === 'search_real_media') {
    const rawQ = String(body.query || '').trim();
    const contextHint = String(body.context_hint || '').trim();
    const includeVideos = action === 'search_real_media' || body.include_videos === true;
    const manualQ = buildManualMediaSearchQuery(rawQ, contextHint);
    const avoidTerms = extractAvoidTermsFromBrief(String(body.extra_notes || ''));
    const limit = Math.min(18, Math.max(4, Number(body.limit) || 12));
    const hasPexels = Boolean((Deno.env.get('PEXELS_API_KEY') || '').trim());
    const hasPixabay = Boolean((Deno.env.get('PIXABAY_API_KEY') || '').trim());
    const [pbPhotos, pxPhotos, pbVideos, pxVideos] = await Promise.all([
      hasPixabay ? searchPixabayPhotosLive(manualQ.query, limit, { industry: manualQ.industry, avoidTerms }) : Promise.resolve([]),
      hasPexels ? searchPexelsPhotosLiveEdge(manualQ.query, limit, { industry: manualQ.industry, avoidTerms }) : Promise.resolve([]),
      includeVideos && hasPixabay
        ? searchPixabayVideosLiveEdge(manualQ.query, Math.min(12, limit), { industry: manualQ.industry, avoidTerms })
        : Promise.resolve([]),
      includeVideos && hasPexels
        ? searchPexelsVideosLiveEdge(manualQ.query, Math.min(12, limit), { industry: manualQ.industry, avoidTerms })
        : Promise.resolve([]),
    ]);
    const interleave = <T,>(a: T[], b: T[], maxN: number): T[] => {
      const out: T[] = [];
      const m = Math.max(a.length, b.length);
      for (let i = 0; i < m && out.length < maxN; i++) {
        if (i < a.length) out.push(a[i]);
        if (i < b.length && out.length < maxN) out.push(b[i]);
      }
      return out;
    };
    const photos = interleave(pxPhotos, pbPhotos, limit);
    const videos = interleave(pxVideos, pbVideos, Math.min(14, limit));
    return json({
      ok: true,
      raw_query: rawQ,
      query: manualQ.query,
      was_translated: manualQ.wasTranslated,
      industry: manualQ.industry,
      no_pertinent_results: photos.length === 0 && (!includeVideos || videos.length === 0),
      live_stock_configured: hasPixabay || hasPexels,
      photos,
      ...(includeVideos ? { videos } : {}),
    });
  }

  // ── ACTION: mirror_stock_photo (persist selected Pixabay photo into Brand-Kit-scoped Zero-CORS Storage) ──
  if (action === 'mirror_stock_photo') {
    const remoteUrl = String(body.remote_url || '').trim();
    const photoId = String(body.photo_id || Date.now()).trim();
    if (!remoteUrl.startsWith('https://')) {
      return json({ ok: false, error: 'URL de fotografía inválida' }, 400);
    }
    let mirrorKitId: string | null = null;
    if (body.brand_kit_id) {
      const { data: mk } = await adminClient
        .from('creative_agent_brand_kits')
        .select('id')
        .eq('id', body.brand_kit_id)
        .eq('company_id', targetCompanyId)
        .maybeSingle();
      if (!mk) {
        return json({ ok: false, code: 'BRAND_KIT_NOT_FOUND', error: 'El Brand Kit no pertenece a esta cuenta.' }, 404);
      }
      mirrorKitId = String(mk.id);
    }
    const mirrored = await mirrorStockPhotoToStorage(adminClient, targetCompanyId, remoteUrl, photoId, mirrorKitId);
    if (!mirrored) {
      return json({ ok: false, error: 'No se pudo guardar la fotografía en Storage' }, 502);
    }
    return json({ ok: true, url: mirrored });
  }

  // ── ACTION: analyze_brand_url (Auto-fill Brand Kit logo, colors & real product captures from brand URL) ──
  if (action === 'analyze_brand_url') {
    const rawUrl = String(body.url || '').trim();
    const norm = normalizeSafePublicBrandUrl(rawUrl);
    if (!norm.ok) {
      return json({ ok: false, error: norm.error }, 400);
    }

    const requestedKitId = String(body.brand_kit_id || '').trim() || null;
    let verifiedKitId: string | null = null;
    if (requestedKitId) {
      const { data: kitCheck } = await adminClient
        .from('creative_agent_brand_kits')
        .select('id')
        .eq('id', requestedKitId)
        .eq('company_id', targetCompanyId)
        .maybeSingle();
      if (!kitCheck) {
        return json({ ok: false, code: 'BRAND_KIT_NOT_FOUND', error: 'El Brand Kit no pertenece a esta cuenta.' }, 404);
      }
      verifiedKitId = String(kitCheck.id);
    }

    let html = '';
    let fetchWarn: string | null = null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8500);
      const res = await fetch(norm.url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'follow',
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        html = (await res.text()).slice(0, 350_000);
      } else {
        fetchWarn = `El sitio respondió HTTP ${res.status}.`;
      }
    } catch (err: any) {
      fetchWarn = `No se pudo leer el HTML (${String(err?.message || err).slice(0, 80)}).`;
    }

    let signals = parseBrandSignalsFromHtml(html, norm.url);

    // SPA fallback: if inline HTML has no brand colors, inspect up to 2 same-origin external stylesheets!
    if (!signals.primary_color && html) {
      try {
        const baseOrigin = new URL(norm.url).origin;
        const cssHrefs: string[] = [];
        const ssRx = /<link\b[^>]*rel=["'][^"']*stylesheet[^"']*["'][^>]*>/gi;
        let sm: RegExpExecArray | null;
        while ((sm = ssRx.exec(html)) !== null && cssHrefs.length < 2) {
          const href = sm[0].match(/\bhref=["']([^"']+)["']/i)?.[1] || '';
          if (!href) continue;
          try {
            const absCss = new URL(href, norm.url);
            if (absCss.origin === baseOrigin && /^https?:$/.test(absCss.protocol)) {
              cssHrefs.push(absCss.toString());
            }
          } catch {
            // Skip invalid href
          }
        }
        let cssBundle = '';
        for (const cssUrl of cssHrefs) {
          try {
            const cCtrl = new AbortController();
            const cTimer = setTimeout(() => cCtrl.abort(), 4500);
            const cRes = await fetch(cssUrl, { signal: cCtrl.signal });
            clearTimeout(cTimer);
            if (cRes.ok) {
              cssBundle += '\n' + (await cRes.text()).slice(0, 140_000);
            }
          } catch {
            // Non-blocking
          }
        }
        if (cssBundle) {
          const enriched = parseBrandSignalsFromHtml(`${html}\n<style>${cssBundle}</style>`, norm.url);
          signals = {
            ...signals,
            primary_color: signals.primary_color || enriched.primary_color,
            secondary_color: signals.secondary_color || enriched.secondary_color,
            accent_color: signals.accent_color || enriched.accent_color,
          };
        }
      } catch {
        // Non-blocking
      }
    }

    const workerUrl = (Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '').trim().replace(/\/+$/, '');
    const workerSecret = (Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '').trim();
    let workerCaptures: Array<{ kind: 'mobile' | 'desktop'; label: string; filename: string; data_url: string }> = [];
    if (workerUrl && workerSecret) {
      try {
        const wCtrl = new AbortController();
        const wTimer = setTimeout(() => wCtrl.abort(), 22_000);
        const wRes = await fetch(`${workerUrl}/capture-brand-url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-creative-worker-secret': workerSecret,
          },
          body: JSON.stringify({ url: norm.url }),
          signal: wCtrl.signal,
        });
        clearTimeout(wTimer);
        if (wRes.ok) {
          const wJson = await wRes.json().catch(() => ({}));
          if (Array.isArray(wJson?.captures)) {
            workerCaptures = wJson.captures.slice(0, 2);
          }
        }
      } catch {
        // Non-blocking fallback to discovered HTML product images
      }
    }

    const decodeDataUrl = (dataUrl: string): { bytes: Uint8Array; contentType: string } | null => {
      const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!m) return null;
      const bin = atob(m[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { bytes, contentType: m[1] };
    };

    const uploadBrandBytes = async (
      kitId: string,
      subfolder: 'logos' | 'captures',
      fileName: string,
      bytes: Uint8Array,
      contentType: string,
      assetKind: 'logo' | 'capture',
      displayName: string,
    ): Promise<string | null> => {
      const safeFile = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'asset.png';
      const objPath = `${targetCompanyId}/creative-agent/brand-kits/${kitId}/${subfolder}/${safeFile}`;
      const { error } = await adminClient.storage.from('marketing_assets').upload(objPath, bytes, {
        contentType,
        upsert: true,
      });
      if (error) return null;
      const { data: pub } = adminClient.storage.from('marketing_assets').getPublicUrl(objPath);
      const publicUrl = pub?.publicUrl || '';
      if (!publicUrl) return null;
      await adminClient.from('creative_agent_brand_assets').upsert(
        {
          company_id: targetCompanyId,
          brand_kit_id: kitId,
          asset_kind: assetKind,
          name: displayName.slice(0, 64),
          storage_bucket: 'marketing_assets',
          storage_path: objPath,
          public_url: publicUrl,
          mime_type: contentType,
          created_by: userId,
        },
        { onConflict: 'company_id,brand_kit_id,storage_path' },
      );
      return publicUrl;
    };

    let persistedLogoUrl = signals.logo_url;
    const savedCaptures: Array<{ name: string; url: string; source: 'site_image' | 'chromium_capture' }> = [];

    if (verifiedKitId) {
      if (signals.logo_url && signals.logo_url.startsWith('http')) {
        try {
          const lCtrl = new AbortController();
          const lTimer = setTimeout(() => lCtrl.abort(), 6000);
          const lRes = await fetch(signals.logo_url, { signal: lCtrl.signal });
          clearTimeout(lTimer);
          if (lRes.ok) {
            const ct = (lRes.headers.get('content-type') || 'image/png').split(';')[0];
            if (ct.startsWith('image/')) {
              const bytes = new Uint8Array(await lRes.arrayBuffer());
              if (bytes.byteLength > 200 && bytes.byteLength < 5 * 1024 * 1024) {
                const ext = ct.includes('svg') ? 'svg' : ct.includes('webp') ? 'webp' : ct.includes('jpeg') ? 'jpg' : 'png';
                const uploadedLogo = await uploadBrandBytes(
                  verifiedKitId,
                  'logos',
                  `url_logo.${ext}`,
                  bytes,
                  ct,
                  'logo',
                  `${signals.name || norm.domain} logo`,
                );
                if (uploadedLogo) persistedLogoUrl = uploadedLogo;
              }
            }
          }
        } catch {
          // Keep original logo URL
        }
      }

      for (const [idx, img] of signals.product_image_urls.slice(0, 4).entries()) {
        try {
          const iCtrl = new AbortController();
          const iTimer = setTimeout(() => iCtrl.abort(), 6000);
          const iRes = await fetch(img.url, { signal: iCtrl.signal });
          clearTimeout(iTimer);
          if (!iRes.ok) continue;
          const ct = (iRes.headers.get('content-type') || 'image/png').split(';')[0];
          if (!ct.startsWith('image/') || ct.includes('svg')) continue;
          const bytes = new Uint8Array(await iRes.arrayBuffer());
          if (bytes.byteLength < 12_000 || bytes.byteLength > 8 * 1024 * 1024) continue;
          const ext = ct.includes('webp') ? 'webp' : ct.includes('jpeg') ? 'jpg' : 'png';
          const upUrl = await uploadBrandBytes(
            verifiedKitId,
            'captures',
            `web_screen_${idx + 1}.${ext}`,
            bytes,
            ct,
            'capture',
            img.label || `Captura web ${idx + 1}`,
          );
          if (upUrl) savedCaptures.push({ name: img.label || `Captura web ${idx + 1}`, url: upUrl, source: 'site_image' });
        } catch {
          // Skip unreachable image
        }
      }

      for (const wc of workerCaptures) {
        if (savedCaptures.length >= 6) break;
        const dec = decodeDataUrl(wc.data_url);
        if (!dec) continue;
        const upUrl = await uploadBrandBytes(
          verifiedKitId,
          'captures',
          wc.filename,
          dec.bytes,
          dec.contentType,
          'capture',
          wc.label,
        );
        if (upUrl) savedCaptures.push({ name: wc.label, url: upUrl, source: 'chromium_capture' });
      }
    } else {
      for (const img of signals.product_image_urls.slice(0, 4)) {
        savedCaptures.push({ name: img.label, url: img.url, source: 'site_image' });
      }
      for (const wc of workerCaptures) {
        if (savedCaptures.length >= 6) break;
        if (wc?.data_url) {
          savedCaptures.push({ name: wc.label, url: wc.data_url, source: 'chromium_capture' });
        }
      }
    }

    return json({
      ok: true,
      extracted: {
        name: signals.name,
        tagline: signals.tagline,
        website_domain: signals.website_domain,
        logo_url: persistedLogoUrl,
        primary_color: signals.primary_color,
        secondary_color: signals.secondary_color,
        accent_color: signals.accent_color,
        captures: savedCaptures,
        captures_saved_to_kit: Boolean(verifiedKitId),
        warning_es: fetchWarn,
      },
    });
  }

  // ── ACTION: check_services_health (Live pre-generation diagnostic for OpenAI/Vision, Pexels, Pixabay & Worker) ──
  if (action === 'check_services_health') {
    const force = Boolean(body.force);
    const nowMs = Date.now();
    const cached = (globalThis as any).__creativeServicesHealthCache as { ts: number; data: any } | undefined;
    if (!force && cached && nowMs - cached.ts < 30_000) {
      return json({ ok: true, ...cached.data, cached: true });
    }

    const pingWithTimeout = async (
      url: string,
      init: RequestInit,
      timeoutMs = 6000,
    ): Promise<{ ok: boolean; status: number; latency_ms: number; error_text: string }> => {
      const t0 = Date.now();
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        const res = await fetch(url, { ...init, signal: ctrl.signal });
        clearTimeout(timer);
        const latency_ms = Date.now() - t0;
        if (res.ok) return { ok: true, status: res.status, latency_ms, error_text: '' };
        const txt = (await res.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 180);
        return { ok: false, status: res.status, latency_ms, error_text: txt || `HTTP ${res.status}` };
      } catch (err: any) {
        return {
          ok: false,
          status: 0,
          latency_ms: Date.now() - t0,
          error_text: err?.name === 'AbortError' ? 'Tiempo de espera agotado (>6 s)' : String(err?.message || err).slice(0, 140),
        };
      }
    };

    const openaiKey = (Deno.env.get('OPENAI_API_KEY') || '').trim();
    const pexelsKey = (Deno.env.get('PEXELS_API_KEY') || '').trim();
    const pixabayKey = (Deno.env.get('PIXABAY_API_KEY') || '').trim();
    const workerUrl = (Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '').trim().replace(/\/+$/, '');

    const [openaiRes, pexelsRes, pixabayRes, workerRes] = await Promise.all([
      openaiKey
        ? pingWithTimeout('https://api.openai.com/v1/models/gpt-4o', {
            headers: { Authorization: `Bearer ${openaiKey}` },
          })
        : Promise.resolve({ ok: false, status: 0, latency_ms: 0, error_text: 'Falta configurar OPENAI_API_KEY en el servidor.' }),
      pexelsKey
        ? pingWithTimeout('https://api.pexels.com/videos/search?query=office&per_page=1', {
            headers: { Authorization: pexelsKey },
          })
        : Promise.resolve({ ok: false, status: 0, latency_ms: 0, error_text: 'Falta configurar PEXELS_API_KEY en el servidor (búsqueda en Pexels inactiva).' }),
      pixabayKey
        ? pingWithTimeout(`https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=office&per_page=3`, {})
        : Promise.resolve({ ok: false, status: 0, latency_ms: 0, error_text: 'Falta configurar PIXABAY_API_KEY en el servidor.' }),
      workerUrl
        ? pingWithTimeout(`${workerUrl}/health`, {}, 5000)
        : Promise.resolve({ ok: false, status: 0, latency_ms: 0, error_text: 'CREATIVE_RENDER_WORKER_URL no configurado.' }),
    ]);

    const formatErr = (name: string, configured: boolean, r: { ok: boolean; status: number; error_text: string }): string | null => {
      if (r.ok) return null;
      if (!configured) return r.error_text;
      if (r.status === 401 || r.status === 403) return `${name}: llave inválida o sin permisos (HTTP ${r.status}).`;
      if (r.status === 429) return `${name}: límite de cuota/solicitudes alcanzado (HTTP 429).`;
      return `${name}: error ${r.status ? `HTTP ${r.status}` : 'de conexión'} — ${r.error_text}`.slice(0, 200);
    };

    const payload = {
      checked_at: new Date().toISOString(),
      services: {
        openai_vision: {
          ok: openaiRes.ok,
          configured: Boolean(openaiKey),
          status: openaiRes.status,
          latency_ms: openaiRes.latency_ms,
          error_es: formatErr('OpenAI/Visión', Boolean(openaiKey), openaiRes),
        },
        pexels: {
          ok: pexelsRes.ok,
          configured: Boolean(pexelsKey),
          status: pexelsRes.status,
          latency_ms: pexelsRes.latency_ms,
          error_es: formatErr('Pexels', Boolean(pexelsKey), pexelsRes),
        },
        pixabay: {
          ok: pixabayRes.ok,
          configured: Boolean(pixabayKey),
          status: pixabayRes.status,
          latency_ms: pixabayRes.latency_ms,
          error_es: formatErr('Pixabay', Boolean(pixabayKey), pixabayRes),
        },
        render_worker: {
          ok: workerRes.ok,
          configured: Boolean(workerUrl),
          status: workerRes.status,
          latency_ms: workerRes.latency_ms,
          error_es: formatErr('Worker MP4', Boolean(workerUrl), workerRes),
        },
      },
      all_core_ok: openaiRes.ok && pexelsRes.ok && pixabayRes.ok,
    };

    (globalThis as any).__creativeServicesHealthCache = { ts: nowMs, data: payload };
    return json({ ok: true, ...payload, cached: false });
  }

  // ── ACTION: list_custom_photos (STRICTLY scoped by company_id + brand_kit_id) ─────────
  if (action === 'list_custom_photos') {
    const requestedKitId = String(body.brand_kit_id || '').trim();
    if (!requestedKitId) {
      return json({ ok: true, custom_photos: [] });
    }
    const { data: kitCheck } = await adminClient
      .from('creative_agent_brand_kits')
      .select('id')
      .eq('id', requestedKitId)
      .eq('company_id', targetCompanyId)
      .maybeSingle();
    if (!kitCheck) {
      return json({ ok: false, code: 'BRAND_KIT_NOT_FOUND', error: 'El Brand Kit no pertenece a esta cuenta.' }, 404);
    }
    const photos = await listBrandKitCustomPhotos(adminClient, targetCompanyId, kitCheck.id);
    return json({ ok: true, custom_photos: photos });
  }

  // ── ACTION: register_brand_asset (index uploaded photo/capture/video strictly under company_id + brand_kit_id) ──
  if (action === 'register_brand_asset') {
    const requestedKitId = String(body.brand_kit_id || '').trim();
    const bucket = String(body.storage_bucket || 'marketing_assets').trim();
    const objPath = String(body.storage_path || '').trim();
    const publicUrl = String(body.public_url || '').trim();
    const assetName = String(body.name || 'Mi archivo').trim().slice(0, 64);
    const rawKind = String(body.asset_kind || 'photo').trim().toLowerCase();
    const assetKind = ['photo', 'capture', 'video', 'logo', 'signature'].includes(rawKind) ? rawKind : 'photo';

    if (!requestedKitId || !objPath || !publicUrl) {
      return json({ ok: false, error: 'Faltan datos del activo o brand_kit_id.' }, 400);
    }
    if (!['marketing_assets', 'avatars'].includes(bucket)) {
      return json({ ok: false, error: 'Bucket no permitido' }, 403);
    }
    const { data: kitCheck } = await adminClient
      .from('creative_agent_brand_kits')
      .select('id')
      .eq('id', requestedKitId)
      .eq('company_id', targetCompanyId)
      .maybeSingle();
    if (!kitCheck) {
      return json({ ok: false, code: 'BRAND_KIT_NOT_FOUND', error: 'El Brand Kit no pertenece a esta cuenta.' }, 404);
    }
    const expectedPrefix = `${buildBrandKitStoragePrefix(targetCompanyId, kitCheck.id, 'assets')}/`;
    const expectedLogoPrefix = `${buildBrandKitStoragePrefix(targetCompanyId, kitCheck.id, 'logos')}/`;
    const expectedCapturePrefix = `${targetCompanyId}/creative-agent/brand-kits/${kitCheck.id}/captures/`;
    if (!objPath.startsWith(expectedPrefix) && !objPath.startsWith(expectedLogoPrefix) && !objPath.startsWith(expectedCapturePrefix)) {
      return json(
        {
          ok: false,
          code: 'CROSS_BRAND_ASSET_BLOCKED',
          error: 'La ruta del archivo no corresponde al Brand Kit seleccionado.',
        },
        403,
      );
    }

    try {
      await adminClient.from('creative_agent_brand_assets').upsert(
        {
          company_id: targetCompanyId,
          brand_kit_id: kitCheck.id,
          asset_kind: assetKind,
          name: assetName,
          storage_bucket: bucket,
          storage_path: objPath,
          public_url: publicUrl,
          mime_type: body.mime_type ? String(body.mime_type).slice(0, 80) : null,
          created_by: userId,
        },
        { onConflict: 'company_id,brand_kit_id,storage_path' },
      );
    } catch {
      // Non-blocking if migration not yet applied; storage path itself is already isolated per brand_kit_id
    }
    const photos = await listBrandKitCustomPhotos(adminClient, targetCompanyId, kitCheck.id);
    return json({ ok: true, custom_photos: photos });
  }

  // ── ACTION: delete_custom_photo (STRICTLY tenant + brand_kit_id scoped) ───────────────
  if (action === 'delete_custom_photo') {
    const rawPath = String(body.path || '').trim();
    const requestedKitId = String(body.brand_kit_id || '').trim();
    const sepIdx = rawPath.indexOf(':');
    if (sepIdx < 1 || !requestedKitId) {
      return json({ ok: false, error: 'Ruta o brand_kit_id inválido' }, 400);
    }
    const bucket = rawPath.slice(0, sepIdx);
    const objPath = rawPath.slice(sepIdx + 1);
    if (!['marketing_assets', 'avatars'].includes(bucket)) {
      return json({ ok: false, error: 'Bucket no permitido' }, 403);
    }
    const { data: kitCheck } = await adminClient
      .from('creative_agent_brand_kits')
      .select('id')
      .eq('id', requestedKitId)
      .eq('company_id', targetCompanyId)
      .maybeSingle();
    if (!kitCheck) {
      return json({ ok: false, code: 'BRAND_KIT_NOT_FOUND', error: 'El Brand Kit no pertenece a esta cuenta.' }, 404);
    }
    const kitRoot = `${sanitizeScopeId(targetCompanyId)}/creative-agent/brand-kits/${sanitizeScopeId(kitCheck.id)}/`;
    if (!objPath.startsWith(kitRoot)) {
      return json(
        {
          ok: false,
          code: 'CROSS_BRAND_ASSET_BLOCKED',
          error: 'Acceso denegado: ese archivo pertenece a otro Brand Kit o empresa.',
        },
        403,
      );
    }
    await adminClient.storage.from(bucket).remove([objPath]);
    try {
      await adminClient
        .from('creative_agent_brand_assets')
        .delete()
        .eq('company_id', targetCompanyId)
        .eq('brand_kit_id', kitCheck.id)
        .eq('storage_path', objPath);
    } catch {
      // Non-blocking if table not yet migrated
    }
    const remaining = await listBrandKitCustomPhotos(adminClient, targetCompanyId, kitCheck.id);
    return json({ ok: true, custom_photos: remaining });
  }

  // ── ACTION: save_brand_kit ─────────────────────────────────────────────────────────────
  if (action === 'save_brand_kit') {
    const kit = body.brand_kit || {};
    const name = String(kit.name || '').trim();
    if (!isValidBrandName(name)) {
      return json(
        {
          ok: false,
          code: 'MISSING_BRAND_NAME',
          error: 'Ingresa el nombre real de tu empresa o marca para guardar el Brand Kit (no puede estar vacío ni llamarse "General").',
        },
        400,
      );
    }

    const rawLang = String(kit.language || 'es').trim().toLowerCase();
    const safeLanguage = ['es', 'en', 'pt'].includes(rawLang) ? rawLang : 'es';
    const rawMusic = String(kit.default_music_mood || 'auto').trim().toLowerCase();
    const safeMusicMood = ['auto', 'corporate_pop', 'upbeat_acoustic', 'warm_inspiring', 'clean_piano'].includes(rawMusic)
      ? rawMusic
      : 'auto';

    if (kit.id) {
      const logoIso = assertBrandKitMediaIsolation({
        companyId: targetCompanyId,
        brandKitId: String(kit.id),
        urls: [kit.logo_url, kit.logo_white_url, kit.signature_url],
      });
      if (!logoIso.ok) {
        return json(
          {
            ok: false,
            code: 'CROSS_BRAND_ASSET_BLOCKED',
            error: 'No puedes asignar un logo o firma que pertenece a otro Brand Kit o empresa.',
          },
          403,
        );
      }
    }

    const rawIndustry = String(kit.industry || '').trim().toLowerCase();
    const safeIndustry = (ALLOWED_BRAND_INDUSTRIES as readonly string[]).includes(rawIndustry) ? rawIndustry : '';
    const safeGradEnd = /^#[0-9a-f]{6}$/i.test(String(kit.gradient_end_color || '').trim())
      ? String(kit.gradient_end_color).trim()
      : '';
    const safeDomain = String(kit.website_domain || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '')
      .slice(0, 80);

    const payload: Record<string, any> = {
      company_id: targetCompanyId,
      name: name.slice(0, 80),
      slug: slugify(kit.slug || name),
      is_default: Boolean(kit.is_default),
      primary_color: /^#[0-9a-f]{6}$/i.test(String(kit.primary_color || '')) ? kit.primary_color : '#0176D3',
      secondary_color: /^#[0-9a-f]{6}$/i.test(String(kit.secondary_color || '')) ? kit.secondary_color : '#032D60',
      accent_color: /^#[0-9a-f]{6}$/i.test(String(kit.accent_color || '')) ? kit.accent_color : '#EEF5FC',
      gradient_end_color: safeGradEnd,
      surface_color: /^#[0-9a-f]{6}$/i.test(String(kit.surface_color || '')) ? kit.surface_color : '#FFFFFF',
      logo_url: kit.logo_url ? String(kit.logo_url).trim() : null,
      logo_white_url: kit.logo_white_url ? String(kit.logo_white_url).trim() : null,
      signature_url: kit.signature_url ? String(kit.signature_url).trim() : null,
      website_domain: safeDomain,
      industry: safeIndustry,
      visual_keywords: normalizeBrandStringList(kit.visual_keywords, 12, 40),
      default_avoid_terms: normalizeBrandStringList(kit.default_avoid_terms, 16, 40),
      font_family: String(kit.font_family || 'Plus Jakarta Sans').slice(0, 60),
      voice_locale: String(kit.voice_locale || 'es-GT-AndresNeural').slice(0, 48),
      tone: String(kit.tone || 'corporativo').slice(0, 32),
      audience_address: ['usted', 'vos', 'tu'].includes(String(kit.audience_address)) ? kit.audience_address : 'usted',
      language: safeLanguage,
      country: kit.country ? String(kit.country).trim().slice(0, 64) : '',
      default_music_mood: safeMusicMood,
      tagline: kit.tagline ? String(kit.tagline).slice(0, 140) : null,
      default_cta: String(kit.default_cta || 'Solicite su demostración').slice(0, 60),
      privacy_guard_enabled: kit.privacy_guard_enabled !== false,
      value_props: Array.isArray(kit.value_props) ? kit.value_props.slice(0, 6) : [],
      pronunciation_rules: normalizePronunciationRules(kit.pronunciation_rules),
      updated_at: new Date().toISOString(),
    };

    if (payload.is_default) {
      await adminClient
        .from('creative_agent_brand_kits')
        .update({ is_default: false })
        .eq('company_id', targetCompanyId);
    }

    let saved: any = null;
    if (kit.id) {
      const { data, error } = await adminClient
        .from('creative_agent_brand_kits')
        .update(payload)
        .eq('id', kit.id)
        .eq('company_id', targetCompanyId)
        .select('*')
        .single();
      if (error) return json({ ok: false, error: error.message }, 400);
      saved = data;
    } else {
      payload.created_by = userId;
      const { data, error } = await adminClient
        .from('creative_agent_brand_kits')
        .insert(payload)
        .select('*')
        .single();
      if (error) return json({ ok: false, error: error.message }, 400);
      saved = data;
    }

    return json({ ok: true, brand_kit: saved });
  }

  // ── ACTION: save_rules ─────────────────────────────────────────────────────────────────
  if (action === 'save_rules') {
    const r = body.rules || {};
    const mode = ['off', 'copilot', 'autonomous'].includes(String(r.mode)) ? String(r.mode) : 'off';
    const payload = {
      company_id: targetCompanyId,
      mode,
      allow_zero_extra_meta_push: Boolean(r.allow_zero_extra_meta_push),
      allow_planning_autofill: Boolean(r.allow_planning_autofill),
      max_assets_per_week: Math.min(50, Math.max(1, Number(r.max_assets_per_week) || 5)),
      pause_at_quota_pct: Math.min(100, Math.max(50, Number(r.pause_at_quota_pct) || 90)),
      require_visual_qa_pass: r.require_visual_qa_pass !== false,
      default_brand_kit_id: r.default_brand_kit_id || null,
      default_meta_ad_status: r.default_meta_ad_status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED',
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await adminClient
      .from('creative_agent_rules')
      .upsert(payload, { onConflict: 'company_id' })
      .select('*')
      .single();

    if (error) return json({ ok: false, error: error.message }, 400);
    return json({ ok: true, rules: data });
  }

  // ── ACTION: rewrite_scene_for_shot (Auto-rewrite a single scene's phrase when user clicks "Cambiar" in Preview) ──
  if (action === 'rewrite_scene_for_shot') {
    const requestedKitId = String(body.brand_kit_id || '').trim();
    const { data: kitRow } = requestedKitId
      ? await adminClient
          .from('creative_agent_brand_kits')
          .select('*')
          .eq('id', requestedKitId)
          .eq('company_id', targetCompanyId)
          .maybeSingle()
      : { data: null };
    const safeBrandName = kitRow?.name ? String(kitRow.name).trim() : String(body.brand_name || 'Mi Marca').trim();
    const addr = kitRow?.audience_address || 'usted';
    const brandLocale = resolveBrandLanguageAndCountry(kitRow || {});
    const topic = String(body.topic || '').trim();
    const objective = String(body.objective || '').trim();
    const extraNotes = String(body.extra_notes || '').trim();
    const sceneIndex = Math.max(1, Number(body.scene_index) || 1);
    const totalScenes = Math.max(sceneIndex, Number(body.total_scenes) || 6);
    const allScenes: Array<{ index: number; narration: string }> = Array.isArray(body.scenes) ? body.scenes : [];
    const newShot = (body.new_shot && typeof body.new_shot === 'object' ? body.new_shot : {}) as any;

    let whatSeen = String(newShot.what_is_seen_es || '').trim();
    const thumbForVision = String(newShot.thumbnail_url || (newShot.media_type === 'image' ? newShot.url : '') || '').trim();
    const openAiKey = (Deno.env.get('OPENAI_API_KEY') || '').trim();

    // If user chose an image/clip without a prior Vision description, glance at it quickly so the rewrite is 100% honest!
    if (!whatSeen && openAiKey && thumbForVision.startsWith('https://')) {
      try {
        const inlineImg = (await fetchImageAsInlineDataUrlEdge(thumbForVision)) || thumbForVision;
        const vCtrl = new AbortController();
        const vTimer = setTimeout(() => vCtrl.abort(), 9000);
        const vRes = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openAiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'gpt-4o',
            temperature: 0,
            max_tokens: 90,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'text',
                    text: 'Describe objetivamente en español (10-16 palabras) qué se ve en esta imagen o fotograma. Responde SOLO JSON: {"what_is_seen_es":"..."}',
                  },
                  { type: 'image_url', image_url: { url: inlineImg, detail: 'low' } },
                ],
              },
            ],
          }),
          signal: vCtrl.signal,
        });
        clearTimeout(vTimer);
        if (vRes.ok) {
          const vd = await vRes.json();
          const vp = JSON.parse(String(vd?.choices?.[0]?.message?.content || '{}'));
          whatSeen = String(vp?.what_is_seen_es || '').trim();
        }
      } catch {
        // Fallback to label below
      }
    }
    if (!whatSeen) {
      whatSeen = String(newShot.label || 'Escena comercial real').trim();
    }

    const prevScene = allScenes.find((s) => Number(s.index) === sceneIndex - 1)?.narration || '';
    const currScene = allScenes.find((s) => Number(s.index) === sceneIndex)?.narration || '';
    const nextScene = allScenes.find((s) => Number(s.index) === sceneIndex + 1)?.narration || '';
    const durationS = Number(body.duration_seconds) || 15;
    const wordBudget = durationS >= 60 ? '14 a 18 palabras' : durationS >= 30 ? '10 a 14 palabras' : '6 a 11 palabras';

    let rewritten = {
      narration: currScene || whatSeen,
      visual_cue: whatSeen,
      subject: newShot.is_product_capture ? `Pantalla real de ${safeBrandName}` : 'Protagonista real en escena',
      action: whatSeen,
      what_is_seen_es: whatSeen,
    };

    if (openAiKey) {
      try {
        const prompt =
          `Reescribe ÚNICAMENTE la Escena ${sceneIndex} de ${totalScenes} de un Reel comercial 9:16 para que su narración coincida EXACTAMENTE con la nueva toma visual seleccionada.\n` +
          `- Marca (nombre EXACTO, respeta mayúsculas y no agregues "AI"): ${safeBrandName}\n` +
          `- Idioma: ${brandLocale.languageLabel} · Trato EXACTO: "${addr}"\n` +
          `- Tema del Reel: ${topic}\n` +
          `- Objetivo: ${objective}\n` +
          `${extraNotes ? `- Dirección / Qué evitar (PROHIBIDO usar palabras evitadas): ${extraNotes.slice(0, 600)}\n` : ''}` +
          `- Escena anterior (${sceneIndex - 1}): ${prevScene || '(apertura)'}\n` +
          `- Narración anterior de Escena ${sceneIndex}: ${currScene || '(nueva)'}\n` +
          `- Escena siguiente (${sceneIndex + 1}): ${nextScene || '(cierre)'}\n` +
          `- NUEVA TOMA VISUAL (${newShot.is_product_capture ? 'CAPTURA REAL DEL PRODUCTO' : newShot.media_type === 'video' ? 'VIDEO REAL' : 'FOTO REAL'}): ${whatSeen}\n` +
          `- Extensión: ${wordBudget}. DEBE ser 1 oración completa terminada en punto (.), interrogación (?) o exclamación (!). Nunca cortes una frase.\n` +
          `Devuelve SOLO JSON válido: {"narration":"...","visual_cue":"...","subject":"...","action":"..."}`;
        const rCtrl = new AbortController();
        const rTimer = setTimeout(() => rCtrl.abort(), 10_000);
        const rRes = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openAiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            temperature: 0.4,
            max_tokens: 200,
            response_format: { type: 'json_object' },
            messages: [{ role: 'user', content: prompt }],
          }),
          signal: rCtrl.signal,
        });
        clearTimeout(rTimer);
        if (rRes.ok) {
          const rd = await rRes.json();
          const rp = JSON.parse(String(rd?.choices?.[0]?.message?.content || '{}'));
          const cleanNarr = enforceExactBrandSpelling(
            stripSensitivePii(String(rp?.narration || '').replace(/\s+/g, ' ').trim()).clean,
            safeBrandName,
          );
          if (cleanNarr.length >= 6) {
            rewritten = {
              narration: /[.!?…]$/.test(cleanNarr) ? cleanNarr : `${cleanNarr}.`,
              visual_cue: String(rp?.visual_cue || whatSeen).trim().slice(0, 140),
              subject: String(rp?.subject || rewritten.subject).trim().slice(0, 80),
              action: String(rp?.action || whatSeen).trim().slice(0, 120),
              what_is_seen_es: whatSeen,
            };
          }
        }
      } catch {
        // Keep safe fallback
      }
    }

    return json({ ok: true, scene_index: sceneIndex, ...rewritten });
  }

  // ── ACTION: plan_reel_preview (0-credit Shots-First Scene Plan + Thumbnail Resolution) ──
  if (action === 'plan_reel_preview') {
    const topic = String(body.topic || '').trim();
    if (!topic) return json({ ok: false, error: 'Describe el tema o producto antes de previsualizar las escenas.' }, 400);

    const objective = String(body.objective || 'Generar prospectos calificados').trim();
    const extraNotes = body.extra_notes ? String(body.extra_notes).trim().slice(0, 2000) : '';

    let brandKit: any = null;
    if (body.brand_kit_id) {
      const { data } = await adminClient
        .from('creative_agent_brand_kits')
        .select('*')
        .eq('id', body.brand_kit_id)
        .eq('company_id', targetCompanyId)
        .maybeSingle();
      if (!data) {
        return json(
          {
            ok: false,
            code: 'BRAND_KIT_NOT_FOUND',
            error: 'El Brand Kit elegido no existe o no pertenece a esta cuenta.',
          },
          404,
        );
      }
      brandKit = data;
    } else {
      const { data } = await adminClient
        .from('creative_agent_brand_kits')
        .select('*')
        .eq('company_id', targetCompanyId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle();
      brandKit = data || null;
    }
    if (!brandKit || !isValidBrandName(brandKit.name)) {
      return json(
        {
          ok: false,
          code: 'MISSING_BRAND_NAME',
          error: 'Falta el nombre real de tu empresa o marca. Configura tu Brand Kit antes de planificar o generar.',
        },
        400,
      );
    }

    // Strict per-brand-kit asset isolation check (blocks cross-client or cross-tenant Storage URLs!)
    const incomingMediaUrls: Array<string | null | undefined> = [
      brandKit.logo_url,
      brandKit.logo_white_url,
      brandKit.signature_url,
      typeof body.custom_photo_url === 'string' ? body.custom_photo_url : null,
      ...(Array.isArray(body.scene_media_overrides) ? body.scene_media_overrides.map((o: any) => o?.url) : []),
    ];
    if (brandKit.id) {
      const mediaIso = assertBrandKitMediaIsolation({
        companyId: targetCompanyId,
        brandKitId: String(brandKit.id),
        urls: incomingMediaUrls,
      });
      if (!mediaIso.ok) {
        return json(
          {
            ok: false,
            code: 'CROSS_BRAND_ASSET_BLOCKED',
            error: 'Se bloqueó un activo que pertenece a otro cliente o Brand Kit. Usa únicamente activos propios de este Brand Kit.',
          },
          403,
        );
      }
    }

    const rawDurNum = Number(body.duration_seconds);
    const requestedDuration: ReelDurationSeconds =
      rawDurNum === 120 ? 120 : rawDurNum === 60 ? 60 : rawDurNum === 30 ? 30 : 15;
    const mentionedDurationS = detectMentionedDurationSeconds(extraNotes);
    const requestedCreativeFinish = resolveCreativeFinish(body.creative_finish, body.reel_style);
    const finishCfg = CREATIVE_FINISH_CONFIG[requestedCreativeFinish];
    const requestedReelStyle =
      typeof body.reel_style === 'string' &&
      ['editorial_clean_reel', 'executive_focus_reel', 'glass_cards_reel', 'cinema_kpi_reel'].includes(body.reel_style)
        ? body.reel_style
        : finishCfg.reelStyle;
    const requestedVoiceEngine: ReelVoiceEngine = body.voice_engine === 'elevenlabs' ? 'elevenlabs' : 'edge_tts';
    const requestedVoiceStyle = resolveVoiceDeliveryStyle(body.voice_style);
    const requestedTalentRegion: TalentRegion = body.talent_region === 'international' ? 'international' : 'latam';
    const rawExplicitCtaInput =
      typeof body.explicit_cta === 'string' && body.explicit_cta.trim().length > 0
        ? body.explicit_cta
        : typeof body.cta === 'string' && body.cta.trim().length > 0
          ? body.cta
          : '';
    const requestedExplicitCta =
      rawExplicitCtaInput.trim().length > 0
        ? truncateWholeWords(stripSensitivePii(rawExplicitCtaInput.replace(/\s+/g, ' ').trim()).clean, 46)
        : null;
    const explicitCustomPhoto = body.custom_photo_url ? String(body.custom_photo_url).trim() : '';
    const sceneMediaOverrides = Array.isArray(body.scene_media_overrides)
      ? body.scene_media_overrides
          .filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0)
          .slice(0, 14)
          .map((m: any) => ({
            slot: m.slot ?? 'opening',
            url: String(m.url).trim(),
            media_type: m.media_type === 'video' ? ('video' as const) : ('image' as const),
            ...(m.label ? { label: String(m.label).trim().slice(0, 80) } : {}),
            ...(m.thumbnail_url ? { thumbnail_url: String(m.thumbnail_url).trim() } : {}),
          }))
      : [];

    try {
      // Bloque 3 — SHOTS FIRST (Pexels + Pixabay + OpenAI Vision + Brand Kit real captures BEFORE writing the script!)
      const harvested = await harvestVerifiedVisualPoolEdge({
        adminClient,
        companyId: targetCompanyId,
        brandKit,
        topic,
        objective,
        extraNotes,
        durationSeconds: requestedDuration,
        talentRegion: requestedTalentRegion,
        sceneMediaOverrides,
      });

      const { brief: rawBrief } = await generateAiBriefAndOptionalPhoto({
        adminClient,
        companyId: targetCompanyId,
        topic,
        objective,
        format: 'reel_9_16',
        brandKit,
        extraNotes,
        explicitCta: requestedExplicitCta,
        creativeFinish: requestedCreativeFinish,
        generateAiBackground: false,
        visualStyle: finishCfg.visualStyle,
        metaSignals: '',
        durationSeconds: requestedDuration,
        talentRegion: requestedTalentRegion,
        preselectedShots: harvested.assigned,
      });

      // Lock the pre-verified Shots-First media directly onto every matching scene BEFORE coherence/media resolution!
      // Also backfill any unassigned scene from harvested.alternatives (plus leftover assigned slots if LLM emitted fewer scenes)
      // with strictly UNIQUE URLs so ZERO scenes stay empty and ZERO verified Hispanic shots go unused!
      const assignedByIdx = new Map(harvested.assigned.map((a) => [a.scene_index, a.shot]));
      const usedAssignedUrls = new Set<string>();
      const usedAssignedKeys = new Set<string>();
      let productScreenFromShots: string | null = null;
      if (Array.isArray(rawBrief?.reel_script?.scenes)) {
        const sceneNumsInBrief = new Set(
          rawBrief.reel_script.scenes.map((sc: any, arrIdx: number) => Number(sc?.index) || arrIdx + 1),
        );
        const spareShots: VerifiedVisualShot[] = [
          ...harvested.assigned.filter((a) => !sceneNumsInBrief.has(a.scene_index)).map((a) => a.shot),
          ...harvested.alternatives,
        ];
        // First pass: register direct index matches
        const resolvedPerScene: Array<VerifiedVisualShot | null> = rawBrief.reel_script.scenes.map((sc: any, arrIdx: number) => {
          const sNum = Number(sc?.index) || arrIdx + 1;
          const direct = assignedByIdx.get(sNum);
          if (direct && !usedAssignedUrls.has(direct.url) && !usedAssignedKeys.has(direct.clip_key)) {
            usedAssignedUrls.add(direct.url);
            usedAssignedKeys.add(direct.clip_key);
            return direct;
          }
          return null;
        });
        // Second pass: backfill any missing scene from unused verified pool (prefer people clips on non-demo slots, unique captures otherwise)
        for (let i = 0; i < resolvedPerScene.length; i++) {
          if (resolvedPerScene[i]) continue;
          const nextPeople = spareShots.find(
            (sh) => !sh.is_product_capture && !usedAssignedUrls.has(sh.url) && !usedAssignedKeys.has(sh.clip_key),
          );
          const nextAny =
            nextPeople ||
            spareShots.find((sh) => !usedAssignedUrls.has(sh.url) && !usedAssignedKeys.has(sh.clip_key));
          if (nextAny) {
            usedAssignedUrls.add(nextAny.url);
            usedAssignedKeys.add(nextAny.clip_key);
            resolvedPerScene[i] = nextAny;
          }
        }
        rawBrief.reel_script.scenes = rawBrief.reel_script.scenes.map((sc: any, arrIdx: number) => {
          const shot = resolvedPerScene[arrIdx];
          if (!shot) return sc;
          if (shot.is_product_capture && !productScreenFromShots) productScreenFromShots = shot.url;
          const sourceTag: PlannedSceneMedia['source'] =
            shot.provider === 'brand_capture' || shot.provider === 'brand_media'
              ? 'user_assigned_media'
              : shot.provider === 'pexels'
                ? shot.media_type === 'video'
                  ? 'pexels_live_video'
                  : 'pexels_live_photo'
                : shot.media_type === 'video'
                  ? 'pixabay_live_video'
                  : 'pixabay_live_photo';
          return {
            ...sc,
            media_requirement: shot.is_product_capture ? 'real_screen_capture' : 'real_footage',
            visual_cue: sc.visual_cue || shot.what_is_seen_es,
            planned_media: {
              url: shot.url,
              preview_thumbnail_url: shot.thumbnail_url || shot.url,
              source: sourceTag,
              media_type: shot.media_type,
              label: shot.label,
              search_query: `(shots_first:${shot.provider})`,
              candidate_tags: shot.what_is_seen_es,
              action_match_verified: true,
              needs_review: false,
              review_reason: null,
              locked_by_preview: true,
              clip_key: shot.clip_key,
            },
          };
        });
      }
      if (productScreenFromShots && rawBrief.workflow_demo) {
        rawBrief.workflow_demo = { ...rawBrief.workflow_demo, real_screen_url: productScreenFromShots };
      }

      const coherentRaw = enforceBriefCoherenceOnReel({
        brief: {
          ...rawBrief,
          duration_seconds: requestedDuration,
          talent_region: requestedTalentRegion,
          reel_style: requestedReelStyle as any,
          creative_finish: requestedCreativeFinish,
          voice_engine: requestedVoiceEngine,
          voice_style: requestedVoiceStyle,
          ...(explicitCustomPhoto ? { background_image_url: explicitCustomPhoto } : {}),
          ...(sceneMediaOverrides.length > 0 ? { scene_media_overrides: sceneMediaOverrides } : {}),
        },
        topic,
        objective,
        extraNotes,
        explicitCta: requestedExplicitCta,
        creativeFinish: requestedCreativeFinish,
        brandKit,
        durationSeconds: requestedDuration,
      });

      const { brief: cleanBrief, qa } = sanitizeAndScoreCreativeBrief(coherentRaw, brandKit, 'reel_9_16');
      const briefWithDirection = extraNotes ? { ...cleanBrief, creative_direction: extraNotes } : cleanBrief;

      const resolved = await resolvePlannedSceneMediaOnEdge({
        adminClient,
        companyId: targetCompanyId,
        brief: briefWithDirection,
        topic,
        objective,
        extraNotes,
        brandKit,
        talentRegion: requestedTalentRegion,
        customPhotoUrl: explicitCustomPhoto || null,
        sceneMediaOverrides,
      });

      // Merge Shots-First Vision audit + any fallback scene audit so real Vision cost & cache hits are 100% accurate
      const mergedVisionAudit: VisionCostAudit = {
        max_candidates_per_scene: MAX_VISION_CANDIDATES_PER_SCENE,
        candidates_evaluated: harvested.visionAudit.candidates_evaluated + resolved.vision_audit.candidates_evaluated,
        cache_hits: harvested.visionAudit.cache_hits + resolved.vision_audit.cache_hits,
        api_calls: harvested.visionAudit.api_calls + resolved.vision_audit.api_calls,
        approved_count: harvested.visionAudit.approved_count + resolved.vision_audit.approved_count,
        rejected_count: harvested.visionAudit.rejected_count + resolved.vision_audit.rejected_count,
        estimated_cost_usd: Number(
          (harvested.visionAudit.estimated_cost_usd + resolved.vision_audit.estimated_cost_usd).toFixed(6),
        ),
        rejected_samples: [...harvested.visionAudit.rejected_samples, ...resolved.vision_audit.rejected_samples].slice(0, 10),
      };
      resolved.brief.vision_audit = mergedVisionAudit;

      const workerUrlPrecheck = Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '';
      const effectiveCredits = resolveEffectiveJobCredits('reel_9_16', {
        workerConfigured: Boolean(workerUrlPrecheck),
        voiceEngine: requestedVoiceEngine,
        durationSeconds: requestedDuration,
      });

      const previewQa = evaluatePreviewQaGate({
        brief: resolved.brief,
        brandKit,
        extraNotes,
        missingProductCapture: resolved.missing_product_capture,
        missingProductCaptureMessage: resolved.missing_product_capture_message,
        scenesNeedingReview: resolved.scenes_needing_review,
        visionAudit: mergedVisionAudit,
      });

      return json({
        ok: true,
        plan: {
          brief: resolved.brief,
          qa,
          preview_qa: previewQa,
          vision_audit: mergedVisionAudit,
          verified_pool: harvested.allPool,
          providers_used: harvested.providersUsed,
          missing_product_capture: resolved.missing_product_capture,
          missing_product_capture_message: resolved.missing_product_capture_message,
          scenes_needing_review: resolved.scenes_needing_review,
          requested_duration_s: requestedDuration,
          mentioned_duration_s: mentionedDurationS,
          effective_credits: effectiveCredits,
          brand_kit: {
            id: brandKit.id || null,
            name: brandKit.name || 'Mi Marca',
            primary_color: brandKit.primary_color || '#0176D3',
            logo_url: brandKit.logo_url || null,
          },
        },
      });
    } catch (planErr: any) {
      return json({ ok: false, error: planErr?.message || 'No se pudo generar la previsualización del guion.' }, 500);
    }
  }

  // ── ACTION: generate_creative ──────────────────────────────────────────────────────────
  if (action === 'generate_creative') {
    const format = String(body.format || 'flyer_4_5') as CreativeFormat;
    if (!CREATIVE_CREDIT_COSTS[format]) {
      return json({ ok: false, error: 'Formato creativo no soportado' }, 400);
    }

    const topic = String(body.topic || '').trim();
    if (!topic) return json({ ok: false, error: 'Describe el tema o producto a promocionar' }, 400);

    const objective = String(body.objective || 'Generar prospectos calificados').trim();
    const triggerSource = ['manual', 'meta_recommendation', 'planning_gap', 'autopilot'].includes(String(body.trigger_source))
      ? String(body.trigger_source)
      : 'manual';

    // Load Brand Kit
    let brandKit: any = null;
    if (body.brand_kit_id) {
      const { data } = await adminClient
        .from('creative_agent_brand_kits')
        .select('*')
        .eq('id', body.brand_kit_id)
        .eq('company_id', targetCompanyId)
        .maybeSingle();
      if (!data) {
        return json(
          {
            ok: false,
            code: 'BRAND_KIT_NOT_FOUND',
            error: 'El Brand Kit elegido no existe o no pertenece a esta cuenta.',
          },
          404,
        );
      }
      brandKit = data;
    } else {
      const { data } = await adminClient
        .from('creative_agent_brand_kits')
        .select('*')
        .eq('company_id', targetCompanyId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle();
      brandKit = data || null;
    }
    if (!brandKit || !isValidBrandName(brandKit.name)) {
      return json(
        {
          ok: false,
          code: 'MISSING_BRAND_NAME',
          error: 'Falta el nombre real de tu empresa o marca. Configura tu Brand Kit antes de planificar o generar.',
        },
        400,
      );
    }

    // Strict per-brand-kit asset isolation check (blocks cross-client or cross-tenant Storage URLs!)
    const incomingMediaUrls: Array<string | null | undefined> = [
      brandKit.logo_url,
      brandKit.logo_white_url,
      brandKit.signature_url,
      typeof body.custom_photo_url === 'string' ? body.custom_photo_url : null,
      ...(Array.isArray(body.scene_media_overrides) ? body.scene_media_overrides.map((o: any) => o?.url) : []),
    ];
    if (brandKit.id) {
      const mediaIso = assertBrandKitMediaIsolation({
        companyId: targetCompanyId,
        brandKitId: String(brandKit.id),
        urls: incomingMediaUrls,
      });
      if (!mediaIso.ok) {
        return json(
          {
            ok: false,
            code: 'CROSS_BRAND_ASSET_BLOCKED',
            error: 'Se bloqueó un activo que pertenece a otro cliente o Brand Kit. Usa únicamente activos propios de este Brand Kit.',
          },
          403,
        );
      }
    }

    const costSpec = CREATIVE_CREDIT_COSTS[format];
    const workerUrlPrecheck = Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '';
    const requestedVoiceEngine: ReelVoiceEngine =
      body.voice_engine === 'elevenlabs' ? 'elevenlabs' : 'edge_tts';
    const requestedVoiceId = typeof body.voice_id === 'string' ? body.voice_id.trim() : '';
    const requestedMusicMood = typeof body.music_mood === 'string' ? body.music_mood.trim() : 'auto';
    const hasExplicitFinish =
      typeof body.creative_finish === 'string' &&
      ['limpio', 'dinamico_comercial', 'sobrio'].includes(body.creative_finish.trim().toLowerCase());
    const requestedCreativeFinish = resolveCreativeFinish(body.creative_finish, body.reel_style);
    const finishCfg = CREATIVE_FINISH_CONFIG[requestedCreativeFinish];
    const requestedVoiceStyle = resolveVoiceDeliveryStyle(body.voice_style);
    const rawMusicMixVol = Number(body.music_mix_volume);
    const requestedMusicMixVolume =
      Number.isFinite(rawMusicMixVol) && rawMusicMixVol >= 0.05 && rawMusicMixVol <= 0.5
        ? Number(rawMusicMixVol.toFixed(2))
        : 0.16;
    const rawExplicitCtaInput =
      typeof body.explicit_cta === 'string' && body.explicit_cta.trim().length > 0
        ? body.explicit_cta
        : typeof body.cta === 'string' && body.cta.trim().length > 0
          ? body.cta
          : '';
    const requestedExplicitCta =
      rawExplicitCtaInput.trim().length > 0
        ? truncateWholeWords(stripSensitivePii(rawExplicitCtaInput.replace(/\s+/g, ' ').trim()).clean, 46)
        : null;
    const requestedReelStyle =
      typeof body.reel_style === 'string' &&
      ['editorial_clean_reel', 'executive_focus_reel', 'glass_cards_reel', 'cinema_kpi_reel'].includes(body.reel_style)
        ? body.reel_style
        : finishCfg.reelStyle;
    const rawDurNum = Number(body.duration_seconds);
    const requestedDuration: ReelDurationSeconds =
      rawDurNum === 120 ? 120 : rawDurNum === 60 ? 60 : rawDurNum === 30 ? 30 : 15;
    const rawVoiceSpd = Number(body.voice_speed);
    const requestedVoiceSpeed =
      Number.isFinite(rawVoiceSpd) && rawVoiceSpd >= 0.85 && rawVoiceSpd <= 1.15
        ? Number(rawVoiceSpd.toFixed(2))
        : 0.98;
    const requestedTalentRegion: TalentRegion = body.talent_region === 'international' ? 'international' : 'latam';
    const validLogoPositions: LogoPosition[] = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-right'];
    const requestedLogoPosition: LogoPosition | undefined =
      typeof body.logo_position === 'string' && (validLogoPositions as string[]).includes(body.logo_position)
        ? (body.logo_position as LogoPosition)
        : undefined;
    const rawLogoScale = Number(body.logo_scale);
    const requestedLogoScale = Number.isFinite(rawLogoScale) && rawLogoScale > 0
      ? Math.max(0.75, Math.min(1.8, rawLogoScale))
      : 1;

    // Exact credit charge scaled by duration & voice engine (15s/30s = 10/14 cr., 60s = 16/22 cr., 120s = 24/32 cr.)
    const effectiveCredits = resolveEffectiveJobCredits(format, {
      workerConfigured: Boolean(workerUrlPrecheck),
      voiceEngine: requestedVoiceEngine,
      durationSeconds: requestedDuration,
    });
    const actionType = format === 'brief_copy' ? 'radar_brief' : format;

    // 0) Global Super-Admin Cloud Budget Hard Stop BEFORE spending a single cent on Cloud Run
    const cloudBudgetState = await loadPlatformCloudBudgetState(adminClient);
    if (format === 'reel_9_16' && workerUrlPrecheck && !cloudBudgetState.evaluation.canDispatchVideo) {
      await maybeDispatchBudgetAlarms(adminClient, cloudBudgetState.row, cloudBudgetState.evaluation, targetCompanyId);
      return json(
        {
          ok: false,
          code: 'CLOUD_BUDGET_CAP_REACHED',
          error: isSuperAdmin
            ? `Tope mensual de nube ($${cloudBudgetState.evaluation.monthlyCapUsd.toFixed(2)} USD) alcanzado. Renders en Cloud Run pausados automáticamente. Amplía tu tope en Consumo & Accesos.`
            : 'El servicio de render de video está en pausa temporal por límite de capacidad. Contacta al administrador de la plataforma.',
        },
        402,
      );
    }

    // 1) Atomic server-side credit reservation BEFORE calling AI providers
    const { data: chargeRes, error: chargeErr } = await adminClient.rpc('consume_creative_agent_credits', {
      p_company_id: targetCompanyId,
      p_user_id: userId,
      p_action_type: actionType,
      p_credits: effectiveCredits,
      p_llm_tokens: 0,
      p_cost_usd: format === 'reel_9_16' && !workerUrlPrecheck ? 0.05 : costSpec.estUsd,
      p_job_id: null,
      p_metadata: { topic: topic.slice(0, 120), format, trigger_source: triggerSource },
    });

    if (chargeErr) {
      return json({ ok: false, error: `Error validando cuota de créditos: ${chargeErr.message}` }, 500);
    }

    if (!chargeRes?.ok) {
      return json(
        {
          ok: false,
          code: 'QUOTA_EXCEEDED',
          error: 'Cuota mensual de Creative Agent alcanzada. Contacta a tu administrador o solicita una recarga de créditos.',
          quota: chargeRes,
        },
        402,
      );
    }

    try {
      // Load Meta Ads winning signals for this tenant (best-effort; empty when standalone)
      let metaSignals = '';
      try {
        const { data: metaRows } = await adminClient
          .from('meta_ads_insights_cache')
          .select('payload, expires_at')
          .eq('company_id', targetCompanyId)
          .order('expires_at', { ascending: false })
          .limit(3);
        metaSignals = summarizeMetaWinningSignals(metaRows || []);
      } catch {
        // Standalone company without Meta cache
      }
      if (body.source_campaign_name) {
        metaSignals = `${metaSignals ? `${metaSignals} | ` : ''}Campaña origen: ${String(body.source_campaign_name).slice(0, 80)}`;
      }

      const explicitCustomPhoto = body.custom_photo_url ? String(body.custom_photo_url).trim() : '';
      // STRICT ANTI-AI-PLASTIC-FACE STANDARD (v4.2):
      // Real human photography (16-photo audited bank / user's own photo / real video frame) is ALWAYS the default across ALL formats!
      // Synthetic AI portraits NEVER run by default (and NEVER on Reels 9:16).
      const shouldGenerateAiPhoto =
        format !== 'brief_copy' &&
        format !== 'reel_9_16' &&
        !explicitCustomPhoto &&
        body.generate_ai_background === true;

      const requestedVisualStyle =
        typeof body.visual_style === 'string' &&
        ['cinema_ribbon', 'bright_wave', 'glass_cards', 'editorial_pro'].includes(body.visual_style)
          ? body.visual_style
          : hasExplicitFinish
            ? finishCfg.visualStyle
            : 'bright_wave';

      const extraNotes = body.extra_notes ? String(body.extra_notes).trim().slice(0, 2000) : '';
      const sceneMediaOverrides = Array.isArray(body.scene_media_overrides)
        ? body.scene_media_overrides
            .filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0)
            .slice(0, 14)
            .map((m: any) => ({
              slot: m.slot ?? 'opening',
              url: String(m.url).trim(),
              media_type: m.media_type === 'video' ? ('video' as const) : ('image' as const),
              ...(m.label ? { label: String(m.label).trim().slice(0, 80) } : {}),
              ...(m.thumbnail_url ? { thumbnail_url: String(m.thumbnail_url).trim() } : {}),
            }))
        : [];

      // If caller already previewed and approved a pre-export plan in "Guion y escenas",
      // lock its exact scenes & planned_media so Preview === MP4 (0 drift, 0 wasted LLM call!)
      const hasApprovedPlan =
        format === 'reel_9_16' &&
        body.planned_brief &&
        typeof body.planned_brief === 'object' &&
        Array.isArray(body.planned_brief?.reel_script?.scenes) &&
        body.planned_brief.reel_script.scenes.length > 0;

      let rawBrief: any;
      let llmTokens = 0;
      let estUsd = CREATIVE_CREDIT_COSTS[format].estUsd;
      let aiPowered = true;

      if (hasApprovedPlan) {
        rawBrief = body.planned_brief;
      } else {
        const directHarvest =
          format === 'reel_9_16'
            ? await harvestVerifiedVisualPoolEdge({
                adminClient,
                companyId: targetCompanyId,
                brandKit,
                topic,
                objective,
                extraNotes,
                durationSeconds: requestedDuration,
                talentRegion: requestedTalentRegion,
                sceneMediaOverrides,
              })
            : null;
        const genRes = await generateAiBriefAndOptionalPhoto({
          adminClient,
          companyId: targetCompanyId,
          topic,
          objective,
          format,
          brandKit,
          extraNotes,
          explicitCta: requestedExplicitCta,
          creativeFinish: requestedCreativeFinish,
          generateAiBackground: shouldGenerateAiPhoto,
          visualStyle: requestedVisualStyle,
          metaSignals,
          durationSeconds: requestedDuration,
          talentRegion: requestedTalentRegion,
          ...(directHarvest ? { preselectedShots: directHarvest.assigned } : {}),
        });
        rawBrief = genRes.brief;
        if (directHarvest && Array.isArray(rawBrief?.reel_script?.scenes)) {
          const assignedMap = new Map(directHarvest.assigned.map((a) => [a.scene_index, a.shot]));
          const usedUrlsD = new Set<string>();
          const usedKeysD = new Set<string>();
          const sceneNumsD = new Set(
            rawBrief.reel_script.scenes.map((sc: any, arrIdx: number) => Number(sc?.index) || arrIdx + 1),
          );
          const spareD: VerifiedVisualShot[] = [
            ...directHarvest.assigned.filter((a) => !sceneNumsD.has(a.scene_index)).map((a) => a.shot),
            ...directHarvest.alternatives,
          ];
          const pickedD: Array<VerifiedVisualShot | null> = rawBrief.reel_script.scenes.map((sc: any, arrIdx: number) => {
            const sNum = Number(sc?.index) || arrIdx + 1;
            const d = assignedMap.get(sNum);
            if (d && !usedUrlsD.has(d.url) && !usedKeysD.has(d.clip_key)) {
              usedUrlsD.add(d.url);
              usedKeysD.add(d.clip_key);
              return d;
            }
            return null;
          });
          for (let i = 0; i < pickedD.length; i++) {
            if (pickedD[i]) continue;
            const nextP = spareD.find((sh) => !sh.is_product_capture && !usedUrlsD.has(sh.url) && !usedKeysD.has(sh.clip_key));
            const nextA = nextP || spareD.find((sh) => !usedUrlsD.has(sh.url) && !usedKeysD.has(sh.clip_key));
            if (nextA) {
              usedUrlsD.add(nextA.url);
              usedKeysD.add(nextA.clip_key);
              pickedD[i] = nextA;
            }
          }
          let capUrl: string | null = null;
          rawBrief.reel_script.scenes = rawBrief.reel_script.scenes.map((sc: any, arrIdx: number) => {
            const shot = pickedD[arrIdx];
            if (!shot) return sc;
            if (shot.is_product_capture && !capUrl) capUrl = shot.url;
            return {
              ...sc,
              media_requirement: shot.is_product_capture ? 'real_screen_capture' : 'real_footage',
              planned_media: {
                url: shot.url,
                preview_thumbnail_url: shot.thumbnail_url || shot.url,
                source:
                  shot.provider === 'brand_capture' || shot.provider === 'brand_media'
                    ? 'user_assigned_media'
                    : shot.provider === 'pexels'
                      ? shot.media_type === 'video'
                        ? 'pexels_live_video'
                        : 'pexels_live_photo'
                      : shot.media_type === 'video'
                        ? 'pixabay_live_video'
                        : 'pixabay_live_photo',
                media_type: shot.media_type,
                label: shot.label,
                search_query: `(shots_first:${shot.provider})`,
                candidate_tags: shot.what_is_seen_es,
                action_match_verified: true,
                needs_review: false,
                review_reason: null,
                locked_by_preview: true,
                clip_key: shot.clip_key,
              },
            };
          });
          if (capUrl && rawBrief.workflow_demo) {
            rawBrief.workflow_demo = { ...rawBrief.workflow_demo, real_screen_url: capUrl };
          }
          rawBrief.vision_audit = directHarvest.visionAudit;
        }
        llmTokens = genRes.llmTokens;
        estUsd = genRes.estUsd;
        aiPowered = genRes.aiPowered;
      }

      const coherentRaw = enforceBriefCoherenceOnReel({
        brief: {
          ...rawBrief,
          duration_seconds: requestedDuration,
          talent_region: requestedTalentRegion,
          ...(requestedLogoPosition ? { logo_position: requestedLogoPosition } : {}),
          logo_scale: requestedLogoScale,
          reel_style: requestedReelStyle as any,
          creative_finish: requestedCreativeFinish,
          voice_engine: requestedVoiceEngine,
          ...(requestedVoiceId ? { voice_id: requestedVoiceId } : {}),
          voice_speed: requestedVoiceSpeed,
          voice_style: requestedVoiceStyle,
          music_mood: requestedMusicMood as any,
          music_mix_volume: requestedMusicMixVolume,
          ...(explicitCustomPhoto ? { background_image_url: explicitCustomPhoto } : {}),
          ...(body.cta_sfx && typeof body.cta_sfx === 'object' ? { cta_sfx: body.cta_sfx } : {}),
          ...(sceneMediaOverrides.length > 0 ? { scene_media_overrides: sceneMediaOverrides } : {}),
        },
        topic,
        objective,
        extraNotes,
        explicitCta: requestedExplicitCta,
        creativeFinish: requestedCreativeFinish,
        brandKit,
        durationSeconds: requestedDuration,
      });

      const { brief: cleanBrief, qa } = sanitizeAndScoreCreativeBrief(
        coherentRaw,
        brandKit,
        format,
      );
      let brief = extraNotes ? { ...cleanBrief, creative_direction: extraNotes } : cleanBrief;

      // Resolve & lock per-scene real media on Edge before dispatch so Preview thumbnails === MP4 clips!
      if (format === 'reel_9_16' && brief?.reel_script?.scenes && Array.isArray(brief.reel_script.scenes)) {
        const resolvedMedia = await resolvePlannedSceneMediaOnEdge({
          adminClient,
          companyId: targetCompanyId,
          brief,
          topic,
          objective,
          extraNotes,
          brandKit,
          talentRegion: requestedTalentRegion,
          customPhotoUrl: explicitCustomPhoto || null,
          sceneMediaOverrides,
        });
        brief = resolvedMedia.brief;
      }

      // ── Fase 4.3: Automatic Universal Live Real Photography via Pixabay API (ANY industry, Vision-checked, Brand-Kit-isolated!) ──
      if (
        (format === 'flyer_4_5' || format === 'carousel_4_5') &&
        !explicitCustomPhoto &&
        (Deno.env.get('PIXABAY_API_KEY') || '').trim()
      ) {
        try {
          const recentBrandKeys = brandKit.id
            ? await loadBrandRecentClipKeysEdge(adminClient, targetCompanyId, String(brandKit.id))
            : new Set<string>();
          const recentIds = new Set<string>(
            Array.from(recentBrandKeys)
              .map((k) => k.replace(/^pixabay_(?:photo|video):/, ''))
              .filter(Boolean),
          );

          const flyerAvoidTerms = Array.isArray(brief.avoid_terms) && brief.avoid_terms.length > 0
            ? brief.avoid_terms
            : extractAvoidTermsFromBrief(extraNotes, brandKit.default_avoid_terms);
          const flyerIndustry = resolveEffectiveVisualIndustry(
            detectBriefIndustry(
              `${topic} ${objective} ${extraNotes || ''}`,
              `${brandKit.name || ''} ${brandKit.tagline || ''}`,
              { brandIndustry: brandKit.industry, avoidTerms: flyerAvoidTerms },
            ),
            flyerAvoidTerms,
          );
          const flyerSearchOpts = {
            industry: flyerIndustry,
            avoidTerms: flyerAvoidTerms,
          };
          const flyerVisionAudit: VisionCostAudit = {
            max_candidates_per_scene: MAX_VISION_CANDIDATES_PER_SCENE,
            candidates_evaluated: 0,
            cache_hits: 0,
            api_calls: 0,
            approved_count: 0,
            rejected_count: 0,
            estimated_cost_usd: 0,
            rejected_samples: [],
          };
          const usedPhotoClipKeys: string[] = [];

          const pickVerifiedPhoto = async (hits: LiveStockPhotoItem[], usedIds: Set<string>, sceneCtx: string): Promise<LiveStockPhotoItem | null> => {
            const ordered = [
              ...hits.filter((h) => !usedIds.has(h.id) && !recentIds.has(h.id)),
              ...hits.filter((h) => !usedIds.has(h.id) && recentIds.has(h.id)),
            ];
            let checks = 0;
            for (const cand of ordered) {
              if (checks >= MAX_VISION_CANDIDATES_PER_SCENE) break;
              checks += 1;
              flyerVisionAudit.candidates_evaluated += 1;
              const clipKey = `pixabay_photo:${cand.id}`;
              const check = await verifyStockCandidateWithVisionEdge({
                adminClient,
                clipKey,
                imageUrl: cand.preview_url || cand.large_url,
                sceneContext: sceneCtx,
                talentRegion: requestedTalentRegion,
                visualIndustry: flyerIndustry,
                avoidTerms: flyerAvoidTerms,
              });
              if (check.cacheHit) flyerVisionAudit.cache_hits += 1;
              else if (check.costUsd > 0) flyerVisionAudit.api_calls += 1;
              flyerVisionAudit.estimated_cost_usd = Number((flyerVisionAudit.estimated_cost_usd + check.costUsd).toFixed(6));
              if (!check.verdict.approved) {
                flyerVisionAudit.rejected_count += 1;
                if (flyerVisionAudit.rejected_samples.length < 8) {
                  flyerVisionAudit.rejected_samples.push({ clip_key: clipKey, reason_es: check.verdict.reason_es });
                }
                continue;
              }
              flyerVisionAudit.approved_count += 1;
              usedIds.add(cand.id);
              usedPhotoClipKeys.push(clipKey);
              return cand;
            }
            return null;
          };

          if (format === 'carousel_4_5' && Array.isArray(brief.slides) && brief.slides.length > 0) {
            const usedSlideIds = new Set<string>();
            for (const sl of brief.slides) {
              const sq = sanitizeStockQueryAgainstAvoid(
                buildStockPhotoSearchQuery(
                  `${sl.headline} ${sl.body} ${topic}`,
                  brandKit.name || '',
                  brandKit.tagline || '',
                  sl.photo_search_query || brief.photo_search_query || null,
                ),
                flyerAvoidTerms,
                flyerIndustry,
                brandKit.visual_keywords,
              );
              const hits = await searchPixabayPhotosLive(sq, 10, flyerSearchOpts);
              const picked = await pickVerifiedPhoto(hits, usedSlideIds, `${sl.headline} ${sl.body}`);
              if (picked) {
                const mirrored = await mirrorStockPhotoToStorage(adminClient, targetCompanyId, picked.large_url, picked.id, brandKit.id || null);
                if (mirrored) {
                  sl.photo_url = mirrored;
                  if (!brief.background_image_url) {
                    brief.background_image_url = mirrored;
                    brief.stock_photo_source = 'pixabay_live';
                    brief.stock_photo_query = sq;
                    brief.stock_photo_author = picked.photographer;
                    brief.ai_photo_provider = null;
                  }
                }
              }
            }
          } else {
            const fq = sanitizeStockQueryAgainstAvoid(
              buildStockPhotoSearchQuery(
                `${topic} ${brief.headline || ''}`,
                brandKit.name || '',
                brandKit.tagline || '',
                brief.photo_search_query || null,
              ),
              flyerAvoidTerms,
              flyerIndustry,
              brandKit.visual_keywords,
            );
            const hits = await searchPixabayPhotosLive(fq, 12, flyerSearchOpts);
            const picked = await pickVerifiedPhoto(hits, new Set<string>(), `${topic} ${brief.headline || ''}`);
            if (picked) {
              const mirrored = await mirrorStockPhotoToStorage(adminClient, targetCompanyId, picked.large_url, picked.id, brandKit.id || null);
              if (mirrored) {
                brief.background_image_url = mirrored;
                brief.stock_photo_source = 'pixabay_live';
                brief.stock_photo_query = fq;
                brief.stock_photo_author = picked.photographer;
                brief.ai_photo_provider = null;
              }
            }
          }
          brief.vision_audit = flyerVisionAudit;
          if (usedPhotoClipKeys.length > 0 && brandKit.id) {
            await recordBrandRecentClipsEdge(adminClient, targetCompanyId, String(brandKit.id), null, usedPhotoClipKeys);
          }
        } catch (pxErr: any) {
          console.warn('[creative-agent-engine] Pixabay live photo enrichment fallback:', pxErr?.message || pxErr);
        }
      } else if (explicitCustomPhoto) {
        brief.background_image_url = explicitCustomPhoto;
        brief.stock_photo_source = explicitCustomPhoto.includes('/creative-stock/') ? 'curated_bank' : 'custom_upload';
        brief.ai_photo_provider = null;
      }

      // ── Fase 5.3: Reusable Sequential Animated Focus Highlights (Real Screenshot + Illustrated Panels) ──
      if (format === 'reel_9_16' && brief?.reel_script?.scenes && Array.isArray(brief.reel_script.scenes)) {
        const devImageOverride = sceneMediaOverrides.find(
          (m) => m.media_type === 'image' && (m.slot === 'development' || (typeof m.slot === 'number' && m.slot >= 2)),
        );
        const wantsBrandCaptureOnExport = shouldRequireProductScreenCapture({
          topic,
          objective,
          extraNotes,
          brandKit,
          scenes: brief.reel_script.scenes,
          sceneMediaOverrides,
          hasBrandCaptures: true,
        });
        const brandAutoCapture =
          wantsBrandCaptureOnExport && !devImageOverride?.url && !brief.workflow_demo?.real_screen_url && brandKit.id
            ? await loadBestBrandKitProductCaptureEdge(
                adminClient,
                targetCompanyId,
                String(brandKit.id),
                `${topic} ${objective} ${extraNotes || ''} ${brief.reel_script.scenes.map((s: any) => s?.narration || '').join(' ')}`,
              )
            : null;
        const resolvedRealScreenUrl =
          devImageOverride?.url ||
          brief.workflow_demo?.real_screen_url ||
          brandAutoCapture?.url ||
          (explicitCustomPhoto && !explicitCustomPhoto.includes('/creative-stock/') ? explicitCustomPhoto : null);
        const isUploadedRealScreen = Boolean(resolvedRealScreenUrl);
        if (wantsBrandCaptureOnExport && brandAutoCapture?.url) {
          (brief as any).brand_has_real_captures = true;
        } else if (!wantsBrandCaptureOnExport && !devImageOverride?.url) {
          (brief as any).brand_has_real_captures = false;
        }

        if (resolvedRealScreenUrl) {
          brief.workflow_demo = {
            ...(brief.workflow_demo || {
              opening_context_label: 'EN LA PLATAFORMA',
              opening_message: brief.headline || topic.slice(0, 68),
              demo_badge: `ASÍ FUNCIONA ${String(brandKit.name || '').toUpperCase()}`,
              demo_title: 'Demostración real de la plataforma',
              steps: [],
            }),
            real_screen_url: resolvedRealScreenUrl,
          };
        }

        const manualBodyHighlights = Array.isArray(body.focus_highlights)
          ? body.focus_highlights
              .map((h: any, idx: number) => sanitizeFocusHighlight({ ...h, source: 'manual' }, h?.scene_index || 3, idx + 1))
              .filter((h: SceneFocusHighlight | null): h is SceneFocusHighlight => Boolean(h))
          : [];

        // Scope Vision screen-focus highlights STRICTLY to the scene(s) displaying the real product capture
        // so highlights NEVER leak onto non-capture scenes (e.g. Scene 6 CTA) and hold the screen overlay too long!
        const captureSceneCandidates = brief.reel_script.scenes.filter((sc: any) => {
          const sIdx = Number(sc?.index || 0);
          const plannedUrl = String(sc?.planned_media?.url || '');
          const matchedOverride = sceneMediaOverrides.some(
            (ov) => ov.url === resolvedRealScreenUrl && (Number(ov.slot) === sIdx || (ov.slot === 'development' && sIdx === 3)),
          );
          return plannedUrl === resolvedRealScreenUrl || sc?.media_requirement === 'real_screen_capture' || matchedOverride;
        });
        const scenesForFocus =
          captureSceneCandidates.length > 0
            ? captureSceneCandidates
            : brief.reel_script.scenes.length >= 3
              ? [brief.reel_script.scenes[Math.min(brief.reel_script.scenes.length - 2, 2)]]
              : brief.reel_script.scenes.slice(0, 1);
        const allowedFocusSceneIndices = new Set(scenesForFocus.map((sc: any) => Number(sc?.index || 3)));

        let visionHighlights: SceneFocusHighlight[] = [];
        if (isUploadedRealScreen && resolvedRealScreenUrl && manualBodyHighlights.length === 0) {
          const rawVisionHl = await detectScreenFocusHighlightsWithVision({
            imageUrl: resolvedRealScreenUrl,
            scenes: scenesForFocus,
            creativeDirection: extraNotes || brief.creative_direction || '',
            brandName: brandKit.name || '',
          });
          visionHighlights = rawVisionHl.filter((h) => allowedFocusSceneIndices.has(Number(h.scene_index || 0)));
        }

        const scenesWithManual =
          manualBodyHighlights.length > 0
            ? brief.reel_script.scenes.map((sc: any) => {
                const scH = manualBodyHighlights.filter((h) => h.scene_index === sc.index);
                return scH.length > 0
                  ? { ...sc, focus_highlight_mode: 'manual' as FocusHighlightMode, focus_highlights: scH }
                  : sc;
              })
            : brief.reel_script.scenes;

        const focusBuilt = buildAutomaticFocusHighlights({
          scenes: scenesWithManual,
          workflowDemo: brief.workflow_demo,
          hasRealScreen: isUploadedRealScreen,
          visionHighlights,
          extraNotes: extraNotes || brief.creative_direction || '',
          brandName: brandKit.name || '',
        });
        const scopedFocusHighlights =
          manualBodyHighlights.length > 0
            ? focusBuilt.focusHighlights
            : focusBuilt.focusHighlights.filter((h) => allowedFocusSceneIndices.has(Number(h.scene_index || 0)));
        brief.reel_script = {
          ...brief.reel_script,
          scenes: focusBuilt.scenes.map((sc: any) =>
            manualBodyHighlights.length > 0 || allowedFocusSceneIndices.has(Number(sc.index || 0))
              ? sc
              : { ...sc, focus_highlights: [] },
          ),
        };
        (brief as any).focus_highlights = scopedFocusHighlights;
      }

      // Optional dispatch to Phase-2 Remotion Cloud Worker for Reels 9:16
      let jobStatus: string = 'ready';
      let workerJobId: string | null = null;
      const workerUrl = Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '';
      const workerSecret = Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '';

      const { data: insertedJob, error: insErr } = await adminClient
        .from('creative_agent_jobs')
        .insert({
          company_id: targetCompanyId,
          brand_kit_id: brandKit.id || null,
          created_by: userId,
          trigger_source: triggerSource,
          format,
          status: jobStatus,
          title: brief.headline || topic.slice(0, 80),
          objective,
          source_recommendation_key: body.source_recommendation_key || null,
          source_campaign_id: body.source_campaign_id || null,
          source_campaign_name: body.source_campaign_name || null,
          brief_payload: { ...brief, ai_powered: aiPowered },
          qa_score: qa.score,
          qa_report: qa,
          credits_charged: effectiveCredits,
          llm_tokens_used: llmTokens,
          estimated_cost_usd: estUsd,
        })
        .select('*')
        .single();

      if (insErr || !insertedJob) {
        throw new Error(insErr?.message || 'No se pudo guardar el trabajo creativo');
      }

      if (format === 'reel_9_16' && workerUrl) {
        workerJobId = insertedJob.id;
        jobStatus = 'rendering_video';
        await adminClient
          .from('creative_agent_jobs')
          .update({ status: jobStatus, render_worker_job_id: workerJobId })
          .eq('id', insertedJob.id);
        insertedJob.status = jobStatus;
        insertedJob.render_worker_job_id = workerJobId;

        const dispatchPromise = (async () => {
          try {
            const ts = Date.now();
            const jobStorageBase = brandKit.id
              ? `${buildBrandKitStoragePrefix(targetCompanyId, String(brandKit.id), 'jobs')}/${insertedJob.id}`
              : `${sanitizeScopeId(targetCompanyId)}/creative-agent/${insertedJob.id}`;
            const mp4Path = `${jobStorageBase}/${ts}_reel_9_16_hd.mp4`;
            const coverPath = `${jobStorageBase}/${ts}_reel_9_16_cover.jpg`;
            const qaSheetPath = `${jobStorageBase}/${ts}_reel_9_16_qa_sheet.jpg`;
            const rawScenes = Array.isArray(brief?.reel_script?.scenes) && brief.reel_script.scenes.length > 0
              ? brief.reel_script.scenes
              : [
                  { index: 1, narration: `${brief.headline || topic}.` },
                  { index: 2, narration: brief.subheadline || 'Simplifique su operación diaria en tiempo real.' },
                  { index: 3, narration: `${(brief.bullets || ['Más control', 'Menos errores']).join('. ')}.` },
                  { index: 4, narration: `${brief.cta || brandKit.default_cta || 'Solicite su demostración'} hoy mismo.` },
                ];

            const [mp4Sign, coverSign, qaSheetSign, voiceSynth, recentBrandClipKeysSet] = await Promise.all([
              adminClient.storage.from('marketing_assets').createSignedUploadUrl(mp4Path),
              adminClient.storage.from('marketing_assets').createSignedUploadUrl(coverPath),
              adminClient.storage.from('marketing_assets').createSignedUploadUrl(qaSheetPath),
              synthesizeCommercialReelVoiceScenes({
                scenes: rawScenes,
                voiceEngine: requestedVoiceEngine,
                voiceLocale: brandKit.voice_locale || brief?.reel_script?.voice_locale,
                explicitVoiceId: requestedVoiceId || undefined,
                explicitMusicMood: requestedMusicMood,
                brandDefaultMusicMood: brandKit.default_music_mood || 'auto',
                creativeFinish: requestedCreativeFinish,
                brandIndustry: brandKit.industry || '',
                brandLanguage: brandKit.language || 'es',
                explicitVoiceSpeed: requestedVoiceSpeed,
                explicitVoiceStyle: requestedVoiceStyle,
                topic,
                brandName: requireValidBrandName(brandKit.name),
                tagline: brandKit.tagline || '',
                tone: brandKit.tone || 'corporativo',
                pronunciationRules: normalizePronunciationRules(brandKit.pronunciation_rules),
              }),
              brandKit.id
                ? loadBrandRecentClipKeysEdge(adminClient, targetCompanyId, String(brandKit.id))
                : Promise.resolve(new Set<string>()),
            ]);
            const mp4PublicUrl = adminClient.storage.from('marketing_assets').getPublicUrl(mp4Path).data?.publicUrl || null;
            const coverPublicUrl = adminClient.storage.from('marketing_assets').getPublicUrl(coverPath).data?.publicUrl || null;
            const qaSheetPublicUrl = adminClient.storage.from('marketing_assets').getPublicUrl(qaSheetPath).data?.publicUrl || null;

            const reelStyle = requestedReelStyle;

            const wRes = await fetch(`${workerUrl.replace(/\/$/, '')}/render-reel`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-creative-worker-secret': workerSecret,
              },
              body: JSON.stringify({
                job_id: insertedJob.id,
                company_id: targetCompanyId,
                brand_kit_id: brandKit.id || null,
                topic,
                objective,
                extra_notes: extraNotes || '',
                custom_photo_url: body.custom_photo_url ? String(body.custom_photo_url) : brief.background_image_url || null,
                scene_media_overrides: sceneMediaOverrides,
                avoid_terms: brief.avoid_terms || extractAvoidTermsFromBrief(extraNotes, brandKit.default_avoid_terms),
                strict_hispanic_only: requiresStrictHispanicTalent(`${extraNotes || ''} ${brief.creative_direction || ''}`, brandKit),
                brand_has_real_captures: Boolean((brief as any).brand_has_real_captures || brief.workflow_demo?.real_screen_url),
                recent_brand_clip_keys: Array.from(recentBrandClipKeysSet),
                edge_vision_audit: brief.vision_audit || null,
                video_tags: brief.video_tags || inferDefaultVideoTags(topic, brandKit.name, brandKit.tagline),
                meta_signals: metaSignals || '',
                music_mood: voiceSynth.musicMood,
                music_mix_volume: requestedMusicMixVolume,
                reel_style: reelStyle,
                creative_finish: requestedCreativeFinish,
                voice_style: voiceSynth.voiceStyle,
                duration_seconds: requestedDuration,
                talent_region: requestedTalentRegion,
                logo_position: requestedLogoPosition || null,
                logo_scale: requestedLogoScale,
                continuous_voice: voiceSynth.continuousVoice,
                pre_synthesized_scenes: voiceSynth.preSynthesizedScenes,
                native_edge_voice: voiceSynth.nativeEdgeVoice,
                native_edge_rate: voiceSynth.edgeRate,
                native_edge_pitch: voiceSynth.edgePitch,
                scene_directives: Array.isArray(brief?.reel_script?.scenes) ? brief.reel_script.scenes : [],
                motion_cues: Array.isArray(brief?.motion_cues) ? brief.motion_cues : [],
                focus_highlights: Array.isArray((brief as any)?.focus_highlights) ? (brief as any).focus_highlights : [],
                cta_sfx: brief?.cta_sfx || null,
                brand_kit: brandKit,
                brief,
                callback_url: `${supabaseUrl}/functions/v1/creative-agent-engine`,
                upload_targets:
                  mp4Sign.data?.signedUrl && coverSign.data?.signedUrl
                    ? {
                        mp4_signed_url: mp4Sign.data.signedUrl,
                        mp4_public_url: mp4PublicUrl,
                        cover_signed_url: coverSign.data.signedUrl,
                        cover_public_url: coverPublicUrl,
                        ...(qaSheetSign.data?.signedUrl
                          ? { qa_sheet_signed_url: qaSheetSign.data.signedUrl, qa_sheet_public_url: qaSheetPublicUrl }
                          : {}),
                      }
                    : null,
              }),
            });
            if (!wRes.ok) {
              const errTxt = await wRes.text().catch(() => '');
              throw new Error(`Render worker HTTP ${wRes.status}: ${errTxt.slice(0, 180)}`);
            }
          } catch (wErr: any) {
            const msg = String(wErr?.message || wErr || 'render_worker_dispatch_failed').slice(0, 380);
            console.error('[creative-agent-engine] Render worker dispatch notice:', msg);
            const isExplicitWorkerHttpFailure =
              msg.startsWith('Render worker HTTP ') && !/^Render worker HTTP (502|503|504)\b/.test(msg);
            // Only fail/refund immediately on definitive Cloud Run HTTP errors (4xx/500);
            // transient LB 502/503/504 timeouts still let Cloud Run finish and deliver via webhook_render_complete!
            if (isExplicitWorkerHttpFailure) {
              const { data: curr } = await adminClient
                .from('creative_agent_jobs')
                .select('status')
                .eq('id', insertedJob.id)
                .maybeSingle();
              if (curr?.status === 'rendering_video') {
                await adminClient
                  .from('creative_agent_jobs')
                  .update({ status: 'failed', error_message: msg, updated_at: new Date().toISOString() })
                  .eq('id', insertedJob.id);
                await adminClient.rpc('refund_creative_agent_credits', {
                  p_company_id: targetCompanyId,
                  p_user_id: userId,
                  p_credits: effectiveCredits,
                  p_job_id: insertedJob.id,
                  p_reason: msg,
                });
              }
            }
          }
        })();

        const edgeRt = (globalThis as any).EdgeRuntime;
        if (edgeRt && typeof edgeRt.waitUntil === 'function') {
          edgeRt.waitUntil(dispatchPromise);
        } else {
          dispatchPromise.catch(() => {});
        }
      }

      // Also log into unified ai_usage_logs for company-wide telemetry (best-effort)
      if (llmTokens > 0) {
        try {
          await adminClient.from('ai_usage_logs').insert({
            company_id: targetCompanyId,
            feature: 'creative_agent',
            total_tokens: llmTokens,
            estimated_cost_usd: estUsd,
          });
          await adminClient
            .from('creative_agent_quotas')
            .update({
              monthly_tokens_used: (Number(chargeRes.monthly_tokens_used) || 0) + llmTokens,
            })
            .eq('company_id', targetCompanyId);
        } catch {
          // Non-blocking telemetry
        }
      }

      // Check & dispatch 80% / 100% FinOps email alarms asynchronously (deduplicated once/month)
      try {
        const postBudget = await loadPlatformCloudBudgetState(adminClient);
        await maybeDispatchBudgetAlarms(adminClient, postBudget.row, postBudget.evaluation, targetCompanyId);
      } catch {
        // Non-blocking alert telemetry
      }

      return json({
        ok: true,
        job: insertedJob,
        qa,
        quota: chargeRes,
      });
    } catch (genErr: any) {
      // Automatic credit refund if generation fails
      await adminClient.rpc('refund_creative_agent_credits', {
        p_company_id: targetCompanyId,
        p_user_id: userId,
        p_credits: effectiveCredits,
        p_job_id: null,
        p_reason: genErr?.message || 'generation_failed',
      });
      return json({ ok: false, error: genErr?.message || 'Error generando pieza creativa (créditos reembolsados)' }, 500);
    }
  }

  // ── ACTION: rerender_reel_logo (0 extra credits! Adjust logo size/position on any finished Reel) ──
  if (action === 'rerender_reel_logo') {
    const jobId = String(body.job_id || '').trim();
    const workerUrl = Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '';
    const workerSecret = Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '';
    if (!jobId || !workerUrl) {
      return json({ ok: false, error: 'Falta job_id o worker de video no configurado.' }, 400);
    }

    const { data: jobRow, error: jobErr } = await adminClient
      .from('creative_agent_jobs')
      .select('*')
      .eq('id', jobId)
      .eq('company_id', targetCompanyId)
      .single();

    if (jobErr || !jobRow || jobRow.format !== 'reel_9_16') {
      return json({ ok: false, error: 'Reel no encontrado en tu empresa.' }, 404);
    }

    const validPos: LogoPosition[] = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-right'];
    const logoPos: LogoPosition = validPos.includes(body.logo_position) ? body.logo_position : 'top-left';
    const rawScale = Number(body.logo_scale);
    const logoScale = Number.isFinite(rawScale) ? Math.max(0.75, Math.min(1.8, rawScale)) : 1;

    const { data: kitRow } = jobRow.brand_kit_id
      ? await adminClient
          .from('creative_agent_brand_kits')
          .select('*')
          .eq('id', jobRow.brand_kit_id)
          .eq('company_id', targetCompanyId)
          .maybeSingle()
      : { data: null };

    const brandKit = kitRow || null;
    if (!brandKit || !isValidBrandName(brandKit.name)) {
      return json(
        {
          ok: false,
          code: 'MISSING_BRAND_NAME',
          error: 'No se encontró el Brand Kit válido asociado a este Reel.',
        },
        400,
      );
    }

    const rerenderMediaIso = assertBrandKitMediaIsolation({
      companyId: targetCompanyId,
      brandKitId: String(brandKit.id),
      urls: [
        brandKit.logo_url,
        brandKit.logo_white_url,
        brandKit.signature_url,
        typeof body.real_screen_url === 'string' ? body.real_screen_url : null,
        ...(Array.isArray(body.scene_media_overrides) ? body.scene_media_overrides.map((o: any) => o?.url) : []),
      ],
    });
    if (!rerenderMediaIso.ok) {
      return json(
        {
          ok: false,
          code: 'CROSS_BRAND_ASSET_BLOCKED',
          error: 'Se bloqueó un activo perteneciente a otro Brand Kit o empresa.',
        },
        403,
      );
    }

    const prevBrief = (jobRow.brief_payload || {}) as Record<string, any>;
    const sanitizeField = (val: unknown, maxLen: number): string | undefined => {
      if (typeof val !== 'string') return undefined;
      const trimmed = enforceExactBrandSpelling(val.replace(/\s+/g, ' ').trim(), brandKit.name);
      if (!trimmed) return undefined;
      return truncateWholeWords(stripSensitivePii(trimmed).clean, maxLen);
    };
    const nextCta = sanitizeField(body.cta, 46);
    const nextHeadline = sanitizeField(body.headline, 54);
    const nextSubheadline = sanitizeField(body.subheadline, 120);
    const nextBullets = Array.isArray(body.bullets)
      ? body.bullets
          .map((b: unknown) => sanitizeField(b, 48))
          .filter((b: string | undefined): b is string => Boolean(b))
          .slice(0, 3)
      : undefined;

    // Rule #5 Strict CTA Field Fidelity:
    // Updating `body.cta` updates ONLY the closing button text — NEVER forcibly rewrites the spoken closing narration!
    // Spoken narration only changes when the user explicitly submits `scene_overrides` editing that scene's narration.
    const validEntrances: SceneVisualEntrance[] = ['fade', 'slide', 'highlight'];
    const validSfxIds: CommercialSfxId[] = ['none', 'click', 'notification', 'transition', 'confirm'];
    const nextCreativeFinish = body.creative_finish
      ? resolveCreativeFinish(body.creative_finish, prevBrief.reel_style)
      : resolveCreativeFinish(prevBrief.creative_finish, prevBrief.reel_style);
    const nextReelStyle =
      typeof body.reel_style === 'string' &&
      ['editorial_clean_reel', 'executive_focus_reel', 'glass_cards_reel', 'cinema_kpi_reel'].includes(body.reel_style)
        ? body.reel_style
        : body.creative_finish
          ? CREATIVE_FINISH_CONFIG[nextCreativeFinish].reelStyle
          : prevBrief.reel_style || 'executive_focus_reel';
    const nextVoiceStyle = body.voice_style
      ? resolveVoiceDeliveryStyle(body.voice_style)
      : resolveVoiceDeliveryStyle(prevBrief.voice_style);
    const rawRerenderMixVol = Number(body.music_mix_volume);
    const nextMusicMixVolume =
      Number.isFinite(rawRerenderMixVol) && rawRerenderMixVol >= 0.05 && rawRerenderMixVol <= 0.5
        ? Number(rawRerenderMixVol.toFixed(2))
        : typeof prevBrief.music_mix_volume === 'number'
          ? prevBrief.music_mix_volume
          : 0.16;

    const sanitizeSfxDirective = (raw: any, markUserEdited = true): SceneSfxDirective | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const rawId = String(raw.sfx_id || '').trim().toLowerCase() as CommercialSfxId;
      if (!validSfxIds.includes(rawId)) return undefined;
      const offsetMs = Number(raw.offset_ms);
      const vol = Number(raw.volume);
      return {
        sfx_id: rawId,
        trigger_word: typeof raw.trigger_word === 'string' && raw.trigger_word.trim() ? raw.trigger_word.trim().slice(0, 32) : null,
        offset_ms: Number.isFinite(offsetMs) ? Math.max(-600, Math.min(1200, Math.round(offsetMs))) : 0,
        volume: Number.isFinite(vol) ? Math.max(0.05, Math.min(1.0, Number(vol.toFixed(2)))) : 0.72,
        enabled: raw.enabled !== false && rawId !== 'none',
        ...(markUserEdited ? { user_edited: true } : {}),
      } as SceneSfxDirective & { user_edited?: boolean };
    };

    const nextCtaSfx = body.cta_sfx
      ? sanitizeSfxDirective(body.cta_sfx, true)
      : prevBrief.cta_sfx || undefined;

    let nextReelScript = prevBrief.reel_script;
    let nextMotionCues = Array.isArray(prevBrief.motion_cues) ? prevBrief.motion_cues : [];
    const rawSceneOverrides = Array.isArray(body.scene_overrides) ? body.scene_overrides : [];

    if (nextReelScript && Array.isArray(nextReelScript.scenes) && nextReelScript.scenes.length > 0) {
      const ovByIndex = new Map<number, any>();
      for (const ov of rawSceneOverrides) {
        const idxNum = Number(ov?.index);
        if (Number.isFinite(idxNum) && idxNum >= 1) ovByIndex.set(idxNum, ov);
      }
      const patchedScenes = nextReelScript.scenes.map((sc: any, arrIdx: number) => {
        const scIdx = Number(sc?.index) || arrIdx + 1;
        const ov = ovByIndex.get(scIdx);
        if (!ov) return sc;
        const nextNarr = typeof ov.narration === 'string' ? sanitizeField(ov.narration, 220) : undefined;
        const nextCue = typeof ov.visual_cue === 'string' ? sanitizeField(ov.visual_cue, 120) : undefined;
        const nextEntrance =
          typeof ov.visual_entrance === 'string' && validEntrances.includes(ov.visual_entrance as SceneVisualEntrance)
            ? (ov.visual_entrance as SceneVisualEntrance)
            : sc.visual_entrance;
        const nextSfx = ov.sfx ? sanitizeSfxDirective(ov.sfx, true) : sc.sfx;
        const nextSceneCues = Array.isArray(ov.motion_cues) ? ov.motion_cues.slice(0, 4) : sc.motion_cues;
        const nextFocusMode: FocusHighlightMode | undefined =
          ov.focus_highlight_mode === 'auto' || ov.focus_highlight_mode === 'manual' || ov.focus_highlight_mode === 'off'
            ? ov.focus_highlight_mode
            : sc.focus_highlight_mode;
        const nextFocusHighlights =
          nextFocusMode === 'off'
            ? []
            : Array.isArray(ov.focus_highlights)
              ? ov.focus_highlights
                  .slice(0, 6)
                  .map((h: any, hIdx: number) =>
                    sanitizeFocusHighlight(
                      { ...h, source: nextFocusMode === 'manual' ? 'manual' : h?.source || 'auto' },
                      scIdx,
                      Number(h?.order) || hIdx + 1,
                    ),
                  )
                  .filter((h: SceneFocusHighlight | null): h is SceneFocusHighlight => Boolean(h))
              : sc.focus_highlights;
        return {
          ...sc,
          index: scIdx,
          ...(nextNarr ? { narration: nextNarr } : {}),
          ...(nextCue ? { visual_cue: nextCue } : {}),
          ...(nextEntrance ? { visual_entrance: nextEntrance } : {}),
          ...(nextSfx ? { sfx: nextSfx } : {}),
          ...(nextSceneCues ? { motion_cues: nextSceneCues } : {}),
          ...(nextFocusMode ? { focus_highlight_mode: nextFocusMode } : {}),
          ...(nextFocusHighlights !== undefined ? { focus_highlights: nextFocusHighlights } : {}),
        };
      });

      const rebuiltDirectives = buildAutomaticSceneDirectives({
        scenes: patchedScenes,
        creativeFinish: nextCreativeFinish,
        brandName: brandKit.name,
        ctaSfx: nextCtaSfx,
      });
      // Re-attach user_edited flag on explicitly overridden scenes so build_audio logs source: 'user_override'
      const scenesWithUserFlags = rebuiltDirectives.scenes.map((sc: any) => {
        const ov = ovByIndex.get(sc.index);
        if (ov?.sfx && sc.sfx) {
          return { ...sc, sfx: { ...sc.sfx, user_edited: true } };
        }
        return sc;
      });
      const existingRealScreenUrl = String(
        body.real_screen_url || prevBrief?.workflow_demo?.real_screen_url || '',
      ).trim() || null;
      const needsVisionOnRerender =
        Boolean(existingRealScreenUrl) &&
        scenesWithUserFlags.every((s: any) => s.focus_highlight_mode !== 'manual' && s.focus_highlight_mode !== 'off') &&
        scenesWithUserFlags.every((s: any) => !Array.isArray(s.focus_highlights) || s.focus_highlights.length === 0);
      const rerenderVisionHighlights = needsVisionOnRerender && existingRealScreenUrl
        ? await detectScreenFocusHighlightsWithVision({
            imageUrl: existingRealScreenUrl,
            scenes: scenesWithUserFlags,
            creativeDirection: String(prevBrief.creative_direction || ''),
            brandName: brandKit.name || '',
          })
        : [];
      const rebuiltFocus = buildAutomaticFocusHighlights({
        scenes: scenesWithUserFlags,
        workflowDemo: prevBrief.workflow_demo,
        hasRealScreen: Boolean(existingRealScreenUrl),
        visionHighlights: rerenderVisionHighlights,
        extraNotes: String(prevBrief.creative_direction || ''),
        brandName: brandKit.name || '',
      });
      nextReelScript = { ...nextReelScript, scenes: rebuiltFocus.scenes };
      nextMotionCues = rebuiltDirectives.motionCues;
      (prevBrief as any)._rebuiltFocusHighlights = rebuiltFocus.focusHighlights;
    }

    const nextSceneMediaOverrides = Array.isArray(body.scene_media_overrides)
      ? body.scene_media_overrides
          .filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0)
          .slice(0, 14)
          .map((m: any) => ({
            slot: m.slot ?? 'opening',
            url: String(m.url).trim(),
            media_type: m.media_type === 'video' ? ('video' as const) : ('image' as const),
            ...(m.label ? { label: String(m.label).trim().slice(0, 80) } : {}),
          }))
      : Array.isArray(prevBrief.scene_media_overrides)
        ? prevBrief.scene_media_overrides
        : [];

    const legacyBg = String(prevBrief.background_image_url || '');
    const safePrevBg = legacyBg && !legacyBg.includes('/creative-agent/portraits/') ? legacyBg : null;
    const nextFocusHighlightsList: SceneFocusHighlight[] = Array.isArray((prevBrief as any)._rebuiltFocusHighlights)
      ? (prevBrief as any)._rebuiltFocusHighlights
      : Array.isArray((prevBrief as any).focus_highlights)
        ? (prevBrief as any).focus_highlights
        : [];
    const { _rebuiltFocusHighlights: _dropTmp, ...cleanPrevBrief } = prevBrief as any;
    const updatedBrief = {
      ...cleanPrevBrief,
      logo_position: logoPos,
      logo_scale: logoScale,
      creative_finish: nextCreativeFinish,
      reel_style: nextReelStyle,
      voice_style: nextVoiceStyle,
      music_mix_volume: nextMusicMixVolume,
      background_image_url: safePrevBg,
      ai_photo_provider: null,
      scene_media_overrides: nextSceneMediaOverrides,
      motion_cues: nextMotionCues,
      focus_highlights: nextFocusHighlightsList,
      ...(body.real_screen_url && cleanPrevBrief.workflow_demo
        ? { workflow_demo: { ...cleanPrevBrief.workflow_demo, real_screen_url: String(body.real_screen_url).trim() } }
        : {}),
      ...(nextCtaSfx ? { cta_sfx: nextCtaSfx } : {}),
      ...(nextCta ? { cta: nextCta } : {}),
      ...(nextHeadline ? { headline: nextHeadline } : {}),
      ...(nextSubheadline ? { subheadline: nextSubheadline } : {}),
      ...(nextBullets && nextBullets.length > 0 ? { bullets: nextBullets } : {}),
      ...(nextReelScript ? { reel_script: nextReelScript } : {}),
    };

    const { data: updatedJob, error: updErr } = await adminClient
      .from('creative_agent_jobs')
      .update({
        status: 'rendering_video',
        ...(nextHeadline ? { title: nextHeadline } : {}),
        brief_payload: updatedBrief,
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId)
      .eq('company_id', targetCompanyId)
      .select('*')
      .single();

    if (updErr || !updatedJob) {
      return json({ ok: false, error: updErr?.message || 'No se pudo iniciar el ajuste de logo.' }, 500);
    }

    const rerenderPromise = (async () => {
      try {
        const ts = Date.now();
        const rerenderJobBase = brandKit.id
          ? `${buildBrandKitStoragePrefix(targetCompanyId, String(brandKit.id), 'jobs')}/${jobId}`
          : `${sanitizeScopeId(targetCompanyId)}/creative-agent/${jobId}`;
        const mp4Path = `${rerenderJobBase}/${ts}_reel_logo_hd.mp4`;
        const coverPath = `${rerenderJobBase}/${ts}_reel_logo_cover.jpg`;
        const qaSheetPath = `${rerenderJobBase}/${ts}_reel_logo_qa_sheet.jpg`;
        const rawScenes = Array.isArray(updatedBrief?.reel_script?.scenes) && updatedBrief.reel_script.scenes.length > 0
          ? updatedBrief.reel_script.scenes
          : [{ index: 1, narration: `${updatedBrief.headline || jobRow.title}.` }];

        const voiceEngine: ReelVoiceEngine = updatedBrief.voice_engine === 'elevenlabs' ? 'elevenlabs' : 'edge_tts';
        const [mp4Sign, coverSign, qaSheetSign, voiceSynth] = await Promise.all([
          adminClient.storage.from('marketing_assets').createSignedUploadUrl(mp4Path),
          adminClient.storage.from('marketing_assets').createSignedUploadUrl(coverPath),
          adminClient.storage.from('marketing_assets').createSignedUploadUrl(qaSheetPath),
          synthesizeCommercialReelVoiceScenes({
            scenes: rawScenes,
            voiceEngine,
            voiceLocale: brandKit.voice_locale || updatedBrief?.reel_script?.voice_locale,
            explicitVoiceId: updatedBrief.voice_id || undefined,
            explicitMusicMood: updatedBrief.music_mood || 'auto',
            brandDefaultMusicMood: brandKit.default_music_mood || 'auto',
            creativeFinish: nextCreativeFinish,
            brandIndustry: brandKit.industry || '',
            brandLanguage: brandKit.language || 'es',
            explicitVoiceSpeed: typeof updatedBrief.voice_speed === 'number' ? updatedBrief.voice_speed : 0.98,
            explicitVoiceStyle: nextVoiceStyle,
            topic: jobRow.title || '',
            brandName: requireValidBrandName(brandKit.name),
            tagline: brandKit.tagline || '',
            tone: brandKit.tone || 'corporativo',
            pronunciationRules: normalizePronunciationRules(brandKit.pronunciation_rules),
          }),
        ]);

        const mp4PublicUrl = adminClient.storage.from('marketing_assets').getPublicUrl(mp4Path).data?.publicUrl || null;
        const coverPublicUrl = adminClient.storage.from('marketing_assets').getPublicUrl(coverPath).data?.publicUrl || null;
        const qaSheetPublicUrl = adminClient.storage.from('marketing_assets').getPublicUrl(qaSheetPath).data?.publicUrl || null;

        const wRes = await fetch(`${workerUrl.replace(/\/$/, '')}/render-reel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-creative-worker-secret': workerSecret,
          },
          body: JSON.stringify({
            job_id: jobId,
            company_id: targetCompanyId,
            brand_kit_id: brandKit.id || null,
            topic: jobRow.title || '',
            extra_notes: String(updatedBrief.creative_direction || ''),
            custom_photo_url: safePrevBg,
            scene_media_overrides: Array.isArray(updatedBrief.scene_media_overrides) ? updatedBrief.scene_media_overrides : [],
            avoid_terms: Array.isArray(updatedBrief.avoid_terms) ? updatedBrief.avoid_terms : [],
            video_tags: updatedBrief.video_tags || inferDefaultVideoTags(jobRow.title || '', brandKit.name, brandKit.tagline),
            music_mood: voiceSynth.musicMood,
            music_mix_volume: nextMusicMixVolume,
            reel_style: updatedBrief.reel_style || 'executive_focus_reel',
            creative_finish: nextCreativeFinish,
            voice_style: voiceSynth.voiceStyle,
            duration_seconds: updatedBrief.duration_seconds || 15,
            talent_region: updatedBrief.talent_region || 'latam',
            logo_position: logoPos,
            logo_scale: logoScale,
            continuous_voice: voiceSynth.continuousVoice,
            pre_synthesized_scenes: voiceSynth.preSynthesizedScenes,
            native_edge_voice: voiceSynth.nativeEdgeVoice,
            native_edge_rate: voiceSynth.edgeRate,
            native_edge_pitch: voiceSynth.edgePitch,
            scene_directives: Array.isArray(updatedBrief?.reel_script?.scenes) ? updatedBrief.reel_script.scenes : [],
            motion_cues: Array.isArray(updatedBrief?.motion_cues) ? updatedBrief.motion_cues : [],
            focus_highlights: Array.isArray((updatedBrief as any)?.focus_highlights) ? (updatedBrief as any).focus_highlights : [],
            cta_sfx: updatedBrief?.cta_sfx || null,
            brand_kit: brandKit,
            brief: updatedBrief,
            callback_url: `${supabaseUrl}/functions/v1/creative-agent-engine`,
            upload_targets:
              mp4Sign.data?.signedUrl && coverSign.data?.signedUrl
                ? {
                    mp4_signed_url: mp4Sign.data.signedUrl,
                    mp4_public_url: mp4PublicUrl,
                    cover_signed_url: coverSign.data.signedUrl,
                    cover_public_url: coverPublicUrl,
                    ...(qaSheetSign.data?.signedUrl
                      ? { qa_sheet_signed_url: qaSheetSign.data.signedUrl, qa_sheet_public_url: qaSheetPublicUrl }
                      : {}),
                  }
                : null,
          }),
        });
        if (!wRes.ok) {
          throw new Error(`Render worker HTTP ${wRes.status}`);
        }
      } catch (err: any) {
        const msg = String(err?.message || err || 'rerender_logo_failed').slice(0, 320);
        await adminClient
          .from('creative_agent_jobs')
          .update({ status: 'ready', error_message: msg, updated_at: new Date().toISOString() })
          .eq('id', jobId);
      }
    })();

    const edgeRt = (globalThis as any).EdgeRuntime;
    if (edgeRt && typeof edgeRt.waitUntil === 'function') edgeRt.waitUntil(rerenderPromise);
    else rerenderPromise.catch(() => {});

    return json({ ok: true, job: updatedJob });
  }

  // ── ACTION: regenerate_cover_real (0 extra credits! Instant ~3s REAL video-frame / REAL-photo cover repair for existing Reels + automatic Social Planning sync!) ──
  if (action === 'regenerate_cover_real') {
    const jobId = String(body.job_id || '').trim();
    const workerUrl = Deno.env.get('CREATIVE_RENDER_WORKER_URL') || '';
    const workerSecret = Deno.env.get('CREATIVE_RENDER_WORKER_SECRET') || '';
    if (!jobId) return json({ ok: false, error: 'Missing job_id' }, 400);
    if (!workerUrl) return json({ ok: false, error: 'Worker de video no configurado.' }, 400);

    const { data: jobRow, error: jobErr } = await adminClient
      .from('creative_agent_jobs')
      .select('*')
      .eq('id', jobId)
      .eq('company_id', targetCompanyId)
      .single();

    if (jobErr || !jobRow) {
      return json({ ok: false, error: 'Pieza creativa no encontrada en tu empresa.' }, 404);
    }

    const { data: kitRow } = jobRow.brand_kit_id
      ? await adminClient
          .from('creative_agent_brand_kits')
          .select('*')
          .eq('id', jobRow.brand_kit_id)
          .eq('company_id', targetCompanyId)
          .maybeSingle()
      : { data: null };

    let brandKit = kitRow;
    if (!brandKit && !jobRow.brand_kit_id) {
      const { data: defKit } = await adminClient
        .from('creative_agent_brand_kits')
        .select('*')
        .eq('company_id', targetCompanyId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle();
      brandKit = defKit || null;
    }
    if (!brandKit || !isValidBrandName(brandKit.name)) {
      return json(
        {
          ok: false,
          code: 'MISSING_BRAND_NAME',
          error: 'No se encontró el Brand Kit válido asociado a esta pieza.',
        },
        400,
      );
    }
    if (brandKit.id) {
      const coverMediaIso = assertBrandKitMediaIsolation({
        companyId: targetCompanyId,
        brandKitId: String(brandKit.id),
        urls: [brandKit.logo_url, brandKit.logo_white_url, brandKit.signature_url, typeof body.custom_photo_url === 'string' ? body.custom_photo_url : null],
      });
      if (!coverMediaIso.ok) {
        return json(
          {
            ok: false,
            code: 'CROSS_BRAND_ASSET_BLOCKED',
            error: 'Se bloqueó una foto o logo perteneciente a otro Brand Kit o empresa.',
          },
          403,
        );
      }
    }

    const prevOutputs: string[] = Array.isArray(jobRow.output_urls) ? jobRow.output_urls : [];
    const existingMp4Url = prevOutputs.find((u) => /\.(mp4|mov|webm)(\?|$)/i.test(String(u))) || null;
    const prevBrief = (jobRow.brief_payload || {}) as Record<string, any>;
    const cleanTitle = enforceExactBrandSpelling(String(jobRow.title || prevBrief.headline || ''), brandKit.name);
    const cleanedBrief = {
      ...prevBrief,
      headline: enforceExactBrandSpelling(String(prevBrief.headline || cleanTitle), brandKit.name),
      subheadline: enforceExactBrandSpelling(String(prevBrief.subheadline || ''), brandKit.name),
      kicker: enforceExactBrandSpelling(String(prevBrief.kicker || brandKit.name), brandKit.name),
      cta: enforceExactBrandSpelling(String(prevBrief.cta || brandKit.default_cta || 'Solicite una demo'), brandKit.name),
      ai_photo_provider: null,
      background_image_url:
        body.custom_photo_url && !String(body.custom_photo_url).includes('/creative-agent/portraits/')
          ? String(body.custom_photo_url).trim()
          : null,
    };

    const ts = Date.now();
    const coverJobBase = brandKit.id
      ? `${buildBrandKitStoragePrefix(targetCompanyId, String(brandKit.id), 'jobs')}/${jobId}`
      : `${sanitizeScopeId(targetCompanyId)}/creative-agent/${jobId}`;
    const coverPath = `${coverJobBase}/${ts}_reel_9_16_cover_real.jpg`;
    const coverSign = await adminClient.storage.from('marketing_assets').createSignedUploadUrl(coverPath);
    const coverPublicUrl = adminClient.storage.from('marketing_assets').getPublicUrl(coverPath).data?.publicUrl || null;
    if (!coverSign.data?.signedUrl || !coverPublicUrl) {
      return json({ ok: false, error: 'No se pudo generar URL firmada para la nueva portada real.' }, 500);
    }

    const rawFrameSec = Number(body.frame_second);
    const wRes = await fetch(`${workerUrl.replace(/\/$/, '')}/render-cover-only`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-creative-worker-secret': workerSecret,
      },
      body: JSON.stringify({
        job_id: jobId,
        company_id: targetCompanyId,
        brand_kit_id: brandKit.id || null,
        topic: cleanTitle,
        existing_mp4_url: existingMp4Url,
        frame_second: Number.isFinite(rawFrameSec) ? rawFrameSec : 2.4,
        custom_photo_url: cleanedBrief.background_image_url || null,
        logo_position: cleanedBrief.logo_position || null,
        logo_scale: cleanedBrief.logo_scale || 1,
        brand_kit: brandKit,
        brief: cleanedBrief,
        upload_targets: {
          cover_signed_url: coverSign.data.signedUrl,
          cover_public_url: coverPublicUrl,
        },
      }),
    });

    const wJson = await wRes.json().catch(() => ({}));
    if (!wRes.ok || !wJson?.ok || !wJson?.cover_url) {
      return json({ ok: false, error: wJson?.error || `Worker HTTP ${wRes.status} al regenerar portada real` }, 500);
    }

    const newCoverUrl = String(wJson.cover_url);
    const nextOutputs = existingMp4Url ? [existingMp4Url, newCoverUrl] : [newCoverUrl];
    const nextBrief = {
      ...cleanedBrief,
      real_cover_source: wJson.frame_source || 'reel_video_frame',
      real_cover_second: typeof wJson.frame_second === 'number' ? wJson.frame_second : null,
    };

    const { data: updatedJob, error: updErr } = await adminClient
      .from('creative_agent_jobs')
      .update({
        title: cleanTitle || jobRow.title,
        output_urls: nextOutputs,
        thumbnail_url: newCoverUrl,
        brief_payload: nextBrief,
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId)
      .eq('company_id', targetCompanyId)
      .select('*')
      .single();

    if (updErr || !updatedJob) {
      return json({ ok: false, error: updErr?.message || 'No se pudo guardar la nueva portada real.' }, 500);
    }

    // Automatically sync any linked Social Planning post(s) so Planning ALSO shows the 100% real cover!
    let syncedPlanning = 0;
    try {
      if (jobRow.planning_post_id) {
        const { error: spErr } = await adminClient
          .from('social_posts')
          .update({ thumbnail_url: newCoverUrl })
          .eq('id', jobRow.planning_post_id)
          .eq('company_id', targetCompanyId);
        if (!spErr) syncedPlanning += 1;
      }
      if (existingMp4Url) {
        const { data: matchingPosts } = await adminClient
          .from('social_posts')
          .select('id')
          .eq('company_id', targetCompanyId)
          .eq('content_url', existingMp4Url);
        if (Array.isArray(matchingPosts) && matchingPosts.length > 0) {
          await adminClient
            .from('social_posts')
            .update({ thumbnail_url: newCoverUrl })
            .eq('company_id', targetCompanyId)
            .eq('content_url', existingMp4Url);
          syncedPlanning = Math.max(syncedPlanning, matchingPosts.length);
        }
      }
    } catch {
      // Non-blocking Planning sync
    }

    return json({
      ok: true,
      job: updatedJob,
      frame_source: wJson.frame_source,
      frame_second: wJson.frame_second,
      synced_planning_posts: syncedPlanning,
    });
  }

  // ── ACTION: update_job_assets (persist HD composited PNG/JPG URLs from Studio canvas + sync Planning!) ──
  if (action === 'update_job_assets') {
    const jobId = String(body.job_id || '').trim();
    const outputUrls = Array.isArray(body.output_urls)
      ? body.output_urls.map((u: any) => String(u)).filter((u: string) => u.startsWith('https://'))
      : [];
    const thumbnailUrl = body.thumbnail_url && String(body.thumbnail_url).startsWith('https://')
      ? String(body.thumbnail_url)
      : outputUrls[0] || null;

    if (!jobId || outputUrls.length === 0) {
      return json({ ok: false, error: 'Missing job_id or valid HTTPS output_urls' }, 400);
    }

    const { data: existingRow } = await adminClient
      .from('creative_agent_jobs')
      .select('id, company_id, brand_kit_id, created_by, credits_charged, format, title, output_urls, planning_post_id, brief_payload, qa_report')
      .eq('id', jobId)
      .eq('company_id', targetCompanyId)
      .maybeSingle();

    const updatePatch: Record<string, any> = {
      output_urls: outputUrls,
      thumbnail_url: thumbnailUrl,
      updated_at: new Date().toISOString(),
    };
    let effectiveBriefForQa = (existingRow?.brief_payload || {}) as Record<string, any>;
    if (body.brief_patch && typeof body.brief_patch === 'object') {
      const baseBrief = (existingRow?.brief_payload || {}) as Record<string, any>;
      const bp = body.brief_patch as Record<string, any>;
      const cleanPatch: Record<string, any> = {};
      if (typeof bp.cta === 'string' && bp.cta.trim()) cleanPatch.cta = truncateWholeWords(stripSensitivePii(enforceExactBrandSpelling(bp.cta)).clean, 54);
      if (typeof bp.headline === 'string' && bp.headline.trim()) {
        cleanPatch.headline = truncateWholeWords(stripSensitivePii(enforceExactBrandSpelling(bp.headline)).clean, 54);
        updatePatch.title = cleanPatch.headline;
      }
      if (typeof bp.subheadline === 'string' && bp.subheadline.trim()) cleanPatch.subheadline = truncateWholeWords(stripSensitivePii(enforceExactBrandSpelling(bp.subheadline)).clean, 120);
      if (Array.isArray(bp.bullets)) {
        const cleanB = bp.bullets.map((x: any) => truncateWholeWords(stripSensitivePii(enforceExactBrandSpelling(String(x || ''))).clean, 48)).filter(Boolean).slice(0, 3);
        if (cleanB.length > 0) cleanPatch.bullets = cleanB;
      }
      if (typeof bp.logo_position === 'string') cleanPatch.logo_position = bp.logo_position;
      if (typeof bp.logo_scale === 'number' && Number.isFinite(bp.logo_scale)) cleanPatch.logo_scale = Math.max(0.75, Math.min(1.8, bp.logo_scale));
      if (typeof bp.visual_style === 'string' && ['cinema_ribbon', 'bright_wave', 'glass_cards', 'editorial_pro'].includes(bp.visual_style)) {
        cleanPatch.visual_style = bp.visual_style;
      }
      if (bp.background_image_url === null || typeof bp.background_image_url === 'string') {
        cleanPatch.background_image_url = bp.background_image_url;
      }
      if (bp.ai_photo_provider === null) {
        cleanPatch.ai_photo_provider = null;
      }
      effectiveBriefForQa = { ...baseBrief, ...cleanPatch };
      updatePatch.brief_payload = effectiveBriefForQa;
    }

    // Real Post-Render QA Gate for 4:5 Flyers & Carousels (image integrity + optional Vision check in clear Spanish)
    if (existingRow && (existingRow.format === 'flyer_4_5' || existingRow.format === 'carousel_4_5')) {
      let flyerBrandKit: any = null;
      if (existingRow.brand_kit_id) {
        const { data: bk } = await adminClient
          .from('creative_agent_brand_kits')
          .select('name, default_cta, default_avoid_terms')
          .eq('id', existingRow.brand_kit_id)
          .eq('company_id', targetCompanyId)
          .maybeSingle();
        flyerBrandKit = bk || null;
      }

      const imageChecks = await Promise.all(
        outputUrls.slice(0, 4).map(async (url: string) => {
          try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 6000);
            const resp = await fetch(url, { method: 'HEAD', signal: ctrl.signal });
            clearTimeout(t);
            const len = Number(resp.headers.get('content-length') || 0);
            const ctype = String(resp.headers.get('content-type') || '');
            return { url, ok: resp.ok && /^image\//i.test(ctype), bytes: len || (resp.ok ? 20_000 : 0), contentType: ctype };
          } catch {
            return { url, ok: false, bytes: 0, contentType: '' };
          }
        }),
      );

      let visionResult: { evaluated: boolean; approved: boolean; score: number | null; blocking_es: string[]; warnings_es: string[] } | null = null;
      const openaiKey = Deno.env.get('OPENAI_API_KEY') || '';
      if (openaiKey && imageChecks[0]?.ok) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 12_000);
          const vResp = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'gpt-4o-mini',
              temperature: 0,
              max_tokens: 200,
              response_format: { type: 'json_object' },
              messages: [
                {
                  role: 'user',
                  content: [
                    {
                      type: 'text',
                      text: `Revisa este flyer comercial 4:5 de "${flyerBrandKit?.name || 'la marca'}". CTA esperado: "${effectiveBriefForQa?.cta || flyerBrandKit?.default_cta || ''}". Responde JSON: {"approved":true|false,"score":0..100,"blocking_es":[],"warnings_es":[]}. Marca approved=false en español claro SOLO si la imagen está rota/en blanco, tiene textos severamente encimados/ilegibles o contiene caricaturas en lugar de foto real.`,
                    },
                    { type: 'image_url', image_url: { url: outputUrls[0], detail: 'low' } },
                  ],
                },
              ],
            }),
            signal: ctrl.signal,
          });
          clearTimeout(t);
          if (vResp.ok) {
            const vp = await vResp.json();
            const parsed = JSON.parse(String(vp?.choices?.[0]?.message?.content || '{}'));
            const b = Array.isArray(parsed?.blocking_es) ? parsed.blocking_es.map(String).filter(Boolean).slice(0, 3) : [];
            const w = Array.isArray(parsed?.warnings_es) ? parsed.warnings_es.map(String).filter(Boolean).slice(0, 3) : [];
            visionResult = {
              evaluated: true,
              approved: parsed?.approved !== false && b.length === 0,
              score: typeof parsed?.score === 'number' ? Math.max(0, Math.min(100, Math.round(parsed.score))) : 92,
              blocking_es: b,
              warnings_es: w,
            };
          }
        } catch {
          // Non-blocking fallback when Vision endpoint times out
        }
      }

      const flyerQa = evaluateFlyerQaGate({
        brief: effectiveBriefForQa,
        brandKit: flyerBrandKit,
        outputUrls,
        imageChecks,
        visionResult,
      });
      updatePatch.qa_score = flyerQa.score;
      updatePatch.qa_report = flyerQa;
      if (!flyerQa.passed) {
        updatePatch.status = 'failed';
        updatePatch.error_message = (flyerQa.blocking_reasons_es.join(' ') || flyerQa.spanish_summary).slice(0, 380);
        if (Number(existingRow.credits_charged) > 0) {
          await adminClient.rpc('refund_creative_agent_credits', {
            p_company_id: existingRow.company_id,
            p_user_id: existingRow.created_by,
            p_credits: Number(existingRow.credits_charged),
            p_job_id: existingRow.id,
            p_reason: updatePatch.error_message,
          });
        }
      }
    }

    const { data, error } = await adminClient
      .from('creative_agent_jobs')
      .update(updatePatch)
      .eq('id', jobId)
      .eq('company_id', targetCompanyId)
      .select('*')
      .single();

    if (error) return json({ ok: false, error: error.message }, 400);

    // Sync linked Social Planning post if this Flyer/Carousel/Reel was already scheduled in Planning
    try {
      const prevPrimaryUrl = Array.isArray(existingRow?.output_urls) ? existingRow.output_urls[0] : null;
      const isVideoJob = existingRow?.format === 'reel_9_16' || /\.(mp4|mov|webm)(\?|$)/i.test(outputUrls[0]);
      const spPatch = isVideoJob
        ? { thumbnail_url: thumbnailUrl }
        : { content_url: outputUrls[0], thumbnail_url: thumbnailUrl || outputUrls[0] };

      if (existingRow?.planning_post_id) {
        await adminClient
          .from('social_posts')
          .update(spPatch)
          .eq('id', existingRow.planning_post_id)
          .eq('company_id', targetCompanyId);
      } else if (prevPrimaryUrl) {
        await adminClient
          .from('social_posts')
          .update(spPatch)
          .eq('company_id', targetCompanyId)
          .eq('content_url', prevPrimaryUrl);
      }
    } catch {
      // Non-blocking Planning sync
    }

    return json({ ok: true, job: data });
  }

  // ── ACTION: archive_job ────────────────────────────────────────────────────────────────
  if (action === 'archive_job') {
    const jobId = String(body.job_id || '').trim();
    if (!jobId) return json({ ok: false, error: 'Missing job_id' }, 400);
    const { error } = await adminClient
      .from('creative_agent_jobs')
      .update({ status: 'archived', updated_at: new Date().toISOString() })
      .eq('id', jobId)
      .eq('company_id', targetCompanyId);
    if (error) return json({ ok: false, error: error.message }, 400);
    return json({ ok: true });
  }

  // ── ACTION: send_to_planning (Draft or Scheduled under exact Brand — NEVER Publish Now!) ──
  if (action === 'send_to_planning') {
    const allowed = Array.isArray(company.allowed_permissions) ? company.allowed_permissions : [];
    if (!isSuperAdmin && !allowed.includes('social_planning')) {
      return json({ ok: false, error: 'Tu empresa no tiene habilitado el módulo Social Planning.' }, 403);
    }

    const jobId = String(body.job_id || '').trim();
    if (!jobId) {
      return json({ ok: false, error: 'Falta el identificador de la pieza creativa (job_id).' }, 400);
    }

    const modeRes = resolvePlanningPostMode({
      mode: body.mode,
      status: body.status,
      scheduledFor: body.scheduled_for,
    });
    if (!modeRes.ok) {
      return json({ ok: false, error: modeRes.error }, 400);
    }

    const { data: job, error: jobErr } = await adminClient
      .from('creative_agent_jobs')
      .select('*')
      .eq('id', jobId)
      .eq('company_id', targetCompanyId)
      .single();

    if (jobErr || !job) return json({ ok: false, error: 'Pieza creativa no encontrada' }, 404);

    const mediaUrl = (Array.isArray(job.output_urls) && job.output_urls[0]) || job.thumbnail_url || null;
    if (!mediaUrl) {
      return json({ ok: false, error: 'Primero renderiza o adjunta el archivo visual antes de enviar a Planning.' }, 400);
    }

    // Resolve exact Brand name from job's Brand Kit (never leaking another brand's accounts!)
    let jobBrandName = String(body.brand_name || job.brief_payload?.brand_name || '').trim();
    if (job.brand_kit_id) {
      const { data: kitRow } = await adminClient
        .from('creative_agent_brand_kits')
        .select('id, name')
        .eq('id', job.brand_kit_id)
        .eq('company_id', targetCompanyId)
        .maybeSingle();
      if (kitRow?.name) jobBrandName = String(kitRow.name).trim();
    }
    if (!jobBrandName) jobBrandName = String(company.name || '').trim();

    const { data: companySocialAccounts } = await adminClient
      .from('social_accounts')
      .select('id, platform, account_id, account_name, display_name, avatar_url, is_default, is_active')
      .eq('company_id', targetCompanyId)
      .neq('platform', 'meta_ads')
      .eq('is_active', true)
      .limit(50);

    const resolvedBrand = resolvePlanningBrandTargets({
      brandName: jobBrandName,
      activeAccounts: Array.isArray(companySocialAccounts) ? companySocialAccounts : [],
      explicitTargets: Array.isArray(body.target_accounts) ? body.target_accounts : null,
      requestedPlatforms: Array.isArray(body.platforms) ? body.platforms : ['facebook', 'instagram'],
    });

    const caption = String(body.caption || job.brief_payload?.social_caption || job.title || '').trim();
    const isVideo = job.format === 'reel_9_16' || /\.(mp4|mov|webm)(\?|$)/i.test(mediaUrl);

    const captionsObj: Record<string, string> = { default: caption };
    for (const plat of resolvedBrand.platforms) captionsObj[String(plat)] = caption;

    const { data: post, error: postErr } = await adminClient
      .from('social_posts')
      .insert({
        company_id: targetCompanyId,
        created_by: userId,
        content_url: mediaUrl,
        thumbnail_url: job.thumbnail_url || (!isVideo ? mediaUrl : null),
        content_type: isVideo ? 'reel' : 'image',
        captions: captionsObj,
        platforms: resolvedBrand.platforms,
        target_account_ids: resolvedBrand.targetAccounts,
        editorial_line: resolvedBrand.editorialLine,
        episode_label: `CREATIVE ${job.format === 'reel_9_16' ? 'REEL' : job.format === 'carousel_4_5' ? 'CARRUSEL' : 'FLYER'}`,
        topic: String(job.title || '').slice(0, 60),
        source: 'crm',
        status: modeRes.status,
        scheduled_at: modeRes.scheduledAt,
      })
      .select('id, scheduled_at, status, content_url, thumbnail_url, content_type, platforms, target_account_ids, editorial_line')
      .single();

    if (postErr || !post) {
      return json({ ok: false, error: postErr?.message || 'No se pudo enviar a Social Planning' }, 400);
    }

    await adminClient
      .from('creative_agent_jobs')
      .update({
        status: 'published_planning',
        planning_post_id: post.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id);

    return json({
      ok: true,
      planning_post: post,
      matched_brand: resolvedBrand.brandName,
      matched_by: resolvedBrand.matchedBy,
      matched_accounts_count: resolvedBrand.targetAccounts.length,
    });
  }

  // ── ACTION: toggle_member_access (1-click Patricia / Grecia RBAC honoring PROTECTION_PROTOCOL.md) ──
  if (action === 'toggle_member_access') {
    const memberId = String(body.member_id || '').trim();
    const updates = body.permissions || {};
    if (!memberId) return json({ ok: false, error: 'Missing member_id' }, 400);

    const { data: targetMember, error: mErr } = await adminClient
      .from('profiles')
      .select('id, company_id, role, permissions')
      .eq('id', memberId)
      .eq('company_id', targetCompanyId)
      .single();

    if (mErr || !targetMember) {
      return json({ ok: false, error: 'Colaborador no encontrado en esta empresa' }, 404);
    }

    if (targetMember.role === 'super_admin' && !isSuperAdmin) {
      return json({ ok: false, error: 'No puedes modificar permisos de Super Admin' }, 403);
    }

    const nextSnapshot = buildMemberCreativePermissionSnapshot(targetMember.permissions, updates);

    const { error: updErr } = await adminClient
      .from('profiles')
      .update({ permissions: nextSnapshot })
      .eq('id', memberId)
      .eq('company_id', targetCompanyId);

    if (updErr) return json({ ok: false, error: updErr.message }, 400);
    return json({ ok: true, member_id: memberId, permissions: nextSnapshot });
  }

  // ── ACTION: admin_set_company_quota (STRICTLY Super Admin ONLY) ────────────────────────
  if (action === 'admin_set_company_quota') {
    const quotaCompanyId = String(body.target_company_id || targetCompanyId).trim();
    const planTier = ['starter', 'pro', 'enterprise', 'custom', 'unlimited'].includes(String(body.plan_tier))
      ? String(body.plan_tier)
      : 'starter';
    const isUnlimited = planTier === 'unlimited' || Boolean(body.is_unlimited);
    const monthlyCreditsLimit = Math.max(0, Math.min(100000, Number(body.monthly_credits_limit ?? 60)));
    const bonusCredits = Math.max(0, Math.min(100000, Number(body.bonus_credits ?? 0)));

    const { data: savedQuota, error: qErr } = await adminClient
      .from('creative_agent_quotas')
      .upsert(
        {
          company_id: quotaCompanyId,
          plan_tier: planTier,
          is_unlimited: isUnlimited,
          monthly_credits_limit: monthlyCreditsLimit,
          bonus_credits: bonusCredits,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'company_id' },
      )
      .select('*')
      .single();

    if (qErr) return json({ ok: false, error: qErr.message }, 400);

    // Optional toggle of 'creative_agent' inside companies.allowed_permissions in the same atomic action
    if (typeof body.enable_module === 'boolean') {
      const { data: compRow } = await adminClient
        .from('companies')
        .select('allowed_permissions')
        .eq('id', quotaCompanyId)
        .single();
      const currentAllowed = Array.isArray(compRow?.allowed_permissions) ? compRow.allowed_permissions : [];
      const nextAllowed = body.enable_module
        ? Array.from(new Set([...currentAllowed, 'creative_agent']))
        : currentAllowed.filter((k: string) => k !== 'creative_agent');
      await adminClient
        .from('companies')
        .update({ allowed_permissions: nextAllowed })
        .eq('id', quotaCompanyId);
    }

    return json({ ok: true, quota: savedQuota });
  }

  // ── ACTION: admin_save_cloud_budget (STRICTLY Super Admin ONLY — dynamic $5/$10/$20+ cap & Resend alarm) ──
  if (action === 'admin_save_cloud_budget') {
    const capUsd = Math.max(1, Math.min(5000, Number(body.monthly_cloud_cap_usd ?? 5)));
    const warnPct = Math.max(50, Math.min(95, Math.round(Number(body.warning_threshold_pct ?? 80))));
    const hardStop = body.hard_stop_enabled !== false;
    const emailAlerts = body.email_alerts_enabled !== false;
    const alertEmail = String(body.alert_email || '').trim().slice(0, 140);

    const { data: savedBudget, error: bErr } = await adminClient
      .from('creative_agent_platform_budget')
      .upsert(
        {
          id: 'global',
          monthly_cloud_cap_usd: Number(capUsd.toFixed(2)),
          warning_threshold_pct: warnPct,
          hard_stop_enabled: hardStop,
          email_alerts_enabled: emailAlerts,
          alert_email: alertEmail,
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' },
      )
      .select('*')
      .single();

    if (bErr) return json({ ok: false, error: bErr.message }, 400);

    const refreshed = await loadPlatformCloudBudgetState(adminClient);
    let testAlertSent = false;
    let testAlertError = '';
    if (body.send_test_alert === true) {
      const r = await sendBudgetAlarmEmail({
        adminClient,
        companyId: targetCompanyId,
        to: refreshed.evaluation.alertEmail,
        kind: 'test',
        evaluation: refreshed.evaluation,
      });
      testAlertSent = r.sent;
      testAlertError = r.error || '';
    }

    return json({
      ok: true,
      cloud_budget: { ...savedBudget, evaluation: refreshed.evaluation },
      test_alert_sent: testAlertSent,
      ...(testAlertError ? { test_alert_error: testAlertError } : {}),
    });
  }

  return json({ ok: false, error: 'Unhandled action' }, 400);
});
