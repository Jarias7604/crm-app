export interface NormalizedMetaPhone {
  display: string | null;
  matchKey: string | null;
}

export interface NormalizedMetaDirectLead {
  leadgenId: string;
  name: string;
  companyName: string | null;
  email: string | null;
  phoneDisplay: string | null;
  phoneMatchKey: string | null;
  role: string;
  rawIndustry: string | null;
  mappedIndustry: string | null;
  improvementArea: string;
  urgency: string;
  volume: string;
  currentMethod: string;
  projectsCount: string;
  comments: string;
  productHint: 'ERP' | 'SIPLE' | null;
  priority: 'very_high' | 'high' | 'medium' | 'low';
  rawFields: Record<string, string>;
  metaRawFields: Record<string, string>;
}

export interface DirectMetaCampaignMatchInput {
  campaign_id?: string | null;
  ad_id?: string | null;
  form_id?: string | null;
}

export interface CrmDirectCampaignRecord {
  id?: string;
  campaign_id: string;
  ad_id?: string | null;
  form_id?: string | null;
  intake_mode: 'crm_direct' | 'external_sheet' | string;
  match_scope?: 'campaign' | 'ad_only' | string | null;
  campaign_name?: string | null;
  form_name?: string | null;
  leads_synced_count?: number | null;
}

function normKey(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Canonical Arias CRM Meta Lead Form option labels (mirrors MetaLeadFormBuilderModal.tsx).
// Used as fallback whenever Meta Graph API returns internal option keys like `urgencia_de_proyecto_opt_1`.
export const DEFAULT_META_FORM_OPTION_LABELS: Record<string, string> = {
  // rubro_industria
  rubro_industria_opt_1: 'Comercio y tiendas',
  rubro_industria_opt_2: 'Distribución y ventas al por mayor',
  rubro_industria_opt_3: 'Restaurantes y alimentos',
  rubro_industria_opt_4: 'Servicios profesionales',
  rubro_industria_opt_5: 'Manufactura e industria',
  rubro_industria_opt_6: 'Otro',
  rubro_industria_opt_7: 'Prefiero no responder',
  // facturas_anuales
  facturas_anuales_opt_1: 'Menos de 500',
  facturas_anuales_opt_2: 'De 500 a 2,000',
  facturas_anuales_opt_3: 'De 2,001 a 5,000',
  facturas_anuales_opt_4: 'De 5,001 a 10,000',
  facturas_anuales_opt_5: 'Más de 10,000',
  facturas_anuales_opt_6: 'No conozco el dato exacto',
  facturas_anuales_opt_7: 'Prefiero no responder',
  // metodo_actual
  metodo_actual_opt_1: 'Manualmente (Excel, papel, etc.)',
  metodo_actual_opt_2: 'Con un sistema propio',
  metodo_actual_opt_3: 'Con un sistema contratado o arrendado',
  metodo_actual_opt_4: 'Combinamos procesos manuales y digitales',
  metodo_actual_opt_5: 'Prefiero no responder',
  // punto_de_mejora
  punto_de_mejora_opt_1: 'Facturación electrónica',
  punto_de_mejora_opt_2: 'Inventarios y productos',
  punto_de_mejora_opt_3: 'Ventas y compras',
  punto_de_mejora_opt_4: 'Contabilidad y finanzas',
  punto_de_mejora_opt_5: 'Control integral del negocio',
  punto_de_mejora_opt_6: 'Prefiero no responder',
  // urgencia_de_proyecto
  urgencia_de_proyecto_opt_1: 'Lo antes posible',
  urgencia_de_proyecto_opt_2: 'En los próximos 1 a 3 meses',
  urgencia_de_proyecto_opt_3: 'En los próximos 3 a 6 meses',
  urgencia_de_proyecto_opt_4: 'Por ahora solo estoy buscando información',
  urgencia_de_proyecto_opt_5: 'Prefiero no responder',
  // proyectos_disponibles (SIPLE)
  proyectos_disponibles_opt_1: '1 a 3 proyectos',
  proyectos_disponibles_opt_2: '4 a 6 proyectos',
  proyectos_disponibles_opt_3: '7 a 9 proyectos',
  proyectos_disponibles_opt_4: '10 a 15 proyectos',
  proyectos_disponibles_opt_5: 'Más de 15 proyectos',
  proyectos_disponibles_opt_6: 'Prefiero no responder',
};

export const META_OPT_CODE_RE = /\b[a-z0-9_]+_opt_\d+\b/i;

export function hasMetaOptionKeyCode(value: unknown): boolean {
  if (typeof value === 'string') return META_OPT_CODE_RE.test(value);
  if (Array.isArray(value)) return value.some((v) => hasMetaOptionKeyCode(v));
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((v) => hasMetaOptionKeyCode(v));
  }
  return false;
}

export function buildMetaFormOptionLabelMap(questions: any): Record<string, string> {
  const map: Record<string, string> = {};
  if (!Array.isArray(questions)) return map;
  for (const q of questions) {
    if (!q || !Array.isArray(q.options)) continue;
    for (const opt of q.options) {
      const k = String(opt?.key || '').trim();
      const v = String(opt?.value || '').trim();
      if (k && v) {
        map[k.toLowerCase()] = v;
      }
    }
  }
  return map;
}

export function resolveMetaOptionValue(
  rawValue: string,
  optionLabelMap?: Record<string, string> | null,
): string {
  const clean = String(rawValue ?? '').trim();
  if (!clean) return '';

  const lookupOne = (token: string): string => {
    const t = token.trim();
    if (!t) return '';
    const lower = t.toLowerCase();
    if (optionLabelMap) {
      if (optionLabelMap[lower]) return optionLabelMap[lower];
      if (optionLabelMap[t]) return optionLabelMap[t];
    }
    if (DEFAULT_META_FORM_OPTION_LABELS[lower]) {
      return DEFAULT_META_FORM_OPTION_LABELS[lower];
    }
    return t;
  };

  if (!clean.includes(',')) {
    return lookupOne(clean);
  }
  // Only split by comma when at least one segment is an internal _opt_N code (preserves commas inside human labels like "De 5,001 a 10,000")
  if (!META_OPT_CODE_RE.test(clean)) {
    return clean;
  }
  return clean
    .split(',')
    .map((part) => lookupOne(part))
    .filter(Boolean)
    .join(', ');
}

