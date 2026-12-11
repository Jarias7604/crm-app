import type {
  CreativeBrandKit,
  CreativeCustomPhotoItem,
  CreativeFormat,
  CreativeServicesHealthResult,
  ReelDurationSeconds,
  ReelPreviewPlanResult,
  SceneMediaOverride,
} from '../../services/creativeAgentService';

export type ReadinessGroupId = 'brand_kit' | 'services' | 'form' | 'preview';

export type ReadinessActionType =
  | 'edit_brand_kit'
  | 'fill_brand_from_url'
  | 'upload_product_capture'
  | 'recheck_services'
  | 'focus_topic'
  | 'focus_objective'
  | 'focus_cta'
  | 'focus_voice_duration'
  | 'plan_preview'
  | 'fix_scene';

export interface ReadinessItem {
  id: string;
  group: ReadinessGroupId;
  label: string;
  ok: boolean;
  optional?: boolean;
  detail_es: string;
  action_label?: string;
  action_type?: ReadinessActionType;
  scene_index?: number;
}

export interface ReadinessGroup {
  id: ReadinessGroupId;
  title: string;
  ok: boolean;
  items: ReadinessItem[];
}

export interface PreGenerationReadinessResult {
  allGreen: boolean;
  greenCount: number;
  redCount: number;
  totalCount: number;
  groups: ReadinessGroup[];
  items: ReadinessItem[];
  productCaptureRequired: boolean;
  firstPendingSceneIndex: number | null;
}

