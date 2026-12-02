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
  metaCtx?: { campaignName?: string | null; adName?: string | null; formName?: string | null; platform?: string | null },
): NormalizedMetaDirectLead {
  const metaRawFields: Record<string, string> = {};
  const fieldEntries: Array<{ keyNorm: string; label: string; value: string }> = [];

  for (const field of Array.isArray(leadData?.field_data) ? leadData.field_data : []) {
    const label = String(field?.name || '').trim();
    const val = Array.isArray(field?.values)
      ? field.values.map((v: any) => String(v ?? '').trim()).filter(Boolean).join(', ')
      : String(field?.value ?? '').trim();
    if (!label || !val) continue;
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
 * Strictly matches ONLY records registered with `intake_mode === 'crm_direct'`.
 * - Shared-budget ads (`match_scope === 'ad_only'`) match ONLY by exact `ad_id`
 *   so external agency ads in the same Meta campaign stay isolated on Google Sheets.
 * - Standalone CRM campaigns (`match_scope === 'campaign'` or null) match by `ad_id`
 *   or `campaign_id`.
 * - NEVER falls back to `form_id` when `campaign_id` or `ad_id` was supplied.
 */
export function matchesCrmDirectCampaign(
  crmCampaigns: any[],
  incoming: DirectMetaCampaignMatchInput,
): any | null {
  if (!Array.isArray(crmCampaigns) || crmCampaigns.length === 0) return null;
  const directRows = crmCampaigns.filter((c) => c && c.intake_mode === 'crm_direct');
  if (directRows.length === 0) return null;

  const incCampId = String(incoming?.campaign_id || '').trim();
  const incAdId = String(incoming?.ad_id || '').trim();
  const incFormId = String(incoming?.form_id || '').trim();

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

  // 3. Only allow form_id fallback when Meta did not supply campaign_id or ad_id at all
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
  },
): Promise<{
  action: 'created' | 'existing_noted' | 'already_synced' | 'invalid';
  leadId?: string | null;
  reason?: string;
}> {
  const { companyId, supabaseUrl, serviceRoleKey, sheetsSecret, leadData, platform, matchedCrmCampaign } = params;
  const now = new Date();
  const nowIso = now.toISOString();
  const leadgenId = String(leadData?.id || leadData?.leadgen_id || '').trim();

  const metaCtx = {
    campaignName: String(leadData?.campaign_name || matchedCrmCampaign?.campaign_name || '').trim() || null,
    adName: String(leadData?.ad_name || '').trim() || null,
    formName: String(matchedCrmCampaign?.form_name || '').trim() || null,
    formId: String(leadData?.form_id || matchedCrmCampaign?.form_id || '').trim() || null,
    platform,
    syncedAt: nowIso,
  };

  const norm = normalizeMetaDirectLead(leadData, metaCtx);
  if (!norm.phoneMatchKey && !norm.email) {
    return { action: 'invalid', reason: 'Lead sin teléfono ni correo válido' };
  }

  // 1) Deduplicate by Meta leadgen_id first
  if (leadgenId) {
    const { data: exactIdHit } = await supabase
      .from('leads')
      .select('id')
      .eq('company_id', companyId)
      .eq('raw_meta_payload->>meta_leadgen_id', leadgenId)
      .maybeSingle();

    if (exactIdHit?.id) {
      return { action: 'already_synced', leadId: exactIdHit.id };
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
      .select('id, name, phone, email, status, assigned_to, next_action_notes, raw_meta_payload, updated_at')
      .eq('company_id', companyId)
      .or(`phone.ilike.%${norm.phoneMatchKey},phone.ilike.%${tail4}`)
      .limit(20);
    pushCandidates(phoneHits);
  }
  if (norm.email) {
    const { data: emailHits } = await supabase
      .from('leads')
      .select('id, name, phone, email, status, assigned_to, next_action_notes, raw_meta_payload, updated_at')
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
      return { action: 'already_synced', leadId: existing.id };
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