export async function fetchMetaFormOptionMap(
  formId: string | null | undefined,
  tokens: string[] | undefined,
  cache?: Map<string, Record<string, string>>,
): Promise<Record<string, string>> {
  const cleanFormId = String(formId || '').trim();
  if (!cleanFormId || !/^\d+$/.test(cleanFormId)) return {};
  if (cache?.has(cleanFormId)) return cache.get(cleanFormId) || {};

  const tokenList = (tokens || []).map((t) => String(t || '').trim()).filter(Boolean);
  for (const tok of tokenList) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      let res: Response;
      try {
        res = await fetch(
          `https://graph.facebook.com/v22.0/${encodeURIComponent(cleanFormId)}?fields=id,name,questions&access_token=${encodeURIComponent(tok)}`,
          { signal: ctrl.signal },
        );
      } finally {
        clearTimeout(timer);
      }
      const parsed = await res.json().catch(() => ({}));
      if (res.ok && !parsed?.error && Array.isArray(parsed?.questions)) {
        const map = buildMetaFormOptionLabelMap(parsed.questions);
        cache?.set(cleanFormId, map);
        return map;
      }
    } catch {
      // Try next token or fall back to DEFAULT_META_FORM_OPTION_LABELS
    }
  }
  cache?.set(cleanFormId, {});
  return {};
}

export function mapMetaIndustryToCrm(input: {
  rawIndustry?: string | null;
  companyName?: string | null;
  roleTitle?: string | null;
  productLabel?: string | null;
}): string | null {
  const rawTrim = String(input.rawIndustry || '').trim();
  const rawNorm = normKey(rawTrim);
  const company = String(input.companyName || '').trim();
  const role = String(input.roleTitle || '').trim();
  const combinedHint = `${company} ${role}`.trim();

  if (rawNorm === 'comercio y tiendas') {
    if (/farmacia/i.test(company)) return 'Farmacia';
    if (/ferreter/i.test(company)) return 'Ferreteria';
    if (/calzado|ropa|boutique|accesorio|zapato/i.test(company)) return 'Almacen/Boutique';
    return 'Tienda/ Abarroteria/Supermercados';
  }

  if (rawNorm === 'distribucion y ventas al por mayor') {
    return 'Distribuidores/Importadores/Mayoristas';
  }

  if (rawNorm === 'restaurantes y alimentos') {
    return 'Restaurante/Cafeteria/Bar';
  }

  if (rawNorm === 'servicios profesionales') {
    if (/contad|contab/i.test(combinedHint)) return 'Despacho contable';
    if (/imprenta|\bprint\b/i.test(combinedHint)) return 'Imprentas';
    if (/jur[ií]dic|abogad/i.test(combinedHint)) return 'Actividades juridicas';
    return 'Consultores';
  }

  if (!rawTrim || rawNorm === 'otro') {
    if (/farmacia/i.test(combinedHint)) return 'Farmacia';
    if (/ferreter/i.test(combinedHint)) return 'Ferreteria';
    if (/cl[ií]nic/i.test(combinedHint)) return 'Clinicas';
    if (/fundaci[oó]n|asociaci[oó]n/i.test(combinedHint)) return 'Fundaciones/Asociaciones';
    if (/imprenta|\bprint\b/i.test(combinedHint)) return 'Imprentas';
    if (/jur[ií]dic|abogad/i.test(combinedHint)) return 'Actividades juridicas';
    if (/contad|contab/i.test(combinedHint)) return 'Despacho contable';
    if (/agro|agr[ií]col/i.test(combinedHint)) return 'Venta de productos agricolas';
    if (/transporte|log[ií]stic/i.test(combinedHint)) {
      return 'Transporte de carga/ mensajeria/logistica';
    }
  }

  if (input.productLabel === 'SIPLE' && (!rawTrim || rawNorm === 'otro')) {
    return 'Inmobiliarias/Lotificadoras/Administradoras';
  }

  if (rawTrim && rawNorm !== 'otro') {
    return rawTrim;
  }

  return null;
}

export function normalizeMetaPhone(raw?: unknown): NormalizedMetaPhone {
  const rawStr = String(raw ?? '').trim();
  const digits = rawStr.replace(/\D+/g, '');
  if (!digits || digits.length < 7) {
    return { display: null, matchKey: null };
  }
  if (/^[267]\d{7}$/.test(digits)) {
    return { display: `+503${digits}`, matchKey: digits };
  }
  if (/^503[267]\d{7}$/.test(digits)) {
    return { display: `+${digits}`, matchKey: digits.slice(-8) };
  }
  const hasPlus = rawStr.startsWith('+') || digits.length >= 10;
  return {
    display: hasPlus ? `+${digits}` : digits,
    matchKey: digits.length >= 8 ? digits.slice(-8) : digits,
  };
}

export function normalizeMetaEmail(raw?: unknown): string | null {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (!clean) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return clean;
}

