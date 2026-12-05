import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  DEFAULT_META_CAPI_STAGE_MAP,
  aggregateMetaInsights,
  buildAiCampaignContext,
  buildCampaignEntityBreakdown,
  buildCarouselChildAttachments,
  buildDeterministicCapiEventId,
  buildGuardrailWhatsAppText,
  buildMetaAdSetTargeting,
  buildMetaAdsRecommendations,
  buildMetaCapiEventPayload,
  buildMetaLeadFormQuestions,
  buildStandardizedCampaignName,
  buildZeroSpendCampaignPoints,
  canManageMetaAdsRole,
  classifyLeadOrigin,
  classifyLeadPipelineStage,
  classifyWonCohort,
  computeCapiRetryDelayMinutes,
  computeDateRangePreset,
  computeLeadQualityBreakdown,
  computePctDelta,
  computePreviousDateRange,
  computeRoiMetrics,
  enrichAndRankCampaigns,
  escapeHtml,
  evaluateCampaignGuardrails,
  extractCampaignPrimaryResult,
  extractLeadFormsFromAds,
  extractMetaLeadCount,
  extractMetaLinkClicks,
  filterLibraryMediaByPage,
  formatMetaGraphError,
  isCampaignVisibleToAgency,
  isMetaLeadgenTosError,
  isMetaObjectSpendCapable,
  isMetaScheduleExpired,
  isSharedBudgetCampaignRisky,
  maskSecretTokenHint,
  normalizeAdAccountId,
  normalizeCampaignStatus,
  normalizeMetaDatasetId,
  normalizeMetaFormQuestions,
  normalizeWhatsAppDigits,
  parseDataUrlToBase64,
  resolveEffectiveCampaignBudget,
  resolveWonDealAmount,
  sanitizeAgencyInsightsResponse,
  sanitizeCampaignDetailForAgency,
  sanitizeMetaCapiStageMap,
  validateAgencyDailyBudgetCap,
  validateEntityBudgetEdit,
  validateRecommendationActionRequest,
  type AdLevelCrmLeadInput,
  type CampaignBreakdownBundle,
  type CampaignTodayMetrics,
  type CrmAttributionLeadInput,
  type ExtractedLeadFormOption,
  type LeadQualityLeadInput,
  type MetaNativeRecommendationLike,
  type SocialAgencyScope,
} from './helpers.ts';
import {
  ingestDirectMetaLead,
  isExclusiveCrmDirectForm,
  matchesCrmDirectCampaign,
  repairLegacyMetaOptionLeads,
} from '../_shared/metaDirectLeadIntake.ts';

const META_API_VERSION = 'v22.0';
const DEFAULT_TZ = 'America/El_Salvador';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface AuthContext {
  userId: string;
  companyId: string | null;
  isPlatformAdmin: boolean;
  role: string;
  isCompanyMetaAdmin: boolean;
  canManageMetaAds: boolean;
  isAgencyScoped: boolean;
  agencyScope: SocialAgencyScope | null;
  fullName: string | null;
}

async function resolveAgencyScopeForCompany(
  supabase: any,
  companyId: string,
  userId: string,
): Promise<SocialAgencyScope | null> {
  try {
    const { data: row, error } = await supabase
      .from('social_agency_access')
      .select('*')
      .eq('company_id', companyId)
      .eq('user_id', userId)
      .eq('enabled', true)
      .maybeSingle();

    if (error || !row || !row.enabled) return null;

    const [{ data: ownedRows }, { data: accRows }] = await Promise.all([
      supabase
        .from('meta_crm_campaigns')
        .select('campaign_id')
        .eq('company_id', companyId)
        .eq('created_by', userId)
        .limit(500),
      Array.isArray(row.allowed_account_ids) && row.allowed_account_ids.length > 0
        ? supabase
            .from('social_accounts')
            .select('id, account_id, metadata')
            .eq('company_id', companyId)
            .in('id', row.allowed_account_ids)
        : Promise.resolve({ data: [] }),
    ]);

    const derivedPageIds = new Set<string>(
      (Array.isArray(row.allowed_page_ids) ? row.allowed_page_ids : [])
        .map((v: any) => String(v || '').trim())
        .filter(Boolean),
    );
    for (const acc of accRows || []) {
      const pid = String(acc?.metadata?.page_id || acc?.account_id || '').trim();
      if (pid) derivedPageIds.add(pid);
    }

    const ownedCampaignIds = [
      ...new Set(
        (ownedRows || [])
          .map((r: any) => String(r?.campaign_id || '').trim())
          .filter(Boolean),
      ),
    ];
    const assignedCampaignIds = [
      ...new Set(
        (Array.isArray(row.assigned_campaign_ids) ? row.assigned_campaign_ids : [])
          .map((v: any) => String(v || '').trim())
          .filter(Boolean),
      ),
    ];
    const rawCap = Number(row.max_daily_budget_usd);

    return {
      enabled: true,
      user_id: userId,
      company_id: companyId,
      can_planning: Boolean(row.can_planning),
      can_publish: Boolean(row.can_publish),
      can_meta_ads: Boolean(row.can_meta_ads),
      publish_requires_approval: Boolean(row.publish_requires_approval),
      allowed_account_ids: (Array.isArray(row.allowed_account_ids) ? row.allowed_account_ids : []).map(String),
      allowed_page_ids: [...derivedPageIds],
      campaign_scope: row.campaign_scope === 'all_account' ? 'all_account' : 'own_and_assigned',
      assigned_campaign_ids: assignedCampaignIds,
      owned_campaign_ids: ownedCampaignIds,
      max_daily_budget_usd: Number.isFinite(rawCap) && rawCap >= 2 ? Number(rawCap.toFixed(2)) : null,
    };
  } catch {
    return null;
  }
}

async function resolveAuth(
  req: Request,
  supabase: any,
): Promise<{ auth: AuthContext | null; reason: string | null }> {
  const authHeader = req.headers.get('Authorization') || req.headers.get('authorization') || '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!bearer) return { auth: null, reason: 'missing_bearer' };
  if (bearer.startsWith('sb_publishable_')) {
    return { auth: null, reason: 'anon_publishable_key_sent' };
  }

  const { data: userData, error } = await supabase.auth.getUser(bearer);
  if (error || !userData?.user) {
    console.warn('[meta-ads-insights] resolveAuth getUser failed:', error?.message || 'no_user');
    return { auth: null, reason: `jwt_invalid:${String(error?.message || 'no_user').slice(0, 80)}` };
  }

  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('id, company_id, role, is_active, is_platform_owner, full_name, email')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr || !profile) {
    console.warn('[meta-ads-insights] resolveAuth profile lookup failed:', profErr?.message || 'not_found');
    return { auth: null, reason: `profile_missing:${String(profErr?.message || 'not_found').slice(0, 80)}` };
  }
  if (profile.is_active === false) {
    return { auth: null, reason: 'profile_inactive' };
  }
  const isCompanyMetaAdmin = canManageMetaAdsRole(profile.role, profile.is_platform_owner);
  return {
    auth: {
      userId: profile.id,
      companyId: profile.company_id || null,
      isPlatformAdmin: profile.role === 'super_admin' || profile.is_platform_owner === true,
      role: String(profile.role || ''),
      isCompanyMetaAdmin,
      canManageMetaAds: isCompanyMetaAdmin,
      isAgencyScoped: false,
      agencyScope: null,
      fullName: String(profile.full_name || profile.email || '').trim() || null,
    },
    reason: null,
  };
}

function forbiddenAgencyScope(msg = 'No tienes acceso a este recurso en Modo Agencia.') {
  return json({ ok: false, agency_restricted: true, error: msg }, 403);
}

function forbiddenNonAdmin() {
  return json(
    {
      ok: false,
      needs_admin: true,
      error: 'Solo un administrador de la empresa puede cambiar campañas o reglas de protección de Meta Ads.',
    },
    403,
  );
}

// ── Cron shared-secret verification (x-cron-secret) ──────────────────────────
// The secret lives only inside Postgres (private schema) and is verified via a
// service_role-only RPC — it never appears in git or in client code.
let cachedValidCronSecret: string | null = null;
let cachedCronSecretAt = 0;
const CRON_SECRET_CACHE_TTL_MS = 5 * 60 * 1000;

async function isValidCronRequest(req: Request, supabase: any): Promise<boolean> {
  const provided = String(req.headers.get('x-cron-secret') || '').trim();
  if (!provided || provided.length < 32) return false;
  if (
    cachedValidCronSecret &&
    Date.now() - cachedCronSecretAt < CRON_SECRET_CACHE_TTL_MS &&
    cachedValidCronSecret.length === provided.length
  ) {
    let diff = 0;
    for (let i = 0; i < provided.length; i++) {
      diff |= cachedValidCronSecret.charCodeAt(i) ^ provided.charCodeAt(i);
    }
    if (diff === 0) return true;
  }
  const { data, error } = await supabase.rpc('verify_meta_ads_cron_secret', { p_secret: provided });
  if (error) {
    console.error('[meta-ads-insights] cron secret verify error:', error.message);
    return false;
  }
  if (data === true) {
    cachedValidCronSecret = provided;
    cachedCronSecretAt = Date.now();
    return true;
  }
  return false;
}

const ADMIN_ONLY_META_ACTIONS = new Set([
  'connect_token',
  'exchange_oauth',
  'disconnect',
  'generate_ai_campaign_proposal',
  'toggle_campaign_status',
  'toggle_entity_status',
  'update_entity_budget',
  'apply_recommendation',
  'restore_recommendation',
  'save_guardrail_rule',
  'run_guardrail_check_now',
  'send_guardrail_test_alert',
  'get_guardrail_test_alert_status',
  'acknowledge_guardrail_event',
  'create_meta_campaign',
  'create_meta_adset',
  'create_lead_form',
  'sync_crm_campaign_leads',
  'list_capi_datasets',
  'create_capi_dataset',
  'save_capi_config',
  'send_capi_test_event',
  'backfill_capi_events',
  'dispatch_capi_queue_now',
]);

// Actions strictly reserved for Company Admins / Super Admins (NEVER accessible in Agency Mode)
const COMPANY_ADMIN_ONLY_META_ACTIONS = new Set([
  'connect_token',
  'exchange_oauth',
  'disconnect',
  'save_guardrail_rule',
  'run_guardrail_check_now',
  'send_guardrail_test_alert',
  'get_guardrail_test_alert_status',
  'acknowledge_guardrail_event',
  'get_guardrails',
  'get_capi_config',
  'list_capi_datasets',
  'create_capi_dataset',
  'save_capi_config',
  'send_capi_test_event',
  'backfill_capi_events',
  'dispatch_capi_queue_now',
]);

const ALLOWED_OAUTH_REDIRECT_URIS = new Set([
  'https://ariascrm.com/integrations/meta/callback',
  'https://www.ariascrm.com/integrations/meta/callback',
  'http://localhost:5173/integrations/meta/callback',
  'http://127.0.0.1:5173/integrations/meta/callback',
]);

function isSafeImageFetchUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.arpa') ||
      !host.includes('.') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const CACHE_INVALIDATING_META_ACTIONS = new Set([
  'connect_token',
  'exchange_oauth',
  'disconnect',
  'toggle_campaign_status',
  'toggle_entity_status',
  'update_entity_budget',
  'apply_recommendation',
  'restore_recommendation',
  'save_guardrail_rule',
  'run_guardrail_check_now',
  'acknowledge_guardrail_event',
  'create_meta_campaign',
  'create_meta_adset',
  'sync_crm_campaign_leads',
  'save_capi_config',
  'send_capi_test_event',
  'backfill_capi_events',
  'dispatch_capi_queue_now',
]);

async function invalidateInsightsCache(supabase: any, companyId: string) {
  try {
    await supabase.from('meta_ads_insights_cache').delete().eq('company_id', companyId);
  } catch {
    // non-blocking
  }
}

async function fetchMetaGraphPaginated(
  initialUrl: string,
  opts: { maxPages?: number; timeoutMs?: number } = {},
): Promise<{ ok: boolean; status: number; data: any[]; lastError?: any }> {
  const maxPages = Math.max(1, Math.min(8, opts.maxPages ?? 5));
  const timeoutMs = opts.timeoutMs ?? 12000;
  const allRows: any[] = [];
  let nextUrl: string | null = initialUrl;
  let lastStatus = 200;

  for (let page = 0; page < maxPages && nextUrl; page++) {
    const res = await fetchJsonWithTimeout(nextUrl, timeoutMs);
    lastStatus = res.status;
    if (!res.ok || res.data?.error) {
      if (page === 0) return { ok: false, status: res.status, data: [], lastError: res.data?.error };
      break;
    }
    if (Array.isArray(res.data?.data)) {
      allRows.push(...res.data.data);
    }
    nextUrl = typeof res.data?.paging?.next === 'string' && res.data.paging.next.startsWith('https://graph.facebook.com/')
      ? res.data.paging.next
      : null;
  }
  return { ok: true, status: lastStatus, data: allRows };
}

async function recordMonitorHeartbeat(
  supabase: any,
  companyId: string,
  source: 'cron' | 'manual',
  result: { ok: boolean; checked_campaigns?: number; triggered_count?: number; paused_count?: number; error?: string | null },
) {
  const nowIso = new Date().toISOString();
  try {
    await supabase.from('meta_ads_monitor_heartbeats').upsert(
      {
        company_id: companyId,
        ...(source === 'cron' ? { last_cron_run_at: nowIso } : { last_manual_run_at: nowIso }),
        last_run_at: nowIso,
        last_source: source,
        last_status: result.ok ? 'ok' : 'error',
        last_error: result.ok ? null : String(result.error || 'Error desconocido').slice(0, 500),
        checked_campaigns: Number(result.checked_campaigns) || 0,
        triggered_count: Number(result.triggered_count) || 0,
        paused_count: Number(result.paused_count) || 0,
        updated_at: nowIso,
      },
      { onConflict: 'company_id' },
    );
  } catch (err: any) {
    console.error('[meta-ads-insights] heartbeat upsert failed:', err?.message || err);
  }
}

function canAccessCompany(auth: AuthContext, targetCompanyId: string | null | undefined): boolean {
  if (!targetCompanyId) return false;
  if (auth.isPlatformAdmin) return true;
  return Boolean(auth.companyId && auth.companyId === targetCompanyId);
}

function isMetaOrSheetsLead(lead: any): boolean {
  const src = String(lead?.source || '').toLowerCase();
  if (src.includes('facebook') || src.includes('meta') || src.includes('fb') || src.includes('sheet')) {
    return true;
  }
  const p = lead?.raw_meta_payload;
  if (p && typeof p === 'object') {
    const pSrc = String(p.source || '').toLowerCase();
    if (pSrc.includes('facebook') || pSrc.includes('meta') || pSrc.includes('sheet') || p.sheet_name) {
      return true;
    }
  }
  return false;
}

function toSvYmd(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return String(iso || '').slice(0, 10);
  }
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 12000, init?: RequestInit) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...(init || {}), signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function postMetaForm(url: string, params: Record<string, string>, timeoutMs = 20000) {
  return fetchJsonWithTimeout(url, timeoutMs, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function isMetaPermissionError(errObj: any): boolean {
  const code = Number(errObj?.code);
  const msg = String(errObj?.message || '').toLowerCase();
  return (
    code === 200 ||
    code === 10 ||
    code === 294 ||
    msg.includes('ads_management') ||
    msg.includes('permission') ||
    msg.includes('permiso')
  );
}

async function resolveActiveAdAccount(supabase: any, companyId: string, requestedAdAccountId?: string | null) {
  const { data: adAccounts } = await supabase
    .from('social_accounts')
    .select('id, account_id, account_name, display_name, access_token, is_default, metadata')
    .eq('company_id', companyId)
    .eq('platform', 'meta_ads')
    .eq('is_active', true)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true });

  if (!adAccounts || adAccounts.length === 0) return null;
  const normalizedReq = normalizeAdAccountId(requestedAdAccountId);
  return (normalizedReq && adAccounts.find((a: any) => a.account_id === normalizedReq)) || adAccounts[0];
}

// Tenant-isolated OpenAI key lookup: checks ONLY this company's row (never borrows another tenant's key!)
async function loadOpenAiKey(supabase: any, companyId: string): Promise<string> {
  const { data: own } = await supabase
    .from('marketing_integrations')
    .select('settings')
    .eq('company_id', companyId)
    .eq('provider', 'openai')
    .eq('is_active', true)
    .maybeSingle();

  if (own?.settings?.apiKey) return String(own.settings.apiKey).trim();
  return String(Deno.env.get('OPENAI_API_KEY') || '').trim();
}

async function upsertMetaAdAccounts(
  supabase: any,
  companyId: string,
  accessToken: string,
  accounts: any[],
  mode: 'token' | 'oauth',
  expiresAtIso: string | null,
) {
  const saved: any[] = [];
  for (const acc of accounts) {
    const fullId = normalizeAdAccountId(acc?.id || acc?.account_id);
    if (!fullId) continue;
    const accName = String(acc?.name || '').trim() || `Meta Ads ${fullId}`;
    const { data: upserted, error } = await supabase
      .from('social_accounts')
      .upsert(
        {
          company_id: companyId,
          platform: 'meta_ads',
          account_id: fullId,
          account_name: accName,
          display_name: accName,
          access_token: accessToken,
          token_expires_at: expiresAtIso,
          is_active: true,
          metadata: {
            ad_account_id: fullId,
            currency: acc?.currency || 'USD',
            account_status: acc?.account_status ?? 1,
            connection_mode: mode,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'company_id,platform,account_id' },
      )
      .select('id, company_id, platform, account_id, account_name, display_name, is_active, is_default, metadata')
      .single();

    if (!error && upserted) saved.push(upserted);
  }

  if (saved.length > 0) {
    const { data: existingDefault } = await supabase
      .from('social_accounts')
      .select('id')
      .eq('company_id', companyId)
      .eq('platform', 'meta_ads')
      .eq('is_active', true)
      .eq('is_default', true)
      .maybeSingle();
    if (!existingDefault) {
      await supabase.from('social_accounts').update({ is_default: true }).eq('id', saved[0].id);
      saved[0].is_default = true;
    }
  }

  return saved;
}

async function resolvePageAccessTokenForCompany(
  supabase: any,
  companyId: string,
  pageId: string,
  fallbackAccountToken: string,
): Promise<string> {
  const { data: fbRows } = await supabase
    .from('social_accounts')
    .select('account_id, access_token, metadata')
    .eq('company_id', companyId)
    .eq('platform', 'facebook')
    .eq('is_active', true);

  const dbMatch = (fbRows || []).find(
    (r: any) => String(r?.account_id || '') === pageId || String(r?.metadata?.page_id || '') === pageId,
  );

  const pageTokRes = await fetchJsonWithTimeout(
    `https://graph.facebook.com/${META_API_VERSION}/${pageId}?fields=access_token&access_token=${encodeURIComponent(fallbackAccountToken)}`,
  );
  if (pageTokRes.ok && pageTokRes.data?.access_token) {
    return String(pageTokRes.data.access_token);
  }
  return String(dbMatch?.access_token || fallbackAccountToken || '').trim();
}

async function syncCompanyCrmDirectLeads(params: {
  supabase: any;
  supabaseUrl: string;
  serviceKey: string;
  companyId: string;
  adAccountId?: string | null;
}) {
  const { supabase, supabaseUrl, serviceKey, companyId, adAccountId } = params;
  const sheetsSecret = String(Deno.env.get('SHEETS_SYNC_SECRET') || '').trim();
  const normalizedAccId = normalizeAdAccountId(adAccountId);

  let q = supabase
    .from('meta_crm_campaigns')
    .select('*')
    .eq('company_id', companyId)
    .eq('intake_mode', 'crm_direct')
    .order('created_at', { ascending: false })
    .limit(40);
  if (normalizedAccId) q = q.eq('ad_account_id', normalizedAccId);

  const { data: campaigns, error: campErr } = await q;
  if (campErr) throw campErr;
  if (!campaigns || campaigns.length === 0) {
    return {
      ok: true,
      campaigns_checked: 0,
      created: 0,
      existing: 0,
      skipped: 0,
      needs_leads_permission: false,
      error_hint: null,
    };
  }

  const { data: accRows } = await supabase
    .from('social_accounts')
    .select('platform, account_id, access_token, is_default, metadata')
    .eq('company_id', companyId)
    .in('platform', ['meta_ads', 'facebook'])
    .eq('is_active', true)
    .order('is_default', { ascending: false });

  let created = 0;
  let existing = 0;
  let repaired = 0;
  let skipped = 0;
  let needsLeadsPermission = false;
  let errorHint: string | null = null;
  const pageTokenCache = new Map<string, string>();
  const formOptionMapCache = new Map<string, Record<string, string>>();
  const allCompanyTokens = new Set<string>();
  const exclusiveFormsToPoll = new Map<string, { camp: any; tokens: string[] }>();

  for (const camp of campaigns) {
    const targetId = String(camp.ad_id || camp.form_id || '').trim();
    if (!targetId) continue;

    const fbRow = (accRows || []).find(
      (r: any) =>
        r.platform === 'facebook' &&
        (String(r.account_id || '') === camp.page_id || String(r.metadata?.page_id || '') === camp.page_id),
    );
    const adAccRow = (accRows || []).find(
      (r: any) => r.platform === 'meta_ads' && String(r.account_id || '') === camp.ad_account_id,
    );
    const defaultAdAcc = (accRows || []).find((r: any) => r.platform === 'meta_ads');
    const primaryAdToken = String(adAccRow?.access_token || defaultAdAcc?.access_token || '').trim();
    const pageKey = String(camp.page_id || '').trim();
    let freshPageToken = '';
    if (pageKey && primaryAdToken) {
      if (pageTokenCache.has(pageKey)) {
        freshPageToken = pageTokenCache.get(pageKey) || '';
      } else {
        freshPageToken = await resolvePageAccessTokenForCompany(supabase, companyId, pageKey, primaryAdToken);
        pageTokenCache.set(pageKey, freshPageToken);
      }
    }

    const tokens = [...new Set([
      freshPageToken,
      adAccRow?.access_token,
      defaultAdAcc?.access_token,
      fbRow?.access_token,
      companyId === PLATFORM_OWNER_COMPANY_ID ? Deno.env.get('META_PAGE_ACCESS_TOKEN') : '',
    ].map((t) => String(t || '').trim()).filter(Boolean))];

    if (tokens.length === 0) continue;
    for (const tok of tokens) allCompanyTokens.add(tok);

    if (isExclusiveCrmDirectForm(camp)) {
      const fKey = String(camp.form_id || '').trim();
      if (fKey && !exclusiveFormsToPoll.has(fKey)) {
        exclusiveFormsToPoll.set(fKey, { camp, tokens });
      }
    }

    let leadsList: any[] | null = null;
    let fetchedByAdId = Boolean(camp.ad_id && String(camp.ad_id).trim() === targetId);
    for (const tok of tokens) {
      const candidateTargets: Array<{ url: string; byAdId: boolean }> =
        camp.match_scope === 'ad_only' && camp.ad_id
          ? [
              {
                url: `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(String(camp.ad_id).trim())}/leads?fields=id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,platform&limit=100&access_token=${encodeURIComponent(tok)}`,
                byAdId: true,
              },
              ...(camp.form_id
                ? [
                    {
                      url: `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(String(camp.form_id).trim())}/leads?fields=id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,platform&limit=100&access_token=${encodeURIComponent(tok)}`,
                      byAdId: false,
                    },
                  ]
                : []),
            ]
          : [
              {
                url: `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(targetId)}/leads?fields=id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,platform&limit=100&access_token=${encodeURIComponent(tok)}`,
                byAdId: Boolean(camp.ad_id && targetId === String(camp.ad_id).trim()),
              },
            ];

      for (const target of candidateTargets) {
        const res = await fetchMetaGraphPaginated(target.url, { maxPages: 4, timeoutMs: 10000 });
        if (res.ok) {
          leadsList = res.data;
          fetchedByAdId = target.byAdId;
          break;
        }
        const errObj = res.lastError;
        if (isMetaPermissionError(errObj) || /leads_retrieval|pages_manage_ads/i.test(String(errObj?.message || ''))) {
          needsLeadsPermission = true;
          errorHint = formatMetaGraphError(
            errObj,
            'Tu Token Permanente de Meta Ads necesita habilitar los permisos leads_retrieval y pages_manage_ads para sincronizar leads directo.',
          );
        }
      }
      if (leadsList) break;
    }

    if (!leadsList) continue;

    let createdForCampaign = 0;
    for (const leadRow of leadsList) {
      const matched = matchesCrmDirectCampaign([camp], {
        campaign_id: leadRow?.campaign_id || (fetchedByAdId ? camp.campaign_id : null),
        ad_id: leadRow?.ad_id || (fetchedByAdId ? camp.ad_id : null),
        form_id: leadRow?.form_id || camp.form_id,
      });
      if (!matched) {
        skipped++;
        continue;
      }

      const isIg =
        String(leadRow?.platform || '').toLowerCase().includes('ig') ||
        String(leadRow?.platform || '').toLowerCase().includes('instagram');

      const out = await ingestDirectMetaLead(supabase, {
        companyId,
        supabaseUrl,
        serviceRoleKey: serviceKey,
        sheetsSecret,
        leadData: leadRow,
        platform: isIg ? 'instagram' : 'facebook',
        matchedCrmCampaign: camp,
        metaTokens: tokens,
        formOptionMapCache,
      });

      if (out.action === 'created') {
        created++;
        createdForCampaign++;
      } else if (out.action === 'existing_noted') {
        existing++;
      } else if (out.action === 'repaired') {
        repaired++;
      }
    }

    await supabase
      .from('meta_crm_campaigns')
      .update({
        last_lead_sync_at: new Date().toISOString(),
        ...(createdForCampaign > 0
          ? { leads_synced_count: (Number(camp.leads_synced_count) || 0) + createdForCampaign }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', camp.id);
  }

  // Hybrid Direct+Sheet safety sweep: poll every exclusive CRM-Direct form directly
  // so leads submitted on external/agency campaigns reusing a CRM-Direct form never slip through.
  for (const [formId, { camp, tokens }] of exclusiveFormsToPoll.entries()) {
    let formLeads: any[] | null = null;
    for (const tok of tokens) {
      const url = `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(formId)}/leads?fields=id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,platform&limit=100&access_token=${encodeURIComponent(tok)}`;
      const res = await fetchMetaGraphPaginated(url, { maxPages: 4, timeoutMs: 10000 });
      if (res.ok) {
        formLeads = res.data;
        break;
      }
    }
    if (!formLeads || formLeads.length === 0) continue;

    for (const leadRow of formLeads) {
      const matched = matchesCrmDirectCampaign(campaigns, {
        campaign_id: leadRow?.campaign_id || null,
        ad_id: leadRow?.ad_id || null,
        form_id: leadRow?.form_id || formId,
      });
      if (!matched) {
        skipped++;
        continue;
      }
      const isIg =
        String(leadRow?.platform || '').toLowerCase().includes('ig') ||
        String(leadRow?.platform || '').toLowerCase().includes('instagram');

      const out = await ingestDirectMetaLead(supabase, {
        companyId,
        supabaseUrl,
        serviceRoleKey: serviceKey,
        sheetsSecret,
        leadData: { ...leadRow, form_id: leadRow?.form_id || formId },
        platform: isIg ? 'instagram' : 'facebook',
        matchedCrmCampaign: matched || camp,
        metaTokens: tokens,
        formOptionMapCache,
      });

      if (out.action === 'created') {
        created++;
      } else if (out.action === 'existing_noted') {
        existing++;
      } else if (out.action === 'repaired') {
        repaired++;
      }
    }
  }

  // Self-heal any older leads in this company that still hold raw Meta *_opt_N option codes
  repaired += await repairLegacyMetaOptionLeads(supabase, {
    companyId,
    tokens: [...allCompanyTokens],
    formOptionMapCache,
  });

  return {
    ok: true,
    campaigns_checked: campaigns.length,
    created,
    existing,
    repaired,
    skipped,
    needs_leads_permission: needsLeadsPermission,
    error_hint: errorHint,
  };
}

const PLATFORM_OWNER_COMPANY_ID = '7a582ba5-f7d0-4ae3-9985-35788deb1c30';

async function resolveResendConfig(supabase: any, companyId: string) {
  const { data: tenantResend } = await supabase
    .from('marketing_integrations')
    .select('settings')
    .eq('company_id', companyId)
    .eq('provider', 'resend')
    .eq('is_active', true)
    .maybeSingle();

  if (tenantResend?.settings?.apiKey) return tenantResend.settings;

  const { data: platformResend } = await supabase
    .from('marketing_integrations')
    .select('settings')
    .eq('company_id', PLATFORM_OWNER_COMPANY_ID)
    .eq('provider', 'resend')
    .eq('is_active', true)
    .maybeSingle();

  return platformResend?.settings || null;
}

async function sendGuardrailEmailAlert(
  supabase: any,
  companyId: string,
  preferredEmail: string | null | undefined,
  eventPayload: {
    campaignName: string;
    ruleTriggered: string;
    reason: string;
    actionTaken: string;
    verifiedStatus: string | null;
    todaySpend: number;
    todayLeads: number;
    todayCpl: number | null;
  },
): Promise<boolean> {
  try {
    let recipient = String(preferredEmail || '').trim();
    if (!recipient) {
      const { data: adminProfiles } = await supabase
        .from('profiles')
        .select('email, role')
        .eq('company_id', companyId)
        .eq('is_active', true)
        .in('role', ['super_admin', 'company_admin', 'admin'])
        .limit(5);
      const picked = (adminProfiles || []).find((p: any) => p?.email);
      recipient = String(picked?.email || '').trim();
    }
    if (!recipient) return false;

    const resendCfg = await resolveResendConfig(supabase, companyId);
    if (!resendCfg?.apiKey) return false;

    const fromEmail = resendCfg.fromEmail || 'alertas@ariascrm.com';
    const fromName = resendCfg.fromName || 'Arias CRM · Protección Meta Ads';
    const statusLabel =
      eventPayload.actionTaken === 'auto_paused'
        ? `Auto-pausada en Meta (estado verificado: ${eventPayload.verifiedStatus || 'PAUSED'})`
        : eventPayload.actionTaken === 'pause_failed'
          ? 'NO se pudo pausar en Meta — revisa manualmente'
          : 'Alerta registrada (auto-pausa desactivada)';
    const safeStatus = escapeHtml(statusLabel);
    const safeCampaign = escapeHtml(eventPayload.campaignName);
    const safeReason = escapeHtml(eventPayload.reason);
    const safeSubjectCampaign = String(eventPayload.campaignName || '').replace(/[\r\n]+/g, ' ').slice(0, 120);

    const html = `<!DOCTYPE html><html lang="es"><body style="font-family:Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
        <div style="background:#991B2B;color:#ffffff;padding:18px 24px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;opacity:0.85;">ARIAS CRM · PROTECCIÓN META ADS</div>
          <h2 style="margin:6px 0 0;font-size:18px;">${safeStatus}</h2>
        </div>
        <div style="padding:22px 24px;font-size:14px;line-height:1.5;">
          <p style="margin:0 0 12px;"><strong>Campaña:</strong> ${safeCampaign}</p>
          <p style="margin:0 0 12px;"><strong>Motivo:</strong> ${safeReason}</p>
          <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
            <tr><td style="padding:6px 0;color:#475569;">Gasto hoy</td><td style="padding:6px 0;text-align:right;font-weight:700;">$${eventPayload.todaySpend.toFixed(2)} USD</td></tr>
            <tr><td style="padding:6px 0;color:#475569;">Leads hoy</td><td style="padding:6px 0;text-align:right;font-weight:700;">${eventPayload.todayLeads}</td></tr>
            <tr><td style="padding:6px 0;color:#475569;">CPL hoy</td><td style="padding:6px 0;text-align:right;font-weight:700;">${eventPayload.todayCpl !== null ? `$${eventPayload.todayCpl.toFixed(2)}` : 'Sin leads'}</td></tr>
          </table>
          <a href="https://www.ariascrm.com/marketing/planning" style="display:inline-block;background:#1D4ED8;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:700;font-size:13px;">Abrir Rendimiento comercial</a>
        </div>
      </div>
    </body></html>`;

    const mailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendCfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        to: [recipient],
        subject: `[Arias CRM] ${eventPayload.actionTaken === 'auto_paused' ? 'Campaña auto-pausada' : 'Alerta presupuesto Meta'}: ${safeSubjectCampaign}`,
        html,
      }),
    });
    return mailRes.ok;
  } catch {
    return false;
  }
}

async function resolveGuardrailWhatsAppNumber(
  supabase: any,
  companyId: string,
  preferredPhone: string | null | undefined,
): Promise<string> {
  const direct = normalizeWhatsAppDigits(preferredPhone);
  if (direct) return direct;
  const { data: adminProfiles } = await supabase
    .from('profiles')
    .select('phone, role, is_platform_owner')
    .eq('company_id', companyId)
    .eq('is_active', true)
    .in('role', ['super_admin', 'company_admin', 'admin'])
    .limit(10);
  for (const p of adminProfiles || []) {
    const d = normalizeWhatsAppDigits(p?.phone);
    if (d) return d;
  }
  return '';
}

async function resolveEvolutionInstanceName(supabase: any): Promise<string> {
  try {
    const { data } = await supabase
      .from('whatsapp_bridge_state')
      .select('value')
      .eq('key', 'evolution')
      .maybeSingle();
    const inst = String(data?.value?.instance || '').trim();
    if (inst && inst !== 'arias') return inst;
  } catch {
    // fallback below
  }
  return 'soporte';
}

/**
 * Queues a WhatsApp alert in whatsapp_outbox (delivered by the Evolution bridge).
 * Returns the outbox id when queued, or null with a reason.
 */
