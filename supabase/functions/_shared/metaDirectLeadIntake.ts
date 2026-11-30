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
  improvementArea: string;
  urgency: string;
  volume: string;
  currentMethod: string;
  comments: string;
  priority: 'very_high' | 'high' | 'medium';
  rawFields: Record<string, string>;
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
  const rawFields: Record<string, string> = {};
  const fieldEntries: Array<{ keyNorm: string; label: string; value: string }> = [];

  for (const field of Array.isArray(leadData?.field_data) ? leadData.field_data : []) {
    const label = String(field?.name || '').trim();
    const val = Array.isArray(field?.values)
      ? field.values.map((v: any) => String(v ?? '').trim()).filter(Boolean).join(', ')
      : String(field?.value ?? '').trim();
    if (!label || !val) continue;
    rawFields[label] = val;
    fieldEntries.push({ keyNorm: normKey(label), label, value: val });
  }

  const pickByPatterns = (patterns: string[]): string => {
    for (const pat of patterns) {
      const pNorm = normKey(pat);
      const exact = fieldEntries.find((f) => f.keyNorm === pNorm);
      if (exact) return exact.value;
    }
    for (const pat of patterns) {
      const pNorm = normKey(pat);
      const partial = fieldEntries.find((f) => f.keyNorm.includes(pNorm));
      if (partial) return partial.value;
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
  const improvementArea = pickByPatterns([
    'punto de mejora',
    'area de mejora',
    'principal punto',
    'necesidad',
    'problema',
    'objetivo',
  ]);
  const urgency = pickByPatterns(['urgencia de proyecto', 'urgencia', 'plazo', 'cuando']);
  const volume = pickByPatterns(['facturas anual', 'facturas anuales', 'volumen', 'empleados', 'tamano']);
  const currentMethod = pickByPatterns(['metodo de gestion actual', 'metodo actual', 'sistema actual']);
  const comments = pickByPatterns(['comentarios', 'notas', 'mensaje', 'detalles']);

  const phone = normalizeMetaPhone(phoneRaw);
  const email = normalizeMetaEmail(emailRaw);
  const companyName = companyNameRaw || null;
  const composedName = fullName || `${firstName} ${lastName}`.trim() || companyName || phone.display || 'Lead Meta Ads';

  if (improvementArea && !rawFields['PUNTO DE MEJORA']) rawFields['PUNTO DE MEJORA'] = improvementArea;
  if (role && !rawFields['CARGO']) rawFields['CARGO'] = role;
  if (urgency && !rawFields['URGENCIA DE PROYECTO']) rawFields['URGENCIA DE PROYECTO'] = urgency;
  if (volume && !rawFields['FACTURAS ANUAL']) rawFields['FACTURAS ANUAL'] = volume;
  if (currentMethod && !rawFields['METODO DE GESTION ACTUAL']) {
    rawFields['METODO DE GESTION ACTUAL'] = currentMethod;
  }
  const adContextLabel = String(leadData?.ad_name || metaCtx?.adName || leadData?.campaign_name || metaCtx?.campaignName || '').trim();
  if (adContextLabel && !rawFields['ANUNCIO DE CONVERSION']) {
    rawFields['ANUNCIO DE CONVERSION'] = adContextLabel;
  }

  let priority: 'very_high' | 'high' | 'medium' = 'medium';
  if (/inmediat|urgente|hoy|lo\s+antes\s+posible|esta\s+semana/i.test(urgency)) {
    priority = 'very_high';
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
    improvementArea,
    urgency,
    volume,
    currentMethod,
    comments,
    priority,
    rawFields,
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
  const lines = [
    'Entrada directa Meta Ads → Arias CRM (sin Google Sheet)',
    metaCtx?.campaignName ? `Campaña: ${metaCtx.campaignName}` : '',
    metaCtx?.adName ? `Anuncio: ${metaCtx.adName}` : '',
    metaCtx?.formName || metaCtx?.formId
      ? `Formulario: ${metaCtx?.formName || metaCtx?.formId}`
      : '',
    norm.role ? `Cargo: ${norm.role}` : '',
    norm.improvementArea ? `Punto de Mejora: ${norm.improvementArea}` : '',
    norm.volume ? `Facturas anuales: ${norm.volume}` : '',
    norm.currentMethod ? `Método actual: ${norm.currentMethod}` : '',
    norm.urgency ? `Urgencia: ${norm.urgency}` : '',
    norm.comments ? `Comentarios: ${norm.comments}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildDirectMetaAiMemoryFacts(
  norm: NormalizedMetaDirectLead,
  metaCtx?: { campaignName?: string | null; adName?: string | null; syncedAt?: string },
): Record<string, unknown> {
  return {
    source: 'meta_direct',
    leadgen_id: norm.leadgenId || null,
    campaign_name: metaCtx?.campaignName || null,
    ad_name: metaCtx?.adName || null,
    role: norm.role || null,
    improvement_area: norm.improvementArea || null,
    urgency: norm.urgency || null,
    annual_volume: norm.volume || null,
    current_method: norm.currentMethod || null,
    comments: norm.comments || null,
    synced_at: metaCtx?.syncedAt || new Date().toISOString(),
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

  // 2) Deduplicate by phone tail or lowercase email
  const candidates: any[] = [];
  if (norm.phoneMatchKey) {
    const { data: phoneHits } = await supabase
      .from('leads')
      .select('id, name, phone, email, status, assigned_to, next_action_notes, raw_meta_payload, updated_at')
      .eq('company_id', companyId)
      .ilike('phone', `%${norm.phoneMatchKey}`)
      .limit(10);
    if (phoneHits) candidates.push(...phoneHits);
  }
  if (candidates.length === 0 && norm.email) {
    const { data: emailHits } = await supabase
      .from('leads')
      .select('id, name, phone, email, status, assigned_to, next_action_notes, raw_meta_payload, updated_at')
      .eq('company_id', companyId)
      .ilike('email', norm.email)
      .limit(10);
    if (emailHits) candidates.push(...emailHits);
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
              fields: norm.rawFields,
            },
          ],
        },
        updated_at: nowIso,
      })
      .eq('id', existing.id);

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

  // 3) Resolve interested product from company's active lead_products
  let interestedProductId: string | null = null;
  try {
    const { data: products } = await supabase
      .from('lead_products')
      .select('id, name')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .limit(20);

    if (Array.isArray(products) && products.length > 0) {
      const haystack = normKey(
        `${metaCtx.campaignName || ''} ${metaCtx.adName || ''} ${norm.improvementArea} ${Object.values(norm.rawFields).join(' ')}`,
      );
      const hit = products.find((p: any) => p?.name && haystack.includes(normKey(p.name)));
      interestedProductId = hit?.id || products[0]?.id || null;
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
    interested_product_id: interestedProductId,
    meta_campaign_name: metaCtx.campaignName,
    next_action_notes: notesText,
    notes: notesText,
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
      synced_at: nowIso,
    },
    created_at: nowIso,
  };

  const { data: inserted, error: insErr } = await supabase
    .from('leads')
    .insert(insertRow)
    .select('id')
    .single();

  if (insErr) throw insErr;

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