export function normalizeMetaDirectLead(
  leadData: any,
  metaCtx?: {
    campaignName?: string | null;
    adName?: string | null;
    formName?: string | null;
    platform?: string | null;
    optionLabelMap?: Record<string, string> | null;
  },
): NormalizedMetaDirectLead {
  const metaRawFields: Record<string, string> = {};
  const fieldEntries: Array<{ keyNorm: string; label: string; value: string }> = [];
  const optMap = metaCtx?.optionLabelMap || null;

  for (const field of Array.isArray(leadData?.field_data) ? leadData.field_data : []) {
    const label = String(field?.name || '').trim();
    const rawVal = Array.isArray(field?.values)
      ? field.values.map((v: any) => String(v ?? '').trim()).filter(Boolean).join(', ')
      : String(field?.value ?? '').trim();
    if (!label || !rawVal) continue;
    const val = resolveMetaOptionValue(rawVal, optMap);
    metaRawFields[label] = val;
    fieldEntries.push({ keyNorm: normKey(label), label, value: val });
  }

  const consumedNormKeys = new Set<string>();
  const pickByPatterns = (patterns: string[]): string => {
    for (const pat of patterns) {
      const pNorm = normKey(pat);
      const exact = fieldEntries.find((f) => f.keyNorm === pNorm);
      if (exact) {
        consumedNormKeys.add(exact.keyNorm);
        return exact.value;
      }
    }
    for (const pat of patterns) {
      const pNorm = normKey(pat);
      const partial = fieldEntries.find((f) => f.keyNorm.includes(pNorm));
      if (partial) {
        consumedNormKeys.add(partial.keyNorm);
        return partial.value;
      }
    }
    return '';
  };

  const fullName = pickByPatterns(['full_name', 'nombre completo', 'nombre y apellido', 'name', 'nombre']);
  const firstName = pickByPatterns(['first_name', 'primer nombre']);
  const lastName = pickByPatterns(['last_name', 'apellido', 'apellidos']);
  const companyNameRaw = pickByPatterns([
    'company_name',
    'nombre de la empresa',
    'empresa',
    'negocio',
    'razon social',
  ]);
  const emailRaw = pickByPatterns(['email', 'correo electronico', 'correo', 'work_email']);
  const phoneRaw = pickByPatterns(['phone_number', 'whatsapp', 'telefono', 'celular', 'phone', 'numero']);
  const role = pickByPatterns(['job_title', 'cargo', 'puesto', 'rol']);
  const rawIndustryRaw = pickByPatterns([
    'rubro_industria',
    'rubro o industria',
    'rubro',
    'industria',
    'sector',
    'giro',
  ]);
  const volume = pickByPatterns([
    'facturas_anuales',
    'facturas anual',
    'facturas anuales',
    'facturas o documentos',
    'cuantas facturas',
    'volumen',
    'empleados',
    'tamano',
  ]);
  const currentMethod = pickByPatterns([
    'metodo_actual',
    'metodo de gestion actual',
    'metodo actual',
    'sistema actual',
    'gestionas actualmente',
    'operaciones de tu negocio',
    'llevas actualmente',
  ]);
  const improvementArea = pickByPatterns([
    'punto_de_mejora',
    'punto de mejora',
    'area de mejora',
    'principal punto',
    'interesa mejorar',
    'area de tu negocio',
    'necesidad',
    'problema',
    'objetivo',
  ]);
  const urgency = pickByPatterns([
    'urgencia_de_proyecto',
    'urgencia de proyecto',
    'urgencia',
    'plazo',
    'cuando te gustaria',
    'cuando planeas',
    'implementar',
    'cuando',
  ]);
  const projectsCount = pickByPatterns([
    'proyectos_disponibles',
    'proyectos de lotificacion',
    'cantidad de proyectos disponibles',
    'cantidad de proyectos',
    'proyectos disponibles',
    'lotificacion',
    'proyectos',
  ]);
  const comments = pickByPatterns(['comentarios', 'notas', 'mensaje', 'detalles', 'algo mas']);

  const phone = normalizeMetaPhone(phoneRaw);
  const email = normalizeMetaEmail(emailRaw);
  const companyName = companyNameRaw || null;
  const composedName = fullName || `${firstName} ${lastName}`.trim() || companyName || phone.display || 'Lead Meta Ads';
  const rawIndustry = rawIndustryRaw || null;

  const adContextLabel = String(
    leadData?.ad_name || metaCtx?.adName || leadData?.campaign_name || metaCtx?.campaignName || '',
  ).trim();
  const contextText = [
    adContextLabel,
    metaCtx?.campaignName || '',
    metaCtx?.formName || '',
    urgency,
    improvementArea,
    projectsCount,
  ]
    .filter(Boolean)
    .join(' ');

  let productHint: 'ERP' | 'SIPLE' | null = null;
  if (Boolean(projectsCount) || /siple|\blotes?\b|lotific|inmobili/i.test(contextText)) {
    productHint = 'SIPLE';
  } else if (
    Boolean(volume) ||
    Boolean(improvementArea) ||
    /\berp\b|toma\s+control\s+de\s+tu\s+negocio|conoce\s+tu\s+negocio|facturaci|dte/i.test(contextText)
  ) {
    productHint = 'ERP';
  }

  const mappedIndustry = mapMetaIndustryToCrm({
    rawIndustry,
    companyName,
    roleTitle: role,
    productLabel: productHint,
  });

  // Build canonical Google Sheet-compatible fields map so CRM Diagnostic Card & Qualifier AI stay 100% consistent
  const rawFields: Record<string, string> = {};
  if (composedName) rawFields['NOMBRE COMPLETO'] = composedName;
  if (phone.display || phoneRaw) rawFields['TELEFONO'] = phone.display || phoneRaw;
  if (email) rawFields['CORREO ELECTRONICO'] = email;
  if (companyName) rawFields['EMPRESA'] = companyName;
  if (role) rawFields['CARGO'] = role;
  if (rawIndustry) rawFields['INDUSTRIA'] = rawIndustry;
  if (volume) rawFields['FACTURAS ANUAL'] = volume;
  if (currentMethod) rawFields['METODO DE GESTION ACTUAL'] = currentMethod;
  if (improvementArea) rawFields['PUNTO DE MEJORA'] = improvementArea;
  if (urgency) rawFields['URGENCIA DE PROYECTO'] = urgency;
  if (projectsCount) rawFields['CANTIDAD DE PROYECTOS DISPONIBLES'] = projectsCount;
  if (adContextLabel) rawFields['ANUNCIO DE CONVERSION'] = adContextLabel;
  if (comments) rawFields['COMENTARIOS SOBRE PROSPECTO'] = comments;
  if (leadData?.created_time) rawFields['FECHA DE INGRESO'] = String(leadData.created_time).trim();

  for (const entry of fieldEntries) {
    if (!consumedNormKeys.has(entry.keyNorm) && !(entry.label in rawFields)) {
      rawFields[entry.label] = entry.value;
    }
  }

  let priority: 'very_high' | 'high' | 'medium' | 'low' = 'medium';
  if (/inmediat|urgente|hoy|lo\s+antes\s+posible|esta\s+semana/i.test(urgency)) {
    priority = 'very_high';
  } else if (/solo\s+(?:estoy\s+)?buscando|solo\s+informaci|evaluando|sin\s+prisa/i.test(urgency)) {
    priority = 'low';
  } else if (role || companyName || improvementArea) {
    priority = 'high';
  }

  return {
    leadgenId: String(leadData?.id || leadData?.leadgen_id || '').trim(),
    name: composedName,
    companyName,
    email,
    phoneDisplay: phone.display,
    phoneMatchKey: phone.matchKey,
    role,
    rawIndustry,
    mappedIndustry,
    improvementArea,
    urgency,
    volume,
    currentMethod,
    projectsCount,
    comments,
    productHint,
    priority,
    rawFields,
    metaRawFields,
  };
}