async function sendGuardrailWhatsAppAlert(
  supabase: any,
  companyId: string,
  preferredPhone: string | null | undefined,
  text: string,
): Promise<{ queued: boolean; outbox_id: string | null; number: string | null; reason: string | null }> {
  try {
    const digits = await resolveGuardrailWhatsAppNumber(supabase, companyId, preferredPhone);
    if (!digits) {
      return { queued: false, outbox_id: null, number: null, reason: 'Sin número de WhatsApp configurado (regla ni perfil admin).' };
    }
    const instance = await resolveEvolutionInstanceName(supabase);
    const { data, error } = await supabase
      .from('whatsapp_outbox')
      .insert({
        company_id: companyId,
        ticket_id: null,
        comment_id: null,
        instance,
        number: `${digits}@s.whatsapp.net`,
        kind: 'text',
        payload: { text: String(text || '').slice(0, 1500), source: 'meta_ads_guardrail' },
        status: 'pending',
      })
      .select('id')
      .single();
    if (error || !data?.id) {
      return { queued: false, outbox_id: null, number: digits, reason: error?.message || 'No se pudo encolar el WhatsApp.' };
    }
    return { queued: true, outbox_id: String(data.id), number: digits, reason: null };
  } catch (err: any) {
    return { queued: false, outbox_id: null, number: null, reason: err?.message || 'Error encolando WhatsApp.' };
  }
}

async function runGuardrailMonitorForCompany(params: {
  supabase: any;
  companyId: string;
  adAccountId?: string | null;
  dryRun?: boolean;
}) {
  const { supabase, companyId, adAccountId, dryRun = false } = params;

  const { data: rulesRows } = await supabase
    .from('meta_ads_guardrail_rules')
    .select('*')
    .eq('company_id', companyId);

  const defaultRule = (rulesRows || []).find((r: any) => !r.campaign_id) || {
    enabled: true,
    max_daily_spend_usd: null,
    daily_budget_tolerance_pct: 120,
    max_cpl_usd: 18,
    min_spend_for_cpl_usd: 20,
    block_lifetime_end_rush: true,
    lifetime_rush_daily_cap_usd: 35,
    auto_pause_enabled: true,
    notify_email: null,
    notify_whatsapp_phone: null,
  };

  const ruleByCampaign = new Map<string, any>();
  for (const r of rulesRows || []) {
    if (r?.campaign_id) ruleByCampaign.set(String(r.campaign_id), r);
  }

  let accQuery = supabase
    .from('social_accounts')
    .select('id, account_id, account_name, display_name, access_token, is_default')
    .eq('company_id', companyId)
    .eq('platform', 'meta_ads')
    .eq('is_active', true)
    .order('is_default', { ascending: false });

  if (adAccountId) {
    accQuery = accQuery.eq('account_id', normalizeAdAccountId(adAccountId));
  }

  const { data: adAccounts } = await accQuery;
  if (!adAccounts || adAccounts.length === 0) {
    return {
      ok: true,
      checked_campaigns: 0,
      triggered_count: 0,
      paused_count: 0,
      results: [],
    };
  }

  const { data: crmCampaignRows } = await supabase
    .from('meta_crm_campaigns')
    .select('campaign_id, daily_budget_usd')
    .eq('company_id', companyId)
    .not('daily_budget_usd', 'is', null);

  const crmBudgetByCamp = new Map<string, number>();
  for (const row of crmCampaignRows || []) {
    const val = Number(row?.daily_budget_usd);
    if (row?.campaign_id && Number.isFinite(val) && val > 0) {
      crmBudgetByCamp.set(String(row.campaign_id), val);
    }
  }

  const cooldownCutoffIso = new Date(Date.now() - 4 * 3600_000).toISOString();

  const { data: recentEvents } = await supabase
    .from('meta_ads_guardrail_events')
    .select('campaign_id, rule_triggered, created_at')
    .eq('company_id', companyId)
    .gte('created_at', cooldownCutoffIso);

  const cooldownKeys = new Set<string>(
    (recentEvents || []).map((e: any) => `${e.campaign_id}::${e.rule_triggered}`),
  );

  let checkedCampaigns = 0;
  let triggeredCount = 0;
  let pausedCount = 0;
  const results: any[] = [];
  const metaErrors: string[] = [];
  let accountsChecked = 0;

  for (const acc of adAccounts) {
    if (!acc?.access_token) {
      metaErrors.push(`${acc?.account_id || 'cuenta'}: sin token de acceso`);
      continue;
    }
    const token = acc.access_token;
    const tokenParam = encodeURIComponent(token);

    const metaFields =
      'id,name,status,effective_status,objective,stop_time,daily_budget,lifetime_budget,adsets.limit(50){id,name,status,effective_status,daily_budget,lifetime_budget,end_time,optimization_goal}';
    // Only campaigns that can spend money (scales to accounts with hundreds of old campaigns).
    const liveFilter = encodeURIComponent(JSON.stringify(['ACTIVE', 'IN_PROCESS', 'WITH_ISSUES']));
    // date_preset=today uses the Ad Account's own timezone (exactly how Meta bills the day).
    const [campsResFiltered, todayInsRes] = await Promise.all([
      fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${acc.account_id}/campaigns?fields=${encodeURIComponent(metaFields)}&effective_status=${liveFilter}&limit=100&access_token=${tokenParam}`,
        10000,
      ),
      fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${acc.account_id}/insights?level=campaign&fields=campaign_id,campaign_name,objective,spend,actions&date_preset=today&limit=200&access_token=${tokenParam}`,
        10000,
      ),
    ]);
    let campsRes = campsResFiltered;
    if (!campsRes.ok || campsRes.data?.error) {
      campsRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${acc.account_id}/campaigns?fields=${encodeURIComponent(metaFields)}&limit=100&access_token=${tokenParam}`,
        10000,
      );
    }
    if (!campsRes.ok || campsRes.data?.error) {
      metaErrors.push(`${acc.account_id}: ${campsRes.data?.error?.message || `Meta API HTTP ${campsRes.status}`}`);
      continue;
    }
    if (!todayInsRes.ok || todayInsRes.data?.error) {
      metaErrors.push(`${acc.account_id}: gasto de hoy no disponible (${todayInsRes.data?.error?.message || `HTTP ${todayInsRes.status}`})`);
      continue;
    }
    accountsChecked++;

    const rawCamps = Array.isArray(campsRes.data?.data) ? campsRes.data.data : [];
    const todayRows = Array.isArray(todayInsRes.data?.data) ? todayInsRes.data.data : [];
    const todayMap = new Map<string, { spend: number; leads: number }>();
    for (const row of todayRows) {
      if (!row?.campaign_id) continue;
      todayMap.set(String(row.campaign_id), {
        spend: Number((Number(row.spend) || 0).toFixed(2)),
        leads: extractMetaLeadCount(row.actions),
      });
    }

    for (const camp of rawCamps) {
      const campId = String(camp?.campaign_id || camp?.id || '').trim();
      const campName = String(camp?.name || 'Campaña Meta').trim();
      // WITH_ISSUES / IN_PROCESS campaigns configured ON can still spend → monitor them as ACTIVE.
      if (!campId || !isMetaObjectSpendCapable(camp?.status, camp?.effective_status)) continue;
      const eff = 'ACTIVE';

      checkedCampaigns++;
      const rule = ruleByCampaign.get(campId) || defaultRule;
      if (!rule?.enabled) continue;

      const budgetInfo = resolveEffectiveCampaignBudget(camp);
      const { days_left } = normalizeCampaignStatus(camp?.effective_status, camp?.status, budgetInfo.effective_stop_time);
      const todayStats = todayMap.get(campId) || { spend: 0, leads: 0 };
      const promisedDaily = crmBudgetByCamp.get(campId) ?? null;

      const evalOut = evaluateCampaignGuardrails(
        {
          campaign_id: campId,
          campaign_name: campName,
          objective: camp?.objective || null,
          effective_status: eff,
          daily_budget: budgetInfo.daily_budget,
          lifetime_budget: budgetInfo.lifetime_budget,
          crm_promised_daily_budget: promisedDaily,
          days_left,
          today_spend: todayStats.spend,
          today_leads: todayStats.leads,
        },
        rule,
      );

      if (!evalOut.triggered || !evalOut.rule_triggered) {
        results.push({
          campaign_id: campId,
          campaign_name: campName,
          status: 'ok',
          today_spend: todayStats.spend,
          today_leads: todayStats.leads,
          daily_budget: budgetInfo.daily_budget,
          lifetime_budget: budgetInfo.lifetime_budget,
        });
        continue;
      }

      triggeredCount++;
      const cooldownKey = `${campId}::${evalOut.rule_triggered}`;
      if (!dryRun && cooldownKeys.has(cooldownKey)) {
        results.push({
          campaign_id: campId,
          campaign_name: campName,
          status: 'cooldown_skipped',
          rule_triggered: evalOut.rule_triggered,
          reason: evalOut.reason,
        });
        continue;
      }

      let actionTaken: 'auto_paused' | 'alert_only' | 'pause_failed' = 'alert_only';
      let verifiedMetaStatus: string | null = eff;

      if (!dryRun && rule.auto_pause_enabled !== false) {
        const pauseRes = await postMetaForm(
          `https://graph.facebook.com/${META_API_VERSION}/${campId}`,
          { status: 'PAUSED', access_token: token },
        );
        if (pauseRes.ok && !pauseRes.data?.error) {
          const verifyRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${campId}?fields=status,effective_status&access_token=${tokenParam}`,
            6000,
          ).catch(() => null);
          const verifiedOk = Boolean(verifyRes?.ok && !verifyRes?.data?.error && verifyRes?.data?.status);
          verifiedMetaStatus = verifiedOk ? String(verifyRes!.data.status).toUpperCase() : 'UNVERIFIED';
          if (verifiedMetaStatus === 'PAUSED' || verifiedMetaStatus === 'UNVERIFIED') {
            // UNVERIFIED = Meta accepted the pause (HTTP 200) but the read-back timed out.
            actionTaken = 'auto_paused';
            pausedCount++;
          } else {
            actionTaken = 'pause_failed';
          }
        } else {
          actionTaken = 'pause_failed';
        }
      }

      if (!dryRun) {
        const alertPayload = {
          campaignName: campName,
          ruleTriggered: evalOut.rule_triggered,
          reason: evalOut.reason || '',
          actionTaken,
          verifiedStatus: verifiedMetaStatus,
          todaySpend: todayStats.spend,
          todayLeads: todayStats.leads,
          todayCpl: evalOut.today_cpl,
        };
        const [notifiedEmail, waOut] = await Promise.all([
          sendGuardrailEmailAlert(supabase, companyId, rule.notify_email, alertPayload),
          sendGuardrailWhatsAppAlert(
            supabase,
            companyId,
            rule.notify_whatsapp_phone,
            buildGuardrailWhatsAppText(alertPayload),
          ),
        ]);

        await supabase.from('meta_ads_guardrail_events').insert({
          company_id: companyId,
          ad_account_id: acc.account_id,
          campaign_id: campId,
          campaign_name: campName,
          rule_triggered: evalOut.rule_triggered,
          severity: evalOut.severity,
          action_taken: actionTaken,
          verified_meta_status: verifiedMetaStatus,
          today_spend_usd: todayStats.spend,
          today_leads: todayStats.leads,
          today_cpl_usd: evalOut.today_cpl,
          configured_daily_budget_usd: budgetInfo.daily_budget,
          configured_lifetime_budget_usd: budgetInfo.lifetime_budget,
          threshold_usd: evalOut.threshold_usd,
          details: {
            reason: evalOut.reason,
            budget_type: budgetInfo.budget_type,
            crm_promised_daily_budget: promisedDaily,
            whatsapp_outbox_id: waOut.outbox_id,
            whatsapp_error: waOut.reason,
          },
          notified_email: notifiedEmail,
          notified_whatsapp: waOut.queued,
        });
        cooldownKeys.add(cooldownKey);
      }

      results.push({
        campaign_id: campId,
        campaign_name: campName,
        status: actionTaken,
        verified_meta_status: verifiedMetaStatus,
        rule_triggered: evalOut.rule_triggered,
        reason: evalOut.reason,
        today_spend: todayStats.spend,
        today_leads: todayStats.leads,
        today_cpl: evalOut.today_cpl,
      });
    }
  }

  const allAccountsFailed = adAccounts.length > 0 && accountsChecked === 0;
  return {
    ok: !allAccountsFailed,
    checked_campaigns: checkedCampaigns,
    triggered_count: triggeredCount,
    paused_count: pausedCount,
    accounts_checked: accountsChecked,
    meta_errors: metaErrors,
    error: allAccountsFailed ? metaErrors.join(' | ').slice(0, 480) || 'No se pudo leer Meta Ads' : null,
    results,
  };
}

// ── Meta Native Recommendations & Opportunity Score Resilient Fetcher ────────
// Fetches live Opportunity Score (0..100) and Meta's own account/campaign
// recommendations without failing on version-specific field names.
async function fetchMetaNativeRecommendationsAndScore(
  accountId: string,
  accessToken: string,
): Promise<{
  opportunity_score: number | null;
  recommendations: MetaNativeRecommendationLike[];
  endpoint_ok: boolean;
  error: string | null;
}> {
  const tokenParam = encodeURIComponent(accessToken || '');
  if (!accountId || !tokenParam) {
    return { opportunity_score: null, recommendations: [], endpoint_ok: false, error: 'Sin cuenta o token Meta Ads' };
  }

  const extractScore = (data: any): number | null => {
    const raw =
      data?.opportunity_score ??
      data?.data?.[0]?.opportunity_score ??
      data?.account_opportunity_score ??
      null;
    const n = Number(raw);
    return raw !== null && raw !== undefined && Number.isFinite(n) && n >= 0 && n <= 100
      ? Math.round(n)
      : null;
  };

  // Run score + default-fields recommendations in parallel on v22.0 first.
  // Default fields on /recommendations NEVER throw (#100) nonexisting field.
  const [scoreV22, recsV22Default] = await Promise.all([
    fetchJsonWithTimeout(
      `https://graph.facebook.com/${META_API_VERSION}/${accountId}?fields=id,name,opportunity_score&access_token=${tokenParam}`,
      8000,
    ).catch(() => null),
    fetchJsonWithTimeout(
      `https://graph.facebook.com/${META_API_VERSION}/${accountId}/recommendations?limit=25&access_token=${tokenParam}`,
      9000,
    ).catch(() => null),
  ]);

  let oppScore = scoreV22?.ok && !scoreV22?.data?.error ? extractScore(scoreV22.data) : null;
  if (oppScore === null) {
    const scoreV23 = await fetchJsonWithTimeout(
      `https://graph.facebook.com/v23.0/${accountId}?fields=id,name,opportunity_score&access_token=${tokenParam}`,
      7000,
    ).catch(() => null);
    if (scoreV23?.ok && !scoreV23?.data?.error) {
      oppScore = extractScore(scoreV23.data);
    }
  }

  let endpointOk = false;
  let lastErr: string | null = null;
  const collected: MetaNativeRecommendationLike[] = [];

  const appendRows = (rows: any[]) => {
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      // Some Graph API versions wrap recommendations inside { recommendations: [...] }
      if (Array.isArray(r.recommendations)) {
        for (const inner of r.recommendations) {
          if (inner && typeof inner === 'object') collected.push(inner);
        }
      } else {
        collected.push(r);
      }
    }
  };

  if (recsV22Default?.ok && !recsV22Default?.data?.error && Array.isArray(recsV22Default?.data?.data)) {
    endpointOk = true;
    appendRows(recsV22Default.data.data);
  } else if (recsV22Default?.data?.error) {
    lastErr = formatMetaGraphError(recsV22Default.data.error, 'No se pudieron leer recomendaciones de Meta.');
  }

  // Try v23.0 default fields if v22.0 failed or returned 0 rows
  if (!endpointOk || collected.length === 0) {
    const recsV23 = await fetchJsonWithTimeout(
      `https://graph.facebook.com/v23.0/${accountId}/recommendations?limit=25&access_token=${tokenParam}`,
      8000,
    ).catch(() => null);
    if (recsV23?.ok && !recsV23?.data?.error && Array.isArray(recsV23?.data?.data)) {
      endpointOk = true;
      lastErr = null;
      appendRows(recsV23.data.data);
    } else if (!endpointOk && recsV23?.data?.error) {
      lastErr = formatMetaGraphError(recsV23.data.error, lastErr || 'Error consultando Meta /recommendations');
    }
  }

  // Enrich with explicit v22+ opportunity_score_lift / recommendation_signature fields when supported
  const richFields =
    'type,title,recommendation_content,importance,object_ids,opportunity_score_lift,recommendation_signature,url';
  const richRes = await fetchJsonWithTimeout(
    `https://graph.facebook.com/${META_API_VERSION}/${accountId}/recommendations?fields=${encodeURIComponent(richFields)}&limit=25&access_token=${tokenParam}`,
    8000,
  ).catch(() => null);
  if (richRes?.ok && !richRes?.data?.error && Array.isArray(richRes?.data?.data) && richRes.data.data.length > 0) {
    endpointOk = true;
    lastErr = null;
    // Prefer rich items first so normalize deduplication preserves signature & score_lift
    const richList: MetaNativeRecommendationLike[] = [];
    for (const r of richRes.data.data) {
      if (r && typeof r === 'object') richList.push(r);
    }
    collected.unshift(...richList);
  }

  return {
    opportunity_score: oppScore,
    recommendations: collected,
    endpoint_ok: endpointOk,
    error: endpointOk ? null : lastErr,
  };
}