export function topicMentionsProduct(
  topic: string,
  objective?: string | null,
  extraNotes?: string | null,
): boolean {
  const norm = `${topic || ''} ${objective || ''} ${extraNotes || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm.trim()) return false;
  return /\b(app|aplicacion|software|plataforma|sistema|interfaz|panel|tablero|dashboard|crm|erp|pantalla|captura|confirmaciones\s+automaticas|turnos|asistencia|voluntarios|flujos?\s+automatizados?|notificaciones\s+rapidas|demo|demostracion|selector|portal|modulo|automatiz\w*)\b/.test(
    norm,
  );
}

export function isValidHexColor(color?: string | null): boolean {
  return /^#[0-9a-f]{6}$/i.test(String(color || '').trim());
}

export function evaluatePreGenerationReadiness(params: {
  format: CreativeFormat;
  brandKit?: Partial<CreativeBrandKit> | null;
  customMedia?: CreativeCustomPhotoItem[];
  servicesHealth?: CreativeServicesHealthResult | null;
  checkingServices?: boolean;
  topic: string;
  objective: string;
  cta: string;
  extraNotes?: string;
  voiceId?: string;
  durationSeconds?: ReelDurationSeconds | number;
  preExportPlan?: ReelPreviewPlanResult | null;
  preExportOverrides?: SceneMediaOverride[];
  hasUploadedCustomPhoto?: boolean;
}): PreGenerationReadinessResult {
  const isReel = params.format === 'reel_9_16';
  const kit = params.brandKit || null;
  const media = Array.isArray(params.customMedia) ? params.customMedia : [];
  const overrides = Array.isArray(params.preExportOverrides) ? params.preExportOverrides : [];

  const brandName = String(kit?.name || '').trim();
  const hasBrandName = brandName.length >= 2 && brandName.toLowerCase() !== 'general';
  const hasLogo = Boolean(String(kit?.logo_url || '').trim() || String(kit?.logo_white_url || '').trim());
  const hasColors = isValidHexColor(kit?.primary_color) && isValidHexColor(kit?.secondary_color);
  const hasWebsite = String(kit?.website_domain || '').trim().length >= 4;

  const captureCount = media.filter(
    (m) => m.asset_kind === 'capture' || /\/captures\//i.test(String(m.path || m.url || '')),
  ).length;
  const hasOverrideCapture = overrides.some((o) => Boolean(o?.url && String(o.url).trim()));
  const hasPlanRealScreen = Boolean(
    params.preExportPlan?.brief?.workflow_demo?.real_screen_url ||
      (params.preExportPlan?.brief?.reel_script?.scenes || []).some(
        (s) => s.media_requirement === 'real_screen_capture' && s.planned_media?.url,
      ),
  );
  const productCaptureRequired = topicMentionsProduct(params.topic, params.objective, params.extraNotes);
  const hasProductCapture = captureCount > 0 || hasOverrideCapture || hasPlanRealScreen || Boolean(params.hasUploadedCustomPhoto);

  // 1) Brand Kit items
  const brandKitItems: ReadinessItem[] = [
    {
      id: 'bk_logo',
      group: 'brand_kit',
      label: 'Logo y nombre de marca',
      ok: hasBrandName && hasLogo,
      detail_es:
        hasBrandName && hasLogo
          ? `${brandName} con logo oficial cargado`
          : !hasBrandName
            ? 'Falta el nombre real de la empresa en el Brand Kit'
            : `Falta subir el logo oficial de ${brandName}`,
      action_label: 'Editar Brand Kit',
      action_type: 'edit_brand_kit',
    },
    {
      id: 'bk_colors',
      group: 'brand_kit',
      label: 'Colores de marca',
      ok: hasColors,
      detail_es: hasColors
        ? `${kit?.primary_color} / ${kit?.secondary_color}`
        : 'Define color primario y secundario en el Brand Kit',
      action_label: 'Configurar colores',
      action_type: 'edit_brand_kit',
    },
    {
      id: 'bk_website',
      group: 'brand_kit',
      label: 'Página web de la marca',
      ok: hasWebsite,
      detail_es: hasWebsite
        ? String(kit?.website_domain || '').trim()
        : 'Agrega el sitio web para mostrar dominio y extraer logo/capturas automáticamente',
      action_label: 'Llenar desde URL',
      action_type: 'fill_brand_from_url',
    },
    {
      id: 'bk_captures',
      group: 'brand_kit',
      label: 'Capturas reales del producto',
      ok: !productCaptureRequired || hasProductCapture,
      detail_es: !productCaptureRequired
        ? hasProductCapture
          ? `${Math.max(1, captureCount)} captura(s) listas (opcional para este tema)`
          : 'No requeridas para este tema (opcional)'
        : hasProductCapture
          ? `${Math.max(1, captureCount)} captura(s) real(es) listas para mostrar con zoom`
          : 'El tema habla del producto pero este Brand Kit no tiene capturas reales subidas',
      action_label: hasWebsite ? 'Extraer o subir capturas' : 'Subir captura',
      action_type: hasWebsite ? 'fill_brand_from_url' : 'upload_product_capture',
    },
  ];

  // 2) External Services Health items (OpenAI/Visión, Pexels, Pixabay)
  const svc = params.servicesHealth?.services;
  const checking = Boolean(params.checkingServices && !svc);

  const openaiOk = Boolean(svc?.openai_vision?.ok);
  const pexelsOk = Boolean(svc?.pexels?.ok);
  const pixabayOk = Boolean(svc?.pixabay?.ok);

  const serviceItems: ReadinessItem[] = [
    {
      id: 'svc_openai',
      group: 'services',
      label: 'OpenAI / Visión (gpt-4o)',
      ok: openaiOk,
      detail_es: checking
        ? 'Verificando conexión en vivo…'
        : openaiOk
          ? `Conectado (${svc?.openai_vision?.latency_ms ?? 0} ms)`
          : svc?.openai_vision?.error_es || 'Sin respuesta de OpenAI/Visión. Pulsa Reprobar.',
      action_label: 'Reprobar',
      action_type: 'recheck_services',
    },
    {
      id: 'svc_pexels',
      group: 'services',
      label: 'Pexels (video y foto HD)',
      ok: pexelsOk,
      optional: !pexelsOk && !svc?.pexels?.configured && pixabayOk,
      detail_es: checking
        ? 'Verificando conexión en vivo…'
        : pexelsOk
          ? `Conectado (${svc?.pexels?.latency_ms ?? 0} ms)`
          : !svc?.pexels?.configured && pixabayOk
            ? 'Opcional · Sin PEXELS_API_KEY (operando con Pixabay activo)'
            : svc?.pexels?.error_es || 'Pexels no está conectado o falta PEXELS_API_KEY en el servidor.',
      action_label: 'Reprobar',
      action_type: 'recheck_services',
    },
    {
      id: 'svc_pixabay',
      group: 'services',
      label: 'Pixabay (video y foto HD)',
      ok: pixabayOk,
      detail_es: checking
        ? 'Verificando conexión en vivo…'
        : pixabayOk
          ? `Conectado (${svc?.pixabay?.latency_ms ?? 0} ms)`
          : svc?.pixabay?.error_es || 'Pixabay no respondió correctamente. Pulsa Reprobar.',
      action_label: 'Reprobar',
      action_type: 'recheck_services',
    },
  ];

  // 3) Form completeness items
  const topicLen = String(params.topic || '').trim().length;
  const objLen = String(params.objective || '').trim().length;
  const ctaLen = String(params.cta || '').trim().length;
  const validDuration = [15, 30, 60, 120].includes(Number(params.durationSeconds || 0));
  const hasVoice = String(params.voiceId || '').trim().length >= 4;

  const formItems: ReadinessItem[] = [
    {
      id: 'form_topic',
      group: 'form',
      label: 'Tema, oferta o producto',
      ok: topicLen >= 8,
      detail_es: topicLen >= 8 ? 'Tema definido' : 'Escribe el dolor del cliente y tu oferta (mín. 8 caracteres)',
      action_label: 'Ir al tema',
      action_type: 'focus_topic',
    },
    {
      id: 'form_objective',
      group: 'form',
      label: 'Objetivo comercial',
      ok: objLen >= 5,
      detail_es: objLen >= 5 ? 'Objetivo definido' : 'Indica qué resultado buscas (ej. demos, citas, leads)',
      action_label: 'Completar objetivo',
      action_type: 'focus_objective',
    },
    {
      id: 'form_cta',
      group: 'form',
      label: 'Llamado a la acción (CTA)',
      ok: ctaLen >= 3,
      detail_es: ctaLen >= 3 ? `«${String(params.cta || '').trim()}»` : 'Define el texto exacto del botón de cierre',
      action_label: 'Completar CTA',
      action_type: 'focus_cta',
    },
    ...(isReel
      ? [
          {
            id: 'form_voice_duration',
            group: 'form' as const,
            label: 'Voz y duración del Reel',
            ok: hasVoice && validDuration,
            detail_es:
              hasVoice && validDuration
                ? `${params.durationSeconds} s · voz configurada`
                : 'Selecciona voz locutada y duración (15, 30, 60 o 120 s)',
            action_label: 'Ajustar voz',
            action_type: 'focus_voice_duration' as const,
          },
        ]
      : []),
  ];

  // 4) Preview verification items (Reels only)
  const previewItems: ReadinessItem[] = [];
  let firstPendingSceneIndex: number | null = null;

  if (isReel) {
    const plan = params.preExportPlan || null;
    const scenes = Array.isArray(plan?.brief?.reel_script?.scenes) ? plan!.brief.reel_script!.scenes : [];
    const emptyOrReviewScene = scenes.find((sc) => {
      const pm = sc.planned_media;
      const hasUrl = Boolean(pm?.url && String(pm.url).trim());
      const missingCap = pm?.source === 'missing_product_capture';
      const needsRev = Boolean(pm?.needs_review);
      return !hasUrl || missingCap || needsRev;
    });
    if (emptyOrReviewScene) {
      firstPendingSceneIndex = emptyOrReviewScene.index;
    }

    const allScenesVerified = Boolean(plan) && scenes.length > 0 && !emptyOrReviewScene && !plan?.missing_product_capture;
    const previewQaPassed = Boolean(plan) && (plan?.preview_qa ? plan.preview_qa.passed !== false : allScenesVerified);

    previewItems.push(
      {
        id: 'prev_plan_exists',
        group: 'preview',
        label: 'Vista previa con tomas verificadas',
        ok: allScenesVerified,
        detail_es: !plan
          ? 'Genera primero la vista previa (0 créditos) para verificar tomas y frases antes de renderizar'
          : emptyOrReviewScene
            ? `Escena ${emptyOrReviewScene.index} pendiente: ${emptyOrReviewScene.planned_media?.review_reason || 'falta toma verificada'}`
            : plan.missing_product_capture
              ? plan.missing_product_capture_message || 'Falta captura real del producto en escena demo'
              : `${scenes.length}/${scenes.length} escenas con toma real verificada`,
        action_label: !plan
          ? 'Previsualizar (0 cr.)'
          : emptyOrReviewScene
            ? `Arreglar escena ${emptyOrReviewScene.index}`
            : 'Previsualizar (0 cr.)',
        action_type: !plan || !emptyOrReviewScene ? 'plan_preview' : 'fix_scene',
        ...(emptyOrReviewScene ? { scene_index: emptyOrReviewScene.index } : {}),
      },
      {
        id: 'prev_phrase_match',
        group: 'preview',
        label: 'Frases alineadas con cada toma',
        ok: allScenesVerified && previewQaPassed,
        detail_es: !plan
          ? 'Pendiente de generar vista previa'
          : previewQaPassed && allScenesVerified
            ? `QA previo aprobado (${plan.preview_qa?.score ?? 95}/100) · voz e imagen alineadas`
            : plan.preview_qa?.blocking_reasons_es?.[0] ||
              plan.preview_qa?.spanish_summary ||
              'Corrige las escenas pendientes para alinear voz e imagen',
        action_label: emptyOrReviewScene ? `Cambiar escena ${emptyOrReviewScene.index}` : 'Actualizar vista previa',
        action_type: emptyOrReviewScene ? 'fix_scene' : 'plan_preview',
        ...(emptyOrReviewScene ? { scene_index: emptyOrReviewScene.index } : {}),
      },
    );
  }

  const groups: ReadinessGroup[] = [
    {
      id: 'brand_kit',
      title: '1. Brand Kit',
      ok: brandKitItems.every((i) => i.ok),
      items: brandKitItems,
    },
    {
      id: 'services',
      title: '2. Servicios conectados',
      ok: serviceItems.every((i) => i.ok || i.optional),
      items: serviceItems,
    },
    {
      id: 'form',
      title: '3. Formulario',
      ok: formItems.every((i) => i.ok),
      items: formItems,
    },
    ...(previewItems.length > 0
      ? [
          {
            id: 'preview' as const,
            title: '4. Vista previa verificada',
            ok: previewItems.every((i) => i.ok),
            items: previewItems,
          },
        ]
      : []),
  ];

  const items = groups.flatMap((g) => g.items);
  const redCount = items.filter((i) => !i.ok && !i.optional).length;
  const greenCount = items.length - redCount;

  return {
    allGreen: redCount === 0,
    greenCount,
    redCount,
    totalCount: items.length,
    groups,
    items,
    productCaptureRequired,
    firstPendingSceneIndex,
  };
}