/**
 * Returns true when a registered CRM-Direct record owns an exclusive Arias CRM
 * Instant Form (either explicitly marked `match_scope === 'form'` or named with
 * "Directo CRM" / "CRM Direct"). Such forms are never legacy agency Google Sheet
 * forms, so any lead submitted through them is safely ingested into Arias CRM
 * even when an agency attaches that form to an external Meta campaign.
 */
export function isExclusiveCrmDirectForm(record: any): boolean {
  if (!record || record.intake_mode !== 'crm_direct') return false;
  const formId = String(record.form_id || '').trim();
  if (!formId) return false;
  if (String(record.match_scope || '').trim() === 'form') return true;
  const formName = String(record.form_name || '').trim();
  return /directo\s*crm|crm[\s_-]*direct/i.test(formName);
}

/**
 * Strictly matches ONLY records registered with `intake_mode === 'crm_direct'`.
 * - Explicit `external_sheet` exclusions always reject first.
 * - Shared-budget ads (`match_scope === 'ad_only'`) match by exact `ad_id`
 *   so external agency ads using legacy forms stay isolated on Google Sheets.
 * - Standalone CRM campaigns (`match_scope === 'campaign'` or null) match by `ad_id`
 *   or `campaign_id`.
 * - Exclusive CRM-Direct forms (`isExclusiveCrmDirectForm`) also match by `form_id`
 *   across hybrid campaigns so leads never fall through the cracks when an agency
 *   attaches a CRM-created form to an external campaign (always attributed to the
 *   lead's real Meta campaign_id / campaign_name / ad_id).
 * - Legacy/unnamed forms NEVER fall back to `form_id` when `campaign_id` or `ad_id`
 *   was supplied.
 */
export function matchesCrmDirectCampaign(
  crmCampaigns: any[],
  incoming: DirectMetaCampaignMatchInput,
): any | null {
  if (!Array.isArray(crmCampaigns) || crmCampaigns.length === 0) return null;

  const incCampId = String(incoming?.campaign_id || '').trim();
  const incAdId = String(incoming?.ad_id || '').trim();
  const incFormId = String(incoming?.form_id || '').trim();

  // 0. Explicit external_sheet rows block direct ingestion for that ad/campaign
  const explicitExcluded = crmCampaigns.some((c) => {
    if (!c || c.intake_mode !== 'external_sheet') return false;
    const cAd = String(c.ad_id || '').trim();
    const cCamp = String(c.campaign_id || '').trim();
    if (incAdId && cAd && cAd === incAdId) return true;
    if (incCampId && cCamp && cCamp === incCampId && (!cAd || cAd === incAdId)) return true;
    return false;
  });
  if (explicitExcluded) return null;

  const directRows = crmCampaigns.filter((c) => c && c.intake_mode === 'crm_direct');
  if (directRows.length === 0) return null;

  // 1. Exact ad_id match always wins (works for both 'campaign' and shared 'ad_only')
  if (incAdId) {
    const adHit = directRows.find((c) => String(c.ad_id || '').trim() === incAdId);
    if (adHit) return adHit;
  }

  // 2. Campaign-level match ONLY for standalone CRM campaigns (never for shared 'ad_only')
  if (incCampId) {
    const campHit = directRows.find(
      (c) => String(c.match_scope || 'campaign') !== 'ad_only' && String(c.campaign_id || '').trim() === incCampId,
    );
    if (campHit) return campHit;
  }

  // 3. Exclusive CRM-Direct form match (hybrid Direct + Sheet coexistence):
  // Any ad using an exclusive Arias CRM Direct form (e.g. "Arias Group — Directo CRM")
  // ingests directly into the CRM without losing leads on agency campaigns.
  if (incFormId) {
    const exclusiveFormHit = directRows.find(
      (c) => String(c.form_id || '').trim() === incFormId && isExclusiveCrmDirectForm(c),
    );
    if (exclusiveFormHit) return exclusiveFormHit;
  }

  // 4. Only allow generic form_id fallback when Meta did not supply campaign_id or ad_id at all
  if (!incCampId && !incAdId && incFormId) {
    const formHit = directRows.find(
      (c) => String(c.match_scope || 'campaign') !== 'ad_only' && String(c.form_id || '').trim() === incFormId,
    );
    if (formHit) return formHit;
  }

  return null;
}