// ── Multi-Tenant SaaS Meta Conversions API (CAPI) Batch Dispatcher ───────────
// Drains pending rows in meta_capi_event_logs grouped strictly by
// (company_id, ad_account_id, dataset_id) using ONLY that tenant's token.
async function dispatchMetaCapiEvents(
  supabase: any,
  opts: { companyId?: string | null; adAccountId?: string | null; limit?: number } = {},
): Promise<{
  ok: boolean;
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
  companies_processed: number;
  errors: string[];
}> {
  const limit = Math.max(1, Math.min(100, opts.limit ?? 60));
  const nowIso = new Date().toISOString();

  let q = supabase
    .from('meta_capi_event_logs')
    .select('*')
    .eq('status', 'pending')
    .lte('next_retry_at', nowIso)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (opts.companyId) q = q.eq('company_id', opts.companyId);
  if (opts.adAccountId) q = q.eq('ad_account_id', opts.adAccountId);

  const { data: pendingRows, error: qErr } = await q;
  if (qErr) {
    return {
      ok: false,
      processed: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      companies_processed: 0,
      errors: [qErr.message],
    };
  }
  if (!pendingRows || pendingRows.length === 0) {
    return {
      ok: true,
      processed: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      companies_processed: 0,
      errors: [],
    };
  }

  // Group strictly by tenant + ad account + dataset + test_event_code
  const groups = new Map<string, any[]>();
  const companySet = new Set<string>();
  for (const row of pendingRows) {
    const cid = String(row.company_id || '');
    const accId = String(row.ad_account_id || '');
    const dsId = String(row.dataset_id || '');
    const testCode = String(row.test_event_code || '').trim();
    if (!cid || !accId || !dsId) continue;
    companySet.add(cid);
    const gk = `${cid}::${accId}::${dsId}::${testCode}`;
    const list = groups.get(gk) || [];
    list.push(row);
    groups.set(gk, list);
  }

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  for (const rows of groups.values()) {
    const sample = rows[0];
    const cid = String(sample.company_id);
    const accId = String(sample.ad_account_id);
    const datasetId = String(sample.dataset_id);
    const testCode = String(sample.test_event_code || '').trim() || null;

    // Fetch tenant's own CAPI config + active ad account token (NEVER cross-tenant!)
    const [{ data: cfg }, activeAcc] = await Promise.all([
      supabase
        .from('meta_capi_configs')
        .select('*')
        .eq('company_id', cid)
        .eq('ad_account_id', accId)
        .maybeSingle(),
      resolveActiveAdAccount(supabase, cid, accId),
    ]);

    const effectiveToken = String(cfg?.access_token_override || activeAcc?.access_token || '').trim();
    if (!effectiveToken) {
      const noTokenMsg = 'Sin token de acceso Meta Ads ni token dedicado de Events Manager para esta empresa.';
      errors.push(`${cid}/${datasetId}: ${noTokenMsg}`);
      for (const r of rows) {
        const nextAttempts = (Number(r.attempts) || 0) + 1;
        await supabase
          .from('meta_capi_event_logs')
          .update({
            status: 'failed',
            attempts: nextAttempts,
            error_message: noTokenMsg,
            updated_at: new Date().toISOString(),
          })
          .eq('id', r.id);
        failedCount++;
      }
      if (cfg?.id) {
        await supabase
          .from('meta_capi_configs')
          .update({
            last_error: noTokenMsg,
            events_failed_count: (Number(cfg.events_failed_count) || 0) + rows.length,
            updated_at: new Date().toISOString(),
          })
          .eq('id', cfg.id);
      }
      continue;
    }

    // Load referenced leads strictly scoped to this tenant (company_id)
    const leadIds = [...new Set(rows.map((r: any) => r.lead_id).filter(Boolean))];
    const leadMap = new Map<string, any>();
    if (leadIds.length > 0) {
      const { data: leadRows } = await supabase
        .from('leads')
        .select('id, email, phone, status, value, closing_amount, raw_meta_payload')
        .eq('company_id', cid)
        .in('id', leadIds);
      for (const l of leadRows || []) {
        if (l?.id) leadMap.set(String(l.id), l);
      }
    }

    const readyItems: Array<{ row: any; eventPayload: Record<string, any>; matchKeys: any }> = [];
    for (const r of rows) {
      const lead = r.lead_id ? leadMap.get(String(r.lead_id)) : null;
      const built = await buildMetaCapiEventPayload({
        event_name: r.meta_event_name,
        event_time: Number(r.event_time) || Math.floor(Date.now() / 1000),
        event_id: r.event_id,
        crm_status: r.crm_status,
        meta_leadgen_id:
          r.meta_leadgen_id ||
          lead?.raw_meta_payload?.meta_leadgen_id ||
          lead?.raw_meta_payload?.leadgen_id ||
          null,
        email: lead?.email || null,
        phone: lead?.phone || null,
        value: r.event_value !== null && r.event_value !== undefined ? Number(r.event_value) : null,
        currency: r.currency || cfg?.default_currency || 'USD',
      });

      if (!built.ok) {
        await supabase
          .from('meta_capi_event_logs')
          .update({
            status: 'skipped',
            error_message: built.reason,
            updated_at: new Date().toISOString(),
          })
          .eq('id', r.id);
        skippedCount++;
        continue;
      }
      readyItems.push({ row: r, eventPayload: built.event, matchKeys: built.match_keys });
    }

    if (readyItems.length === 0) continue;

    // Send batched CAPI events to Meta Graph API (up to 50 per HTTP request)
    for (let i = 0; i < readyItems.length; i += 50) {
      const chunk = readyItems.slice(i, i + 50);
      const capiBody: Record<string, any> = {
        data: chunk.map((c) => c.eventPayload),
        access_token: effectiveToken,
      };
      if (testCode) capiBody.test_event_code = testCode;

      let httpOk = false;
      let httpStatus = 0;
      let respData: any = null;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${datasetId}/events`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(capiBody),
            signal: controller.signal,
          });
          httpStatus = res.status;
          httpOk = res.ok;
          respData = await res.json().catch(() => ({}));
        } finally {
          clearTimeout(timer);
        }
      } catch (netErr: any) {
        httpOk = false;
        httpStatus = 0;
        respData = { error: { message: netErr?.message || 'Error de red contactando Meta CAPI' } };
      }

      const nowSentIso = new Date().toISOString();
      if (httpOk && !respData?.error) {
        const eventsReceived = Number(respData?.events_received) || chunk.length;
        const fbtraceId = String(respData?.fbtrace_id || '').trim() || null;
        for (const item of chunk) {
          await supabase
            .from('meta_capi_event_logs')
            .update({
              status: 'sent',
              attempts: (Number(item.row.attempts) || 0) + 1,
              meta_events_received: eventsReceived,
              meta_fbtrace_id: fbtraceId,
              error_message: null,
              payload_summary: {
                ...(item.row.payload_summary && typeof item.row.payload_summary === 'object'
                  ? item.row.payload_summary
                  : {}),
                ...item.matchKeys,
              },
              sent_at: nowSentIso,
              updated_at: nowSentIso,
            })
            .eq('id', item.row.id);
          sentCount++;
        }
        if (cfg?.id) {
          await supabase
            .from('meta_capi_configs')
            .update({
              last_event_sent_at: nowSentIso,
              last_error: null,
              events_sent_count: (Number(cfg.events_sent_count) || 0) + chunk.length,
              updated_at: nowSentIso,
            })
            .eq('id', cfg.id);
          cfg.events_sent_count = (Number(cfg.events_sent_count) || 0) + chunk.length;
        }
      } else {
        const errMsg = formatMetaGraphError(
          respData?.error,
          `Meta CAPI rechazó el lote (HTTP ${httpStatus || 'timeout'}).`,
        );
        errors.push(`${cid}/${datasetId}: ${errMsg}`);
        // Permanent 400/401/403 errors shouldn't loop forever unless rate limit (code 4/17/80004)
        const errCode = Number(respData?.error?.code || 0);
        const isTransient = httpStatus === 0 || httpStatus >= 500 || [4, 17, 613, 80004].includes(errCode);

        let chunkPermFailed = 0;
        for (const item of chunk) {
          const nextAttempts = (Number(item.row.attempts) || 0) + 1;
          const maxAtt = Number(item.row.max_attempts) || 5;
          const permanentFail = !isTransient || nextAttempts >= maxAtt;
          const nextRetryIso = new Date(
            Date.now() + computeCapiRetryDelayMinutes(nextAttempts) * 60_000,
          ).toISOString();

          await supabase
            .from('meta_capi_event_logs')
            .update({
              status: permanentFail ? 'failed' : 'pending',
              attempts: nextAttempts,
              next_retry_at: nextRetryIso,
              error_message: errMsg.slice(0, 600),
              updated_at: nowSentIso,
            })
            .eq('id', item.row.id);
          if (permanentFail) {
            failedCount++;
            chunkPermFailed++;
          }
        }
        if (cfg?.id) {
          await supabase
            .from('meta_capi_configs')
            .update({
              last_error: errMsg.slice(0, 600),
              events_failed_count: (Number(cfg.events_failed_count) || 0) + chunkPermFailed,
              updated_at: nowSentIso,
            })
            .eq('id', cfg.id);
          cfg.events_failed_count = (Number(cfg.events_failed_count) || 0) + chunkPermFailed;
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    processed: pendingRows.length,
    sent: sentCount,
    failed: failedCount,
    skipped: skippedCount,
    companies_processed: companySet.size,
    errors,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, error: 'Missing Supabase env vars' }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action || 'get_insights').trim();

    // ── CRON endpoints are protected by the x-cron-secret shared secret ─────────
    if (
      action === 'cron_sync_crm_direct_leads' ||
      action === 'cron_monitor_meta_guardrails' ||
      action === 'cron_dispatch_meta_capi'
    ) {
      if (!(await isValidCronRequest(req, supabase))) {
        return json({ ok: false, error: 'Cron no autorizado' }, 401);
      }
    }

    // ── CRON: 2-minute multi-tenant Meta CAPI for CRM outbox dispatcher ───────
    if (action === 'cron_dispatch_meta_capi') {
      const dispatchOut = await dispatchMetaCapiEvents(supabase, { limit: 80 });
      return json(dispatchOut);
    }

    // ── CRON: 5-minute safety-net direct leads sync for CRM-created campaigns ──
    if (action === 'cron_sync_crm_direct_leads') {
      const { data: activeRows } = await supabase
        .from('meta_crm_campaigns')
        .select('company_id')
        .eq('intake_mode', 'crm_direct')
        .limit(200);

      const companyIds = [...new Set((activeRows || []).map((r: any) => String(r?.company_id || '')).filter(Boolean))];
      let totalCreated = 0;
      let totalExisting = 0;
      let totalChecked = 0;
      const failures: string[] = [];

      for (const cid of companyIds) {
        try {
          const res = await syncCompanyCrmDirectLeads({
            supabase,
            supabaseUrl,
            serviceKey,
            companyId: cid,
          });
          totalCreated += res.created;
          totalExisting += res.existing;
          totalChecked += res.campaigns_checked;
        } catch (err: any) {
          failures.push(`${cid}: ${err?.message || err}`);
        }
      }

      return json({
        ok: failures.length === 0,
        companies_checked: companyIds.length,
        checked: totalChecked,
        created: totalCreated,
        existing: totalExisting,
        ...(failures.length > 0 ? { failures } : {}),
      });
    }

    // ── CRON: 15-minute Meta Ads budget & CPL guardrail monitor ────────────────
    if (action === 'cron_monitor_meta_guardrails') {
      const { data: activeAccounts } = await supabase
        .from('social_accounts')
        .select('company_id')
        .eq('platform', 'meta_ads')
        .eq('is_active', true)
        .limit(200);

      const companyIds = [...new Set((activeAccounts || []).map((r: any) => String(r?.company_id || '')).filter(Boolean))];
      let checkedCampaigns = 0;
      let triggeredCount = 0;
      let pausedCount = 0;
      const failures: string[] = [];

      // One company failing (expired token, Meta outage) never blocks the others.
      for (const cid of companyIds) {
        try {
          const res = await runGuardrailMonitorForCompany({
            supabase,
            companyId: cid,
            dryRun: false,
          });
          checkedCampaigns += res.checked_campaigns;
          triggeredCount += res.triggered_count;
          pausedCount += res.paused_count;
          if (!res.ok) failures.push(`${cid}: ${res.error}`);
          await recordMonitorHeartbeat(supabase, cid, 'cron', res);
        } catch (err: any) {
          failures.push(`${cid}: ${err?.message || err}`);
          await recordMonitorHeartbeat(supabase, cid, 'cron', { ok: false, error: err?.message || String(err) });
        }
      }

      return json({
        ok: failures.length === 0,
        companies_checked: companyIds.length,
        checked_campaigns: checkedCampaigns,
        triggered_count: triggeredCount,
        paused_count: pausedCount,
        ...(failures.length > 0 ? { failures } : {}),
      });
    }

    const { auth, reason: authReason } = await resolveAuth(req, supabase);
    if (!auth) {
      return json({ ok: false, error: 'No autorizado', auth_reason: authReason || 'unauthorized' }, 401);
    }

    const companyId = String(payload?.company_id || auth.companyId || '').trim();
    if (!companyId || !canAccessCompany(auth, companyId)) {
      return json({ ok: false, error: 'Empresa no autorizada' }, 403);
    }

    // Resolve Multi-Tenant SaaS Agency Scope for non-admin users (fail-closed)
    if (!auth.isCompanyMetaAdmin) {
      const scope = await resolveAgencyScopeForCompany(supabase, companyId, auth.userId);
      if (scope?.enabled) {
        if (!scope.can_meta_ads) {
          return forbiddenAgencyScope('Tu acceso de Agencia no tiene habilitado el módulo Campañas Meta.');
        }
        auth.isAgencyScoped = true;
        auth.agencyScope = scope;
        auth.canManageMetaAds = true;
      }
    }

    // Strictly company-admin-only actions (OAuth/tokens, Guardrails, CAPI) are NEVER available to Agencies
    if (COMPANY_ADMIN_ONLY_META_ACTIONS.has(action) && !auth.isCompanyMetaAdmin) {
      return forbiddenNonAdmin();
    }

    // Centralized Admin RBAC gate for all mutating & billable Meta Ads actions
    if (ADMIN_ONLY_META_ACTIONS.has(action) && !auth.canManageMetaAds) {
      return forbiddenNonAdmin();
    }

    // Clear 2-min server insights cache on every mutating Meta Ads action so refreshes always reflect live changes
    if (CACHE_INVALIDATING_META_ACTIONS.has(action)) {
      await invalidateInsightsCache(supabase, companyId);
    }

    // ── ACTION: search_targeting (Official Meta Graph API Interests & Job Titles search) ─
    if (action === 'search_targeting') {
      const q = String(payload?.query || '').trim();
      if (q.length < 2) {
        return json({ ok: true, items: [] });
      }
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 400);
      }
      const tok = encodeURIComponent(activeAcc.access_token);
      const qEnc = encodeURIComponent(q);
      const [intRes, jobRes] = await Promise.all([
        fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/search?type=adinterest&q=${qEnc}&locale=es_LA&limit=12&access_token=${tok}`,
          7000,
        ).catch(() => null),
        fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/search?type=adworkposition&q=${qEnc}&locale=es_LA&limit=8&access_token=${tok}`,
          7000,
        ).catch(() => null),
      ]);

      const items: Array<{
        id: string;
        name: string;
        type: 'interest' | 'work_position';
        topic?: string | null;
        audience_size_lower_bound?: number | null;
        audience_size_upper_bound?: number | null;
      }> = [];
      const seen = new Set<string>();
      for (const r of Array.isArray(intRes?.data?.data) ? intRes.data.data : []) {
        const id = String(r?.id || '').trim();
        const name = String(r?.name || '').trim();
        if (!id || !name || seen.has(`i:${id}`)) continue;
        seen.add(`i:${id}`);
        items.push({
          id,
          name,
          type: 'interest',
          topic: r?.topic ? String(r.topic) : null,
          audience_size_lower_bound: Number(r?.audience_size_lower_bound) || null,
          audience_size_upper_bound: Number(r?.audience_size_upper_bound) || null,
        });
      }
      for (const r of Array.isArray(jobRes?.data?.data) ? jobRes.data.data : []) {
        const id = String(r?.id || '').trim();
        const name = String(r?.name || '').trim();
        if (!id || !name || seen.has(`w:${id}`)) continue;
        seen.add(`w:${id}`);
        items.push({
          id,
          name,
          type: 'work_position',
          topic: 'Cargo / Puesto',
          audience_size_lower_bound: Number(r?.audience_size_lower_bound) || null,
          audience_size_upper_bound: Number(r?.audience_size_upper_bound) || null,
        });
      }
      return json({ ok: true, items });
    }

    // ── ACTION: connect_token (Business Manager System User / Marketing API Token) ──
    if (action === 'connect_token') {
      const token = String(payload?.access_token || '').trim();
      const specificAccount = normalizeAdAccountId(payload?.ad_account_id);
      if (!token) {
        return json({ ok: false, error: 'Ingresa el Access Token de Meta Ads.' });
      }

      let rawAccounts: any[] = [];
      if (specificAccount) {
        const res = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${specificAccount}?fields=id,account_id,name,currency,account_status&access_token=${encodeURIComponent(token)}`,
        );
        if (!res.ok || res.data?.error) {
          return json({
            ok: false,
            error: `Meta rechazó la cuenta ${specificAccount}: ${res.data?.error?.message || `HTTP ${res.status}`}`,
          });
        }
        rawAccounts = [res.data];
      } else {
        const res = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/me/adaccounts?fields=id,account_id,name,currency,account_status&limit=25&access_token=${encodeURIComponent(token)}`,
        );
        if (!res.ok || res.data?.error) {
          return json({
            ok: false,
            error: `Meta rechazó el token: ${res.data?.error?.message || `HTTP ${res.status}`}`,
          });
        }
        rawAccounts = Array.isArray(res.data?.data) ? res.data.data : [];
      }

      if (rawAccounts.length === 0) {
        return json({
          ok: false,
          error: 'El token es válido pero no tiene acceso a ninguna cuenta publicitaria (Ad Account). Asigna la cuenta en Business Manager o indica su ID act_...',
        });
      }

      const saved = await upsertMetaAdAccounts(supabase, companyId, token, rawAccounts, 'token', null);
      return json({ ok: true, connected: saved.length, accounts: saved });
    }

    // ── ACTION: exchange_oauth (Isolated OAuth ads_read flow) ────────────────────
    if (action === 'exchange_oauth') {
      const code = String(payload?.code || '').trim();
      const redirectUri = String(payload?.redirect_uri || 'https://ariascrm.com/integrations/meta/callback')
        .replace('://www.', '://')
        .trim();
      if (!code) return json({ ok: false, error: 'Falta código OAuth de Meta.' });
      if (!ALLOWED_OAUTH_REDIRECT_URIS.has(redirectUri)) {
        return json({ ok: false, error: 'redirect_uri OAuth no autorizado.' }, 400);
      }

      const appId = Deno.env.get('META_APP_ID') || '1463889952375598';
      const appSecret = Deno.env.get('META_APP_SECRET') || '';
      if (!appSecret) {
        return json({ ok: false, error: 'META_APP_SECRET no configurado en el servidor.' });
      }

      const tokenRes = await fetch(
        `https://graph.facebook.com/${META_API_VERSION}/oauth/access_token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: appId,
            client_secret: appSecret,
            redirect_uri: redirectUri,
            code,
          }).toString(),
        },
      );
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (tokenData?.error || !tokenData?.access_token) {
        return json({
          ok: false,
          error: tokenData?.error?.message || 'Meta rechazó el intercambio de token OAuth.',
        });
      }

      const llRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(tokenData.access_token)}`,
      );
      const longToken = llRes.data?.access_token || tokenData.access_token;
      const expiresSec = Number(llRes.data?.expires_in) || 5_184_000;
      const expiresIso = new Date(Date.now() + expiresSec * 1000).toISOString();

      const adRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/me/adaccounts?fields=id,account_id,name,currency,account_status&limit=25&access_token=${encodeURIComponent(longToken)}`,
      );
      if (!adRes.ok || adRes.data?.error) {
        return json({
          ok: false,
          error: `No se pudieron listar cuentas publicitarias: ${adRes.data?.error?.message || `HTTP ${adRes.status}`}`,
        });
      }

      const rawAccounts = Array.isArray(adRes.data?.data) ? adRes.data.data : [];
      if (rawAccounts.length === 0) {
        return json({
          ok: false,
          error: 'Tu usuario Meta no tiene cuentas publicitarias asignadas con permiso ads_read.',
        });
      }

      const saved = await upsertMetaAdAccounts(supabase, companyId, longToken, rawAccounts, 'oauth', expiresIso);
      return json({ ok: true, connected: saved.length, accounts: saved });
    }

    // ── ACTION: disconnect ───────────────────────────────────────────────────────
    if (action === 'disconnect') {
      const accountRowId = String(payload?.account_row_id || '').trim();
      if (!accountRowId) return json({ ok: false, error: 'account_row_id es requerido' }, 400);
      const { error: discErr } = await supabase
        .from('social_accounts')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', accountRowId)
        .eq('company_id', companyId)
        .eq('platform', 'meta_ads');
      if (discErr) {
        return json({ ok: false, error: 'No se pudo desconectar la cuenta publicitaria.' }, 500);
      }
      await invalidateInsightsCache(supabase, companyId);
      return json({ ok: true });
    }

    // ── ACTION: get_launch_resources ─────────────────────────────────────────────
    if (action === 'get_launch_resources') {
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads en Estadísticas o Conexiones.' }, 400);
      }

      const [permRes, socialAccountsRes, socialPostsRes, aiFlyersRes, studioFlyersRes, existingCampRes, crmFormsRes] = await Promise.all([
        fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/me/permissions?access_token=${encodeURIComponent(activeAcc.access_token)}`,
        ),
        supabase
          .from('social_accounts')
          .select('id, platform, account_id, account_name, display_name, access_token, avatar_url, metadata')
          .eq('company_id', companyId)
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
        supabase
          .from('social_posts')
          .select('id, topic, content_url, content_type, source, target_account_ids, editorial_line, captions, created_at')
          .eq('company_id', companyId)
          .is('deleted_at', null)
          .not('content_url', 'is', null)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('ai_generated_flyers')
          .select('id, prompt_used, selected_url, image_urls, format, created_at')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('marketing_flyers')
          .select('id, name, thumbnail_url, format, created_at')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(40),
        fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/campaigns?fields=${encodeURIComponent('id,name,objective,status,effective_status,stop_time,daily_budget,lifetime_budget,adsets{id,name,status,effective_status,end_time,daily_budget,lifetime_budget,optimization_goal,promoted_object}')}&limit=25&access_token=${encodeURIComponent(activeAcc.access_token)}`,
        ),
        supabase
          .from('meta_crm_campaigns')
          .select('form_id')
          .eq('company_id', companyId),
      ]);

      let hasWritePermission = activeAcc.metadata?.connection_mode === 'token';
      let hasLeadsPermission = activeAcc.metadata?.connection_mode === 'token';
      if (permRes.ok && Array.isArray(permRes.data?.data)) {
        const granted = new Set(
          permRes.data.data
            .filter((p: any) => p?.status === 'granted')
            .map((p: any) => String(p?.permission || '')),
        );
        hasWritePermission = granted.has('ads_management');
        hasLeadsPermission = granted.has('leads_retrieval') || granted.has('pages_manage_ads');
      }

      const allSocialAccounts = socialAccountsRes.data || [];
      const fbAccountRows = allSocialAccounts.filter((p: any) => p.platform === 'facebook');
      const dbPages = fbAccountRows.map((p: any) => ({
        id: p.metadata?.page_id || p.account_id,
        name: p.display_name || p.account_name || 'Página de Facebook',
        avatar_url: p.avatar_url || null,
        access_token: p.access_token || null,
      }));

      // Fallback: check promote_pages directly on the ad account when no FB page row exists
      let pages = dbPages.map(({ access_token: _tok, ...rest }: any) => rest);
      if (pages.length === 0) {
        const promRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/promote_pages?fields=id,name,picture{url}&limit=15&access_token=${encodeURIComponent(activeAcc.access_token)}`,
        );
        if (promRes.ok && Array.isArray(promRes.data?.data)) {
          pages = promRes.data.data.map((p: any) => ({
            id: p.id,
            name: p.name || 'Página de Facebook',
            avatar_url: p.picture?.data?.url || null,
          }));
        }
      }

      // Agency Mode: strictly restrict pages to those assigned to the agency
      if (auth.isAgencyScoped && auth.agencyScope) {
        const allowedPages = new Set(auth.agencyScope.allowed_page_ids);
        pages = allowedPages.size > 0
          ? pages.filter((p: any) => allowedPages.has(String(p.id)))
          : [];
      }

      const crmFormIdSet = new Set<string>(
        (crmFormsRes?.data || [])
          .map((r: any) => String(r?.form_id || '').trim())
          .filter(Boolean),
      );
      const resolveFormOrigin = (id: string, name: string): 'crm_created' | 'meta_existing' =>
        crmFormIdSet.has(id) || /directo crm/i.test(name) ? 'crm_created' : 'meta_existing';

      const targetPageId = String(payload?.page_id || pages[0]?.id || '').trim();
      let leadForms: ExtractedLeadFormOption[] = [];
      let leadgenTosAccepted: boolean | null = null;

      const mapPageApiForms = (rows: any[]): ExtractedLeadFormOption[] =>
        rows
          .filter((f: any) => {
            const st = String(f?.status || 'ACTIVE').toUpperCase().trim();
            return st !== 'ARCHIVED' && st !== 'DELETED';
          })
          .map((f: any) => {
            const id = String(f.id);
            const name = String(f.name || 'Formulario Meta');
            return {
              id,
              name,
              status: String(f.status || 'ACTIVE'),
              leads_count: typeof f.leads_count === 'number' ? f.leads_count : undefined,
              source: 'page_api' as const,
              origin: resolveFormOrigin(id, name),
              questions: normalizeMetaFormQuestions(f.questions),
            };
          });

      if (targetPageId) {
        const dbPageMatch = dbPages.find((p: any) => p.id === targetPageId);
        let freshPageToken = '';

        // Tier 1: Ask Graph API for a page access token & LeadGen TOS status via active ad account token
        let pageTokRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${targetPageId}?fields=access_token,leadgen_tos_accepted&access_token=${encodeURIComponent(activeAcc.access_token)}`,
        );
        if (!pageTokRes.ok) {
          pageTokRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${targetPageId}?fields=access_token&access_token=${encodeURIComponent(activeAcc.access_token)}`,
          );
        }
        if (typeof pageTokRes.data?.leadgen_tos_accepted === 'boolean') {
          leadgenTosAccepted = pageTokRes.data.leadgen_tos_accepted;
        } else if (dbPageMatch?.access_token) {
          const dbTosRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${targetPageId}?fields=leadgen_tos_accepted&access_token=${encodeURIComponent(dbPageMatch.access_token)}`,
            4000,
          );
          if (typeof dbTosRes.data?.leadgen_tos_accepted === 'boolean') {
            leadgenTosAccepted = dbTosRes.data.leadgen_tos_accepted;
          }
        }
        if (pageTokRes.ok && pageTokRes.data?.access_token) {
          freshPageToken = String(pageTokRes.data.access_token);
          const formsRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${targetPageId}/leadgen_forms?fields=id,name,status,leads_count,questions&limit=25&access_token=${encodeURIComponent(freshPageToken)}`,
          );
          if (formsRes.ok && Array.isArray(formsRes.data?.data) && formsRes.data.data.length > 0) {
            leadForms = mapPageApiForms(formsRes.data.data);
          }
        }

        // Tier 2: Direct call using active ad account token (Business Manager System User tokens)
        if (leadForms.length === 0) {
          const formsRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${targetPageId}/leadgen_forms?fields=id,name,status,leads_count,questions&limit=25&access_token=${encodeURIComponent(activeAcc.access_token)}`,
          );
          if (formsRes.ok && Array.isArray(formsRes.data?.data) && formsRes.data.data.length > 0) {
            leadForms = mapPageApiForms(formsRes.data.data);
          }
        }

        // Tier 3: Fallback to stored Facebook page token
        if (leadForms.length === 0 && dbPageMatch?.access_token) {
          const formsRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${targetPageId}/leadgen_forms?fields=id,name,status,leads_count,questions&limit=25&access_token=${encodeURIComponent(dbPageMatch.access_token)}`,
          );
          if (formsRes.ok && Array.isArray(formsRes.data?.data) && formsRes.data.data.length > 0) {
            leadForms = mapPageApiForms(formsRes.data.data);
          }
        }

        // Tier 4: Extract lead_gen_form_id directly from ad creatives readable via ads_read/ads_management
        if (leadForms.length === 0) {
          const adsRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/ads?fields=id,name,status,campaign{name},adset{name},creative{id,name,object_story_spec},insights.date_preset(last_90d){actions}&limit=50&access_token=${encodeURIComponent(activeAcc.access_token)}`,
          );
          if (adsRes.ok && Array.isArray(adsRes.data?.data)) {
            leadForms = extractLeadFormsFromAds(adsRes.data.data, targetPageId);
            if (leadForms.length > 0) {
              const enrichToken = freshPageToken || activeAcc.access_token;
              await Promise.all(
                leadForms.slice(0, 5).map(async (f) => {
                  const detailRes = await fetchJsonWithTimeout(
                    `https://graph.facebook.com/${META_API_VERSION}/${f.id}?fields=id,name,status,leads_count,questions&access_token=${encodeURIComponent(enrichToken)}`,
                    5000,
                  );
                  if (detailRes.ok && detailRes.data?.name) {
                    f.name = String(detailRes.data.name);
                    if (detailRes.data.status) f.status = String(detailRes.data.status);
                    if (typeof detailRes.data.leads_count === 'number') {
                      f.leads_count = detailRes.data.leads_count;
                    }
                    if (Array.isArray(detailRes.data.questions)) {
                      f.questions = normalizeMetaFormQuestions(detailRes.data.questions);
                    }
                  }
                  f.origin = resolveFormOrigin(f.id, f.name);
                }),
              );
              leadForms = leadForms.filter((f) => {
                const st = String(f.status || 'ACTIVE').toUpperCase().trim();
                return st !== 'ARCHIVED' && st !== 'DELETED';
              });
              const nameCounts = new Map<string, number>();
              for (const f of leadForms) {
                nameCounts.set(f.name, (nameCounts.get(f.name) || 0) + 1);
              }
              for (const f of leadForms) {
                if ((nameCounts.get(f.name) || 0) > 1 && !f.name.includes(`#...${f.id.slice(-6)}`)) {
                  f.name = `${f.name} (#...${f.id.slice(-6)})`;
                }
              }
              leadForms.sort((a, b) => (b.leads_count || 0) - (a.leads_count || 0));
            }
          }
        }
      }

      // Tier 5: Fallback to recent CRM leads if Meta did not expose forms directly
      if (leadForms.length === 0) {
        const { data: recentFormLeads } = await supabase
          .from('leads')
          .select('notes, raw_meta_payload, meta_campaign_name')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(200);

        const seenDbForms = new Set<string>();
        for (const l of recentFormLeads || []) {
          const rawFormId = l?.raw_meta_payload?.form_id ? String(l.raw_meta_payload.form_id).trim() : '';
          const noteMatch = typeof l?.notes === 'string' ? l.notes.match(/Lead Form ID:\s*(\d{6,})/i) : null;
          const formId = rawFormId || (noteMatch ? noteMatch[1] : '');
          if (!formId || seenDbForms.has(formId)) continue;
          seenDbForms.add(formId);
          const campLabel = String(l?.meta_campaign_name || l?.raw_meta_payload?.campaign_name || '').trim();
          const shortCamp = campLabel.length > 42 ? `${campLabel.slice(0, 39).trimEnd()}...` : campLabel;
          leadForms.push({
            id: formId,
            name: shortCamp ? `Formulario CRM · ${shortCamp}` : `Formulario CRM #...${formId.slice(-6)}`,
            status: 'ACTIVE',
            source: 'crm_history',
          });
        }
      }

      const selectedPageObj = pages.find((p: any) => p.id === targetPageId) || pages[0] || null;
      const selectedPageName = String(selectedPageObj?.name || '').trim();
      const flyers = filterLibraryMediaByPage({
        selectedPageId: targetPageId,
        selectedPageName,
        socialAccounts: allSocialAccounts,
        socialPosts: socialPostsRes.data || [],
        // Flyer Studio assets are intentionally excluded in Agency Mode
        aiFlyers: auth.isAgencyScoped ? [] : (aiFlyersRes.data || []),
        studioFlyers: auth.isAgencyScoped ? [] : (studioFlyersRes.data || []),
      });

      const nowMs = Date.now();
      const existingCampaigns = (existingCampRes?.ok && Array.isArray(existingCampRes.data?.data) ? existingCampRes.data.data : [])
        .filter((c: any) => c?.id && !isMetaScheduleExpired(c?.stop_time, c?.effective_status || c?.status, nowMs))
        .map((c: any) => {
          const effStatus = String(c?.effective_status || c?.status || 'PAUSED').toUpperCase();
          const rawAdsets = Array.isArray(c?.adsets?.data) ? c.adsets.data : [];
          const adsets = rawAdsets
            .filter((as: any) => as?.id && !isMetaScheduleExpired(as?.end_time, as?.effective_status || as?.status, nowMs))
            .map((as: any) => {
              const asEff = String(as?.effective_status || as?.status || 'PAUSED').toUpperCase();
              const asDaily = Number(as?.daily_budget) > 0 ? Number((Number(as.daily_budget) / 100).toFixed(2)) : 0;
              const asLifetime = Number(as?.lifetime_budget) > 0 ? Number((Number(as.lifetime_budget) / 100).toFixed(2)) : 0;
              return {
                id: String(as.id),
                name: String(as.name || 'Conjunto de anuncios'),
                status: String(as?.status || 'PAUSED').toUpperCase(),
                effective_status: asEff,
                daily_budget_usd: asDaily,
                lifetime_budget_usd: asLifetime,
                end_time: as?.end_time ? String(as.end_time) : null,
                optimization_goal: as?.optimization_goal ? String(as.optimization_goal) : null,
                page_id: as?.promoted_object?.page_id ? String(as.promoted_object.page_id) : null,
              };
            })
            .sort((a: any, b: any) => Number(b.status === 'ACTIVE') - Number(a.status === 'ACTIVE'));

          const cDaily = Number(c?.daily_budget) > 0 ? Number((Number(c.daily_budget) / 100).toFixed(2)) : 0;
          const cLifetime = Number(c?.lifetime_budget) > 0 ? Number((Number(c.lifetime_budget) / 100).toFixed(2)) : 0;
          const riskCheck = isSharedBudgetCampaignRisky(
            {
              status: c?.status,
              effective_status: effStatus,
              stop_time: c?.stop_time || null,
              daily_budget_usd: cDaily,
              lifetime_budget_usd: cLifetime,
              adsets,
            },
            nowMs,
          );
          const adsetDailySum = adsets
            .filter((as: any) => as.effective_status === 'ACTIVE' && as.daily_budget_usd > 0)
            .reduce((acc: number, as: any) => acc + as.daily_budget_usd, 0);
          const adsetLifetimeSum = adsets
            .filter((as: any) => as.effective_status === 'ACTIVE' && as.lifetime_budget_usd > 0)
            .reduce((acc: number, as: any) => acc + as.lifetime_budget_usd, 0);

          return {
            id: String(c.id),
            name: String(c.name || 'Campaña Meta'),
            objective: c?.objective ? String(c.objective) : 'OUTCOME_LEADS',
            status: String(c?.status || 'PAUSED').toUpperCase(),
            effective_status: effStatus,
            stop_time: c?.stop_time ? String(c.stop_time) : null,
            daily_budget_usd: cDaily > 0 ? cDaily : Number(adsetDailySum.toFixed(2)),
            lifetime_budget_usd: cLifetime > 0 ? cLifetime : Number(adsetLifetimeSum.toFixed(2)),
            budget_type:
              cDaily > 0 || adsetDailySum > 0
                ? 'daily'
                : cLifetime > 0 || adsetLifetimeSum > 0
                  ? 'lifetime'
                  : 'unknown',
            is_risky_shared: riskCheck.risky,
            shared_budget_warning: riskCheck.reason,
            adsets,
          };
        })
        .filter((c: any) => c.adsets.length > 0)
        .sort((a: any, b: any) => {
          const aScore =
            (!a.is_risky_shared ? 8 : 0) +
            (a.effective_status === 'ACTIVE' ? 4 : 0) +
            (a.objective === 'OUTCOME_LEADS' ? 2 : 0) +
            (a.adsets.some((as: any) => as.optimization_goal === 'LEAD_GENERATION') ? 1 : 0);
          const bScore =
            (!b.is_risky_shared ? 8 : 0) +
            (b.effective_status === 'ACTIVE' ? 4 : 0) +
            (b.objective === 'OUTCOME_LEADS' ? 2 : 0) +
            (b.adsets.some((as: any) => as.optimization_goal === 'LEAD_GENERATION') ? 1 : 0);
          return bScore - aScore;
        });

      const scopedExistingCampaigns =
        auth.isAgencyScoped && auth.agencyScope
          ? existingCampaigns.filter((c: any) => isCampaignVisibleToAgency(c.id, auth.agencyScope))
          : existingCampaigns;

      return json({
        ok: true,
        has_write_permission: hasWritePermission,
        has_leads_permission: hasLeadsPermission,
        leadgen_tos_accepted: leadgenTosAccepted,
        ad_account: {
          account_id: activeAcc.account_id,
          account_name: activeAcc.display_name || activeAcc.account_name || activeAcc.account_id,
          currency: activeAcc.metadata?.currency || 'USD',
        },
        pages,
        lead_forms: leadForms,
        flyers,
        existing_campaigns: scopedExistingCampaigns,
        agency_scoped: auth.isAgencyScoped,
        max_daily_budget_usd: auth.agencyScope?.max_daily_budget_usd ?? null,
      });
    }

    // ── ACTION: generate_ai_campaign_proposal ────────────────────────────────────
    if (action === 'generate_ai_campaign_proposal') {
      const ninetyDaysAgo = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const objective = String(payload?.objective || 'OUTCOME_LEADS');
      const sourceCampaignName = String(payload?.source_campaign_name || '').trim();
      const countryCode = String(payload?.country_code || 'SV').trim().toUpperCase();
      const reqPageName = String(payload?.page_name || '').trim();
      const leadFormName = String(payload?.lead_form_name || '').trim();

      const [
        { data: companyRow },
        { data: productsRows },
        { data: qualifierCfg },
        { data: recentLeads },
        activeAcc,
      ] = await Promise.all([
        supabase.from('companies').select('name').eq('id', companyId).maybeSingle(),
        supabase
          .from('lead_products')
          .select('id, name')
          .eq('company_id', companyId)
          .eq('is_active', true)
          .order('name', { ascending: true }),
        supabase
          .from('lead_qualifier_configs')
          .select('pain_playbooks')
          .eq('company_id', companyId)
          .maybeSingle(),
        agencyScope
          ? Promise.resolve({ data: [] as any[] })
          : supabase
              .from('leads')
              .select('status, value, closing_amount, next_action_notes, notes, lost_notes, meta_campaign_name, interested_product_id, raw_meta_payload, source')
              .eq('company_id', companyId)
              .gte('created_at', ninetyDaysAgo)
              .order('created_at', { ascending: false })
              .limit(400),
        resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id),
      ]);

      let metaAdsRaw: any[] = [];
      if (activeAcc?.access_token && activeAcc?.account_id) {
        const adsRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/ads?fields=id,name,status,campaign{id,name,objective},creative{id,name,title,body,object_story_spec},insights.date_preset(last_90d){spend,impressions,reach,frequency,clicks,ctr,actions}&limit=35&access_token=${encodeURIComponent(activeAcc.access_token)}`,
          12000,
        );
        if (adsRes.ok && Array.isArray(adsRes.data?.data)) {
          metaAdsRaw = agencyScope
            ? adsRes.data.data.filter((ad: any) =>
                isCampaignVisibleToAgency(String(ad?.campaign?.id || ''), agencyScope),
              )
            : adsRes.data.data;
        }
      }

      const productMap = new Map<string, string>();
      const productNames: string[] = [];
      for (const pr of productsRows || []) {
        if (pr?.id && pr?.name) {
          productMap.set(String(pr.id), String(pr.name));
          productNames.push(String(pr.name));
        }
      }

      const ctx = buildAiCampaignContext({
        companyName: String(companyRow?.name || 'Nuestra Empresa').trim(),
        pageName: reqPageName,
        countryCode,
        products: productNames,
        leads: recentLeads || [],
        productMap,
        metaAds: metaAdsRaw,
      });

      const playbooksRaw = Array.isArray(qualifierCfg?.pain_playbooks) ? qualifierCfg.pain_playbooks : [];
      const playbookNotes = playbooksRaw
        .slice(0, 5)
        .map((pb: any) => `- ${pb?.label || pb?.keyword || 'Dolor'}: ${pb?.angle || pb?.message || ''}`.trim())
        .filter(Boolean);

      const mainPain = ctx.serious_pains[0] || 'control de inventarios, ventas y facturación DTE';
      const secondaryPain = ctx.serious_pains[1] || 'facturación electrónica DTE ante Hacienda y cobranza';
      const mainProduct = ctx.products[0] || ctx.page_name;
      const roleHook = ctx.serious_roles[0] ? `como ${ctx.serious_roles[0]}` : 'al frente de tu empresa';
      const defaultCampName = buildStandardizedCampaignName(ctx.page_name, objective, 'always_on', countryCode);

      const analysisSummary = {
        page_name: ctx.page_name,
        country_name: ctx.country_name,
        leads_analyzed: ctx.total_leads,
        won_deals: ctx.won_count,
        won_revenue: ctx.won_revenue,
        serious_leads: ctx.serious_count,
        erroneous_leads: ctx.erroneous_count,
        meta_ads_analyzed: ctx.top_meta_ads.length,
        top_ad_name: ctx.top_meta_ads[0]?.name || ctx.winning_crm_ads[0] || null,
        top_pains: ctx.serious_pains.slice(0, 3),
        serious_buyer_profile: ctx.serious_buyer_profile,
      };

      const script1 = `[0–5s GANCHO]: "¿Sigues perdiendo horas cuadrando ${mainPain} en hojas separadas?"\n[5–18s SOLUCIÓN]: "Con ${ctx.page_name}, ves tus ventas, inventarios y facturación electrónica DTE en tiempo real desde un solo lugar, sin depender de archivos regados."\n[18–25s CIERRE]: "Toca aquí abajo, deja tu WhatsApp real y agenda una demostración de 30 minutos para verlo con los números de tu empresa."`;
      const script2 = `[0–5s GANCHO]: "Si diriges una empresa en ${ctx.country_name} y ${secondaryPain} te está frenando, escucha esto."\n[5–18s SOLUCIÓN]: "En ${ctx.page_name} ordenamos tus compras, bodegas, facturación DTE y cuentas por cobrar para que decidas con datos al día."\n[18–25s CIERRE]: "Déjanos tu WhatsApp en el formulario y un asesor de nuestro equipo te muestra cómo aplicarlo esta semana."`;
      const script3 = `[0–5s GANCHO]: "¿Sabes exactamente cuánto estás ganando hoy en cada sucursal o proyecto?"\n[5–18s SOLUCIÓN]: "Empresas en ${ctx.country_name} trabajan con ${mainProduct} de ${ctx.page_name} para dejar atrás reprocesos manuales y tener claridad financiera al instante."\n[18–25s CIERRE]: "Haz clic abajo, confirma tu número de WhatsApp y aparta tu demostración en vivo de 30 minutos."`;

      const fallbackProposal = {
        campaign_name: defaultCampName,
        strategy_mode: 'always_on',
        daily_budget_usd: 5,
        recommended_angle:
          ctx.top_meta_ads[0]
            ? `Enfoque basado en ${ctx.total_leads} leads (${ctx.won_count} cierres) y tu mejor anuncio "${ctx.top_meta_ads[0].name}" ($${ctx.top_meta_ads[0].cpl ?? ctx.account_cpl ?? 'N/D'}/lead).`
            : `Enfoque directo en "${mainPain}", respaldado por ${ctx.won_count} ventas cerradas y ${ctx.serious_count} prospectos serios.`,
        ad_variations: [
          {
            label: 'Dolor #1 (Compradores reales)',
            headline: `Ordena ${mainPain.slice(0, 26)} sin Excel`,
            primary_text: `¿Sigues resolviendo ${mainPain} a mano o en hojas separadas?\n\nEn ${ctx.page_name} ayudamos a empresas en ${ctx.country_name} a controlar ventas, bodegas y facturación DTE en una sola pantalla.\n\nSolicita una demostración de 30 minutos por Google Meet y míralo funcionando.`,
            description: 'Demostración personalizada · Implementación guiada',
            cta: 'LEARN_MORE',
            video_script: script1,
            why_it_works: `Ataca "${mainPain}", el dolor más repetido entre tus ventas cerradas y leads serios.`,
          },
          {
            label: 'Filtro de leads serios',
            headline: 'Control real para gerentes y dueños',
            primary_text: `Si estás ${roleHook} en ${ctx.country_name} y necesitas dejar atrás reprocesos en ${secondaryPain}, esto es para ti.\n\nConfirmamos tu WhatsApp para mostrarte con casos reales cómo ordenamos tu operación diaria en ${ctx.page_name}.`,
            description: 'Solo empresas listas para ordenar su operación',
            cta: 'SIGN_UP',
            video_script: script2,
            why_it_works: `Habla directo al perfil serio (${ctx.serious_roles[0] || 'dueños y gerentes'}) para filtrar curiosos y bajar erróneos.`,
          },
          {
            label: 'Relevo fresco anti-fatiga',
            headline: 'Agenda tu demo en vivo de 30 min',
            primary_text: `¿Tu operación creció y tus controles manuales ya no alcanzan?\n\nDescubre cómo ${ctx.page_name} centraliza compras, inventario, facturación DTE y cobranza sin complicaciones.\n\nToca abajo y elige el horario que más te convenga esta semana.`,
            description: 'Respuesta en minutos por WhatsApp',
            cta: 'LEARN_MORE',
            video_script: script3,
            why_it_works: 'Renueva el gancho visual para evitar fatiga (>= 2.5x) y mantener estable el costo por lead.',
          },
        ],
        video_script: script1,
        anti_error_tips: [
          'Usa el formulario ganador con confirmación manual de WhatsApp para reducir curiosos y erróneos.',
          ctx.erroneous_count > 0
            ? `Detectamos ${ctx.erroneous_count} lead(s) erróneos recientes: pide confirmar el código de país (+503...) antes de enviar.`
            : 'Mantén 1 campaña siempre activa y releva el video cada vez que la frecuencia supere 2.5x.',
        ],
        analysis_summary: analysisSummary,
      };

      const apiKey = await loadOpenAiKey(supabase, companyId);
      if (!apiKey) {
        return json({ ok: true, ai_powered: false, proposal: fallbackProposal });
      }

      try {
        const metaTopBlock = ctx.top_meta_ads.length > 0
          ? ctx.top_meta_ads
              .map(
                (a, i) =>
                  `${i + 1}. "${a.name}" (Campaña: ${a.campaign_name || 'N/D'}) | ${a.leads} leads | $${a.spend} gastado | CPL ${a.cpl !== null ? `$${a.cpl}` : 'N/D'} | CTR ${a.ctr}% | Frec ${a.frequency}x${a.fatigued ? ' [FATIGADO >=2.5x]' : ''}${a.headline ? ` | Título: "${a.headline}"` : ''}${a.primary_text ? ` | Copy: "${a.primary_text}"` : ''}`,
              )
              .join('\n')
          : 'Sin historial reciente de anuncios individuales en Meta.';

        const fatiguedBlock = ctx.fatigued_meta_ads.length > 0
          ? ctx.fatigued_meta_ads.map((a) => `"${a.name}" (${a.frequency}x)`).join(', ')
          : 'Ninguno por encima de 2.5x';

        const prompt = `Eres Director de Campañas en Meta Ads y Guionista Comercial Senior en ${ctx.country_name}. Hablas en voz directa de "${ctx.page_name}" (empresa "${ctx.brand_name}").

CONTEXTO DE ESTA CAMPAÑA:
- Página que anuncia: ${ctx.page_name}
- País objetivo: ${ctx.country_name} (${countryCode})
- Objetivo: ${objective === 'OUTCOME_ENGAGEMENT' ? 'Crecimiento / Interacción en redes' : 'Generación de Leads (Formulario Instantáneo)'}
- Formulario elegido: ${leadFormName || 'Formulario activo principal'}
- Campaña previa a relevar: ${sourceCampaignName || 'Nueva campaña'}
- Productos/servicios reales activos en CRM: ${ctx.products.join(', ') || 'Según historial de leads e identidad de marca'}
${playbookNotes.length > 0 ? `- Playbooks configurados:\n${playbookNotes.join('\n')}` : ''}

INTELIGENCIA REAL DEL CRM (últimos 90 días — ${ctx.total_leads} leads):
- Ventas cerradas: ${ctx.won_count} cierres ($${ctx.won_revenue.toFixed(2)} USD total, ticket promedio $${ctx.avg_ticket.toFixed(2)})
- Leads serios en seguimiento activo: ${ctx.serious_count}
- Leads erróneos / curiosos: ${ctx.erroneous_count} | Perdidos: ${ctx.lost_count}
- Dolores #1 de compradores y leads serios: ${ctx.serious_pains.join(' | ') || 'Control operativo, facturación, seguimiento'}
- Cargos reales que compran o avanzan: ${ctx.serious_roles.join(', ') || 'Gerentes, dueños de negocio'}
- Cómo gestionan hoy antes de comprar: ${ctx.serious_methods.join(', ') || 'Excel y controles manuales'}
- Volumen reportado por leads serios: ${ctx.serious_volumes.join(', ') || 'No especificado'}
- Urgencias reportadas: ${ctx.serious_urgencies.join(', ') || 'No especificada'}
- Anuncios que trajeron ventas o leads serios en CRM: ${ctx.winning_crm_ads.join(' | ') || 'Sin etiqueta de anuncio'}
- Motivos de pérdida/descarte recientes: ${ctx.lost_reasons.join(' | ') || 'Ninguno registrado'}
- Perfil resumido del comprador serio: ${ctx.serious_buyer_profile}

DESEMPEÑO REAL EN META ADS (últimos 90 días):
- CPL promedio en anuncios: ${ctx.account_cpl !== null ? `$${ctx.account_cpl}` : 'Sin datos'} | CTR promedio: ${ctx.avg_ctr}%
- Top anuncios reales:
${metaTopBlock}
- Anuncios con fatiga creativa (>= 2.5x): ${fatiguedBlock}

REGLAS ESTRICTAS DE ESTILO Y COHERENCIA (INCUMPLIMIENTO = FALLO):
1. PROHIBIDO usar palabras robóticas o jerga de agencia/tech: NUNCA digas "B2B", "SaaS", "plataforma B2B SaaS", "solución integral", "transforma tu gestión", "potencia tu negocio", "ecosistema digital", "optimiza tus procesos".
2. Habla en español natural, cercano y empresarial de ${ctx.country_name}, como hablaría el director o asesor real de "${ctx.page_name}" frente a cámara.
3. No inventes productos ni promesas fuera de los productos reales, dolores reales y textos ganadores arriba listados. Si "${ctx.page_name}" es Arias Group o Arias Defense Components, adapta tu tono al negocio real reflejado en sus leads y anuncios.
4. Genera 3 ángulos CLARAMENTE DISTINTOS en "ad_variations":
   - Ángulo 1 ("Dolor #1 (Compradores reales)"): ataca el problema exacto que más se repite en los cierres y leads serios.
   - Ángulo 2 ("Filtro de leads serios"): filtra curiosos hablando directo al cargo/perfil serio real y pidiendo WhatsApp válido.
   - Ángulo 3 ("Relevo fresco anti-fatiga"): gancho visual distinto para bajar la frecuencia y mejorar los textos anteriores que se fatigaron.
5. Cada uno de los 3 ángulos DEBE traer su propio "video_script" listo para grabar o pasar a HeyGen (25 segundos exactos, con [0-5s Gancho], [5-18s Solución], [18-25s Cierre]) coherente al 100% con el título y texto de ese ángulo, y su "why_it_works" de 1 línea citando el dato real que lo respalda.
6. "campaign_name": usa "${defaultCampName}" o un nombre corto en MAYUSCULAS sin mes que siga ese mismo formato.

Responde SOLO JSON válido con esta estructura exacta:
{
  "campaign_name": "${defaultCampName}",
  "strategy_mode": "always_on",
  "daily_budget_usd": 5,
  "recommended_angle": "1 frase directa citando el patrón ganador encontrado entre CRM y Meta Ads",
  "ad_variations": [
    { "label": "Dolor #1 (Compradores reales)", "headline": "máx 42 chars sin jerga", "primary_text": "3 párrafos cortos naturales con llamado a demostración", "description": "subtítulo breve", "cta": "LEARN_MORE", "video_script": "[0-5s Gancho]...\\n[5-18s Solución]...\\n[18-25s Cierre]...", "why_it_works": "1 línea citando el dato real" },
    { "label": "Filtro de leads serios", "headline": "máx 42 chars sin jerga", "primary_text": "3 párrafos cortos filtrando al cliente correcto", "description": "subtítulo breve", "cta": "SIGN_UP", "video_script": "[0-5s Gancho]...\\n[5-18s Solución]...\\n[18-25s Cierre]...", "why_it_works": "1 línea citando el dato real" },
    { "label": "Relevo fresco anti-fatiga", "headline": "máx 42 chars sin jerga", "primary_text": "3 párrafos cortos con nuevo ángulo visual", "description": "subtítulo breve", "cta": "LEARN_MORE", "video_script": "[0-5s Gancho]...\\n[5-18s Solución]...\\n[18-25s Cierre]...", "why_it_works": "1 línea citando el dato real" }
  ],
  "video_script": "Mismo guión del Ángulo 1",
  "anti_error_tips": ["consejo 1 específico para filtrar erróneos", "consejo 2 basado en frecuencia/fatiga"]
}`;

        const aiRes = await fetchJsonWithTimeout('https://api.openai.com/v1/chat/completions', 25000, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            response_format: { type: 'json_object' },
            temperature: 0.45,
            messages: [{ role: 'user', content: prompt }],
          }),
        });

        if (aiRes.ok && aiRes.data?.choices?.[0]?.message?.content) {
          const parsed = JSON.parse(aiRes.data.choices[0].message.content);
          const usage = aiRes.data.usage || {};
          const promptTokens = Number(usage.prompt_tokens) || 0;
          const completionTokens = Number(usage.completion_tokens) || 0;
          const totalTokens = Number(usage.total_tokens) || promptTokens + completionTokens;
          const estimatedCostUsd = Number(((promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000).toFixed(6));

          await supabase.from('ai_usage_logs').insert({
            company_id: companyId,
            feature: 'meta_ads_ai_planner',
            provider: 'openai',
            model: 'gpt-4o-mini',
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: totalTokens,
            estimated_cost_usd: estimatedCostUsd,
            metadata: {
              objective,
              company_name: ctx.brand_name,
              page_name: ctx.page_name,
              leads_analyzed: ctx.total_leads,
              meta_ads_analyzed: ctx.top_meta_ads.length,
            },
          });

          const finalVariations =
            Array.isArray(parsed.ad_variations) && parsed.ad_variations.length > 0
              ? parsed.ad_variations.map((v: any, idx: number) => ({
                  ...fallbackProposal.ad_variations[idx % fallbackProposal.ad_variations.length],
                  ...v,
                  video_script:
                    String(v?.video_script || '').trim() ||
                    fallbackProposal.ad_variations[idx % fallbackProposal.ad_variations.length].video_script,
                }))
              : fallbackProposal.ad_variations;

          return json({
            ok: true,
            ai_powered: true,
            estimated_cost_usd: estimatedCostUsd,
            proposal: {
              ...fallbackProposal,
              ...parsed,
              ad_variations: finalVariations,
              video_script:
                finalVariations[0]?.video_script ||
                String(parsed.video_script || '').trim() ||
                fallbackProposal.video_script,
              analysis_summary: analysisSummary,
            },
          });
        }
      } catch (err) {
        console.warn('[meta-ads-insights] AI proposal fallback:', err);
      }
      return json({ ok: true, ai_powered: false, proposal: fallbackProposal });
    }

    // ── ACTION: toggle_campaign_status ───────────────────────────────────────────
    if (action === 'toggle_campaign_status') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const campaignId = String(payload?.campaign_id || '').trim();
      const nextStatus = payload?.status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';
      if (!/^\d+$/.test(campaignId)) {
        return json({ ok: false, error: 'campaign_id inválido' }, 400);
      }

      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Cuenta Meta Ads no encontrada' }, 404);
      }

      // Fail-closed anti-IDOR ownership check: confirm campaign belongs to active Ad Account
      const ownerRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}?fields=id,account_id&access_token=${encodeURIComponent(activeAcc.access_token)}`,
        8000,
      );
      if (!ownerRes.ok || ownerRes.data?.error) {
        return json({
          ok: false,
          error: formatMetaGraphError(ownerRes.data?.error, 'No se pudo verificar la propiedad de la campaña en Meta.'),
        }, 400);
      }
      const campOwnerAccId = normalizeAdAccountId(ownerRes.data?.account_id);
      if (!campOwnerAccId || campOwnerAccId !== activeAcc.account_id) {
        return json({ ok: false, error: 'La campaña no pertenece a la cuenta publicitaria activa.' }, 403);
      }
      if (auth.isAgencyScoped && !isCampaignVisibleToAgency(campaignId, auth.agencyScope)) {
        return forbiddenAgencyScope('Solo puedes pausar o activar campañas creadas por ti o asignadas a tu agencia.');
      }

      const updateRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}`,
        { status: nextStatus, access_token: activeAcc.access_token },
      );

      if (!updateRes.ok || updateRes.data?.error) {
        const errObj = updateRes.data?.error;
        if (isMetaPermissionError(errObj)) {
          return json(
            {
              ok: false,
              needs_write_permission: true,
              error:
                'Tu conexión actual de Meta Ads solo tiene permiso de lectura (ads_read). Reconecta habilitando ads_management para activar o pausar campañas desde el CRM.',
            },
            403,
          );
        }
        return json({
          ok: false,
          error: formatMetaGraphError(errObj, `Meta rechazó actualizar la campaña (HTTP ${updateRes.status})`),
        }, 400);
      }

      // When turning ON: only activate children that the CRM itself created as PAUSED drafts and
      // that were NEVER activated before. AdSets/Ads paused manually (e.g. a losing ad) stay paused.
      let draftChildrenActivated = 0;
      let pausedChildrenAds = 0;
      let activeAdsAfter: number | null = null;
      if (nextStatus === 'ACTIVE') {
        const { data: crmDraftRows } = await supabase
          .from('meta_crm_campaigns')
          .select('id, adset_id, ad_id, match_scope, first_activated_at')
          .eq('company_id', companyId)
          .eq('campaign_id', campaignId);

        const neverActivated = (crmDraftRows || []).filter((r: any) => !r.first_activated_at);
        const draftIds = new Set<string>();
        for (const r of neverActivated) {
          // Shared-budget launches reuse an EXISTING AdSet → never touch it, only the new Ad.
          if (r.adset_id && r.match_scope !== 'ad_only') draftIds.add(String(r.adset_id));
          if (r.ad_id) draftIds.add(String(r.ad_id));
        }

        if (draftIds.size > 0) {
          const draftIdList = [...draftIds];
          const activations = await Promise.all(
            draftIdList.map((childId) =>
              postMetaForm(`https://graph.facebook.com/${META_API_VERSION}/${childId}`, {
                status: 'ACTIVE',
                access_token: activeAcc.access_token,
              }),
            ),
          );
          const succeededIds = new Set<string>();
          activations.forEach((r, idx) => {
            if (r.ok && !r.data?.error) succeededIds.add(draftIdList[idx]);
          });
          draftChildrenActivated = succeededIds.size;

          // Only stamp first_activated_at on rows whose required draft children ACTUALLY activated
          const activatedRowIds = neverActivated
            .filter((r: any) => {
              const adSetReq = r.adset_id && r.match_scope !== 'ad_only' ? String(r.adset_id) : null;
              const adReq = r.ad_id ? String(r.ad_id) : null;
              return (!adSetReq || succeededIds.has(adSetReq)) && (!adReq || succeededIds.has(adReq));
            })
            .map((r: any) => r.id);

          if (activatedRowIds.length > 0) {
            await supabase
              .from('meta_crm_campaigns')
              .update({ first_activated_at: new Date().toISOString(), updated_at: new Date().toISOString() })
              .in('id', activatedRowIds);
          }
        }

        const adsRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/ads?fields=id,status,effective_status&limit=100&access_token=${encodeURIComponent(activeAcc.access_token)}`,
          8000,
        ).catch(() => null);
        if (adsRes?.ok && Array.isArray(adsRes.data?.data)) {
          const rows = adsRes.data.data;
          pausedChildrenAds = rows.filter((r: any) => String(r?.status || '').toUpperCase() === 'PAUSED').length;
          activeAdsAfter = rows.filter((r: any) => String(r?.status || '').toUpperCase() === 'ACTIVE').length;
        }
      }

      // Verify live status in Meta after update so CRM never reports stale status
      const verifyRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}?fields=status,effective_status&access_token=${encodeURIComponent(activeAcc.access_token)}`,
        6000,
      ).catch(() => null);
      const verifiedOk = Boolean(verifyRes?.ok && !verifyRes?.data?.error && verifyRes?.data?.status);
      const verifiedStatus = verifiedOk ? String(verifyRes!.data.status).toUpperCase() : 'UNVERIFIED';
      const verifiedEffectiveStatus = verifiedOk
        ? String(verifyRes!.data.effective_status || verifiedStatus).toUpperCase()
        : 'UNVERIFIED';

      if (verifiedOk && verifiedStatus !== nextStatus) {
        return json(
          {
            ok: false,
            error: `Meta devolvió estado ${verifiedStatus} en lugar de ${nextStatus}. Revisa directamente en Meta Ads Manager.`,
            verified_status: verifiedStatus,
          },
          409,
        );
      }

      return json({
        ok: true,
        campaign_id: campaignId,
        status: nextStatus,
        verified_status: verifiedStatus,
        verified_effective_status: verifiedEffectiveStatus,
        draft_children_activated: draftChildrenActivated,
        paused_children_ads: pausedChildrenAds,
        active_ads_after: activeAdsAfter,
      });
    }

    // ── ACTION: toggle_entity_status (Pause/Activate individual AdSet or Ad) ────
    if (action === 'toggle_entity_status') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const entityType = payload?.entity_type === 'adset' ? 'adset' : payload?.entity_type === 'ad' ? 'ad' : '';
      const entityId = String(payload?.entity_id || '').trim();
      const nextStatus = payload?.status === 'ACTIVE' ? 'ACTIVE' : payload?.status === 'PAUSED' ? 'PAUSED' : '';
      if (!entityType || !/^\d+$/.test(entityId) || !nextStatus) {
        return json({ ok: false, error: 'Parámetros inválidos (entity_type, entity_id, status).' }, 400);
      }

      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Cuenta Meta Ads no encontrada' }, 404);
      }
      const tokenParam = encodeURIComponent(activeAcc.access_token);

      // Ownership check: ensure entity belongs to this company's connected Ad Account (anti-IDOR)
      const preRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}?fields=id,account_id,campaign_id,name,status,effective_status&access_token=${tokenParam}`,
        8000,
      );
      if (!preRes.ok || preRes.data?.error) {
        return json({
          ok: false,
          error: formatMetaGraphError(preRes.data?.error, `No se pudo leer el ${entityType === 'ad' ? 'anuncio' : 'conjunto'} en Meta.`),
        }, 400);
      }
      const ownerAccId = normalizeAdAccountId(preRes.data?.account_id);
      if (!ownerAccId || ownerAccId !== activeAcc.account_id) {
        return json({ ok: false, error: 'El elemento no pertenece a la cuenta publicitaria activa.' }, 403);
      }
      if (auth.isAgencyScoped && !isCampaignVisibleToAgency(preRes.data?.campaign_id, auth.agencyScope)) {
        return forbiddenAgencyScope('Solo puedes modificar conjuntos o anuncios de tus campañas autorizadas.');
      }

      const updateRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}`,
        { status: nextStatus, access_token: activeAcc.access_token },
      );
      if (!updateRes.ok || updateRes.data?.error) {
        const errObj = updateRes.data?.error;
        if (isMetaPermissionError(errObj)) {
          return json(
            {
              ok: false,
              needs_write_permission: true,
              error: 'Tu conexión Meta Ads necesita permiso ads_management para activar o pausar anuncios y conjuntos.',
            },
            403,
          );
        }
        return json({
          ok: false,
          error: formatMetaGraphError(errObj, `Meta rechazó actualizar el ${entityType === 'ad' ? 'anuncio' : 'conjunto'}.`),
        }, 400);
      }

      // Live read-back verification from Meta
      const verifyRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}?fields=status,effective_status&access_token=${tokenParam}`,
        6000,
      ).catch(() => null);
      const verifiedOk = Boolean(verifyRes?.ok && !verifyRes?.data?.error && verifyRes?.data?.status);
      const verifiedStatus = verifiedOk ? String(verifyRes!.data.status).toUpperCase() : 'UNVERIFIED';
      const verifiedEffectiveStatus = verifiedOk
        ? String(verifyRes!.data.effective_status || verifiedStatus).toUpperCase()
        : 'UNVERIFIED';

      if (verifiedOk && verifiedStatus !== nextStatus) {
        return json(
          {
            ok: false,
            error: `Meta devolvió estado ${verifiedStatus} en lugar de ${nextStatus}. Revisa en Meta Ads Manager.`,
            verified_status: verifiedStatus,
          },
          409,
        );
      }

      return json({
        ok: true,
        entity_type: entityType,
        entity_id: entityId,
        entity_name: String(preRes.data?.name || ''),
        status: nextStatus,
        verified_status: verifiedStatus,
        verified_effective_status: verifiedEffectiveStatus,
      });
    }

    // ── ACTION: update_entity_budget (Edit daily_budget on Campaign [CBO] or AdSet [ABO]) ──
    if (action === 'update_entity_budget') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const entityType = payload?.entity_type === 'campaign' ? 'campaign' : payload?.entity_type === 'adset' ? 'adset' : '';
      const entityId = String(payload?.entity_id || '').trim();
      const nextBudgetRaw = Number(payload?.daily_budget_usd);
      if (!entityType || !/^\d+$/.test(entityId)) {
        return json({ ok: false, error: 'Parámetros inválidos (entity_type, entity_id).' }, 400);
      }

      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Cuenta Meta Ads no encontrada' }, 404);
      }
      const tokenParam = encodeURIComponent(activeAcc.access_token);

      const fields = entityType === 'adset'
        ? 'id,account_id,name,status,effective_status,daily_budget,lifetime_budget,campaign_id'
        : 'id,account_id,name,status,effective_status,daily_budget,lifetime_budget';
      const preRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}?fields=${encodeURIComponent(fields)}&access_token=${tokenParam}`,
        8000,
      );
      if (!preRes.ok || preRes.data?.error) {
        return json({
          ok: false,
          error: formatMetaGraphError(preRes.data?.error, 'No se pudo leer el presupuesto actual en Meta.'),
        }, 400);
      }
      const ownerAccId = normalizeAdAccountId(preRes.data?.account_id);
      if (!ownerAccId || ownerAccId !== activeAcc.account_id) {
        return json({ ok: false, error: 'El elemento no pertenece a la cuenta publicitaria activa.' }, 403);
      }
      const targetCampIdForBudget = entityType === 'campaign' ? entityId : String(preRes.data?.campaign_id || '').trim();
      if (auth.isAgencyScoped && !isCampaignVisibleToAgency(targetCampIdForBudget, auth.agencyScope)) {
        return forbiddenAgencyScope('Solo puedes editar presupuesto en tus campañas autorizadas.');
      }

      const curDaily = Number(preRes.data?.daily_budget) > 0 ? Number((Number(preRes.data.daily_budget) / 100).toFixed(2)) : null;
      const curLifetime = Number(preRes.data?.lifetime_budget) > 0 ? Number((Number(preRes.data.lifetime_budget) / 100).toFixed(2)) : null;
      const validation = validateEntityBudgetEdit({
        currentDailyBudget: curDaily,
        currentLifetimeBudget: curLifetime,
        nextDailyBudgetUsd: nextBudgetRaw,
      });
      if (!validation.ok) {
        return json({ ok: false, error: validation.error }, 400);
      }
      if (auth.isAgencyScoped && auth.agencyScope) {
        const capCheck = validateAgencyDailyBudgetCap(validation.daily_budget_usd, auth.agencyScope.max_daily_budget_usd);
        if (!capCheck.ok) {
          return json({ ok: false, error: capCheck.error }, 400);
        }
      }

      const updateRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}`,
        { daily_budget: String(validation.daily_budget_cents), access_token: activeAcc.access_token },
      );
      if (!updateRes.ok || updateRes.data?.error) {
        const errObj = updateRes.data?.error;
        if (isMetaPermissionError(errObj)) {
          return json(
            {
              ok: false,
              needs_write_permission: true,
              error: 'Tu conexión Meta Ads necesita permiso ads_management para editar presupuestos.',
            },
            403,
          );
        }
        return json({
          ok: false,
          error: formatMetaGraphError(errObj, 'Meta rechazó actualizar el presupuesto diario.'),
        }, 400);
      }

      // Live read-back verification from Meta
      const verifyRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}?fields=id,daily_budget,lifetime_budget,status,effective_status&access_token=${tokenParam}`,
        6000,
      ).catch(() => null);
      const verifiedCents = Number(verifyRes?.data?.daily_budget);
      const verifiedDailyUsd =
        verifyRes?.ok && Number.isFinite(verifiedCents) && verifiedCents > 0
          ? Number((verifiedCents / 100).toFixed(2))
          : validation.daily_budget_usd;

      if (verifyRes?.ok && Number.isFinite(verifiedCents) && verifiedCents !== validation.daily_budget_cents) {
        return json(
          {
            ok: false,
            error: `Meta reportó $${verifiedDailyUsd.toFixed(2)}/día en lugar de $${validation.daily_budget_usd.toFixed(2)}/día. Revisa en Meta Ads Manager.`,
            verified_daily_budget_usd: verifiedDailyUsd,
          },
          409,
        );
      }

      // Keep meta_crm_campaigns.daily_budget_usd in sync so the 15-min guardrail uses the new budget
      const parentCampaignId = entityType === 'campaign' ? entityId : String(preRes.data?.campaign_id || '').trim();
      if (parentCampaignId) {
        try {
          let syncedCampaignDaily = verifiedDailyUsd;
          if (entityType === 'adset') {
            const siblingRes = await fetchJsonWithTimeout(
              `https://graph.facebook.com/${META_API_VERSION}/${parentCampaignId}/adsets?fields=id,status,effective_status,daily_budget&limit=50&access_token=${tokenParam}`,
              8000,
            ).catch(() => null);
            if (siblingRes?.ok && Array.isArray(siblingRes.data?.data)) {
              const activeSum = siblingRes.data.data
                .filter((s: any) => String(s?.effective_status || s?.status || '').toUpperCase() === 'ACTIVE')
                .reduce((acc: number, s: any) => acc + (Number(s?.daily_budget) > 0 ? Number(s.daily_budget) / 100 : 0), 0);
              if (activeSum > 0) syncedCampaignDaily = Number(activeSum.toFixed(2));
            }
          }
          await supabase
            .from('meta_crm_campaigns')
            .update({ daily_budget_usd: syncedCampaignDaily, updated_at: new Date().toISOString() })
            .eq('company_id', companyId)
            .eq('campaign_id', parentCampaignId);
        } catch (syncErr: any) {
          console.warn('[meta-ads-insights] guardrail budget sync warning:', syncErr?.message || syncErr);
        }
      }

      return json({
        ok: true,
        entity_type: entityType,
        entity_id: entityId,
        entity_name: String(preRes.data?.name || ''),
        previous_daily_budget_usd: curDaily,
        verified_daily_budget_usd: verifiedDailyUsd,
        learning_reset_warning: validation.learning_reset_warning,
      });
    }

    // ── ACTION: get_recommendations (Paso 3: Meta Ads + CRM Optimization Engine) ─
    if (action === 'get_recommendations') {
      const fallbackRange = computeDateRangePreset('mtd');
      const since = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.since || ''))
        ? String(payload.since)
        : fallbackRange.since;
      const until = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.until || ''))
        ? String(payload.until)
        : fallbackRange.until;

      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({
          ok: true,
          connected: false,
          since,
          until,
          ad_account_id: null,
          recommendations: [],
          summary: {
            total: 0,
            active_count: 0,
            dismissed_count: 0,
            critical_count: 0,
            opportunity_count: 0,
            warning_count: 0,
            crm_quality_count: 0,
            meta_native_count: 0,
            live_actionable_count: 0,
            estimated_savings_usd: 0,
            opportunity_score: null,
            potential_score_lift: 0,
            potential_opportunity_score: null,
            analyzed_campaigns: 0,
            analyzed_adsets: 0,
            analyzed_ads: 0,
            generated_at: new Date().toISOString(),
          },
          audit_log: [],
          can_manage_meta_ads: auth.canManageMetaAds,
        });
      }

      const timeRangeParam = encodeURIComponent(JSON.stringify({ since, until }));
      const tokenParam = encodeURIComponent(activeAcc.access_token || '');
      const sinceTs = `${since}T00:00:00-06:00`;
      const untilTs = `${until}T23:59:59.999-06:00`;

      const campMetaFieldsFull =
        'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget,issues_info,recommendations,ads.limit(100){id,name,adset_id,status,configured_status,effective_status,issues_info,ad_review_feedback,creative{thumbnail_url,image_url,title,body}},adsets.limit(50){id,name,status,effective_status,daily_budget,lifetime_budget,start_time,end_time,optimization_goal,issues_info}';
      const campMetaFieldsMid =
        'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget,issues_info,ads.limit(50){id,name,adset_id,status,effective_status,issues_info,creative{thumbnail_url,image_url}},adsets.limit(50){id,name,status,effective_status,daily_budget,lifetime_budget,end_time}';

      const campMetaUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/campaigns` +
        `?fields=${encodeURIComponent(campMetaFieldsFull)}&limit=60&access_token=${tokenParam}`;
      const campInsUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
        `?level=campaign&fields=campaign_id,campaign_name,objective,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,cost_per_action_type` +
        `&time_range=${timeRangeParam}&limit=60&access_token=${tokenParam}`;
      const campTodayUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
        `?level=campaign&fields=campaign_id,spend,actions&date_preset=today&limit=100&access_token=${tokenParam}`;
      const adsetsInsUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
        `?level=adset&fields=campaign_id,adset_id,adset_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
        `&time_range=${timeRangeParam}&limit=200&access_token=${tokenParam}`;
      const adsetsTodayUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
        `?level=adset&fields=campaign_id,adset_id,spend,actions&date_preset=today&limit=200&access_token=${tokenParam}`;
      const adsInsUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
        `?level=ad&fields=campaign_id,adset_id,ad_id,ad_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
        `&time_range=${timeRangeParam}&limit=250&access_token=${tokenParam}`;
      const adsTodayUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
        `?level=ad&fields=campaign_id,ad_id,spend,actions&date_preset=today&limit=250&access_token=${tokenParam}`;

      const [
        campMetaRes,
        campInsRes,
        campTodayRes,
        adsetsInsRes,
        adsetsTodayRes,
        adsInsRes,
        adsTodayRes,
        nativeRecsBundle,
        capiCfgRes,
        crmLeadsRes,
        wonLeadsRes,
        guardrailRulesRes,
        recActionsRes,
      ] = await Promise.all([
        fetchJsonWithTimeout(campMetaUrl, 12000).catch(() => null),
        fetchJsonWithTimeout(campInsUrl, 12000).catch(() => null),
        fetchJsonWithTimeout(campTodayUrl, 8000).catch(() => null),
        fetchJsonWithTimeout(adsetsInsUrl, 12000).catch(() => null),
        fetchJsonWithTimeout(adsetsTodayUrl, 8000).catch(() => null),
        fetchJsonWithTimeout(adsInsUrl, 12000).catch(() => null),
        fetchJsonWithTimeout(adsTodayUrl, 8000).catch(() => null),
        fetchMetaNativeRecommendationsAndScore(activeAcc.account_id, activeAcc.access_token),
        supabase
          .from('meta_capi_configs')
          .select('enabled, dataset_id')
          .eq('company_id', companyId)
          .eq('ad_account_id', activeAcc.account_id)
          .maybeSingle(),
        supabase
          .from('leads')
          .select('id, name, company_name, phone, assigned_to, source, status, value, closing_amount, created_at, lost_notes, meta_campaign_name, raw_meta_payload')
          .eq('company_id', companyId)
          .gte('created_at', sinceTs)
          .lte('created_at', untilTs)
          .limit(3000),
        supabase
          .from('leads')
          .select('id, name, company_name, assigned_to, source, status, value, closing_amount, internal_won_date, created_at, meta_campaign_name, raw_meta_payload')
          .eq('company_id', companyId)
          .in('status', ['Cerrado', 'Cliente'])
          .gte('internal_won_date', sinceTs)
          .lte('internal_won_date', untilTs)
          .limit(1000),
        supabase
          .from('meta_ads_guardrail_rules')
          .select('*')
          .eq('company_id', companyId)
          .order('created_at', { ascending: true }),
        supabase
          .from('meta_ads_recommendation_actions')
          .select('*')
          .eq('company_id', companyId)
          .eq('ad_account_id', activeAcc.account_id)
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      let metaCampaignRows: any[] = [];
      if (campMetaRes?.ok && !campMetaRes?.data?.error && Array.isArray(campMetaRes?.data?.data)) {
        metaCampaignRows = campMetaRes.data.data;
      } else {
        const midRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/campaigns?fields=${encodeURIComponent(campMetaFieldsMid)}&limit=60&access_token=${tokenParam}`,
          10000,
        ).catch(() => null);
        if (midRes?.ok && !midRes?.data?.error && Array.isArray(midRes?.data?.data)) {
          metaCampaignRows = midRes.data.data;
        }
      }

      const rawCampRows = campInsRes?.ok && Array.isArray(campInsRes?.data?.data) ? campInsRes.data.data : [];
      const agg = aggregateMetaInsights([], rawCampRows, null);

      const todayByCamp = new Map<string, CampaignTodayMetrics>();
      for (const r of Array.isArray(campTodayRes?.data?.data) ? campTodayRes.data.data : []) {
        if (!r?.campaign_id) continue;
        const sp = Number((Number(r.spend) || 0).toFixed(2));
        const ld = extractMetaLeadCount(r.actions);
        todayByCamp.set(String(r.campaign_id), {
          spend: sp,
          meta_leads: ld,
          cpl: ld > 0 ? Number((sp / ld).toFixed(2)) : 0,
        });
      }

      const crmLeadsRaw = crmLeadsRes?.data || [];
      const wonLeadsRaw = wonLeadsRes?.data || [];
      const crmLeadsForAttribution: CrmAttributionLeadInput[] = [];
      const metaAdsQualityInputs: LeadQualityLeadInput[] = [];
      const metaOrSocialQualityInputs: LeadQualityLeadInput[] = [];

      for (const l of crmLeadsRaw) {
        const origin = classifyLeadOrigin(l);
        const isMetaOrSheet = origin.is_meta_or_social || isMetaOrSheetsLead(l);
        const dayKey = toSvYmd(l.created_at);
        const rawMeta = l.raw_meta_payload && typeof l.raw_meta_payload === 'object' ? l.raw_meta_payload : null;
        const resolvedAdName = rawMeta?.ad_name || rawMeta?.fields?.['ANUNCIO DE CONVERSION'] || l.meta_campaign_name || null;
        const isWon = l.status === 'Cerrado' || l.status === 'Cliente';
        const dealAmount = resolveWonDealAmount(l);
        const potentialVal = Number(l.value) || 0;

        crmLeadsForAttribution.push({
          id: l.id,
          name: l.name || 'Lead sin nombre',
          company_name: l.company_name || null,
          phone: l.phone || null,
          status: l.status || 'Nuevo',
          amount: dealAmount,
          value: potentialVal,
          created_date: dayKey,
          campaign_id: rawMeta?.campaign_id ? String(rawMeta.campaign_id) : null,
          campaign_label: origin.campaign_label,
          ad_name: resolvedAdName,
          sheet_name: rawMeta?.sheet_name || null,
          lost_notes: l.lost_notes || null,
          is_won: isWon,
          is_meta_or_social: isMetaOrSheet,
          is_meta_ads: origin.is_meta_ads,
        });

        const qItem: LeadQualityLeadInput = {
          id: l.id,
          name: l.name || 'Lead sin nombre',
          company_name: l.company_name || null,
          phone: l.phone || null,
          assigned_to: l.assigned_to || null,
          advisor_name: null,
          status: l.status || 'Nuevo',
          amount: dealAmount,
          value: potentialVal,
          created_date: dayKey,
          campaign_label: resolvedAdName || origin.campaign_label,
          lost_notes: l.lost_notes || null,
          is_won: isWon,
        };
        if (origin.is_meta_ads) metaAdsQualityInputs.push(qItem);
        if (isMetaOrSheet) metaOrSocialQualityInputs.push(qItem);
      }

      const wonItemsForAttr = wonLeadsRaw.map((l: any) => {
        const origin = classifyLeadOrigin(l);
        const rawMeta = l.raw_meta_payload && typeof l.raw_meta_payload === 'object' ? l.raw_meta_payload : null;
        return {
          id: l.id,
          name: l.name || 'Lead sin nombre',
          company_name: l.company_name || null,
          status: l.status,
          amount: Number(resolveWonDealAmount(l).toFixed(2)),
          won_date: toSvYmd(l.internal_won_date || l.created_at),
          created_date: toSvYmd(l.created_at),
          is_meta_source: origin.is_meta_or_social,
          is_meta_ads: origin.is_meta_ads,
          campaign_label: origin.campaign_label,
          ad_name: rawMeta?.ad_name || rawMeta?.fields?.['ANUNCIO DE CONVERSION'] || l.meta_campaign_name || null,
          sheet_name: rawMeta?.sheet_name || null,
        };
      });

      const zeroSpendPlaceholders = buildZeroSpendCampaignPoints(
        metaCampaignRows,
        new Set(agg.campaigns.map((c) => String(c.campaign_id))),
      );

      const enriched = enrichAndRankCampaigns(
        [...agg.campaigns, ...zeroSpendPlaceholders],
        metaCampaignRows,
        crmLeadsForAttribution,
        wonItemsForAttr,
        new Date(),
        rawCampRows,
        since,
        todayByCamp,
      );

      // Index Meta metadata and insights by campaign_id
      const metaByCampId = new Map<string, any>();
      for (const m of metaCampaignRows) {
        if (m?.id) metaByCampId.set(String(m.id), m);
      }
      const groupByCamp = (rows: any[]): Map<string, any[]> => {
        const map = new Map<string, any[]>();
        for (const r of rows || []) {
          const cid = String(r?.campaign_id || '').trim();
          if (!cid) continue;
          const list = map.get(cid) || [];
          list.push(r);
          map.set(cid, list);
        }
        return map;
      };
      const adsetsInsByCamp = groupByCamp(Array.isArray(adsetsInsRes?.data?.data) ? adsetsInsRes.data.data : []);
      const adsetsTodayByCamp = groupByCamp(Array.isArray(adsetsTodayRes?.data?.data) ? adsetsTodayRes.data.data : []);
      const adsInsByCamp = groupByCamp(Array.isArray(adsInsRes?.data?.data) ? adsInsRes.data.data : []);
      const adsTodayByCamp = groupByCamp(Array.isArray(adsTodayRes?.data?.data) ? adsTodayRes.data.data : []);

      const mapCrmLeadForAd = (l: any): AdLevelCrmLeadInput => {
        const rawMeta = l?.raw_meta_payload && typeof l.raw_meta_payload === 'object' ? l.raw_meta_payload : null;
        return {
          id: String(l.id),
          status: String(l.status || 'Nuevo'),
          amount: resolveWonDealAmount(l),
          is_won: l.status === 'Cerrado' || l.status === 'Cliente',
          ad_id: rawMeta?.ad_id ? String(rawMeta.ad_id) : null,
          ad_name: rawMeta?.ad_name || rawMeta?.fields?.['ANUNCIO DE CONVERSION'] || l.meta_campaign_name || null,
        };
      };
      const adLevelCrmLeads = crmLeadsRaw.map(mapCrmLeadForAd);
      const adLevelWonLeads = wonLeadsRaw.map(mapCrmLeadForAd);

      const bundles: CampaignBreakdownBundle[] = enriched.campaigns.map((camp) => {
        const cid = String(camp.campaign_id);
        const metaRow = metaByCampId.get(cid) || null;
        const adsetsMeta = Array.isArray(metaRow?.adsets?.data) ? metaRow.adsets.data : [];
        const adsMeta = Array.isArray(metaRow?.ads?.data) ? metaRow.ads.data : [];
        const bd = buildCampaignEntityBreakdown({
          campaignMeta: metaRow,
          adsetsMeta,
          adsetsInsights: adsetsInsByCamp.get(cid) || [],
          adsetsToday: adsetsTodayByCamp.get(cid) || [],
          adsMeta,
          adsInsights: adsInsByCamp.get(cid) || [],
          adsToday: adsTodayByCamp.get(cid) || [],
          crmLeads: adLevelCrmLeads,
          wonLeads: adLevelWonLeads,
          objective: camp.objective,
          campaignName: camp.campaign_name,
        });
        return {
          campaign: camp,
          budget_level: bd.budget_level,
          campaign_daily_budget: bd.campaign_daily_budget,
          campaign_lifetime_budget: bd.campaign_lifetime_budget,
          can_edit_campaign_budget: bd.can_edit_campaign_budget,
          adsets: bd.adsets,
          ads: bd.ads,
        };
      });

      const effectiveQualityInputs =
        metaAdsQualityInputs.length > 0 ? metaAdsQualityInputs : metaOrSocialQualityInputs;
      const metaQuality = computeLeadQualityBreakdown(effectiveQualityInputs, {
        leadSpend: agg.summary.lead_campaigns_spend || agg.summary.spend,
        baseCpl: agg.summary.lead_campaigns_cpl || agg.summary.cpl,
      });

      const allRules = guardrailRulesRes?.data || [];
      const defaultRule = allRules.find((r: any) => !r.campaign_id) || null;

      const actionsLog = recActionsRes?.data || [];
      const nowMs = Date.now();
      const dismissedKeys = new Set<string>();
      for (const act of actionsLog) {
        if (act?.status === 'dismissed' && act?.recommendation_key) {
          const untilMs = act.dismiss_until ? Date.parse(act.dismiss_until) : NaN;
          if (!Number.isFinite(untilMs) || untilMs > nowMs) {
            dismissedKeys.add(String(act.recommendation_key));
          }
        }
      }

      // Merge account-level Meta recommendations with any campaign-level recommendations returned on campaigns
      const metaNativeList: MetaNativeRecommendationLike[] = [
        ...(nativeRecsBundle?.recommendations || []),
      ];
      for (const mCamp of metaCampaignRows) {
        const campRecs = Array.isArray(mCamp?.recommendations)
          ? mCamp.recommendations
          : Array.isArray(mCamp?.recommendations?.data)
            ? mCamp.recommendations.data
            : [];
        for (const cr of campRecs) {
          if (cr && typeof cr === 'object') {
            metaNativeList.push({
              ...cr,
              campaign_id: String(mCamp.id || ''),
              object_ids: Array.isArray(cr.object_ids) && cr.object_ids.length > 0
                ? cr.object_ids
                : mCamp.id
                  ? [String(mCamp.id)]
                  : [],
            });
          }
        }
      }

      const capiEnabledForAcc = Boolean(capiCfgRes?.data?.enabled && capiCfgRes?.data?.dataset_id);

      const recResult = buildMetaAdsRecommendations({
        campaigns: enriched.campaigns,
        bundles,
        metaQuality,
        guardrailRule: defaultRule,
        metaNativeRecommendations: metaNativeList,
        opportunityScore: nativeRecsBundle?.opportunity_score ?? null,
        capiEnabled: capiEnabledForAcc,
        metaNativeEndpointOk: Boolean(nativeRecsBundle?.endpoint_ok),
        metaNativeError: nativeRecsBundle?.error || null,
        dismissedKeys,
      });

      const metaErr =
        !campInsRes?.ok || campInsRes?.data?.error
          ? campInsRes?.data?.error?.message || null
          : null;

      let finalRecs = recResult.recommendations;
      let finalSummary = recResult.summary;
      let finalAuditLog = actionsLog.slice(0, 30);

      if (auth.isAgencyScoped && auth.agencyScope) {
        const scope = auth.agencyScope;
        finalRecs = recResult.recommendations.filter(
          (r: any) =>
            r.source !== 'crm' &&
            r.category !== 'crm_quality' &&
            r.action_type !== 'configure_capi' &&
            r.action_type !== 'open_leads_erroneous' &&
            r.action_type !== 'open_leads_uncontacted' &&
            Boolean(r.campaign_id) &&
            isCampaignVisibleToAgency(r.campaign_id, scope),
        );
        const activeScoped = finalRecs.filter((r: any) => !r.dismissed);
        finalSummary = {
          ...recResult.summary,
          total: finalRecs.length,
          active_count: activeScoped.length,
          dismissed_count: finalRecs.length - activeScoped.length,
          critical_count: activeScoped.filter((r: any) => r.category === 'critical').length,
          opportunity_count: activeScoped.filter((r: any) => r.category === 'opportunity').length,
          warning_count: activeScoped.filter((r: any) => r.category === 'warning').length,
          crm_quality_count: 0,
          live_actionable_count: activeScoped.filter((r: any) => r.is_live_meta_action).length,
        };
        finalAuditLog = actionsLog
          .filter((a: any) => a?.actor_user_id === auth.userId)
          .slice(0, 20);
      }

      return json({
        ok: true,
        connected: true,
        since,
        until,
        ad_account_id: activeAcc.account_id,
        recommendations: finalRecs,
        summary: finalSummary,
        audit_log: finalAuditLog,
        can_manage_meta_ads: auth.canManageMetaAds,
        agency_scoped: auth.isAgencyScoped,
        ...(metaErr ? { meta_error: metaErr } : {}),
      });
    }

    // ── ACTION: apply_recommendation (Paso 3: 1-Click Verified Meta Action / 7d Dismiss) ─
    if (action === 'apply_recommendation') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();

      const recommendationKey = String(payload?.recommendation_key || '').trim();
      const ruleCode = String(payload?.rule_code || 'manual_recommendation').trim().slice(0, 80);
      const actionType = String(payload?.action_type || '').trim();
      const entityType = String(payload?.entity_type || '').trim();
      const entityId = String(payload?.entity_id || '').trim();
      const entityName = String(payload?.entity_name || '').trim().slice(0, 200) || entityId;
      const reason = String(payload?.reason || '').trim().slice(0, 500) || null;
      const metricsSnapshot = payload?.metrics_snapshot && typeof payload.metrics_snapshot === 'object'
        ? payload.metrics_snapshot
        : null;

      if (!recommendationKey || !actionType || !entityType || !entityId) {
        return json({ ok: false, error: 'Parámetros requeridos faltantes para aplicar recomendación.' }, 400);
      }

      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Cuenta Meta Ads no encontrada' }, 404);
      }

      // Case A: Dismiss for 7 days (CRM-only, zero Meta mutation)
      if (actionType === 'dismiss') {
        const dismissUntilIso = new Date(Date.now() + 7 * 86_400_000).toISOString();
        const { data: savedRow, error: insErr } = await supabase
          .from('meta_ads_recommendation_actions')
          .insert({
            company_id: companyId,
            ad_account_id: activeAcc.account_id,
            recommendation_key: recommendationKey,
            rule_code: ruleCode,
            entity_type: ['campaign', 'adset', 'ad', 'account'].includes(entityType) ? entityType : 'account',
            entity_id: entityId,
            entity_name: entityName,
            action_type: 'dismiss',
            status: 'dismissed',
            actor_user_id: auth.userId,
            actor_name: auth.fullName,
            metrics_snapshot: metricsSnapshot,
            reason: reason || 'Descartada por 7 días desde el CRM',
            dismiss_until: dismissUntilIso,
          })
          .select('*')
          .single();

        if (insErr) {
          return json({ ok: false, error: `No se pudo descartar la recomendación: ${insErr.message}` }, 500);
        }
        return json({
          ok: true,
          action_id: savedRow.id,
          recommendation_key: recommendationKey,
          action_type: 'dismiss',
          dismiss_until: dismissUntilIso,
        });
      }

      // Case A2: Programmatically apply a Meta native recommendation via recommendation_signature
      if (actionType === 'apply_meta_native') {
        const sig = String(payload?.recommendation_signature || '').trim();
        if (!sig) {
          return json({ ok: false, error: 'Esta recomendación de Meta no tiene firma aplicable por API.' }, 400);
        }
        const postBody: Record<string, string> = {
          recommendation_signature: sig,
          access_token: activeAcc.access_token,
        };
        if (payload?.extra_data && typeof payload.extra_data === 'object') {
          postBody.extra_data = JSON.stringify(payload.extra_data);
        }
        const postRes = await postMetaForm(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/recommendations`,
          postBody,
        );
        if (!postRes.ok || postRes.data?.error) {
          const errObj = postRes.data?.error;
          const errMsg = formatMetaGraphError(errObj, 'Meta rechazó aplicar esta recomendación por API.');
          await supabase.from('meta_ads_recommendation_actions').insert({
            company_id: companyId,
            ad_account_id: activeAcc.account_id,
            recommendation_key: recommendationKey,
            rule_code: ruleCode,
            entity_type: ['campaign', 'adset', 'ad', 'account'].includes(entityType) ? entityType : 'account',
            entity_id: entityId,
            entity_name: entityName,
            action_type: 'apply_meta_native',
            status: 'failed',
            actor_user_id: auth.userId,
            actor_name: auth.fullName,
            metrics_snapshot: metricsSnapshot,
            reason,
            error_message: errMsg,
          });
          if (isMetaPermissionError(errObj)) {
            return json({
              ok: false,
              needs_write_permission: true,
              error: 'Tu conexión Meta Ads necesita permiso ads_management para aplicar recomendaciones de Meta.',
            }, 403);
          }
          return json({ ok: false, error: errMsg }, 400);
        }

        const { data: savedRow } = await supabase
          .from('meta_ads_recommendation_actions')
          .insert({
            company_id: companyId,
            ad_account_id: activeAcc.account_id,
            recommendation_key: recommendationKey,
            rule_code: ruleCode,
            entity_type: ['campaign', 'adset', 'ad', 'account'].includes(entityType) ? entityType : 'account',
            entity_id: entityId,
            entity_name: entityName,
            action_type: 'apply_meta_native',
            status: 'applied',
            actor_user_id: auth.userId,
            actor_name: auth.fullName,
            verified_meta_value: { success: Boolean(postRes.data?.success ?? true) },
            metrics_snapshot: metricsSnapshot,
            reason: reason || 'Recomendación oficial de Meta aplicada por API',
          })
          .select('id')
          .single();

        return json({
          ok: true,
          action_id: savedRow?.id || null,
          recommendation_key: recommendationKey,
          action_type: 'apply_meta_native',
          entity_type: entityType,
          entity_id: entityId,
          entity_name: entityName,
          verified_meta_value: { success: Boolean(postRes.data?.success ?? true) },
        });
      }

      // Case B: Live Meta mutation (pause_entity / activate_entity / scale_budget / lower_budget)
      if (!['pause_entity', 'activate_entity', 'scale_budget', 'lower_budget'].includes(actionType)) {
        return json({ ok: false, error: `Acción de recomendación no soportada: ${actionType}` }, 400);
      }
      if (!['campaign', 'adset', 'ad'].includes(entityType) || !/^\d+$/.test(entityId)) {
        return json({ ok: false, error: 'Parámetros inválidos (entity_type o entity_id numérico requerido).' }, 400);
      }

      const tokenParam = encodeURIComponent(activeAcc.access_token);
      const isBudgetAction = actionType === 'scale_budget' || actionType === 'lower_budget';
      const preFields = isBudgetAction
        ? entityType === 'adset'
          ? 'id,account_id,name,status,effective_status,daily_budget,lifetime_budget,campaign_id'
          : 'id,account_id,name,status,effective_status,daily_budget,lifetime_budget'
        : entityType === 'campaign'
          ? 'id,account_id,name,status,effective_status'
          : 'id,account_id,campaign_id,name,status,effective_status';

      const preRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}?fields=${encodeURIComponent(preFields)}&access_token=${tokenParam}`,
        8000,
      );
      if (!preRes.ok || preRes.data?.error) {
        return json({
          ok: false,
          error: formatMetaGraphError(preRes.data?.error, 'No se pudo leer el elemento en Meta antes de aplicar la recomendación.'),
        }, 400);
      }

      // Anti-IDOR ownership check
      const ownerAccId = normalizeAdAccountId(preRes.data?.account_id);
      if (!ownerAccId || ownerAccId !== activeAcc.account_id) {
        return json({ ok: false, error: 'El elemento no pertenece a la cuenta publicitaria activa.' }, 403);
      }
      const targetRecCampId = entityType === 'campaign' ? entityId : String(preRes.data?.campaign_id || '').trim();
      if (auth.isAgencyScoped && !isCampaignVisibleToAgency(targetRecCampId, auth.agencyScope)) {
        return forbiddenAgencyScope('Solo puedes aplicar recomendaciones en tus campañas autorizadas.');
      }

      const resolvedName = String(preRes.data?.name || entityName);
      const curStatus = String(preRes.data?.status || 'UNKNOWN').toUpperCase();
      const curDaily = Number(preRes.data?.daily_budget) > 0 ? Number((Number(preRes.data.daily_budget) / 100).toFixed(2)) : null;
      const curLifetime = Number(preRes.data?.lifetime_budget) > 0 ? Number((Number(preRes.data.lifetime_budget) / 100).toFixed(2)) : null;

      const validation = validateRecommendationActionRequest({
        actionType,
        entityType,
        entityId,
        currentDailyBudget: curDaily,
        currentLifetimeBudget: curLifetime,
        targetDailyBudgetUsd: payload?.target_daily_budget_usd,
      });
      if (!validation.ok) {
        return json({ ok: false, error: validation.error }, 400);
      }
      if (auth.isAgencyScoped && auth.agencyScope && isBudgetAction && validation.target_daily_budget_usd) {
        const capCheck = validateAgencyDailyBudgetCap(
          validation.target_daily_budget_usd,
          auth.agencyScope.max_daily_budget_usd,
        );
        if (!capCheck.ok) {
          return json({ ok: false, error: capCheck.error }, 400);
        }
      }

      const logAudit = async (entry: {
        status: 'applied' | 'failed';
        previous_value: Record<string, any>;
        new_value: Record<string, any>;
        verified_meta_value?: Record<string, any> | null;
        error_message?: string | null;
      }) => {
        const { data } = await supabase
          .from('meta_ads_recommendation_actions')
          .insert({
            company_id: companyId,
            ad_account_id: activeAcc.account_id,
            recommendation_key: recommendationKey,
            rule_code: ruleCode,
            entity_type: entityType,
            entity_id: entityId,
            entity_name: resolvedName,
            action_type: actionType,
            status: entry.status,
            actor_user_id: auth.userId,
            actor_name: auth.fullName,
            previous_value: entry.previous_value,
            new_value: entry.new_value,
            verified_meta_value: entry.verified_meta_value || null,
            metrics_snapshot: metricsSnapshot,
            reason,
            error_message: entry.error_message || null,
          })
          .select('id')
          .single();
        return data?.id || null;
      };

      if (actionType === 'pause_entity' || actionType === 'activate_entity') {
        const nextStatus = actionType === 'pause_entity' ? 'PAUSED' : 'ACTIVE';
        const postRes = await postMetaForm(
          `https://graph.facebook.com/${META_API_VERSION}/${entityId}`,
          { status: nextStatus, access_token: activeAcc.access_token },
        );
        if (!postRes.ok || postRes.data?.error) {
          const errObj = postRes.data?.error;
          const errMsg = formatMetaGraphError(errObj, 'Meta rechazó aplicar el cambio de estado.');
          await logAudit({
            status: 'failed',
            previous_value: { status: curStatus },
            new_value: { status: nextStatus },
            error_message: errMsg,
          });
          if (isMetaPermissionError(errObj)) {
            return json({
              ok: false,
              needs_write_permission: true,
              error: 'Tu conexión Meta Ads necesita permiso ads_management para ejecutar recomendaciones.',
            }, 403);
          }
          return json({ ok: false, error: errMsg }, 400);
        }

        const verifyRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${entityId}?fields=status,effective_status&access_token=${tokenParam}`,
          6000,
        ).catch(() => null);
        const verifiedOk = Boolean(verifyRes?.ok && !verifyRes?.data?.error && verifyRes?.data?.status);
        const verifiedStatus = verifiedOk ? String(verifyRes!.data.status).toUpperCase() : 'UNVERIFIED';
        const verifiedEffective = verifiedOk
          ? String(verifyRes!.data.effective_status || verifiedStatus).toUpperCase()
          : 'UNVERIFIED';

        if (verifiedOk && verifiedStatus !== nextStatus) {
          const mismatchMsg = `Meta devolvió estado ${verifiedStatus} en lugar de ${nextStatus}.`;
          await logAudit({
            status: 'failed',
            previous_value: { status: curStatus },
            new_value: { status: nextStatus },
            verified_meta_value: { status: verifiedStatus, effective_status: verifiedEffective },
            error_message: mismatchMsg,
          });
          return json({ ok: false, error: mismatchMsg, verified_status: verifiedStatus }, 409);
        }

        const actionId = await logAudit({
          status: 'applied',
          previous_value: { status: curStatus },
          new_value: { status: nextStatus },
          verified_meta_value: { status: verifiedStatus, effective_status: verifiedEffective },
        });

        return json({
          ok: true,
          action_id: actionId,
          recommendation_key: recommendationKey,
          action_type: actionType,
          entity_type: entityType,
          entity_id: entityId,
          entity_name: resolvedName,
          previous_value: { status: curStatus },
          new_value: { status: nextStatus },
          verified_meta_value: { status: verifiedStatus, effective_status: verifiedEffective },
        });
      }

      // Budget scaling / trimming with Meta cents read-back + guardrail sync
      const postRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}`,
        { daily_budget: String(validation.daily_budget_cents), access_token: activeAcc.access_token },
      );
      if (!postRes.ok || postRes.data?.error) {
        const errObj = postRes.data?.error;
        const errMsg = formatMetaGraphError(errObj, 'Meta rechazó actualizar el presupuesto diario.');
        await logAudit({
          status: 'failed',
          previous_value: { daily_budget_usd: curDaily },
          new_value: { daily_budget_usd: validation.daily_budget_usd },
          error_message: errMsg,
        });
        if (isMetaPermissionError(errObj)) {
          return json({
            ok: false,
            needs_write_permission: true,
            error: 'Tu conexión Meta Ads necesita permiso ads_management para ajustar presupuestos.',
          }, 403);
        }
        return json({ ok: false, error: errMsg }, 400);
      }

      const verifyRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${entityId}?fields=id,daily_budget,status,effective_status&access_token=${tokenParam}`,
        6000,
      ).catch(() => null);
      const verifiedCents = Number(verifyRes?.data?.daily_budget);
      const verifiedDailyUsd =
        verifyRes?.ok && Number.isFinite(verifiedCents) && verifiedCents > 0
          ? Number((verifiedCents / 100).toFixed(2))
          : validation.daily_budget_usd!;

      if (verifyRes?.ok && Number.isFinite(verifiedCents) && verifiedCents !== validation.daily_budget_cents) {
        const mismatchMsg = `Meta reportó $${verifiedDailyUsd.toFixed(2)}/día en lugar de $${validation.daily_budget_usd!.toFixed(2)}/día.`;
        await logAudit({
          status: 'failed',
          previous_value: { daily_budget_usd: curDaily },
          new_value: { daily_budget_usd: validation.daily_budget_usd },
          verified_meta_value: { daily_budget_usd: verifiedDailyUsd },
          error_message: mismatchMsg,
        });
        return json({ ok: false, error: mismatchMsg, verified_daily_budget_usd: verifiedDailyUsd }, 409);
      }

      // Keep meta_crm_campaigns.daily_budget_usd synced so the 15-min guardrail matches
      const parentCampaignId = entityType === 'campaign' ? entityId : String(preRes.data?.campaign_id || '').trim();
      if (parentCampaignId) {
        try {
          let syncedDaily = verifiedDailyUsd;
          if (entityType === 'adset') {
            const sibRes = await fetchJsonWithTimeout(
              `https://graph.facebook.com/${META_API_VERSION}/${parentCampaignId}/adsets?fields=id,status,effective_status,daily_budget&limit=50&access_token=${tokenParam}`,
              8000,
            ).catch(() => null);
            if (sibRes?.ok && Array.isArray(sibRes.data?.data)) {
              const activeSum = sibRes.data.data
                .filter((s: any) => String(s?.effective_status || s?.status || '').toUpperCase() === 'ACTIVE')
                .reduce((acc: number, s: any) => acc + (Number(s?.daily_budget) > 0 ? Number(s.daily_budget) / 100 : 0), 0);
              if (activeSum > 0) syncedDaily = Number(activeSum.toFixed(2));
            }
          }
          await supabase
            .from('meta_crm_campaigns')
            .update({ daily_budget_usd: syncedDaily, updated_at: new Date().toISOString() })
            .eq('company_id', companyId)
            .eq('campaign_id', parentCampaignId);
        } catch (syncErr: any) {
          console.warn('[meta-ads-insights] rec budget guardrail sync warning:', syncErr?.message || syncErr);
        }
      }

      const actionId = await logAudit({
        status: 'applied',
        previous_value: { daily_budget_usd: curDaily },
        new_value: { daily_budget_usd: validation.daily_budget_usd },
        verified_meta_value: { daily_budget_usd: verifiedDailyUsd },
      });

      return json({
        ok: true,
        action_id: actionId,
        recommendation_key: recommendationKey,
        action_type: actionType,
        entity_type: entityType,
        entity_id: entityId,
        entity_name: resolvedName,
        previous_value: { daily_budget_usd: curDaily },
        new_value: { daily_budget_usd: validation.daily_budget_usd },
        verified_meta_value: { daily_budget_usd: verifiedDailyUsd },
        learning_reset_warning: validation.learning_reset_warning || null,
      });
    }

    // ── ACTION: restore_recommendation (Re-show a previously dismissed item) ───
    if (action === 'restore_recommendation') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const recommendationKey = String(payload?.recommendation_key || '').trim();
      if (!recommendationKey) {
        return json({ ok: false, error: 'recommendation_key requerido.' }, 400);
      }
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.account_id) {
        return json({ ok: false, error: 'Cuenta Meta Ads no encontrada' }, 404);
      }
      const { error: delErr } = await supabase
        .from('meta_ads_recommendation_actions')
        .delete()
        .eq('company_id', companyId)
        .eq('ad_account_id', activeAcc.account_id)
        .eq('recommendation_key', recommendationKey)
        .eq('status', 'dismissed');

      if (delErr) {
        return json({ ok: false, error: delErr.message }, 500);
      }
      return json({ ok: true, recommendation_key: recommendationKey });
    }

    // ── ACTION: get_capi_config (Multi-Tenant SaaS CAPI for CRM config & audit log) ─
    if (action === 'get_capi_config') {
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.account_id) {
        return json({
          ok: true,
          connected: false,
          ad_account_id: null,
          config: null,
          logs: [],
          stats: { pending: 0, sent: 0, failed: 0, eligible_recent_leads: 0 },
          default_stage_map: DEFAULT_META_CAPI_STAGE_MAP,
          can_manage: auth.canManageMetaAds,
        });
      }

      const sevenDaysAgoIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const [{ data: cfg }, { data: logs }, { data: recentLeads }] = await Promise.all([
        supabase
          .from('meta_capi_configs')
          .select('*')
          .eq('company_id', companyId)
          .eq('ad_account_id', activeAcc.account_id)
          .maybeSingle(),
        supabase
          .from('meta_capi_event_logs')
          .select('id, ad_account_id, dataset_id, lead_id, meta_leadgen_id, lead_name, crm_status, meta_event_name, event_id, event_time, event_value, currency, status, attempts, is_test, test_event_code, meta_events_received, meta_fbtrace_id, error_message, payload_summary, sent_at, created_at')
          .eq('company_id', companyId)
          .eq('ad_account_id', activeAcc.account_id)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('leads')
          .select('id, status, source, meta_campaign_name, raw_meta_payload')
          .eq('company_id', companyId)
          .gte('created_at', sevenDaysAgoIso)
          .limit(500),
      ]);

      const safeLogs = logs || [];
      let eligibleRecent = 0;
      for (const l of recentLeads || []) {
        const origin = classifyLeadOrigin(l);
        const hasLeadgen = Boolean(l?.raw_meta_payload?.meta_leadgen_id || l?.raw_meta_payload?.leadgen_id);
        if (hasLeadgen || origin.is_meta_ads) eligibleRecent++;
      }

      // NEVER return access_token_override plaintext to browser!
      const safeConfig = cfg
        ? {
            id: cfg.id,
            company_id: cfg.company_id,
            ad_account_id: cfg.ad_account_id,
            dataset_id: cfg.dataset_id,
            dataset_name: cfg.dataset_name || null,
            has_custom_token: Boolean(cfg.access_token_override),
            custom_token_hint: maskSecretTokenHint(cfg.access_token_override),
            enabled: Boolean(cfg.enabled),
            send_mode: cfg.send_mode || 'meta_leads_only',
            stage_event_map: sanitizeMetaCapiStageMap(cfg.stage_event_map),
            default_currency: cfg.default_currency || 'USD',
            test_event_code: cfg.test_event_code || null,
            last_event_sent_at: cfg.last_event_sent_at || null,
            last_error: cfg.last_error || null,
            events_sent_count: Number(cfg.events_sent_count) || 0,
            events_failed_count: Number(cfg.events_failed_count) || 0,
            updated_at: cfg.updated_at,
          }
        : null;

      return json({
        ok: true,
        connected: true,
        ad_account_id: activeAcc.account_id,
        ad_account_name: activeAcc.display_name || activeAcc.account_name || activeAcc.account_id,
        config: safeConfig,
        logs: safeLogs,
        stats: {
          pending: safeLogs.filter((l: any) => l.status === 'pending').length,
          sent: safeLogs.filter((l: any) => l.status === 'sent').length,
          failed: safeLogs.filter((l: any) => l.status === 'failed').length,
          eligible_recent_leads: eligibleRecent,
        },
        default_stage_map: DEFAULT_META_CAPI_STAGE_MAP,
        can_manage: auth.canManageMetaAds,
      });
    }

    // ── ACTION: list_capi_datasets (Auto-discover Pixels/Datasets for tenant Ad Account) ─
    if (action === 'list_capi_datasets') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads para detectar Datasets.' }, 404);
      }

      const tokenParam = encodeURIComponent(activeAcc.access_token);
      // Use universally valid AdsPixel fields (avoid version-restricted fields like is_crm that cause #100 errors)
      const [pixelsRes, accInfoRes] = await Promise.all([
        fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/adspixels?fields=id,name,creation_time,last_fired_time,data_use_setting&limit=30&access_token=${tokenParam}`,
          10000,
        ).catch(() => null),
        fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}?fields=id,name,business{id,name}&access_token=${tokenParam}`,
          8000,
        ).catch(() => null),
      ]);

      // Minimal fallback if data_use_setting is unavailable
      let effectivePixelsRes = pixelsRes;
      if (!effectivePixelsRes?.ok || effectivePixelsRes?.data?.error) {
        effectivePixelsRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/adspixels?fields=id,name,creation_time,last_fired_time&limit=30&access_token=${tokenParam}`,
          9000,
        ).catch(() => null);
      }

      const found = new Map<string, any>();
      const pushPixel = (p: any, sourceLabel: string) => {
        const pid = normalizeMetaDatasetId(p?.id);
        if (!pid) return;
        const prev = found.get(pid);
        const nameStr = String(p?.name || prev?.name || `Dataset ${pid}`).trim();
        const looksCrm = Boolean(p?.is_crm || prev?.is_crm || /\bcrm\b|\blead/i.test(nameStr));
        found.set(pid, {
          id: pid,
          name: nameStr,
          is_crm: looksCrm,
          creation_time: p?.creation_time || prev?.creation_time || null,
          last_fired_time: p?.last_fired_time || prev?.last_fired_time || null,
          source: prev?.source || sourceLabel,
        });
      };

      if (effectivePixelsRes?.ok && !effectivePixelsRes?.data?.error && Array.isArray(effectivePixelsRes?.data?.data)) {
        for (const p of effectivePixelsRes.data.data) pushPixel(p, 'ad_account');
      }

      const businessId = String(accInfoRes?.data?.business?.id || '').trim();
      if (businessId) {
        const [bizOwnedRes, bizClientRes] = await Promise.all([
          fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${businessId}/owned_pixels?fields=id,name,creation_time,last_fired_time&limit=30&access_token=${tokenParam}`,
            9000,
          ).catch(() => null),
          fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${businessId}/client_pixels?fields=id,name,creation_time,last_fired_time&limit=30&access_token=${tokenParam}`,
            9000,
          ).catch(() => null),
        ]);
        if (bizOwnedRes?.ok && !bizOwnedRes?.data?.error && Array.isArray(bizOwnedRes?.data?.data)) {
          for (const p of bizOwnedRes.data.data) pushPixel(p, 'business');
        }
        if (bizClientRes?.ok && !bizClientRes?.data?.error && Array.isArray(bizClientRes?.data?.data)) {
          for (const p of bizClientRes.data.data) pushPixel(p, 'business_shared');
        }
      }

      const datasets = [...found.values()].sort((a, b) => Number(b.is_crm) - Number(a.is_crm));
      const metaErr =
        datasets.length === 0 && effectivePixelsRes?.data?.error
          ? formatMetaGraphError(effectivePixelsRes.data.error, 'No se pudieron listar los Datasets en Meta.')
          : null;

      return json({
        ok: true,
        ad_account_id: activeAcc.account_id,
        business_name: accInfoRes?.data?.business?.name || null,
        datasets,
        ...(metaErr ? { warning: metaErr } : {}),
      });
    }

    // ── ACTION: create_capi_dataset (1-click CRM Dataset creation in tenant's Meta Ad Account) ─
    if (action === 'create_capi_dataset') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads para crear un Dataset.' }, 404);
      }

      const rawName = String(payload?.name || '').trim().slice(0, 120);
      const accLabel = String(activeAcc.display_name || activeAcc.account_name || 'CRM').trim();
      const pixelName = rawName || `Dataset CRM — ${accLabel}`.slice(0, 120);

      const createRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/adspixels`,
        {
          name: pixelName,
          access_token: activeAcc.access_token,
        },
      );

      if (!createRes.ok || createRes.data?.error || !createRes.data?.id) {
        const errObj = createRes.data?.error;
        if (isMetaPermissionError(errObj)) {
          return json(
            {
              ok: false,
              needs_write_permission: true,
              error: 'Tu token Meta Ads necesita permiso ads_management / business_management para crear un Dataset. También puedes crearlo en Meta Events Manager y pegar su ID aquí.',
            },
            403,
          );
        }
        return json(
          {
            ok: false,
            error: formatMetaGraphError(
              errObj,
              'Meta no permitió crear el Dataset automáticamente. Puedes crearlo en Meta Events Manager y pegar el ID aquí.',
            ),
          },
          400,
        );
      }

      const createdId = normalizeMetaDatasetId(createRes.data.id);
      return json({
        ok: true,
        dataset: {
          id: createdId,
          name: pixelName,
          is_crm: true,
          creation_time: new Date().toISOString(),
          last_fired_time: null,
          source: 'created_crm',
        },
      });
    }

    // ── ACTION: save_capi_config (Multi-Tenant SaaS Admin CAPI configuration) ──
    if (action === 'save_capi_config') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.account_id) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 404);
      }

      const datasetId = normalizeMetaDatasetId(payload?.dataset_id);
      if (!datasetId) {
        return json({ ok: false, error: 'Ingresa un Dataset ID (Pixel ID) numérico válido de Meta Events Manager.' }, 400);
      }

      const enabled = Boolean(payload?.enabled);
      const sendMode = payload?.send_mode === 'all_crm_leads' ? 'all_crm_leads' : 'meta_leads_only';
      const stageEventMap = sanitizeMetaCapiStageMap(payload?.stage_event_map);
      const defaultCurrency =
        String(payload?.default_currency || 'USD')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z]/g, '')
          .slice(0, 3) || 'USD';
      const datasetName = String(payload?.dataset_name || '').trim().slice(0, 140) || null;
      const testEventCode =
        String(payload?.test_event_code || '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 48) || null;

      // Preserve existing custom token unless user explicitly enters a new one or clears it
      const { data: existingCfg } = await supabase
        .from('meta_capi_configs')
        .select('id, access_token_override')
        .eq('company_id', companyId)
        .eq('ad_account_id', activeAcc.account_id)
        .maybeSingle();

      const clearCustomToken = Boolean(payload?.clear_custom_token);
      const incomingToken = String(payload?.access_token_override || '').trim();
      const nextTokenOverride = clearCustomToken
        ? null
        : incomingToken.length > 0
          ? incomingToken
          : existingCfg?.access_token_override || null;

      const { data: saved, error: saveErr } = await supabase
        .from('meta_capi_configs')
        .upsert(
          {
            company_id: companyId,
            ad_account_id: activeAcc.account_id,
            dataset_id: datasetId,
            dataset_name: datasetName,
            access_token_override: nextTokenOverride,
            enabled,
            send_mode: sendMode,
            stage_event_map: stageEventMap,
            default_currency: defaultCurrency,
            test_event_code: testEventCode,
            updated_by: auth.userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'company_id,ad_account_id' },
        )
        .select('*')
        .single();

      if (saveErr) {
        return json({ ok: false, error: `No se pudo guardar la configuración CAPI: ${saveErr.message}` }, 500);
      }

      return json({
        ok: true,
        config: {
          id: saved.id,
          company_id: saved.company_id,
          ad_account_id: saved.ad_account_id,
          dataset_id: saved.dataset_id,
          dataset_name: saved.dataset_name || null,
          has_custom_token: Boolean(saved.access_token_override),
          custom_token_hint: maskSecretTokenHint(saved.access_token_override),
          enabled: Boolean(saved.enabled),
          send_mode: saved.send_mode,
          stage_event_map: sanitizeMetaCapiStageMap(saved.stage_event_map),
          default_currency: saved.default_currency,
          test_event_code: saved.test_event_code || null,
          last_event_sent_at: saved.last_event_sent_at || null,
          last_error: saved.last_error || null,
          events_sent_count: Number(saved.events_sent_count) || 0,
          events_failed_count: Number(saved.events_failed_count) || 0,
          updated_at: saved.updated_at,
        },
      });
    }

    // ── ACTION: send_capi_test_event (Live end-to-end verification against Meta CAPI) ─
    if (action === 'send_capi_test_event') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.account_id) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 404);
      }

      const { data: cfg } = await supabase
        .from('meta_capi_configs')
        .select('*')
        .eq('company_id', companyId)
        .eq('ad_account_id', activeAcc.account_id)
        .maybeSingle();

      const datasetId = normalizeMetaDatasetId(payload?.dataset_id || cfg?.dataset_id);
      if (!datasetId) {
        return json({ ok: false, error: 'Guarda o ingresa un Dataset ID antes de enviar una prueba.' }, 400);
      }

      const explicitToken = String(payload?.access_token_override || '').trim();
      const effectiveToken = explicitToken || String(cfg?.access_token_override || activeAcc.access_token || '').trim();
      if (!effectiveToken) {
        return json({ ok: false, error: 'Sin token válido para enviar a Meta CAPI.' }, 400);
      }

      const testCode =
        String(payload?.test_event_code ?? cfg?.test_event_code ?? '')
          .trim()
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 48) || null;

      // Prefer a real recent Meta lead of this tenant so Meta validates lead_id format end-to-end
      const { data: recentMetaLead } = await supabase
        .from('leads')
        .select('id, name, email, phone, status, raw_meta_payload')
        .eq('company_id', companyId)
        .not('raw_meta_payload->>meta_leadgen_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nowSec = Math.floor(Date.now() / 1000);
      const testEventId = `arias_capi_test:${companyId.slice(0, 8)}:${nowSec}`;
      const sampleLeadgenId =
        recentMetaLead?.raw_meta_payload?.meta_leadgen_id ||
        recentMetaLead?.raw_meta_payload?.leadgen_id ||
        null;

      const built = await buildMetaCapiEventPayload({
        event_name: String(payload?.event_name || 'QualifiedLead').trim() || 'QualifiedLead',
        event_time: nowSec,
        event_id: testEventId,
        crm_status: recentMetaLead?.status || 'Lead calificado',
        meta_leadgen_id: sampleLeadgenId,
        email: recentMetaLead?.email || 'capi-test@ariascrm.com',
        phone: recentMetaLead?.phone || '50370000000',
        lead_event_source: 'Arias CRM',
        nowSec,
      });

      if (!built.ok) {
        return json({ ok: false, error: built.reason }, 400);
      }

      const bodyToMeta: Record<string, any> = {
        data: [built.event],
        access_token: effectiveToken,
      };
      if (testCode) bodyToMeta.test_event_code = testCode;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let httpOk = false;
      let httpStatus = 0;
      let respData: any = null;
      try {
        const res = await fetch(`https://graph.facebook.com/${META_API_VERSION}/${datasetId}/events`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyToMeta),
          signal: controller.signal,
        });
        httpStatus = res.status;
        httpOk = res.ok;
        respData = await res.json().catch(() => ({}));
      } finally {
        clearTimeout(timer);
      }

      const nowIso = new Date().toISOString();
      if (!httpOk || respData?.error) {
        const errMsg = formatMetaGraphError(
          respData?.error,
          `Meta CAPI rechazó el evento de prueba (HTTP ${httpStatus}).`,
        );
        await supabase.from('meta_capi_event_logs').insert({
          company_id: companyId,
          ad_account_id: activeAcc.account_id,
          dataset_id: datasetId,
          lead_id: recentMetaLead?.id || null,
          meta_leadgen_id: sampleLeadgenId ? String(sampleLeadgenId) : null,
          lead_name: recentMetaLead?.name ? `[Prueba] ${recentMetaLead.name}` : '[Prueba CAPI]',
          crm_status: recentMetaLead?.status || 'Lead calificado',
          meta_event_name: built.event.event_name,
          event_id: testEventId,
          event_time: nowSec,
          status: 'failed',
          attempts: 1,
          is_test: true,
          test_event_code: testCode,
          error_message: errMsg.slice(0, 600),
          payload_summary: { ...built.match_keys, manual_test: true },
        });
        return json({ ok: false, error: errMsg }, 400);
      }

      const eventsReceived = Number(respData?.events_received) || 1;
      const fbtraceId = String(respData?.fbtrace_id || '').trim() || null;

      await supabase.from('meta_capi_event_logs').insert({
        company_id: companyId,
        ad_account_id: activeAcc.account_id,
        dataset_id: datasetId,
        lead_id: recentMetaLead?.id || null,
        meta_leadgen_id: sampleLeadgenId ? String(sampleLeadgenId) : null,
        lead_name: recentMetaLead?.name ? `[Prueba] ${recentMetaLead.name}` : '[Prueba CAPI]',
        crm_status: recentMetaLead?.status || 'Lead calificado',
        meta_event_name: built.event.event_name,
        event_id: testEventId,
        event_time: nowSec,
        status: 'sent',
        attempts: 1,
        is_test: true,
        test_event_code: testCode,
        meta_events_received: eventsReceived,
        meta_fbtrace_id: fbtraceId,
        payload_summary: { ...built.match_keys, manual_test: true },
        sent_at: nowIso,
      });

      return json({
        ok: true,
        dataset_id: datasetId,
        event_id: testEventId,
        event_name: built.event.event_name,
        events_received: eventsReceived,
        fbtrace_id: fbtraceId,
        used_real_lead_id: Boolean(sampleLeadgenId),
        test_event_code: testCode,
      });
    }

    // ── ACTION: backfill_capi_events (Send last 7d eligible Meta leads safely) ─
    if (action === 'backfill_capi_events') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.account_id) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 404);
      }

      const { data: cfg } = await supabase
        .from('meta_capi_configs')
        .select('*')
        .eq('company_id', companyId)
        .eq('ad_account_id', activeAcc.account_id)
        .maybeSingle();

      if (!cfg?.dataset_id || !cfg?.enabled) {
        return json({ ok: false, error: 'Activa y guarda primero tu configuración CAPI (Dataset ID + Activo).' }, 400);
      }

      const days = Math.max(1, Math.min(7, Number(payload?.days) || 7));
      const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();
      const stageMap = sanitizeMetaCapiStageMap(cfg.stage_event_map);

      const { data: recentLeads, error: leadsErr } = await supabase
        .from('leads')
        .select('id, name, email, phone, source, status, value, closing_amount, meta_campaign_name, raw_meta_payload, updated_at, created_at')
        .eq('company_id', companyId)
        .gte('updated_at', sinceIso)
        .order('updated_at', { ascending: false })
        .limit(200);

      if (leadsErr) {
        return json({ ok: false, error: leadsErr.message }, 500);
      }

      let queuedCount = 0;
      const nowSec = Math.floor(Date.now() / 1000);
      const sevenDaysMinSec = nowSec - 7 * 86_400 + 60;

      for (const l of recentLeads || []) {
        const stageCfg = stageMap[String(l.status || '')];
        if (!stageCfg?.enabled || !stageCfg?.event_name) continue;

        const leadgenDigits = String(
          l?.raw_meta_payload?.meta_leadgen_id || l?.raw_meta_payload?.leadgen_id || '',
        ).replace(/\D/g, '');
        const origin = classifyLeadOrigin(l);
        const isMetaOrigin = Boolean(leadgenDigits) || origin.is_meta_ads || origin.is_meta_or_social;
        if (cfg.send_mode === 'meta_leads_only' && !isMetaOrigin) continue;

        const eventId = buildDeterministicCapiEventId(String(l.id), stageCfg.event_name);
        const rawTs = Math.floor(Date.parse(l.updated_at || l.created_at || '') / 1000);
        const eventTime = Number.isFinite(rawTs)
          ? Math.max(sevenDaysMinSec, Math.min(nowSec, rawTs))
          : nowSec;
        const val = stageCfg.send_value ? resolveWonDealAmount(l) || Number(l.value) || null : null;

        const { error: insErr } = await supabase
          .from('meta_capi_event_logs')
          .upsert(
            {
              company_id: companyId,
              ad_account_id: activeAcc.account_id,
              dataset_id: normalizeMetaDatasetId(cfg.dataset_id),
              lead_id: l.id,
              meta_leadgen_id: leadgenDigits || null,
              lead_name: String(l.name || 'Lead CRM').slice(0, 160),
              crm_status: String(l.status || ''),
              meta_event_name: stageCfg.event_name,
              event_id: eventId,
              event_time: eventTime,
              event_value: val && val > 0 ? val : null,
              currency: cfg.default_currency || 'USD',
              status: 'pending',
              is_test: Boolean(cfg.test_event_code),
              test_event_code: cfg.test_event_code || null,
              payload_summary: {
                has_lead_id: Boolean(leadgenDigits),
                has_email: Boolean(l.email),
                has_phone: Boolean(l.phone),
                backfill: true,
              },
            },
            { onConflict: 'company_id,dataset_id,event_id', ignoreDuplicates: true },
          );
        if (!insErr) queuedCount++;
      }

      const dispatchRes = await dispatchMetaCapiEvents(supabase, {
        companyId,
        adAccountId: activeAcc.account_id,
        limit: 80,
      });

      return json({
        ok: dispatchRes.ok,
        scanned: (recentLeads || []).length,
        queued_candidates: queuedCount,
        ...dispatchRes,
      });
    }

    // ── ACTION: dispatch_capi_queue_now (Manual flush / retry failed for tenant) ─
    if (action === 'dispatch_capi_queue_now') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.account_id) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 404);
      }

      if (payload?.retry_failed === true) {
        await supabase
          .from('meta_capi_event_logs')
          .update({
            status: 'pending',
            attempts: 0,
            next_retry_at: new Date().toISOString(),
            error_message: null,
            updated_at: new Date().toISOString(),
          })
          .eq('company_id', companyId)
          .eq('ad_account_id', activeAcc.account_id)
          .eq('status', 'failed');
      }

      const dispatchRes = await dispatchMetaCapiEvents(supabase, {
        companyId,
        adAccountId: activeAcc.account_id,
        limit: 80,
      });
      return json(dispatchRes);
    }

    // ── ACTION: get_guardrail_status / save_guardrail_rule / run_guardrail_check_now / acknowledge_guardrail_event ──
    if (action === 'get_guardrail_status') {
      const [{ data: rules }, { data: events }, { data: heartbeat }] = await Promise.all([
        supabase
          .from('meta_ads_guardrail_rules')
          .select('*')
          .eq('company_id', companyId)
          .order('created_at', { ascending: true }),
        supabase
          .from('meta_ads_guardrail_events')
          .select('*')
          .eq('company_id', companyId)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('meta_ads_monitor_heartbeats')
          .select('*')
          .eq('company_id', companyId)
          .maybeSingle(),
      ]);
      const defaultRule = (rules || []).find((r: any) => !r.campaign_id) || null;
      const campaignRules = (rules || []).filter((r: any) => Boolean(r.campaign_id));
      return json({
        ok: true,
        default_rule: defaultRule,
        campaign_rules: campaignRules,
        events: events || [],
        monitor_heartbeat: heartbeat || null,
        can_manage: auth.canManageMetaAds,
      });
    }

    if (action === 'save_guardrail_rule') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const targetCampaignId = payload?.campaign_id ? String(payload.campaign_id).trim() : null;
      const rawWa = String(payload?.notify_whatsapp_phone || '').trim();
      const waDigits = rawWa ? normalizeWhatsAppDigits(rawWa) : '';
      if (rawWa && !waDigits) {
        return json({ ok: false, error: 'Número de WhatsApp inválido. Usa formato internacional, ej. 50370000000.' }, 400);
      }
      const rawEmail = String(payload?.notify_email || '').trim();
      if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        return json({ ok: false, error: 'Correo de alertas inválido.' }, 400);
      }
      const tolPct = Math.max(105, Math.min(300, Math.round(Number(payload?.daily_budget_tolerance_pct) || 120)));
      const maxCplUsd = Math.max(2, Math.min(500, Number((Number(payload?.max_cpl_usd) || 18).toFixed(2))));
      const minSpendCpl = Math.max(5, Math.min(500, Number((Number(payload?.min_spend_for_cpl_usd) || 20).toFixed(2))));
      const rushCap = Math.max(5, Math.min(500, Number((Number(payload?.lifetime_rush_daily_cap_usd) || 35).toFixed(2))));
      const rawMaxDaily = Number(payload?.max_daily_spend_usd);
      const maxDailySpend =
        payload?.max_daily_spend_usd !== null &&
        payload?.max_daily_spend_usd !== undefined &&
        String(payload.max_daily_spend_usd).trim() !== '' &&
        Number.isFinite(rawMaxDaily) &&
        rawMaxDaily > 0
          ? Number(rawMaxDaily.toFixed(2))
          : null;

      let existingQuery = supabase
        .from('meta_ads_guardrail_rules')
        .select('id')
        .eq('company_id', companyId);
      existingQuery = targetCampaignId
        ? existingQuery.eq('campaign_id', targetCampaignId)
        : existingQuery.is('campaign_id', null);
      const { data: existingRule } = await existingQuery.maybeSingle();

      const rowData = {
        company_id: companyId,
        ad_account_id: payload?.ad_account_id ? normalizeAdAccountId(payload.ad_account_id) : null,
        campaign_id: targetCampaignId,
        enabled: payload?.enabled !== false,
        max_daily_spend_usd: maxDailySpend,
        daily_budget_tolerance_pct: tolPct,
        max_cpl_usd: maxCplUsd,
        min_spend_for_cpl_usd: minSpendCpl,
        block_lifetime_end_rush: payload?.block_lifetime_end_rush !== false,
        lifetime_rush_daily_cap_usd: rushCap,
        auto_pause_enabled: payload?.auto_pause_enabled !== false,
        notify_email: rawEmail || null,
        notify_whatsapp_phone: waDigits || null,
        updated_at: new Date().toISOString(),
      };

      const { data: savedRule, error: saveErr } = existingRule?.id
        ? await supabase
            .from('meta_ads_guardrail_rules')
            .update(rowData)
            .eq('id', existingRule.id)
            .select('*')
            .single()
        : await supabase
            .from('meta_ads_guardrail_rules')
            .insert({ ...rowData, created_by: auth.userId })
            .select('*')
            .single();

      if (saveErr) {
        return json({ ok: false, error: saveErr.message || 'No se pudo guardar la regla de protección.' }, 400);
      }
      return json({ ok: true, rule: savedRule });
    }

    if (action === 'run_guardrail_check_now') {
      const isDry = Boolean(payload?.dry_run);
      let checkOut: any;
      try {
        checkOut = await runGuardrailMonitorForCompany({
          supabase,
          companyId,
          adAccountId: payload?.ad_account_id || null,
          dryRun: isDry,
        });
      } catch (err: any) {
        checkOut = { ok: false, checked_campaigns: 0, triggered_count: 0, paused_count: 0, results: [], error: err?.message || String(err) };
      }
      if (!isDry) await recordMonitorHeartbeat(supabase, companyId, 'manual', checkOut);
      return json(checkOut);
    }

    if (action === 'send_guardrail_test_alert') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      // Anti-spam cooldown: max 1 test WhatsApp alert per 60s per company
      const testCooldownCutoff = new Date(Date.now() - 60_000).toISOString();
      const { count: recentTestCount } = await supabase
        .from('whatsapp_outbox')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('payload->>source', 'meta_ads_guardrail')
        .gte('created_at', testCooldownCutoff);
      if ((recentTestCount || 0) > 0) {
        return json({ ok: false, error: 'Espera 60 segundos antes de enviar otra alerta de prueba.' }, 429);
      }

      const { data: ruleRow } = await supabase
        .from('meta_ads_guardrail_rules')
        .select('notify_whatsapp_phone')
        .eq('company_id', companyId)
        .is('campaign_id', null)
        .maybeSingle();
      const preferred = String(payload?.notify_whatsapp_phone || ruleRow?.notify_whatsapp_phone || '').trim();
      const svNow = new Intl.DateTimeFormat('es-SV', {
        timeZone: DEFAULT_TZ,
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date());
      const waOut = await sendGuardrailWhatsAppAlert(
        supabase,
        companyId,
        preferred,
        `✅ Arias CRM · Prueba de alertas Meta Ads\nEste número recibirá avisos cuando el monitor (cada 15 min) pause una campaña por sobregasto o CPL alto.\nEnviado: ${svNow}`,
      );
      if (!waOut.queued) return json({ ok: false, error: waOut.reason || 'No se pudo enviar la prueba.' }, 400);
      return json({ ok: true, outbox_id: waOut.outbox_id, number: waOut.number });
    }

    if (action === 'get_guardrail_test_alert_status') {
      const outboxId = String(payload?.outbox_id || '').trim();
      if (!/^[0-9a-f-]{36}$/i.test(outboxId)) return json({ ok: false, error: 'outbox_id inválido' }, 400);
      const { data: row } = await supabase
        .from('whatsapp_outbox')
        .select('id, status, error, created_at, dispatched_at, acked_at')
        .eq('id', outboxId)
        .eq('company_id', companyId)
        .eq('payload->>source', 'meta_ads_guardrail')
        .maybeSingle();
      if (!row) return json({ ok: false, error: 'Mensaje no encontrado' }, 404);
      return json({ ok: true, outbox: row });
    }

    if (action === 'acknowledge_guardrail_event') {
      const eventId = String(payload?.event_id || '').trim();
      if (!eventId) return json({ ok: false, error: 'event_id requerido' }, 400);
      const { error: ackErr } = await supabase
        .from('meta_ads_guardrail_events')
        .update({ acknowledged_at: new Date().toISOString() })
        .eq('id', eventId)
        .eq('company_id', companyId);
      if (ackErr) {
        return json({ ok: false, error: 'No se pudo marcar la alerta como revisada.' }, 500);
      }
      await invalidateInsightsCache(supabase, companyId);
      return json({ ok: true });
    }

    // ── ACTION: create_meta_adset (Create additional child AdSet "hijo" inside existing campaign) ──
    if (action === 'create_meta_adset') {
      if (!auth.canManageMetaAds) return forbiddenNonAdmin();
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 400);
      }

      const targetCampaignId = String(payload?.campaign_id || '').trim();
      const adSetName = String(payload?.adset_name || '').trim();
      const pageId = String(payload?.page_id || '').trim();
      if (!/^\d+$/.test(targetCampaignId)) {
        return json({ ok: false, error: 'campaign_id inválido.' }, 400);
      }
      if (!adSetName) {
        return json({ ok: false, error: 'Escribe un nombre para el nuevo conjunto de anuncios.' }, 400);
      }
      if (!/^\d+$/.test(pageId)) {
        return json({ ok: false, error: 'Selecciona la página de Facebook que representa este conjunto.' }, 400);
      }
      if (auth.isAgencyScoped && auth.agencyScope) {
        if (!isCampaignVisibleToAgency(targetCampaignId, auth.agencyScope)) {
          return forbiddenAgencyScope('Solo puedes agregar conjuntos en tus campañas autorizadas.');
        }
        if (auth.agencyScope.allowed_page_ids.length > 0 && !auth.agencyScope.allowed_page_ids.includes(pageId)) {
          return forbiddenAgencyScope('La página de Facebook seleccionada no está asignada a tu agencia.');
        }
      }

      const token = activeAcc.access_token;
      const adAccountId = activeAcc.account_id;
      const campCheckRes = await fetchJsonWithTimeout(
        `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(targetCampaignId)}?fields=id,account_id,name,objective,status,effective_status,daily_budget,lifetime_budget&access_token=${encodeURIComponent(token)}`,
        8000,
      );
      if (!campCheckRes.ok || campCheckRes.data?.error) {
        return json({
          ok: false,
          error: formatMetaGraphError(campCheckRes.data?.error, 'No se pudo verificar la campaña en Meta.'),
        }, 400);
      }
      const ownerAcc = normalizeAdAccountId(campCheckRes.data?.account_id);
      if (!ownerAcc || ownerAcc !== adAccountId) {
        return json({ ok: false, error: 'La campaña no pertenece a la cuenta publicitaria activa.' }, 403);
      }

      const campHasCboBudget =
        (Number(campCheckRes.data?.daily_budget) || 0) > 0 ||
        (Number(campCheckRes.data?.lifetime_budget) || 0) > 0;
      const rawBudgetNum = Number(payload?.daily_budget_usd);
      let dailyBudgetUsd = 0;
      if (!campHasCboBudget) {
        if (!Number.isFinite(rawBudgetNum) || rawBudgetNum < 2 || rawBudgetNum > 500) {
          return json({ ok: false, error: 'Define un presupuesto diario válido entre $2 y $500 USD para este conjunto.' }, 400);
        }
        dailyBudgetUsd = Number(rawBudgetNum.toFixed(2));
        if (auth.isAgencyScoped && auth.agencyScope) {
          const capCheck = validateAgencyDailyBudgetCap(dailyBudgetUsd, auth.agencyScope.max_daily_budget_usd);
          if (!capCheck.ok) return json({ ok: false, error: capCheck.error }, 400);
        }
      }

      const campObjective = String(campCheckRes.data?.objective || payload?.objective || 'OUTCOME_LEADS').toUpperCase();
      const isEngagement = campObjective.includes('ENGAGEMENT');
      const targetingObj = buildMetaAdSetTargeting({
        countries: Array.isArray(payload?.countries) ? payload.countries : ['SV'],
        age_min: payload?.age_min,
        age_max: payload?.age_max,
        advantage_audience: payload?.advantage_audience,
        interests: payload?.targeting_interests,
        work_positions: payload?.targeting_work_positions,
        behaviors: payload?.targeting_behaviors,
      });
      const publishStatus = payload?.publish_status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';

      const adSetParams: Record<string, string> = {
        name: adSetName.slice(0, 180),
        campaign_id: targetCampaignId,
        billing_event: 'IMPRESSIONS',
        optimization_goal: isEngagement ? 'POST_ENGAGEMENT' : 'LEAD_GENERATION',
        ...(!isEngagement ? { destination_type: 'ON_AD' } : {}),
        ...(!campHasCboBudget ? { daily_budget: String(Math.round(dailyBudgetUsd * 100)), bid_strategy: 'LOWEST_COST_WITHOUT_CAP' } : {}),
        targeting: JSON.stringify(targetingObj),
        promoted_object: JSON.stringify({ page_id: pageId }),
        status: publishStatus,
        access_token: token,
      };
      if (payload?.start_time) adSetParams.start_time = String(payload.start_time);
      if (payload?.stop_time) adSetParams.end_time = String(payload.stop_time);

      const adSetRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${adAccountId}/adsets`,
        adSetParams,
      );
      if (!adSetRes.ok || !adSetRes.data?.id) {
        const needsTos = isMetaLeadgenTosError(adSetRes.data?.error);
        return json({
          ok: false,
          ...(needsTos ? { needs_leadgen_tos: true, leadgen_tos_url: 'https://www.facebook.com/legal/leadgen/tos/' } : {}),
          error: `Meta rechazó crear el conjunto: ${formatMetaGraphError(adSetRes.data?.error, 'Error en AdSet')}`,
        }, 400);
      }

      const newAdSetId = String(adSetRes.data.id);
      await invalidateInsightsCache(supabase, companyId);
      return json({
        ok: true,
        adset: {
          id: newAdSetId,
          name: adSetName,
          campaign_id: targetCampaignId,
          daily_budget_usd: campHasCboBudget ? null : dailyBudgetUsd,
          inherits_cbo: campHasCboBudget,
          status: publishStatus,
        },
      });
    }

    // ── ACTION: create_meta_campaign ─────────────────────────────────────────────
    if (action === 'create_meta_campaign') {
      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 400);
      }

      const launchMode: 'existing_budget' | 'new_adset_in_campaign' | 'new_campaign' =
        payload?.launch_mode === 'existing_budget'
          ? 'existing_budget'
          : payload?.launch_mode === 'new_adset_in_campaign'
            ? 'new_adset_in_campaign'
            : 'new_campaign';
      const existingCampaignId = String(payload?.existing_campaign_id || '').trim();
      const existingAdSetId = String(payload?.existing_adset_id || '').trim();
      const existingCampaignName = String(payload?.existing_campaign_name || '').trim();
      const isExistingBudget = launchMode === 'existing_budget';
      const isNewAdSetInCampaign = launchMode === 'new_adset_in_campaign';

      const campaignName = String(payload?.campaign_name || '').trim();
      const customAdSetName = String(payload?.adset_name || '').trim();
      const customAdName = String(payload?.ad_name || '').trim();
      const pageId = String(payload?.page_id || '').trim();
      if (!/^\d+$/.test(pageId)) {
        return json({ ok: false, error: 'page_id inválido. Selecciona una página de Facebook válida.' }, 400);
      }
      if (auth.isAgencyScoped && auth.agencyScope) {
        if (auth.agencyScope.allowed_page_ids.length > 0 && !auth.agencyScope.allowed_page_ids.includes(pageId)) {
          return forbiddenAgencyScope('La página de Facebook seleccionada no está asignada a tu agencia.');
        }
        if ((isExistingBudget || isNewAdSetInCampaign) && existingCampaignId && !isCampaignVisibleToAgency(existingCampaignId, auth.agencyScope)) {
          return forbiddenAgencyScope('Solo puedes agregar conjuntos o anuncios en tus campañas autorizadas.');
        }
      }

      const objective = payload?.objective === 'OUTCOME_ENGAGEMENT' ? 'OUTCOME_ENGAGEMENT' : 'OUTCOME_LEADS';
      const rawBudgetNum = Number(payload?.daily_budget_usd);
      if (!isExistingBudget && (!Number.isFinite(rawBudgetNum) || rawBudgetNum < 2 || rawBudgetNum > 500)) {
        return json(
          {
            ok: false,
            error: 'Define un presupuesto diario válido entre $2 y $500 USD para crear la campaña o conjunto.',
          },
          400,
        );
      }
      const dailyBudgetUsd = isExistingBudget ? 0 : Number(rawBudgetNum.toFixed(2));
      if (!isExistingBudget && auth.isAgencyScoped && auth.agencyScope) {
        const capCheck = validateAgencyDailyBudgetCap(dailyBudgetUsd, auth.agencyScope.max_daily_budget_usd);
        if (!capCheck.ok) {
          return json({ ok: false, error: capCheck.error }, 400);
        }
      }
      const countries =
        Array.isArray(payload?.countries) && payload.countries.length > 0
          ? payload.countries.map((c: any) => String(c).toUpperCase().trim()).filter(Boolean)
          : ['SV'];
      const ageMin = Math.max(18, Math.min(65, Number(payload?.age_min) || 24));
      const ageMax = Math.max(ageMin, Math.min(65, Number(payload?.age_max) || 65));
      const targetingSpec = buildMetaAdSetTargeting({
        countries,
        age_min: ageMin,
        age_max: ageMax,
        advantage_audience: payload?.advantage_audience,
        interests: payload?.targeting_interests,
        work_positions: payload?.targeting_work_positions,
        behaviors: payload?.targeting_behaviors,
      });
      const publishStatus = payload?.publish_status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';
      const leadFormId = String(payload?.lead_form_id || '').trim();
      const headline = String(payload?.headline || '').trim();
      const primaryText = String(payload?.primary_text || '').trim();
      const description = String(payload?.description || '').trim();
      const ctaType = String(payload?.cta || 'LEARN_MORE').trim() || 'LEARN_MORE';
      const mediaUrl = String(payload?.media_url || '').trim();
      const carouselUrls: string[] = Array.isArray(payload?.carousel_urls)
        ? payload.carousel_urls.map((u: any) => String(u || '').trim()).filter(Boolean).slice(0, 5)
        : [];
      const mediaType: 'video' | 'carousel' | 'image' =
        payload?.media_type === 'video'
          ? 'video'
          : payload?.media_type === 'carousel'
          ? 'carousel'
          : 'image';
      const destinationUrl = String(payload?.destination_url || 'https://ariascrm.com').trim();

      if (isExistingBudget && (!existingCampaignId || !existingAdSetId)) {
        return json({ ok: false, error: 'Selecciona la campaña activa y el conjunto de anuncios donde quieres agregar este anuncio.' }, 400);
      }
      if (isNewAdSetInCampaign && !existingCampaignId) {
        return json({ ok: false, error: 'Selecciona la campaña donde quieres crear el nuevo conjunto de anuncios.' }, 400);
      }
      if (launchMode === 'new_campaign' && !campaignName) return json({ ok: false, error: 'Escribe el nombre de la campaña.' }, 400);
      if (!pageId) return json({ ok: false, error: 'Selecciona la página de Facebook que publicará el anuncio.' }, 400);
      if (objective === 'OUTCOME_LEADS' && !leadFormId) {
        return json({ ok: false, error: 'Selecciona el Formulario Instantáneo de Meta para recibir los leads.' }, 400);
      }
      if (!primaryText || !headline) {
        return json({ ok: false, error: 'Completa el título y texto del anuncio.' }, 400);
      }
      if (mediaType === 'carousel' && carouselUrls.length < 2) {
        return json({ ok: false, error: 'Selecciona entre 2 y 5 imágenes para crear un carrusel.' }, 400);
      }
      if (mediaType !== 'carousel' && !mediaUrl) {
        return json({ ok: false, error: 'Completa el creativo (imagen o video) del anuncio.' }, 400);
      }

      const token = activeAcc.access_token;
      const adAccountId = activeAcc.account_id;
      const effectiveLabel = ((isExistingBudget || isNewAdSetInCampaign) ? existingCampaignName || campaignName : campaignName) || headline;

      const rollbackOrphanCampaign = async (campId: string) => {
        if (isExistingBudget || isNewAdSetInCampaign || !campId) return;
        try {
          await fetch(
            `https://graph.facebook.com/${META_API_VERSION}/${campId}?access_token=${encodeURIComponent(token)}`,
            { method: 'DELETE' },
          );
        } catch {
          // Best-effort cleanup of incomplete campaign draft
        }
      };

      let createdCampaignId = existingCampaignId;
      let createdAdSetId = existingAdSetId;
      let parentCampUsesCbo = false;

      if (isNewAdSetInCampaign) {
        if (!/^\d+$/.test(existingCampaignId)) {
          return json({ ok: false, error: 'ID de campaña existente inválido.' }, 400);
        }
        const campCheckRes = await fetchJsonWithTimeout(
          `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(existingCampaignId)}?fields=id,account_id,name,status,effective_status,stop_time,daily_budget,lifetime_budget&access_token=${encodeURIComponent(token)}`,
          5000,
        );
        const ownerAcc = normalizeAdAccountId(campCheckRes.data?.account_id);
        if (!campCheckRes.ok || !ownerAcc || ownerAcc !== adAccountId) {
          return json({ ok: false, error: 'La campaña seleccionada no pertenece a la cuenta publicitaria activa.' }, 403);
        }
        parentCampUsesCbo =
          (Number(campCheckRes.data?.daily_budget) || 0) > 0 ||
          (Number(campCheckRes.data?.lifetime_budget) || 0) > 0;
      }

      if (isExistingBudget) {
        if (!/^\d+$/.test(existingCampaignId) || !/^\d+$/.test(existingAdSetId)) {
          return json({ ok: false, error: 'IDs de campaña o conjunto existentes inválidos.' }, 400);
        }
        const [campCheckRes, adSetCheckRes] = await Promise.all([
          fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(existingCampaignId)}?fields=id,account_id,name,status,effective_status,stop_time,daily_budget,lifetime_budget&access_token=${encodeURIComponent(token)}`,
            5000,
          ),
          fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${encodeURIComponent(existingAdSetId)}?fields=id,account_id,name,end_time,status,effective_status,daily_budget,lifetime_budget,optimization_goal,destination_type&access_token=${encodeURIComponent(token)}`,
            5000,
          ),
        ]);
        const sharedCampOwner = normalizeAdAccountId(campCheckRes.data?.account_id);
        const sharedAdSetOwner = normalizeAdAccountId(adSetCheckRes.data?.account_id);
        if (
          !campCheckRes.ok || !adSetCheckRes.ok ||
          !sharedCampOwner || sharedCampOwner !== adAccountId ||
          !sharedAdSetOwner || sharedAdSetOwner !== adAccountId
        ) {
          return json({ ok: false, error: 'La campaña o conjunto seleccionado no pertenece a la cuenta publicitaria activa.' }, 403);
        }
        if (
          adSetCheckRes.ok &&
          isMetaScheduleExpired(
            adSetCheckRes.data?.end_time,
            adSetCheckRes.data?.effective_status || adSetCheckRes.data?.status,
          )
        ) {
          return json(
            {
              ok: false,
              expired_adset: true,
              error:
                'El conjunto de anuncios seleccionado ya venció en Meta. Cambia a "Campaña nueva" para publicar ahora mismo sin errores de fecha.',
            },
            400,
          );
        }
        if (campCheckRes.ok && adSetCheckRes.ok) {
          const sharedRisk = isSharedBudgetCampaignRisky({
            status: campCheckRes.data?.status,
            effective_status: campCheckRes.data?.effective_status,
            stop_time: campCheckRes.data?.stop_time,
            daily_budget_usd: Number(campCheckRes.data?.daily_budget) > 0 ? Number(campCheckRes.data.daily_budget) / 100 : 0,
            lifetime_budget_usd:
              Number(campCheckRes.data?.lifetime_budget) > 0 ? Number(campCheckRes.data.lifetime_budget) / 100 : 0,
            adsets: [
              {
                status: adSetCheckRes.data?.status,
                effective_status: adSetCheckRes.data?.effective_status,
                end_time: adSetCheckRes.data?.end_time,
                daily_budget_usd:
                  Number(adSetCheckRes.data?.daily_budget) > 0 ? Number(adSetCheckRes.data.daily_budget) / 100 : 0,
                lifetime_budget_usd:
                  Number(adSetCheckRes.data?.lifetime_budget) > 0 ? Number(adSetCheckRes.data.lifetime_budget) / 100 : 0,
              },
            ],
          });
          if (sharedRisk.risky) {
            return json(
              {
                ok: false,
                error: `Bloqueado por seguridad de presupuesto: ${sharedRisk.reason} Usa "Campaña nueva" con presupuesto diario fijo (ej. $5/día).`,
              },
              400,
            );
          }
        }
        const adSetGoal = String(adSetCheckRes.data?.optimization_goal || '').toUpperCase().trim();
        if (
          adSetCheckRes.ok &&
          objective === 'OUTCOME_LEADS' &&
          adSetGoal &&
          adSetGoal !== 'LEAD_GENERATION'
        ) {
          return json(
            {
              ok: false,
              error: `El conjunto "${adSetCheckRes.data?.name || existingAdSetId}" está configurado para ${adSetGoal} y no para Formularios de Clientes Potenciales. Selecciona un conjunto de tu campaña de Clientes Potenciales.`,
            },
            400,
          );
        }
      }

      if (!isExistingBudget) {
        if (!isNewAdSetInCampaign) {
          // 1) Always create campaign PAUSED first for safe atomic setup
          const campRes = await postMetaForm(
            `https://graph.facebook.com/${META_API_VERSION}/${adAccountId}/campaigns`,
            {
              name: campaignName,
              objective,
              status: 'PAUSED',
              special_ad_categories: '[]',
              is_adset_budget_sharing_enabled: 'false',
              access_token: token,
            },
          );
          if (!campRes.ok || !campRes.data?.id) {
            const errObj = campRes.data?.error;
            if (isMetaPermissionError(errObj)) {
              return json(
                {
                  ok: false,
                  needs_write_permission: true,
                  error:
                    'Tu conexión actual de Meta Ads solo tiene permiso de lectura (ads_read). Reconecta habilitando ads_management para crear campañas desde el CRM.',
                },
                403,
              );
            }
            return json({ ok: false, error: formatMetaGraphError(errObj, 'Meta rechazó crear la campaña.') }, 400);
          }
          createdCampaignId = String(campRes.data.id);
        }

        // 2) Create AdSet (with Marketing API v22.0 required fields + B2B targeting)
        const adSetParams: Record<string, string> = {
          name: customAdSetName || `${effectiveLabel} - Conjunto 1`,
          campaign_id: createdCampaignId,
          ...(!parentCampUsesCbo
            ? {
                daily_budget: String(Math.round(dailyBudgetUsd * 100)),
                bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
              }
            : {}),
          billing_event: 'IMPRESSIONS',
          optimization_goal: objective === 'OUTCOME_LEADS' ? 'LEAD_GENERATION' : 'POST_ENGAGEMENT',
          ...(objective === 'OUTCOME_LEADS' ? { destination_type: 'ON_AD' } : {}),
          targeting: JSON.stringify(targetingSpec),
          promoted_object: JSON.stringify({ page_id: pageId }),
          status: 'PAUSED',
          access_token: token,
        };
        if (payload?.start_time) adSetParams.start_time = String(payload.start_time);
        if (payload?.stop_time) adSetParams.end_time = String(payload.stop_time);

        const adSetRes = await postMetaForm(
          `https://graph.facebook.com/${META_API_VERSION}/${adAccountId}/adsets`,
          adSetParams,
        );
        if (!adSetRes.ok || !adSetRes.data?.id) {
          await rollbackOrphanCampaign(createdCampaignId);
          const needsTos = isMetaLeadgenTosError(adSetRes.data?.error);
          return json({
            ok: false,
            ...(needsTos ? { needs_leadgen_tos: true, leadgen_tos_url: 'https://www.facebook.com/legal/leadgen/tos/' } : {}),
            error: `Error en Conjunto de Anuncios: ${formatMetaGraphError(adSetRes.data?.error, 'Error en AdSet')}`,
          }, 400);
        }
        createdAdSetId = String(adSetRes.data.id);

        // Verify Meta stored the exact daily_budget in cents and did not assign lifetime_budget
        if (!parentCampUsesCbo) {
          const expectedCents = Math.round(dailyBudgetUsd * 100);
          const adSetVerify = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${createdAdSetId}?fields=daily_budget,lifetime_budget&access_token=${encodeURIComponent(token)}`,
            5000,
          ).catch(() => null);
          if (adSetVerify?.ok && adSetVerify?.data) {
            const actualDailyCents = Number(adSetVerify.data.daily_budget) || 0;
            const actualLifetimeCents = Number(adSetVerify.data.lifetime_budget) || 0;
            if (actualLifetimeCents > 0 || Math.abs(actualDailyCents - expectedCents) > 5) {
              await rollbackOrphanCampaign(createdCampaignId);
              return json(
                {
                  ok: false,
                  error: `Meta registró un presupuesto distinto ($${(actualDailyCents / 100).toFixed(2)}/día) al solicitado ($${dailyBudgetUsd.toFixed(2)}/día). Se canceló la creación por seguridad.`,
                },
                400,
              );
            }
          }
        }
      }

      // 3) Upload Media (Video URL -> advideos OR Carousel/Image -> adimages)
      const ctaLink = objective === 'OUTCOME_LEADS' && leadFormId ? 'https://fb.me/' : destinationUrl;

      const uploadImageToMetaHash = async (url: string): Promise<string> => {
        let b64 = parseDataUrlToBase64(url);
        if (!b64) {
          if (!isSafeImageFetchUrl(url)) {
            throw new Error('URL de imagen no permitida. Usa una imagen subida en tu biblioteca del CRM.');
          }
          const imgCtrl = new AbortController();
          const imgTimer = setTimeout(() => imgCtrl.abort(), 10_000);
          let imgFetch: Response;
          try {
            imgFetch = await fetch(url, { signal: imgCtrl.signal, redirect: 'error' });
          } finally {
            clearTimeout(imgTimer);
          }
          if (!imgFetch.ok) {
            throw new Error(`No se pudo descargar la imagen seleccionada (${imgFetch.status}).`);
          }
          const ct = String(imgFetch.headers.get('content-type') || '').toLowerCase();
          if (ct && !ct.startsWith('image/')) {
            throw new Error('El recurso seleccionado no es una imagen válida.');
          }
          const cl = Number(imgFetch.headers.get('content-length') || 0);
          if (cl > 10 * 1024 * 1024) {
            throw new Error('La imagen supera el límite seguro de 10 MB.');
          }
          const bytes = new Uint8Array(await imgFetch.arrayBuffer());
          if (bytes.byteLength > 10 * 1024 * 1024) {
            throw new Error('La imagen supera el límite seguro de 10 MB.');
          }
          b64 = uint8ToBase64(bytes);
        }
        const upRes = await postMetaForm(
          `https://graph.facebook.com/${META_API_VERSION}/${adAccountId}/adimages`,
          { bytes: b64, access_token: token },
          30000,
        );
        const imagesObj = upRes.data?.images || {};
        const firstKey = Object.keys(imagesObj)[0];
        const imageHash = firstKey ? imagesObj[firstKey]?.hash : null;
        if (!upRes.ok || !imageHash) {
          throw new Error(`Meta rechazó subir la imagen: ${formatMetaGraphError(upRes.data?.error, 'Formato inválido')}`);
        }
        return String(imageHash);
      };

      let creativeStorySpec: Record<string, any> | null = null;
      if (mediaType === 'video') {
        const vidRes = await postMetaForm(
          `https://graph.facebook.com/${META_API_VERSION}/${adAccountId}/advideos`,
          { file_url: mediaUrl, title: headline, access_token: token },
          45000,
        );
        if (!vidRes.ok || !vidRes.data?.id) {
          await rollbackOrphanCampaign(createdCampaignId);
          return json({
            ok: false,
            error: `Meta rechazó el video: ${formatMetaGraphError(vidRes.data?.error, 'No se pudo procesar el URL de video')}`,
          }, 400);
        }
        const videoId = String(vidRes.data.id);
        let thumbUrl = '';
        for (let attempt = 0; attempt < 3; attempt++) {
          if (attempt > 0) await new Promise((r) => setTimeout(r, 1500));
          const thumbRes = await fetchJsonWithTimeout(
            `https://graph.facebook.com/${META_API_VERSION}/${videoId}?fields=picture,thumbnails{uri}&access_token=${encodeURIComponent(token)}`,
            6000,
          );
          if (thumbRes.ok) {
            thumbUrl = String(thumbRes.data?.thumbnails?.data?.[0]?.uri || thumbRes.data?.picture || '').trim();
            if (thumbUrl) break;
          }
        }

        creativeStorySpec = {
          page_id: pageId,
          video_data: {
            video_id: videoId,
            ...(thumbUrl ? { image_url: thumbUrl } : {}),
            message: primaryText,
            title: headline,
            ...(description ? { link_description: description } : {}),
            call_to_action: {
              type: ctaType,
              value: leadFormId ? { lead_gen_form_id: leadFormId } : { link: destinationUrl },
            },
          },
        };
      } else if (mediaType === 'carousel') {
        let imageHashes: string[] = [];
        try {
          imageHashes = await Promise.all(carouselUrls.map((u) => uploadImageToMetaHash(u)));
        } catch (imgErr: any) {
          await rollbackOrphanCampaign(createdCampaignId);
          return json({
            ok: false,
            error: imgErr?.message || 'Error subiendo una imagen del carrusel a Meta.',
          }, 400);
        }
        creativeStorySpec = {
          page_id: pageId,
          link_data: {
            message: primaryText,
            link: ctaLink,
            multi_share_end_card: false,
            multi_share_optimized: true,
            call_to_action: {
              type: ctaType,
              value: leadFormId ? { lead_gen_form_id: leadFormId } : { link: destinationUrl },
            },
            child_attachments: buildCarouselChildAttachments({
              imageHashes,
              headline,
              description,
              ctaType,
              ctaLink,
              leadFormId,
              destinationUrl,
            }),
          },
        };
      } else {
        let imageHash = '';
        try {
          imageHash = await uploadImageToMetaHash(mediaUrl);
        } catch (imgErr: any) {
          await rollbackOrphanCampaign(createdCampaignId);
          return json({
            ok: false,
            error: imgErr?.message || 'Error subiendo la imagen a Meta.',
          }, 400);
        }
        creativeStorySpec = {
          page_id: pageId,
          link_data: {
            message: primaryText,
            image_hash: imageHash,
            name: headline,
            ...(description ? { description } : {}),
            link: ctaLink,
            call_to_action: {
              type: ctaType,
              value: leadFormId ? { lead_gen_form_id: leadFormId } : { link: destinationUrl },
            },
          },
        };
      }

      // 4) Create AdCreative + Ad
      const creativeRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${adAccountId}/adcreatives`,
        {
          name: `${campaignName || effectiveLabel} - Creativo`,
          object_story_spec: JSON.stringify(creativeStorySpec),
          access_token: token,
        },
      );
      if (!creativeRes.ok || !creativeRes.data?.id) {
        await rollbackOrphanCampaign(createdCampaignId);
        const needsTos = isMetaLeadgenTosError(creativeRes.data?.error);
        return json({
          ok: false,
          ...(needsTos ? { needs_leadgen_tos: true, leadgen_tos_url: 'https://www.facebook.com/legal/leadgen/tos/' } : {}),
          error: `Error al armar el Creativo en Meta: ${formatMetaGraphError(creativeRes.data?.error, 'Error en AdCreative')}`,
        }, 400);
      }

      const adRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${adAccountId}/ads`,
        {
          name: customAdName || (isExistingBudget || isNewAdSetInCampaign ? (campaignName || headline) : `${campaignName} - Anuncio 1`),
          adset_id: createdAdSetId,
          creative: JSON.stringify({ creative_id: String(creativeRes.data.id) }),
          status: 'PAUSED',
          access_token: token,
        },
      );
      if (!adRes.ok || !adRes.data?.id) {
        await rollbackOrphanCampaign(createdCampaignId);
        const needsTos = isMetaLeadgenTosError(adRes.data?.error);
        return json({
          ok: false,
          ...(needsTos ? { needs_leadgen_tos: true, leadgen_tos_url: 'https://www.facebook.com/legal/leadgen/tos/' } : {}),
          error: `Error al publicar el Anuncio en Meta: ${formatMetaGraphError(adRes.data?.error, 'Error en Ad')}`,
        }, 400);
      }
      const createdAdId = String(adRes.data.id);

      // 5) Optionally activate if user picked ACTIVE (verify responses before stamping first_activated_at)
      let allActivationsSucceeded = false;
      if (publishStatus === 'ACTIVE') {
        if (isExistingBudget) {
          const actRes = await postMetaForm(`https://graph.facebook.com/${META_API_VERSION}/${createdAdId}`, {
            status: 'ACTIVE',
            access_token: token,
          });
          allActivationsSucceeded = Boolean(actRes.ok && !actRes.data?.error);
        } else if (isNewAdSetInCampaign) {
          const actResults = await Promise.all([
            postMetaForm(`https://graph.facebook.com/${META_API_VERSION}/${createdAdId}`, {
              status: 'ACTIVE',
              access_token: token,
            }),
            postMetaForm(`https://graph.facebook.com/${META_API_VERSION}/${createdAdSetId}`, {
              status: 'ACTIVE',
              access_token: token,
            }),
          ]);
          allActivationsSucceeded = actResults.every((r) => Boolean(r.ok && !r.data?.error));
        } else {
          const actResults = await Promise.all([
            postMetaForm(`https://graph.facebook.com/${META_API_VERSION}/${createdAdId}`, {
              status: 'ACTIVE',
              access_token: token,
            }),
            postMetaForm(`https://graph.facebook.com/${META_API_VERSION}/${createdAdSetId}`, {
              status: 'ACTIVE',
              access_token: token,
            }),
            postMetaForm(`https://graph.facebook.com/${META_API_VERSION}/${createdCampaignId}`, {
              status: 'ACTIVE',
              access_token: token,
            }),
          ]);
          allActivationsSucceeded = actResults.every((r) => Boolean(r.ok && !r.data?.error));
        }
      }

      // 6) Register as CRM-Direct campaign/ad + subscribe Page leadgen webhook (strictly isolated from Google Sheet)
      let webhookSubscribed = false;
      try {
        const pageTok = await resolvePageAccessTokenForCompany(supabase, companyId, pageId, token);
        if (pageTok) {
          const subRes = await postMetaForm(
            `https://graph.facebook.com/${META_API_VERSION}/${pageId}/subscribed_apps`,
            { subscribed_fields: 'leadgen', access_token: pageTok },
          );
          if (subRes.ok && subRes.data?.success) {
            webhookSubscribed = true;
          }
        }
      } catch {
        // Non-blocking: 5-min cron and manual sync still ingest leads directly
      }

      const leadFormName = payload?.lead_form_name ? String(payload.lead_form_name).trim() : null;
      const { error: regErr } = await supabase
        .from('meta_crm_campaigns')
        .insert({
          company_id: companyId,
          created_by: auth.userId,
          ad_account_id: adAccountId,
          page_id: pageId,
          campaign_id: createdCampaignId,
          campaign_name: effectiveLabel,
          adset_id: createdAdSetId,
          ad_id: createdAdId,
          creative_id: String(creativeRes.data.id),
          form_id: leadFormId || null,
          form_name: leadFormName,
          objective,
          intake_mode: 'crm_direct',
          match_scope: isExistingBudget || isNewAdSetInCampaign ? 'ad_only' : 'campaign',
          daily_budget_usd: isExistingBudget || parentCampUsesCbo ? null : dailyBudgetUsd,
          first_activated_at: publishStatus === 'ACTIVE' && allActivationsSucceeded ? new Date().toISOString() : null,
          webhook_subscribed: webhookSubscribed,
          updated_at: new Date().toISOString(),
        });
      if (regErr) {
        console.error('[meta-ads-insights] meta_crm_campaigns insert warning:', regErr);
      }
      await invalidateInsightsCache(supabase, companyId);

      return json({
        ok: true,
        campaign_id: createdCampaignId,
        adset_id: createdAdSetId,
        creative_id: String(creativeRes.data.id),
        ad_id: createdAdId,
        campaign_name: effectiveLabel,
        status: publishStatus,
        activation_complete: publishStatus === 'ACTIVE' ? allActivationsSucceeded : true,
        shared_budget: isExistingBudget,
        crm_direct_registered: !regErr,
        webhook_subscribed: webhookSubscribed,
      });
    }

    // ── ACTION: create_lead_form (Dedicated CRM-direct Instant Form without Sheet) ──
    if (action === 'create_lead_form') {
      const pageId = String(payload?.page_id || '').trim();
      const pageName = String(payload?.page_name || '').trim();
      if (!/^\d+$/.test(pageId)) return json({ ok: false, error: 'Selecciona una página de Facebook válida primero.' }, 400);
      if (
        auth.isAgencyScoped &&
        auth.agencyScope &&
        auth.agencyScope.allowed_page_ids.length > 0 &&
        !auth.agencyScope.allowed_page_ids.includes(pageId)
      ) {
        return forbiddenAgencyScope('La página seleccionada no está asignada a tu agencia.');
      }

      const activeAcc = await resolveActiveAdAccount(supabase, companyId, payload?.ad_account_id);
      if (!activeAcc?.access_token) {
        return json({ ok: false, error: 'Conecta primero tu cuenta Meta Ads.' }, 400);
      }

      const pageTok = await resolvePageAccessTokenForCompany(supabase, companyId, pageId, activeAcc.access_token);
      const svToday = toSvYmd(new Date().toISOString());
      const formName =
        String(payload?.form_name || '').trim() ||
        `${pageName || 'Arias CRM'} — Directo CRM (${svToday})`;
      const headlineText =
        String(payload?.headline || '').trim() ||
        'Confirma tus datos reales para contactarte por WhatsApp';
      const thankYouTitle =
        String(payload?.thank_you_title || '').trim() ||
        '¡Gracias! Recibimos tu solicitud';
      const thankYouBody =
        String(payload?.thank_you_body || '').trim() ||
        'Un asesor te escribirá por WhatsApp en unos minutos.';
      const questions = buildMetaLeadFormQuestions(payload?.fields, payload?.custom_question, {
        strictSelection: Boolean(payload?.strict_fields),
      });

      const formRes = await postMetaForm(
        `https://graph.facebook.com/${META_API_VERSION}/${pageId}/leadgen_forms`,
        {
          name: formName,
          locale: 'ES_LA',
          follow_up_action_url: 'https://www.ariascrm.com',
          privacy_policy: JSON.stringify({
            url: 'https://www.ariascrm.com/privacy-policy',
            link_text: 'Política de privacidad',
          }),
          question_page_custom_headline: headlineText,
          questions: JSON.stringify(questions),
          thank_you_page: JSON.stringify({
            title: thankYouTitle,
            body: thankYouBody,
            button_text: 'Visitar sitio',
            button_type: 'VIEW_WEBSITE',
            website_url: 'https://www.ariascrm.com',
          }),
          access_token: pageTok,
        },
      );

      if (!formRes.ok || !formRes.data?.id) {
        const errObj = formRes.data?.error;
        if (isMetaLeadgenTosError(errObj)) {
          return json(
            {
              ok: false,
              needs_leadgen_tos: true,
              leadgen_tos_url: 'https://www.facebook.com/legal/leadgen/tos/',
              error: formatMetaGraphError(
                errObj,
                'Acepta las condiciones de clientes potenciales para esta página en https://www.facebook.com/legal/leadgen/tos/',
              ),
            },
            400,
          );
        }
        if (isMetaPermissionError(errObj) || /pages_manage_ads|leads_retrieval/i.test(String(errObj?.message || ''))) {
          return json(
            {
              ok: false,
              needs_leads_permission: true,
              error:
                'Falta autorizar los permisos de formularios en Meta (pages_manage_ads y leads_retrieval). Haz clic en "Autorizar con Facebook" para activarlos en 1 clic.',
            },
            403,
          );
        }
        return json({
          ok: false,
          error: formatMetaGraphError(errObj, 'Meta rechazó crear el Formulario Instantáneo.'),
        }, 400);
      }

      return json({
        ok: true,
        form: {
          id: String(formRes.data.id),
          name: formName,
          status: 'ACTIVE',
          leads_count: 0,
          source: 'page_api',
          origin: 'crm_created',
          questions: normalizeMetaFormQuestions(questions),
        },
      });
    }

    // ── ACTION: sync_crm_campaign_leads (On-demand direct leads sync for CRM campaigns) ──
    if (action === 'sync_crm_campaign_leads') {
      const result = await syncCompanyCrmDirectLeads({
        supabase,
        supabaseUrl,
        serviceKey,
        companyId,
        adAccountId: payload?.ad_account_id,
      });
      return json(result);
    }

    // ── ACTION: get_campaign_detail (Daily breakdown for single campaign) ────────
    if (action === 'get_campaign_detail') {
      const campaignId = String(payload?.campaign_id || '').trim();
      if (!/^\d+$/.test(campaignId)) {
        return json({ ok: false, error: 'campaign_id inválido' }, 400);
      }
      if (auth.isAgencyScoped && !isCampaignVisibleToAgency(campaignId, auth.agencyScope)) {
        return forbiddenAgencyScope('No tienes acceso al detalle de esta campaña.');
      }

      const fallbackRange = computeDateRangePreset('mtd');
      const since = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.since || ''))
        ? String(payload.since)
        : fallbackRange.since;
      const until = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.until || ''))
        ? String(payload.until)
        : fallbackRange.until;
      const objective = payload?.objective ? String(payload.objective) : null;

      const { data: adAccounts } = await supabase
        .from('social_accounts')
        .select('id, account_id, access_token, is_default')
        .eq('company_id', companyId)
        .eq('platform', 'meta_ads')
        .eq('is_active', true)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true });

      if (!adAccounts || adAccounts.length === 0) {
        return json({ ok: true, campaign_id: campaignId, since, until, daily: [] });
      }

      const requestedAccId = normalizeAdAccountId(payload?.ad_account_id);
      const activeAcc =
        (requestedAccId && adAccounts.find((a: any) => a.account_id === requestedAccId)) ||
        adAccounts[0];

      const timeRangeParam = encodeURIComponent(JSON.stringify({ since, until }));
      const tokenParam = encodeURIComponent(activeAcc.access_token || '');
      const sinceTs = `${since}T00:00:00-06:00`;
      const untilTs = `${until}T23:59:59.999-06:00`;

      const detailUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/insights` +
        `?fields=date_start,date_stop,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
        `&time_range=${timeRangeParam}&time_increment=1&limit=120&access_token=${tokenParam}`;

      const campMetaUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}` +
        `?fields=id,account_id,name,status,effective_status,objective,daily_budget,lifetime_budget,stop_time&access_token=${tokenParam}`;

      const adsetsMetaUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/adsets` +
        `?fields=${encodeURIComponent('id,name,status,effective_status,daily_budget,lifetime_budget,start_time,end_time,optimization_goal,issues_info')}&limit=50&access_token=${tokenParam}`;

      const adsetsInsUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/insights` +
        `?level=adset&fields=adset_id,adset_name,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
        `&time_range=${timeRangeParam}&limit=100&access_token=${tokenParam}`;

      const adsetsTodayUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/insights` +
        `?level=adset&fields=adset_id,spend,actions&date_preset=today&limit=100&access_token=${tokenParam}`;

      const adsMetaFullUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/ads` +
        `?fields=${encodeURIComponent('id,name,adset_id,status,configured_status,effective_status,issues_info,ad_review_feedback,creative{id,thumbnail_url,image_url,title,body}')}&limit=100&access_token=${tokenParam}`;

      const adsInsUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/insights` +
        `?level=ad&fields=ad_id,ad_name,adset_id,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
        `&time_range=${timeRangeParam}&limit=100&access_token=${tokenParam}`;

      const adsTodayUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/insights` +
        `?level=ad&fields=ad_id,spend,actions&date_preset=today&limit=100&access_token=${tokenParam}`;

      const [
        detailRes,
        campMetaRes,
        adsetsMetaRes,
        adsetsInsRes,
        adsetsTodayRes,
        adsMetaResPrimary,
        adsInsRes,
        adsTodayRes,
        crmLeadsRes,
        wonLeadsRes,
      ] = await Promise.all([
        fetchJsonWithTimeout(detailUrl),
        fetchJsonWithTimeout(campMetaUrl, 8000).catch(() => null),
        fetchJsonWithTimeout(adsetsMetaUrl, 8000).catch(() => null),
        fetchJsonWithTimeout(adsetsInsUrl, 10000).catch(() => null),
        fetchJsonWithTimeout(adsetsTodayUrl, 8000).catch(() => null),
        fetchJsonWithTimeout(adsMetaFullUrl, 10000).catch(() => null),
        fetchJsonWithTimeout(adsInsUrl, 10000).catch(() => null),
        fetchJsonWithTimeout(adsTodayUrl, 8000).catch(() => null),
        supabase
          .from('leads')
          .select('id, status, value, closing_amount, meta_campaign_name, raw_meta_payload')
          .eq('company_id', companyId)
          .gte('created_at', sinceTs)
          .lte('created_at', untilTs)
          .limit(3000),
        supabase
          .from('leads')
          .select('id, status, value, closing_amount, meta_campaign_name, raw_meta_payload')
          .eq('company_id', companyId)
          .in('status', ['Cerrado', 'Cliente'])
          .gte('internal_won_date', sinceTs)
          .lte('internal_won_date', untilTs)
          .limit(1000),
      ]);

      // Fail-closed anti-IDOR check for campaign detail
      if (campMetaRes?.ok && campMetaRes?.data?.id) {
        const detailOwnerAccId = normalizeAdAccountId(campMetaRes.data?.account_id);
        if (!detailOwnerAccId || detailOwnerAccId !== activeAcc.account_id) {
          return json({ ok: false, error: 'La campaña no pertenece a la cuenta publicitaria activa.' }, 403);
        }
      }

      let adsetsMetaRows: any[] = [];
      if (adsetsMetaRes?.ok && !adsetsMetaRes?.data?.error && Array.isArray(adsetsMetaRes?.data?.data)) {
        adsetsMetaRows = adsetsMetaRes.data.data;
      } else {
        const adsetsMetaFallbackUrl =
          `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/adsets` +
          `?fields=${encodeURIComponent('id,name,status,effective_status,daily_budget,lifetime_budget,start_time,end_time,optimization_goal')}&limit=50&access_token=${tokenParam}`;
        const fallbackAsRes = await fetchJsonWithTimeout(adsetsMetaFallbackUrl, 8000).catch(() => null);
        if (fallbackAsRes?.ok && !fallbackAsRes?.data?.error && Array.isArray(fallbackAsRes?.data?.data)) {
          adsetsMetaRows = fallbackAsRes.data.data;
        }
      }

      let adsMetaRows: any[] = [];
      if (adsMetaResPrimary?.ok && !adsMetaResPrimary?.data?.error && Array.isArray(adsMetaResPrimary?.data?.data)) {
        adsMetaRows = adsMetaResPrimary.data.data;
      } else {
        const adsMetaFallbackUrl =
          `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/ads` +
          `?fields=${encodeURIComponent('id,name,adset_id,status,effective_status,creative{thumbnail_url,image_url}')}&limit=100&access_token=${tokenParam}`;
        const fallbackRes = await fetchJsonWithTimeout(adsMetaFallbackUrl, 8000).catch(() => null);
        if (fallbackRes?.ok && !fallbackRes?.data?.error && Array.isArray(fallbackRes?.data?.data)) {
          adsMetaRows = fallbackRes.data.data;
        }
      }

      let metaError: string | null = null;
      if (!detailRes.ok || detailRes.data?.error) {
        metaError = detailRes.data?.error?.message || `Meta API HTTP ${detailRes.status}`;
      }

      const rows = Array.isArray(detailRes.data?.data) ? detailRes.data.data : [];
      const daily = rows
        .map((r: any) => {
          const date = String(r?.date_start || '').slice(0, 10);
          if (!date) return null;
          const spend = Number((Number(r?.spend) || 0).toFixed(2));
          const impressions = Math.round(Number(r?.impressions) || 0);
          const reach = Math.round(Number(r?.reach) || 0);
          const clicks = Math.round(Number(r?.clicks) || 0);
          const linkClicks = extractMetaLinkClicks(r);
          const metaLeads = extractMetaLeadCount(r?.actions);
          const primary = extractCampaignPrimaryResult(r, objective, r?.campaign_name);
          const rawFreq = Number(r?.frequency);
          const frequency =
            Number.isFinite(rawFreq) && rawFreq > 0
              ? Number(rawFreq.toFixed(2))
              : reach > 0
                ? Number((impressions / reach).toFixed(2))
                : 0;
          const rawCpm = Number(r?.cpm);
          const cpm =
            Number.isFinite(rawCpm) && rawCpm > 0
              ? Number(rawCpm.toFixed(2))
              : impressions > 0
                ? Number(((spend / impressions) * 1000).toFixed(2))
                : 0;
          return {
            date,
            spend,
            impressions,
            reach,
            clicks,
            link_clicks: linkClicks,
            meta_leads: metaLeads,
            results: primary.results,
            frequency,
            cpm,
          };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => a.date.localeCompare(b.date));

      const mapCrmLeadForAd = (l: any): AdLevelCrmLeadInput => {
        const rawMeta = l?.raw_meta_payload && typeof l.raw_meta_payload === 'object' ? l.raw_meta_payload : null;
        return {
          id: String(l.id),
          status: String(l.status || 'Nuevo'),
          amount: resolveWonDealAmount(l),
          is_won: l.status === 'Cerrado' || l.status === 'Cliente',
          ad_id: rawMeta?.ad_id ? String(rawMeta.ad_id) : null,
          ad_name: rawMeta?.ad_name || rawMeta?.fields?.['ANUNCIO DE CONVERSION'] || l.meta_campaign_name || null,
        };
      };

      const breakdown = buildCampaignEntityBreakdown({
        campaignMeta: campMetaRes?.ok && !campMetaRes?.data?.error ? campMetaRes.data : null,
        adsetsMeta: adsetsMetaRows,
        adsetsInsights: Array.isArray(adsetsInsRes?.data?.data) ? adsetsInsRes.data.data : [],
        adsetsToday: Array.isArray(adsetsTodayRes?.data?.data) ? adsetsTodayRes.data.data : [],
        adsMeta: adsMetaRows,
        adsInsights: Array.isArray(adsInsRes?.data?.data) ? adsInsRes.data.data : [],
        adsToday: Array.isArray(adsTodayRes?.data?.data) ? adsTodayRes.data.data : [],
        crmLeads: (crmLeadsRes?.data || []).map(mapCrmLeadForAd),
        wonLeads: (wonLeadsRes?.data || []).map(mapCrmLeadForAd),
        objective,
        campaignName: campMetaRes?.data?.name || null,
      });

      const detailResp = {
        ok: true,
        campaign_id: campaignId,
        since,
        until,
        daily,
        budget_level: breakdown.budget_level,
        campaign_daily_budget: breakdown.campaign_daily_budget,
        campaign_lifetime_budget: breakdown.campaign_lifetime_budget,
        can_edit_campaign_budget: breakdown.can_edit_campaign_budget,
        adsets: breakdown.adsets,
        ads: breakdown.ads,
        can_manage_meta_ads: auth.canManageMetaAds,
        ...(metaError ? { meta_error: metaError } : {}),
      };
      return json(auth.isAgencyScoped ? sanitizeCampaignDetailForAgency(detailResp) : detailResp);
    }

    // Reject unknown/misspelled actions explicitly instead of burning get_insights quota
    if (action !== 'get_insights') {
      return json({ ok: false, error: `Acción no soportada: ${action}` }, 400);
    }

    // ── ACTION: get_insights (Default) ───────────────────────────────────────────
    const fallbackRange = computeDateRangePreset('mtd');
    const since = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.since || ''))
      ? String(payload.since)
      : fallbackRange.since;
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.until || ''))
      ? String(payload.until)
      : fallbackRange.until;
    const forceRefresh = Boolean(payload?.force_refresh);
    const cacheAdAccKey = normalizeAdAccountId(payload?.ad_account_id) || 'default';
    const insightsCacheKey = `insights:${since}:${until}`;

    if (!forceRefresh) {
      try {
        const { data: cachedRow } = await supabase
          .from('meta_ads_insights_cache')
          .select('payload, expires_at')
          .eq('company_id', companyId)
          .eq('ad_account_id', cacheAdAccKey)
          .eq('cache_key', insightsCacheKey)
          .gt('expires_at', new Date().toISOString())
          .maybeSingle();
        if (cachedRow?.payload && typeof cachedRow.payload === 'object') {
          const cachedOut: Record<string, any> = {
            ...(cachedRow.payload as Record<string, unknown>),
            can_manage_meta_ads: auth.canManageMetaAds,
            cached: true,
          };
          return json(
            auth.isAgencyScoped && auth.agencyScope
              ? sanitizeAgencyInsightsResponse(cachedOut, auth.agencyScope)
              : cachedOut,
          );
        }
      } catch {
        // non-blocking cache read
      }
    }

    const sinceTs = `${since}T00:00:00-06:00`;
    const untilTs = `${until}T23:59:59.999-06:00`;
    const prevRange = computePreviousDateRange(since, until);
    const prevSinceTs = `${prevRange.since}T00:00:00-06:00`;
    const prevUntilTs = `${prevRange.until}T23:59:59.999-06:00`;

    const [
      { data: crmLeads },
      { data: aiLogs },
      { data: adAccounts },
      { data: wonLeads },
      { data: prevCrmLeads },
      { data: prevWonLeads },
    ] = await Promise.all([
      supabase
        .from('leads')
        .select('id, name, company_name, phone, assigned_to, source, status, value, closing_amount, created_at, lost_notes, meta_campaign_name, raw_meta_payload')
        .eq('company_id', companyId)
        .gte('created_at', sinceTs)
        .lte('created_at', untilTs)
        .limit(5000),
      supabase
        .from('ai_usage_logs')
        .select('estimated_cost_usd, feature, total_tokens')
        .eq('company_id', companyId)
        .gte('created_at', sinceTs)
        .lte('created_at', untilTs)
        .limit(5000),
      supabase
        .from('social_accounts')
        .select('id, account_id, account_name, display_name, access_token, is_default, metadata, token_expires_at')
        .eq('company_id', companyId)
        .eq('platform', 'meta_ads')
        .eq('is_active', true)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true }),
      supabase
        .from('leads')
        .select('id, name, company_name, assigned_to, source, status, value, closing_amount, internal_won_date, created_at, meta_campaign_name, raw_meta_payload')
        .eq('company_id', companyId)
        .in('status', ['Cerrado', 'Cliente'])
        .gte('internal_won_date', sinceTs)
        .lte('internal_won_date', untilTs)
        .order('internal_won_date', { ascending: false })
        .limit(2000),
      supabase
        .from('leads')
        .select('id, source, status, value, closing_amount, created_at, meta_campaign_name, raw_meta_payload')
        .eq('company_id', companyId)
        .gte('created_at', prevSinceTs)
        .lte('created_at', prevUntilTs)
        .limit(5000),
      supabase
        .from('leads')
        .select('id, source, status, value, closing_amount, internal_won_date, created_at, meta_campaign_name, raw_meta_payload')
        .eq('company_id', companyId)
        .in('status', ['Cerrado', 'Cliente'])
        .gte('internal_won_date', prevSinceTs)
        .lte('internal_won_date', prevUntilTs)
        .limit(2000),
    ]);

    const advisorIds = [
      ...new Set(
        [...(wonLeads || []), ...(crmLeads || [])]
          .map((l: any) => l.assigned_to)
          .filter(Boolean),
      ),
    ];
    const advisorMap = new Map<string, string>();
    if (advisorIds.length > 0) {
      const { data: advisorProfiles } = await supabase
        .from('profiles')
        .select('id, full_name')
        .in('id', advisorIds);
      for (const p of advisorProfiles || []) {
        if (p?.id && p?.full_name) advisorMap.set(p.id, p.full_name);
      }
    }

    const crmLeadsByDay = new Map<string, number>();
    const crmLeadsForAttribution: CrmAttributionLeadInput[] = [];
    const metaAdsQualityInputs: LeadQualityLeadInput[] = [];
    const metaOrSocialQualityInputs: LeadQualityLeadInput[] = [];
    const allQualityInputs: LeadQualityLeadInput[] = [];
    let totalCrmLeads = 0;
    let metaSheetLeads = 0;
    let metaAdsLeadsCount = 0;

    for (const l of crmLeads || []) {
      totalCrmLeads++;
      const origin = classifyLeadOrigin(l);
      const isMetaOrSheet = origin.is_meta_or_social || isMetaOrSheetsLead(l);
      if (isMetaOrSheet) metaSheetLeads++;
      if (origin.is_meta_ads) metaAdsLeadsCount++;
      const dayKey = toSvYmd(l.created_at);
      if (dayKey) crmLeadsByDay.set(dayKey, (crmLeadsByDay.get(dayKey) || 0) + 1);
      const rawMeta = l.raw_meta_payload && typeof l.raw_meta_payload === 'object' ? l.raw_meta_payload : null;
      const resolvedCampaignLabel = origin.campaign_label;
      const resolvedAdName = rawMeta?.ad_name || rawMeta?.fields?.['ANUNCIO DE CONVERSION'] || l.meta_campaign_name || null;
      const isWon = l.status === 'Cerrado' || l.status === 'Cliente';
      const dealAmount = resolveWonDealAmount(l);
      const potentialVal = Number(l.value) || 0;

      crmLeadsForAttribution.push({
        id: l.id,
        name: l.name || 'Lead sin nombre',
        company_name: l.company_name || null,
        phone: l.phone || null,
        status: l.status || 'Nuevo',
        amount: dealAmount,
        value: potentialVal,
        created_date: dayKey,
        campaign_id: rawMeta?.campaign_id ? String(rawMeta.campaign_id) : null,
        campaign_label: resolvedCampaignLabel,
        ad_name: resolvedAdName,
        sheet_name: rawMeta?.sheet_name || null,
        lost_notes: l.lost_notes || null,
        is_won: isWon,
        is_meta_or_social: isMetaOrSheet,
        is_meta_ads: origin.is_meta_ads,
      });

      const qItem: LeadQualityLeadInput = {
        id: l.id,
        name: l.name || 'Lead sin nombre',
        company_name: l.company_name || null,
        phone: l.phone || null,
        assigned_to: l.assigned_to || null,
        advisor_name: l.assigned_to ? advisorMap.get(l.assigned_to) || null : null,
        status: l.status || 'Nuevo',
        amount: dealAmount,
        value: potentialVal,
        created_date: dayKey,
        campaign_label: resolvedAdName || resolvedCampaignLabel,
        lost_notes: l.lost_notes || null,
        is_won: isWon,
      };
      allQualityInputs.push(qItem);
      if (origin.is_meta_ads) metaAdsQualityInputs.push(qItem);
      if (isMetaOrSheet) metaOrSocialQualityInputs.push(qItem);
    }

    const wonAmountByDay = new Map<string, number>();
    const wonDealsByDay = new Map<string, number>();
    let wonDeals = 0;
    let wonClosedCount = 0;
    let wonClientCount = 0;
    let wonAmount = 0;
    let wonPotential = 0;
    let wonMetaDeals = 0;
    let wonMetaAmount = 0;
    let samePeriodDeals = 0;
    let samePeriodAmount = 0;
    let previousPeriodDeals = 0;
    let previousPeriodAmount = 0;
    let metaAdsDeals = 0;
    let metaAdsAmount = 0;
    let socialDeals = 0;
    let socialAmount = 0;
    let otherDeals = 0;
    let otherAmount = 0;
    const wonItems: any[] = [];

    for (const l of wonLeads || []) {
      const dealAmount = resolveWonDealAmount(l);
      const dealPotential = Number(l.value) || 0;
      const origin = classifyLeadOrigin(l);
      const createdDateKey = toSvYmd(l.created_at);
      const wonDateKey = toSvYmd(l.internal_won_date || l.created_at);
      const cohortInfo = classifyWonCohort(createdDateKey, wonDateKey, since);

      wonDeals++;
      if (l.status === 'Cerrado') wonClosedCount++;
      if (l.status === 'Cliente') wonClientCount++;
      wonAmount += dealAmount;
      wonPotential += dealPotential;
      if (origin.is_meta_or_social) {
        wonMetaDeals++;
        wonMetaAmount += dealAmount;
      }

      if (cohortInfo.cohort === 'same_period') {
        samePeriodDeals++;
        samePeriodAmount += dealAmount;
      } else {
        previousPeriodDeals++;
        previousPeriodAmount += dealAmount;
      }

      if (origin.bucket === 'meta_ads') {
        metaAdsDeals++;
        metaAdsAmount += dealAmount;
      } else if (origin.bucket === 'social') {
        socialDeals++;
        socialAmount += dealAmount;
      } else {
        otherDeals++;
        otherAmount += dealAmount;
      }

      if (wonDateKey) {
        wonAmountByDay.set(wonDateKey, Number(((wonAmountByDay.get(wonDateKey) || 0) + dealAmount).toFixed(2)));
        wonDealsByDay.set(wonDateKey, (wonDealsByDay.get(wonDateKey) || 0) + 1);
      }

      if (wonItems.length < 100) {
        const rawMeta = l.raw_meta_payload && typeof l.raw_meta_payload === 'object' ? l.raw_meta_payload : null;
        wonItems.push({
          id: l.id,
          name: l.name || 'Lead sin nombre',
          company_name: l.company_name || null,
          advisor_name: l.assigned_to ? advisorMap.get(l.assigned_to) || null : null,
          status: l.status,
          source: l.source || 'otro',
          source_label: origin.source_label,
          origin_bucket: origin.bucket,
          is_meta_source: origin.is_meta_or_social,
          is_meta_ads: origin.is_meta_ads,
          campaign_label: origin.campaign_label,
          ad_name: rawMeta?.ad_name || rawMeta?.fields?.['ANUNCIO DE CONVERSION'] || l.meta_campaign_name || null,
          sheet_name: rawMeta?.sheet_name || null,
          amount: Number(dealAmount.toFixed(2)),
          value: Number(dealPotential.toFixed(2)),
          created_date: createdDateKey,
          won_date: wonDateKey,
          cohort: cohortInfo.cohort,
          days_to_close: cohortInfo.days_to_close,
          has_date_anomaly: cohortInfo.has_date_anomaly,
        });
      }
    }

    // Compute previous-period CRM stats for period-over-period comparisons
    let prevCrmMetaLeads = 0;
    let prevCrmErroneousLeads = 0;
    for (const pl of prevCrmLeads || []) {
      const origin = classifyLeadOrigin(pl);
      if (origin.is_meta_ads || origin.is_meta_or_social || isMetaOrSheetsLead(pl)) {
        if (origin.is_meta_ads) {
          prevCrmMetaLeads++;
          if (classifyLeadPipelineStage(pl.status) === 'erroneous') {
            prevCrmErroneousLeads++;
          }
        }
      }
    }
    const prevErrRatePct =
      prevCrmMetaLeads > 0 ? Number(((prevCrmErroneousLeads / prevCrmMetaLeads) * 100).toFixed(1)) : 0;

    let prevWonDealsAll = 0;
    let prevWonAmountAll = 0;
    let prevWonDealsMetaAds = 0;
    let prevWonAmountMetaAds = 0;
    let prevWonDealsMetaSocial = 0;
    let prevWonAmountMetaSocial = 0;
    for (const pw of prevWonLeads || []) {
      const amt = resolveWonDealAmount(pw);
      const origin = classifyLeadOrigin(pw);
      prevWonDealsAll++;
      prevWonAmountAll += amt;
      if (origin.is_meta_ads) {
        prevWonDealsMetaAds++;
        prevWonAmountMetaAds += amt;
      }
      if (origin.is_meta_or_social) {
        prevWonDealsMetaSocial++;
        prevWonAmountMetaSocial += amt;
      }
    }
    prevWonAmountAll = Number(prevWonAmountAll.toFixed(2));
    prevWonAmountMetaAds = Number(prevWonAmountMetaAds.toFixed(2));
    prevWonAmountMetaSocial = Number(prevWonAmountMetaSocial.toFixed(2));

    const aiCostUsd = Number(
      (aiLogs || []).reduce((acc: number, row: any) => acc + (Number(row?.estimated_cost_usd) || 0), 0).toFixed(4),
    );
    const allLeadQuality = computeLeadQualityBreakdown(allQualityInputs);
    const effectiveMetaQualityInputs =
      metaAdsQualityInputs.length > 0 ? metaAdsQualityInputs : metaOrSocialQualityInputs;
    const baseMetaLeadQuality = computeLeadQualityBreakdown(effectiveMetaQualityInputs);

    const crmStats = {
      total_leads: totalCrmLeads,
      meta_sheet_leads: metaSheetLeads,
      meta_ads_leads: metaAdsLeadsCount,
      won_deals: wonDeals,
      won_closed_count: wonClosedCount,
      won_client_count: wonClientCount,
      won_amount: Number(wonAmount.toFixed(2)),
      won_potential: Number(wonPotential.toFixed(2)),
      won_meta_deals: wonMetaDeals,
      won_meta_amount: Number(wonMetaAmount.toFixed(2)),
      cohort_summary: {
        same_period_deals: samePeriodDeals,
        same_period_amount: Number(samePeriodAmount.toFixed(2)),
        previous_period_deals: previousPeriodDeals,
        previous_period_amount: Number(previousPeriodAmount.toFixed(2)),
        meta_ads_deals: metaAdsDeals,
        meta_ads_amount: Number(metaAdsAmount.toFixed(2)),
        social_deals: socialDeals,
        social_amount: Number(socialAmount.toFixed(2)),
        other_deals: otherDeals,
        other_amount: Number(otherAmount.toFixed(2)),
      },
      won_items: wonItems,
      meta_lead_quality: baseMetaLeadQuality,
      all_lead_quality: allLeadQuality,
      ai_cost_usd: aiCostUsd,
      ai_calls: (aiLogs || []).length,
    };

    const safeAccounts = (adAccounts || []).map((a: any) => ({
      id: a.id,
      account_id: a.account_id,
      account_name: a.display_name || a.account_name || a.account_id,
      is_default: Boolean(a.is_default),
      currency: a.metadata?.currency || 'USD',
      connection_mode: a.metadata?.connection_mode || 'token',
    }));

    if (!adAccounts || adAccounts.length === 0) {
      const crmOnlyDateSet = new Set<string>([...crmLeadsByDay.keys(), ...wonAmountByDay.keys()]);
      const crmOnlyDaily = [...crmOnlyDateSet]
        .map((date) => ({
          date,
          spend: 0,
          impressions: 0,
          reach: 0,
          clicks: 0,
          link_clicks: 0,
          meta_leads: 0,
          crm_leads: crmLeadsByDay.get(date) || 0,
          cpl: 0,
          won_amount: wonAmountByDay.get(date) || 0,
          won_deals: wonDealsByDay.get(date) || 0,
        }))
        .sort((a, b) => a.date.localeCompare(b.date));

      const roi = computeRoiMetrics({
        adSpend: 0,
        aiCost: aiCostUsd,
        wonRevenue: crmStats.won_amount,
        wonDeals: crmStats.won_deals,
        metaWonRevenue: crmStats.won_meta_amount,
        metaWonDeals: crmStats.won_meta_deals,
      });

      const emptyComparison = {
        since: prevRange.since,
        until: prevRange.until,
        spend: 0,
        lead_campaigns_spend: 0,
        meta_leads: 0,
        lead_campaigns_cpl: 0,
        cpl: 0,
        reach: 0,
        ctr: 0,
        crm_meta_leads: prevCrmMetaLeads,
        crm_erroneous_leads: prevCrmErroneousLeads,
        crm_erroneous_rate_pct: prevErrRatePct,
        won_deals_all: prevWonDealsAll,
        won_amount_all: prevWonAmountAll,
        won_deals_meta_ads: prevWonDealsMetaAds,
        won_amount_meta_ads: prevWonAmountMetaAds,
        won_deals_meta_social: prevWonDealsMetaSocial,
        won_amount_meta_social: prevWonAmountMetaSocial,
        deltas: {
          spend_pct: null,
          meta_leads_pct: null,
          lead_cpl_pct: null,
          won_amount_meta_ads_pct: computePctDelta(metaAdsAmount, prevWonAmountMetaAds),
          won_amount_meta_social_pct: computePctDelta(wonMetaAmount, prevWonAmountMetaSocial),
          won_amount_all_pct: computePctDelta(wonAmount, prevWonAmountAll),
          erroneous_rate_diff_pp:
            metaAdsLeadsCount > 0 && prevCrmMetaLeads > 0
              ? Number((baseMetaLeadQuality.erroneous_rate_pct - prevErrRatePct).toFixed(1))
              : null,
        },
      };

      return json({
        ok: true,
        connected: false,
        since,
        until,
        active_account: null,
        ad_accounts: [],
        summary: {
          spend: 0,
          impressions: 0,
          reach: 0,
          frequency: 0,
          clicks: 0,
          link_clicks: 0,
          meta_leads: 0,
          ctr: 0,
          cpc: 0,
          cpm: 0,
          cpl: 0,
          lead_campaigns_spend: 0,
          lead_campaigns_cpl: 0,
          other_campaigns_spend: 0,
        },
        daily: crmOnlyDaily,
        campaigns: [],
        crm: crmStats,
        roi,
        comparison: emptyComparison,
      });
    }

    const requestedAccId = normalizeAdAccountId(payload?.ad_account_id);
    const activeAcc =
      (requestedAccId && adAccounts.find((a: any) => a.account_id === requestedAccId)) ||
      adAccounts[0];

    const timeRangeParam = encodeURIComponent(JSON.stringify({ since, until }));
    const prevTimeRangeParam = encodeURIComponent(JSON.stringify({ since: prevRange.since, until: prevRange.until }));
    const tokenParam = encodeURIComponent(activeAcc.access_token || '');

    const accountSummaryUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
      `?fields=spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
      `&time_range=${timeRangeParam}&limit=1&access_token=${tokenParam}`;

    const dailyUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
      `?fields=date_start,date_stop,spend,impressions,reach,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
      `&time_range=${timeRangeParam}&time_increment=1&limit=120&access_token=${tokenParam}`;

    const campUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
      `?level=campaign&fields=campaign_id,campaign_name,objective,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions,cost_per_action_type` +
      `&time_range=${timeRangeParam}&limit=60&access_token=${tokenParam}`;

    const prevAccountSummaryUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
      `?fields=spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
      `&time_range=${prevTimeRangeParam}&limit=1&access_token=${tokenParam}`;

    const prevCampUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
      `?level=campaign&fields=campaign_id,campaign_name,objective,spend,impressions,reach,clicks,actions` +
      `&time_range=${prevTimeRangeParam}&limit=60&access_token=${tokenParam}`;

    const campMetaFieldsFull =
      'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget,issues_info,ads.limit(100){id,name,status,configured_status,effective_status,issues_info,ad_review_feedback,creative{thumbnail_url,image_url}},adsets.limit(50){id,name,status,effective_status,daily_budget,lifetime_budget,start_time,end_time,optimization_goal,issues_info}';
    const campMetaFieldsMid =
      'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget,ads.limit(50){id,name,status,effective_status},adsets.limit(50){id,name,status,effective_status,daily_budget,lifetime_budget,end_time}';
    const campMetaFieldsBase =
      'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget';

    const campMetaUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/campaigns` +
      `?fields=${encodeURIComponent(campMetaFieldsFull)}&limit=100&access_token=${tokenParam}`;

    // date_preset=today follows the Ad Account timezone (the exact "day" Meta bills).
    const todayCampUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
      `?level=campaign&fields=campaign_id,spend,actions&date_preset=today&limit=200&access_token=${tokenParam}`;

    // ALL-TIME spend per AdSet → real remaining lifetime budget (independent of the range on screen).
    const lifetimeAdSetSpendUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/insights` +
      `?level=adset&fields=campaign_id,adset_id,spend&date_preset=maximum&limit=500&access_token=${tokenParam}`;

    const [
      dailyRes,
      campRes,
      campMetaRes,
      accountSummaryRes,
      prevAccountSummaryRes,
      prevCampRes,
      todayCampRes,
      lifetimeAdSetSpendRes,
      crmDirectBudgetRes,
      guardrailRulesRes,
      guardrailEventsRes,
      monitorHeartbeatRes,
      capiConfigSummaryRes,
    ] = await Promise.all([
      fetchJsonWithTimeout(dailyUrl),
      fetchJsonWithTimeout(campUrl),
      fetchJsonWithTimeout(campMetaUrl),
      fetchJsonWithTimeout(accountSummaryUrl).catch(() => null),
      fetchJsonWithTimeout(prevAccountSummaryUrl).catch(() => null),
      fetchJsonWithTimeout(prevCampUrl).catch(() => null),
      fetchJsonWithTimeout(todayCampUrl).catch(() => null),
      fetchJsonWithTimeout(lifetimeAdSetSpendUrl, 15000).catch(() => null),
      supabase
        .from('meta_crm_campaigns')
        .select('campaign_id, ad_id, match_scope, intake_mode, form_id, webhook_subscribed, leads_synced_count, last_lead_sync_at, daily_budget_usd')
        .eq('company_id', companyId)
        .limit(500),
      supabase
        .from('meta_ads_guardrail_rules')
        .select('*')
        .eq('company_id', companyId)
        .order('created_at', { ascending: true })
        .limit(200),
      supabase
        .from('meta_ads_guardrail_events')
        .select('*')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase
        .from('meta_ads_monitor_heartbeats')
        .select('*')
        .eq('company_id', companyId)
        .maybeSingle(),
      supabase
        .from('meta_capi_configs')
        .select('dataset_id, dataset_name, enabled, send_mode, test_event_code, last_event_sent_at, last_error, events_sent_count, events_failed_count')
        .eq('company_id', companyId)
        .eq('ad_account_id', activeAcc.account_id)
        .maybeSingle(),
    ]);

    let metaCampaignRows: any[] = [];
    if (campMetaRes.ok && !campMetaRes.data?.error && Array.isArray(campMetaRes.data?.data)) {
      metaCampaignRows = campMetaRes.data.data;
    } else {
      const midMetaUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/campaigns` +
        `?fields=${encodeURIComponent(campMetaFieldsMid)}&limit=100&access_token=${tokenParam}`;
      const midMetaRes = await fetchJsonWithTimeout(midMetaUrl).catch(() => null);
      if (midMetaRes?.ok && !midMetaRes.data?.error && Array.isArray(midMetaRes.data?.data)) {
        metaCampaignRows = midMetaRes.data.data;
      } else {
        const fallbackMetaUrl =
          `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/campaigns` +
          `?fields=${encodeURIComponent(campMetaFieldsBase)}&limit=100&access_token=${tokenParam}`;
        const fallbackMetaRes = await fetchJsonWithTimeout(fallbackMetaUrl).catch(() => null);
        if (fallbackMetaRes?.ok && !fallbackMetaRes.data?.error && Array.isArray(fallbackMetaRes.data?.data)) {
          metaCampaignRows = fallbackMetaRes.data.data;
        }
      }
    }

    let metaError: string | null = null;
    if (!dailyRes.ok || dailyRes.data?.error) {
      metaError = dailyRes.data?.error?.message || `Meta API HTTP ${dailyRes.status}`;
    } else if (!campRes.ok || campRes.data?.error) {
      metaError = campRes.data?.error?.message || `Meta API HTTP ${campRes.status}`;
    }

    const rawCampRows = Array.isArray(campRes.data?.data) ? campRes.data.data : [];
    const accountSummaryRow =
      accountSummaryRes?.ok && !accountSummaryRes?.data?.error && Array.isArray(accountSummaryRes?.data?.data)
        ? accountSummaryRes.data.data[0] || null
        : null;

    const agg = aggregateMetaInsights(
      Array.isArray(dailyRes.data?.data) ? dailyRes.data.data : [],
      rawCampRows,
      accountSummaryRow,
    );

    const metaLeadQuality = computeLeadQualityBreakdown(effectiveMetaQualityInputs, {
      leadSpend: agg.summary.lead_campaigns_spend || agg.summary.spend,
      baseCpl: agg.summary.lead_campaigns_cpl || agg.summary.cpl,
    });
    crmStats.meta_lead_quality = metaLeadQuality;

    // Previous period Meta aggregation (best-effort)
    const prevAccountRow =
      prevAccountSummaryRes?.ok &&
      !prevAccountSummaryRes?.data?.error &&
      Array.isArray(prevAccountSummaryRes?.data?.data)
        ? prevAccountSummaryRes.data.data[0] || null
        : null;
    const prevRawCampRows =
      prevCampRes?.ok && !prevCampRes?.data?.error && Array.isArray(prevCampRes?.data?.data)
        ? prevCampRes.data.data
        : [];
    const prevAgg = aggregateMetaInsights(
      prevAccountRow ? [prevAccountRow] : [],
      prevRawCampRows,
      prevAccountRow,
    );

    const comparison = {
      since: prevRange.since,
      until: prevRange.until,
      spend: prevAgg.summary.spend,
      lead_campaigns_spend: prevAgg.summary.lead_campaigns_spend,
      meta_leads: prevAgg.summary.meta_leads,
      lead_campaigns_cpl: prevAgg.summary.lead_campaigns_cpl,
      cpl: prevAgg.summary.cpl,
      reach: prevAgg.summary.reach,
      ctr: prevAgg.summary.ctr,
      crm_meta_leads: prevCrmMetaLeads,
      crm_erroneous_leads: prevCrmErroneousLeads,
      crm_erroneous_rate_pct: prevErrRatePct,
      won_deals_all: prevWonDealsAll,
      won_amount_all: prevWonAmountAll,
      won_deals_meta_ads: prevWonDealsMetaAds,
      won_amount_meta_ads: prevWonAmountMetaAds,
      won_deals_meta_social: prevWonDealsMetaSocial,
      won_amount_meta_social: prevWonAmountMetaSocial,
      deltas: {
        spend_pct: computePctDelta(agg.summary.spend, prevAgg.summary.spend),
        meta_leads_pct: computePctDelta(agg.summary.meta_leads, prevAgg.summary.meta_leads),
        lead_cpl_pct: computePctDelta(
          agg.summary.lead_campaigns_cpl || agg.summary.cpl,
          prevAgg.summary.lead_campaigns_cpl || prevAgg.summary.cpl,
        ),
        won_amount_meta_ads_pct: computePctDelta(metaAdsAmount, prevWonAmountMetaAds),
        won_amount_meta_social_pct: computePctDelta(wonMetaAmount, prevWonAmountMetaSocial),
        won_amount_all_pct: computePctDelta(wonAmount, prevWonAmountAll),
        erroneous_rate_diff_pp:
          metaAdsLeadsCount > 0 && prevCrmMetaLeads > 0
            ? Number((metaLeadQuality.erroneous_rate_pct - prevErrRatePct).toFixed(1))
            : null,
      },
    };
    const todayInsightsByCampaignId = new Map<string, CampaignTodayMetrics>();
    const rawTodayRows = Array.isArray(todayCampRes?.data?.data) ? todayCampRes.data.data : [];
    for (const r of rawTodayRows) {
      if (!r?.campaign_id) continue;
      const tSpend = Number((Number(r.spend) || 0).toFixed(2));
      const tLeads = extractMetaLeadCount(r.actions);
      todayInsightsByCampaignId.set(String(r.campaign_id), {
        spend: tSpend,
        meta_leads: tLeads,
        cpl: tLeads > 0 ? Number((tSpend / tLeads).toFixed(2)) : 0,
      });
    }

    const crmBudgetByCampaignId = new Map<string, number>();
    for (const row of crmDirectBudgetRes?.data || []) {
      const val = Number(row?.daily_budget_usd);
      if (row?.campaign_id && Number.isFinite(val) && val > 0) {
        crmBudgetByCampaignId.set(String(row.campaign_id), val);
      }
    }

    let lifetimeSpendByCampaignId: Map<string, number> | null = null;
    let lifetimeSpendByAdSetId: Map<string, number> | null = null;
    if (
      lifetimeAdSetSpendRes?.ok &&
      !lifetimeAdSetSpendRes?.data?.error &&
      Array.isArray(lifetimeAdSetSpendRes?.data?.data) &&
      !lifetimeAdSetSpendRes?.data?.paging?.next
    ) {
      lifetimeSpendByCampaignId = new Map();
      lifetimeSpendByAdSetId = new Map();
      for (const r of lifetimeAdSetSpendRes.data.data) {
        const sp = Number(r?.spend) || 0;
        if (r?.adset_id) lifetimeSpendByAdSetId.set(String(r.adset_id), sp);
        if (r?.campaign_id) {
          const cid = String(r.campaign_id);
          lifetimeSpendByCampaignId.set(cid, (lifetimeSpendByCampaignId.get(cid) || 0) + sp);
        }
      }
    }

    // Campaigns ON in Meta with $0 spend (or rejected/with issues) are never hidden from the CRM.
    const zeroSpendPlaceholders = buildZeroSpendCampaignPoints(
      metaCampaignRows,
      new Set(agg.campaigns.map((c) => String(c.campaign_id))),
    );

    const enrichedCampaignData = enrichAndRankCampaigns(
      [...agg.campaigns, ...zeroSpendPlaceholders],
      metaCampaignRows,
      crmLeadsForAttribution,
      wonItems,
      new Date(),
      rawCampRows,
      since,
      todayInsightsByCampaignId,
      crmBudgetByCampaignId,
      { lifetimeSpendByCampaignId, lifetimeSpendByAdSetId },
    );

    // Merge CRM leads and won deals per day into daily series
    const mergedByDate = new Map(agg.daily.map((d) => [d.date, { ...d }]));
    const ensureDay = (date: string) => {
      const existing = mergedByDate.get(date) || {
        date,
        spend: 0,
        impressions: 0,
        reach: 0,
        clicks: 0,
        link_clicks: 0,
        meta_leads: 0,
        crm_leads: 0,
        cpl: 0,
        won_amount: 0,
        won_deals: 0,
      };
      mergedByDate.set(date, existing);
      return existing;
    };
    for (const [date, count] of crmLeadsByDay.entries()) {
      ensureDay(date).crm_leads = count;
    }
    for (const [date, amt] of wonAmountByDay.entries()) {
      ensureDay(date).won_amount = amt;
    }
    for (const [date, cnt] of wonDealsByDay.entries()) {
      ensureDay(date).won_deals = cnt;
    }
    const mergedDaily = [...mergedByDate.values()].sort((a, b) => a.date.localeCompare(b.date));

    const roi = computeRoiMetrics({
      adSpend: agg.summary.spend,
      aiCost: aiCostUsd,
      wonRevenue: crmStats.won_amount,
      wonDeals: crmStats.won_deals,
      metaWonRevenue: crmStats.won_meta_amount,
      metaWonDeals: crmStats.won_meta_deals,
    });

    const crmDirectRows = (crmDirectBudgetRes?.data || []).filter((r: any) => r.intake_mode === 'crm_direct');

    const allGuardrailRules = guardrailRulesRes?.data || [];
    const defaultGuardrailRule = allGuardrailRules.find((r: any) => !r.campaign_id) || null;
    const campaignGuardrailRules = allGuardrailRules.filter((r: any) => Boolean(r.campaign_id));

    const insightsPayload = {
      ok: true,
      connected: true,
      since,
      until,
      active_account: {
        id: activeAcc.id,
        account_id: activeAcc.account_id,
        account_name: activeAcc.display_name || activeAcc.account_name || activeAcc.account_id,
        currency: activeAcc.metadata?.currency || 'USD',
        connection_mode: activeAcc.metadata?.connection_mode || 'token',
      },
      ad_accounts: safeAccounts,
      summary: agg.summary,
      daily: mergedDaily,
      campaigns: enrichedCampaignData.campaigns,
      campaign_winner: enrichedCampaignData.winner,
      unattributed_crm: enrichedCampaignData.unattributed_crm,
      crm_direct_campaigns: crmDirectRows,
      guardrail_rule: defaultGuardrailRule,
      guardrail_campaign_rules: campaignGuardrailRules,
      guardrail_events: guardrailEventsRes?.data || [],
      monitor_heartbeat: monitorHeartbeatRes?.data || null,
      capi_status: capiConfigSummaryRes?.data
        ? {
            configured: Boolean(capiConfigSummaryRes.data.dataset_id),
            enabled: Boolean(capiConfigSummaryRes.data.enabled),
            dataset_id: capiConfigSummaryRes.data.dataset_id || null,
            dataset_name: capiConfigSummaryRes.data.dataset_name || null,
            send_mode: capiConfigSummaryRes.data.send_mode || 'meta_leads_only',
            is_test_mode: Boolean(capiConfigSummaryRes.data.test_event_code),
            events_sent_count: Number(capiConfigSummaryRes.data.events_sent_count) || 0,
            events_failed_count: Number(capiConfigSummaryRes.data.events_failed_count) || 0,
            last_event_sent_at: capiConfigSummaryRes.data.last_event_sent_at || null,
            last_error: capiConfigSummaryRes.data.last_error || null,
          }
        : {
            configured: false,
            enabled: false,
            dataset_id: null,
            dataset_name: null,
            send_mode: 'meta_leads_only',
            is_test_mode: false,
            events_sent_count: 0,
            events_failed_count: 0,
            last_event_sent_at: null,
            last_error: null,
          },
      can_manage_meta_ads: auth.canManageMetaAds,
      lifetime_spend_available: Boolean(lifetimeSpendByCampaignId),
      crm: crmStats,
      roi,
      comparison,
      ...(metaError ? { meta_error: metaError } : {}),
    };

    // Store clean insights snapshot for 2 minutes (only when Meta succeeded without errors)
    // NOTE: PostgrestBuilder has no .catch() method — MUST use try/catch.
    if (!metaError) {
      try {
        const expiresIso = new Date(Date.now() + 2 * 60 * 1000).toISOString();
        await supabase
          .from('meta_ads_insights_cache')
          .upsert(
            {
              company_id: companyId,
              ad_account_id: cacheAdAccKey,
              cache_key: insightsCacheKey,
              payload: insightsPayload,
              expires_at: expiresIso,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'company_id,ad_account_id,cache_key' },
          );
      } catch {
        // non-blocking cache write
      }
    }

    return json(
      auth.isAgencyScoped && auth.agencyScope
        ? sanitizeAgencyInsightsResponse(insightsPayload, auth.agencyScope)
        : insightsPayload,
    );
  } catch (err: any) {
    console.error('[meta-ads-insights] Error:', err?.message || err);
    return json({ ok: false, error: 'Error interno al consultar Meta Ads. Intenta de nuevo.' }, 500);
  }
});