export function buildDirectMetaLeadNotes(
  norm: NormalizedMetaDirectLead,
  metaCtx?: { campaignName?: string | null; adName?: string | null; formName?: string | null; formId?: string | null },
): string {
  const industryLine =
    norm.rawIndustry && norm.mappedIndustry && norm.mappedIndustry !== norm.rawIndustry
      ? `${norm.rawIndustry} (CRM: ${norm.mappedIndustry})`
      : norm.mappedIndustry || norm.rawIndustry;

  const lines = [
    '📋 Entrada directa Meta Ads → Arias CRM (sin Google Sheet)',
    metaCtx?.campaignName ? `• Campaña: ${metaCtx.campaignName}` : '',
    metaCtx?.adName ? `• Anuncio: ${metaCtx.adName}` : '',
    metaCtx?.formName || metaCtx?.formId
      ? `• Formulario: ${metaCtx?.formName || metaCtx?.formId}`
      : '',
    norm.role ? `• Cargo: ${norm.role}` : '',
    norm.productHint ? `• Producto detectado: ${norm.productHint}` : '',
    industryLine ? `• Industria: ${industryLine}` : '',
    norm.volume ? `• Facturas anuales: ${norm.volume}` : '',
    norm.projectsCount ? `• Proyectos disponibles: ${norm.projectsCount}` : '',
    norm.currentMethod ? `• Gestión actual: ${norm.currentMethod}` : '',
    norm.improvementArea ? `• Punto de Mejora: ${norm.improvementArea}` : '',
    norm.urgency ? `• Urgencia: ${norm.urgency}` : '',
    norm.comments ? `• Comentarios: ${norm.comments}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildDirectMetaAiMemoryFacts(
  norm: NormalizedMetaDirectLead,
  metaCtx?: { campaignName?: string | null; adName?: string | null; formName?: string | null; syncedAt?: string },
): Record<string, unknown> {
  const syncedAt = metaCtx?.syncedAt || new Date().toISOString();
  const resolvedIndustry = norm.mappedIndustry || norm.rawIndustry || null;
  const resolvedAd = metaCtx?.adName || metaCtx?.campaignName || null;

  return {
    source: 'meta_direct',
    leadgen_id: norm.leadgenId || null,
    campaign_name: metaCtx?.campaignName || null,
    ad_name: metaCtx?.adName || null,
    form_name: metaCtx?.formName || null,
    role: norm.role || null,
    improvement_area: norm.improvementArea || null,
    urgency: norm.urgency || null,
    annual_volume: norm.volume || null,
    current_method: norm.currentMethod || null,
    comments: norm.comments || null,
    synced_at: syncedAt,
    // Google Sheet / Qualifier AI canonical Spanish memory parity
    prioridad_urgencia: norm.priority,
    raw_form_fields: norm.rawFields,
    ...(norm.role ? { cargo: norm.role } : {}),
    ...(norm.volume ? { facturas_anual: norm.volume } : {}),
    ...(norm.currentMethod ? { metodo_actual: norm.currentMethod } : {}),
    ...(norm.improvementArea ? { punto_de_mejora: norm.improvementArea } : {}),
    ...(norm.urgency ? { urgencia: norm.urgency } : {}),
    ...(norm.projectsCount ? { proyectos_disponibles: norm.projectsCount } : {}),
    ...(resolvedAd ? { anuncio: resolvedAd } : {}),
    ...(norm.productHint ? { producto_interes: norm.productHint } : {}),
    ...(resolvedIndustry ? { industria: resolvedIndustry } : {}),
    ...(norm.comments ? { comentarios: norm.comments } : {}),
  };
}

function doesContactMatch(
  existing: { phone?: string | null; email?: string | null },
  phoneMatchKey: string | null,
  email: string | null,
): 'phone' | 'email' | null {
  if (phoneMatchKey && existing?.phone) {
    const existingDigits = String(existing.phone).replace(/\D+/g, '');
    if (existingDigits.endsWith(phoneMatchKey)) return 'phone';
  }
  if (email && existing?.email && String(existing.email).trim().toLowerCase() === email) {
    return 'email';
  }
  return null;
}

export function replaceMetaOptionCodesInText(
  text: string,
  optionLabelMap?: Record<string, string> | null,
): string {
  if (!text || !META_OPT_CODE_RE.test(text)) return text;
  return text.replace(/\b[a-z0-9_]+_opt_\d+\b/gi, (match) =>
    resolveMetaOptionValue(match, optionLabelMap),
  );
}

export function replaceMetaOptionCodesDeep(
  value: unknown,
  optionLabelMap?: Record<string, string> | null,
): unknown {
  if (typeof value === 'string') {
    return replaceMetaOptionCodesInText(value, optionLabelMap);
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceMetaOptionCodesDeep(item, optionLabelMap));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = replaceMetaOptionCodesDeep(v, optionLabelMap);
    }
    return out;
  }
  return value;
}

export async function repairExistingMetaOptionLead(
  supabase: any,
  params: {
    companyId: string;
    leadId: string;
    existingLead: {
      priority?: string | null;
      industry?: string | null;
      next_action_notes?: string | null;
      raw_meta_payload?: any;
    };
    norm?: NormalizedMetaDirectLead | null;
    metaCtx?: { campaignName?: string | null; adName?: string | null; formName?: string | null; formId?: string | null; syncedAt?: string };
    optionLabelMap?: Record<string, string> | null;
  },
): Promise<boolean> {
  const { companyId, leadId, existingLead, norm, metaCtx, optionLabelMap } = params;
  const hasBadNotes = hasMetaOptionKeyCode(existingLead.next_action_notes);
  const hasBadMeta = hasMetaOptionKeyCode(existingLead.raw_meta_payload);
  const hasBadIndustry = hasMetaOptionKeyCode(existingLead.industry);
  if (!hasBadNotes && !hasBadMeta && !hasBadIndustry) return false;

  const nowIso = new Date().toISOString();
  const repairedMeta = replaceMetaOptionCodesDeep(existingLead.raw_meta_payload || {}, optionLabelMap) as Record<string, any>;
  if (norm) {
    repairedMeta.fields = { ...(repairedMeta.fields || {}), ...norm.rawFields };
    repairedMeta.meta_raw_fields = { ...(repairedMeta.meta_raw_fields || {}), ...norm.metaRawFields };
  }
  const repairedNotes = existingLead.next_action_notes
    ? replaceMetaOptionCodesInText(existingLead.next_action_notes, optionLabelMap)
    : norm
      ? buildDirectMetaLeadNotes(norm, metaCtx)
      : null;

  const urgencyStr = String(
    norm?.urgency ||
      repairedMeta?.fields?.['URGENCIA DE PROYECTO'] ||
      repairedMeta?.meta_raw_fields?.urgencia_de_proyecto ||
      '',
  );
  let nextPriority = existingLead.priority || 'medium';
  if (/inmediat|urgente|hoy|lo\s+antes\s+posible|esta\s+semana/i.test(urgencyStr)) {
    nextPriority = 'very_high';
  } else if (norm?.priority && (!existingLead.priority || existingLead.priority === 'medium')) {
    nextPriority = norm.priority;
  }

  const rawIndustryFromMeta = String(
    norm?.rawIndustry ||
      repairedMeta?.fields?.['INDUSTRIA'] ||
      repairedMeta?.meta_raw_fields?.rubro_industria ||
      '',
  ).trim() || null;
  const currentIndustryClean =
    existingLead.industry && !hasMetaOptionKeyCode(existingLead.industry) ? existingLead.industry : null;
  const nextIndustry =
    currentIndustryClean ||
    norm?.mappedIndustry ||
    mapMetaIndustryToCrm({ rawIndustry: rawIndustryFromMeta }) ||
    null;

  await supabase
    .from('leads')
    .update({
      next_action_notes: repairedNotes,
      raw_meta_payload: repairedMeta,
      priority: nextPriority,
      ...(nextIndustry ? { industry: nextIndustry } : {}),
      updated_at: nowIso,
    })
    .eq('id', leadId)
    .eq('company_id', companyId);

  try {
    const { data: memRow } = await supabase
      .from('lead_ai_memory')
      .select('known_facts')
      .eq('lead_id', leadId)
      .maybeSingle();
    if (memRow?.known_facts && hasMetaOptionKeyCode(memRow.known_facts)) {
      const cleanedFacts = replaceMetaOptionCodesDeep(memRow.known_facts, optionLabelMap) as Record<string, unknown>;
      cleanedFacts.prioridad_urgencia = nextPriority;
      await supabase
        .from('lead_ai_memory')
        .update({ known_facts: cleanedFacts, updated_at: nowIso })
        .eq('lead_id', leadId);
    }
  } catch {
    // non-blocking
  }

  try {
    const { data: noteRows } = await supabase
      .from('lead_notes')
      .select('id, content')
      .eq('lead_id', leadId)
      .ilike('content', '%_opt_%')
      .limit(20);
    for (const nRow of noteRows || []) {
      const fixedContent = replaceMetaOptionCodesInText(String(nRow.content || ''), optionLabelMap);
      if (fixedContent !== nRow.content) {
        await supabase.from('lead_notes').update({ content: fixedContent }).eq('id', nRow.id);
      }
    }
  } catch {
    // non-blocking
  }

  return true;
}

export async function repairLegacyMetaOptionLeads(
  supabase: any,
  params: {
    companyId: string;
    tokens?: string[];
    formOptionMapCache?: Map<string, Record<string, string>>;
  },
): Promise<number> {
  const { companyId, tokens, formOptionMapCache } = params;
  const cache = formOptionMapCache || new Map<string, Record<string, string>>();
  let repairedCount = 0;

  try {
    const [{ data: notesHits }, { data: recentDirect }] = await Promise.all([
      supabase
        .from('leads')
        .select('id, priority, industry, next_action_notes, raw_meta_payload')
        .eq('company_id', companyId)
        .ilike('next_action_notes', '%_opt_%')
        .limit(100),
      supabase
        .from('leads')
        .select('id, priority, industry, next_action_notes, raw_meta_payload')
        .eq('company_id', companyId)
        .eq('raw_meta_payload->>source', 'meta_direct')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const seen = new Set<string>();
    const badLeads: any[] = [];
    for (const row of [...(notesHits || []), ...(recentDirect || [])]) {
      if (!row?.id || seen.has(row.id)) continue;
      seen.add(row.id);
      if (hasMetaOptionKeyCode(row.next_action_notes) || hasMetaOptionKeyCode(row.raw_meta_payload)) {
        badLeads.push(row);
      }
    }

    for (const row of badLeads) {
      const fId = String(row?.raw_meta_payload?.form_id || '').trim();
      const optMap = fId && tokens?.length ? await fetchMetaFormOptionMap(fId, tokens, cache) : {};
      const repaired = await repairExistingMetaOptionLead(supabase, {
        companyId,
        leadId: row.id,
        existingLead: row,
        optionLabelMap: optMap,
      });
      if (repaired) repairedCount++;
    }
  } catch (err: any) {
    console.warn('[metaDirectLeadIntake] repairLegacyMetaOptionLeads warn:', err?.message || err);
  }
  return repairedCount;
}

export async function ingestDirectMetaLead(
  supabase: any,
  params: {
    companyId: string;
    supabaseUrl: string;
    serviceRoleKey: string;
    sheetsSecret?: string;
    leadData: any;
    platform: 'facebook' | 'instagram';
    matchedCrmCampaign: any;
    metaTokens?: string[];
    optionLabelMap?: Record<string, string> | null;
    formOptionMapCache?: Map<string, Record<string, string>>;
  },
): Promise<{
  action: 'created' | 'existing_noted' | 'already_synced' | 'repaired' | 'invalid';
  leadId?: string | null;
  reason?: string;
}> {
  const {
    companyId,
    supabaseUrl,
    serviceRoleKey,
    sheetsSecret,
    leadData,
    platform,
    matchedCrmCampaign,
    metaTokens,
    formOptionMapCache,
  } = params;
  const now = new Date();
  const nowIso = now.toISOString();
  const leadgenId = String(leadData?.id || leadData?.leadgen_id || '').trim();
  const resolvedFormId = String(leadData?.form_id || matchedCrmCampaign?.form_id || '').trim() || null;

  let optionLabelMap: Record<string, string> | null = params.optionLabelMap || null;
  if (!optionLabelMap && resolvedFormId && metaTokens?.length && hasMetaOptionKeyCode(leadData?.field_data)) {
    optionLabelMap = await fetchMetaFormOptionMap(resolvedFormId, metaTokens, formOptionMapCache);
  }

  const metaCtx = {
    campaignName: String(leadData?.campaign_name || matchedCrmCampaign?.campaign_name || '').trim() || null,
    adName: String(leadData?.ad_name || '').trim() || null,
    formName: String(matchedCrmCampaign?.form_name || '').trim() || null,
    formId: resolvedFormId,
    platform,
    syncedAt: nowIso,
    optionLabelMap,
  };

  const norm = normalizeMetaDirectLead(leadData, metaCtx);
  if (!norm.phoneMatchKey && !norm.email) {
    return { action: 'invalid', reason: 'Lead sin teléfono ni correo válido' };
  }

  // 1) Deduplicate by Meta leadgen_id first (and auto-repair if previously stored with raw _opt_N keys)
  if (leadgenId) {
    const { data: exactIdHit } = await supabase
      .from('leads')
      .select('id, priority, industry, next_action_notes, raw_meta_payload')
      .eq('company_id', companyId)
      .eq('raw_meta_payload->>meta_leadgen_id', leadgenId)
      .maybeSingle();

    if (exactIdHit?.id) {
      const repaired = await repairExistingMetaOptionLead(supabase, {
        companyId,
        leadId: exactIdHit.id,
        existingLead: exactIdHit,
        norm,
        metaCtx,
        optionLabelMap,
      });
      return { action: repaired ? 'repaired' : 'already_synced', leadId: exactIdHit.id };
    }
  }

  // 2) Deduplicate by phone tail (also tolerant of formatted numbers like 7123-4567) or lowercase email
  const candidates: any[] = [];
  const seenCandidateIds = new Set<string>();
  const pushCandidates = (rows: any[] | null | undefined) => {
    for (const r of rows || []) {
      if (r?.id && !seenCandidateIds.has(r.id)) {
        seenCandidateIds.add(r.id);
        candidates.push(r);
      }
    }
  };

  if (norm.phoneMatchKey) {
    const tail4 = norm.phoneMatchKey.slice(-4);
    const { data: phoneHits } = await supabase
      .from('leads')
      .select('id, name, phone, email, status, priority, industry, assigned_to, next_action_notes, raw_meta_payload, updated_at')
      .eq('company_id', companyId)
      .or(`phone.ilike.%${norm.phoneMatchKey},phone.ilike.%${tail4}`)
      .limit(20);
    pushCandidates(phoneHits);
  }
  if (norm.email) {
    const { data: emailHits } = await supabase
      .from('leads')
      .select('id, name, phone, email, status, priority, industry, assigned_to, next_action_notes, raw_meta_payload, updated_at')
      .eq('company_id', companyId)
      .eq('email', norm.email)
      .limit(10);
    pushCandidates(emailHits);
  }

  const matchedContact = candidates
    .map((c) => ({ lead: c, by: doesContactMatch(c, norm.phoneMatchKey, norm.email) }))
    .find((x) => x.by !== null);

  if (matchedContact?.lead?.id) {
    const existing = matchedContact.lead;
    const prevMeta =
      existing.raw_meta_payload && typeof existing.raw_meta_payload === 'object'
        ? existing.raw_meta_payload
        : {};
    const prevIds: string[] = Array.isArray(prevMeta.meta_leadgen_ids) ? prevMeta.meta_leadgen_ids : [];
    if (leadgenId && prevIds.includes(leadgenId)) {
      const repaired = await repairExistingMetaOptionLead(supabase, {
        companyId,
        leadId: existing.id,
        existingLead: existing,
        optionLabelMap,
      });
      return { action: repaired ? 'repaired' : 'already_synced', leadId: existing.id };
    }

    const prevReentries = Array.isArray(prevMeta.reentries) ? prevMeta.reentries : [];
    const reentryNote = `[Reingreso directo Meta ${nowIso.slice(0, 10)}] ${metaCtx.campaignName || 'Campaña CRM'}${norm.improvementArea ? ` · ${norm.improvementArea}` : ''}`;
    const updatedNotes = [existing.next_action_notes, reentryNote].filter(Boolean).join('\n\n');

    await supabase
      .from('leads')
      .update({
        next_action_notes: updatedNotes,
        raw_meta_payload: {
          ...prevMeta,
          meta_leadgen_ids: leadgenId ? [...prevIds, leadgenId].slice(-50) : prevIds,
          last_meta_direct_at: nowIso,
          reentries: [
            ...prevReentries.slice(-19),
            {
              at: nowIso,
              source: 'meta_direct',
              leadgen_id: leadgenId || null,
              campaign_name: metaCtx.campaignName,
              ad_name: metaCtx.adName,
              product: norm.productHint,
              urgency: norm.urgency || null,
              improvement_area: norm.improvementArea || null,
              comments: norm.comments || null,
              fields: norm.rawFields,
            },
          ],
        },
        updated_at: nowIso,
      })
      .eq('id', existing.id);

    try {
      const { data: prevMem } = await supabase
        .from('lead_ai_memory')
        .select('known_facts, conversation_stage, next_action')
        .eq('lead_id', existing.id)
        .maybeSingle();

      const prevFacts =
        prevMem?.known_facts && typeof prevMem.known_facts === 'object' ? prevMem.known_facts : {};
      const incomingFacts = buildDirectMetaAiMemoryFacts(norm, metaCtx);
      await supabase.from('lead_ai_memory').upsert(
        {
          lead_id: existing.id,
          company_id: companyId,
          known_facts: { ...prevFacts, ...incomingFacts },
          conversation_stage: prevMem?.conversation_stage || 'nuevo',
          next_action: prevMem?.next_action || 'calificar',
          updated_at: nowIso,
        },
        { onConflict: 'lead_id' },
      );
    } catch {
      // non-blocking
    }

    try {
      await supabase.from('lead_notes').insert({
        lead_id: existing.id,
        company_id: companyId,
        content: `Reingreso directo desde Meta Ads (${metaCtx.campaignName || 'CRM'}).\n${buildDirectMetaLeadNotes(norm, metaCtx)}`,
        created_at: nowIso,
      });
    } catch {
      // non-blocking
    }

    return { action: 'existing_noted', leadId: existing.id };
  }

  // 3) Resolve interested product from company's active lead_products (explicit hint first)
  let interestedProductId: string | null = null;
  try {
    const { data: products } = await supabase
      .from('lead_products')
      .select('id, name')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .limit(20);

    if (Array.isArray(products) && products.length > 0) {
      const hintHit = norm.productHint
        ? products.find((p: any) => p?.name && normKey(p.name).includes(normKey(norm.productHint!)))
        : null;
      if (hintHit?.id) {
        interestedProductId = hintHit.id;
      } else {
        const haystack = normKey(
          `${metaCtx.campaignName || ''} ${metaCtx.adName || ''} ${norm.improvementArea} ${Object.values(norm.rawFields).join(' ')}`,
        );
        const hit = products.find((p: any) => p?.name && haystack.includes(normKey(p.name)));
        interestedProductId = hit?.id || products[0]?.id || null;
      }
    }
  } catch {
    // non-blocking
  }

  const notesText = buildDirectMetaLeadNotes(norm, metaCtx);
  const insertRow = {
    company_id: companyId,
    assigned_to: null,
    name: norm.name,
    company_name: norm.companyName,
    email: norm.email,
    phone: norm.phoneDisplay,
    source: platform === 'instagram' ? 'instagram_ads' : 'facebook_ads',
    status: 'Prospecto',
    priority: norm.priority,
    value: 0,
    closing_amount: 0,
    contact_count: 0,
    engagement_score: 0,
    es_cliente: false,
    industry: norm.mappedIndustry,
    interested_product_id: interestedProductId,
    meta_campaign_name: metaCtx.campaignName,
    next_action_notes: notesText,
    raw_meta_payload: {
      source: 'meta_direct',
      intake_mode: 'crm_direct',
      meta_leadgen_id: leadgenId || null,
      meta_leadgen_ids: leadgenId ? [leadgenId] : [],
      campaign_id: String(leadData?.campaign_id || matchedCrmCampaign?.campaign_id || '').trim() || null,
      campaign_name: metaCtx.campaignName,
      ad_id: String(leadData?.ad_id || matchedCrmCampaign?.ad_id || '').trim() || null,
      ad_name: metaCtx.adName,
      form_id: metaCtx.formId,
      form_name: metaCtx.formName,
      platform,
      fields: norm.rawFields,
      meta_raw_fields: norm.metaRawFields,
      synced_at: nowIso,
    },
    created_at: nowIso,
  };

  const { data: inserted, error: insErr } = await supabase
    .from('leads')
    .insert(insertRow)
    .select('id')
    .single();

  if (insErr) {
    // Handle concurrent webhook vs 5-min cron duplicate race cleanly via unique index (23505)
    if (String((insErr as any)?.code || '') === '23505' && leadgenId) {
      const { data: winner } = await supabase
        .from('leads')
        .select('id')
        .eq('company_id', companyId)
        .eq('raw_meta_payload->>meta_leadgen_id', leadgenId)
        .maybeSingle();
      return { action: 'already_synced', leadId: winner?.id };
    }
    throw insErr;
  }

  if (inserted?.id) {
    try {
      await supabase.from('lead_notes').insert({
        lead_id: inserted.id,
        company_id: companyId,
        content: `Lead capturado directo desde Meta Ads → CRM (sin Google Sheet).\n${notesText}`,
        created_at: nowIso,
      });
    } catch {
      // non-blocking
    }

    try {
      const incomingFacts = buildDirectMetaAiMemoryFacts(norm, metaCtx);
      await supabase.from('lead_ai_memory').upsert(
        {
          lead_id: inserted.id,
          company_id: companyId,
          known_facts: incomingFacts,
          conversation_stage: 'nuevo',
          next_action: 'calificar',
          updated_at: nowIso,
        },
        { onConflict: 'lead_id' },
      );
    } catch {
      // non-blocking
    }

    // Trigger Lead Qualifier IA immediately (non-blocking 2.5s budget)
    try {
      const engineUrl = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/lead-qualifier-engine`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serviceRoleKey}`,
      };
      if (sheetsSecret) headers['x-sheets-sync-secret'] = sheetsSecret;
      await Promise.race([
        fetch(engineUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'enroll_new_lead',
            company_id: companyId,
            lead_id: inserted.id,
            source: 'meta_direct',
          }),
        }),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch (qualErr: any) {
      console.warn('[metaDirectLeadIntake] qualifier trigger warn:', qualErr?.message || qualErr);
    }
  }

  return { action: 'created', leadId: inserted?.id || null };
}
