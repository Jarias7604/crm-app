import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  aggregateMetaInsights,
  classifyLeadOrigin,
  classifyLeadPipelineStage,
  classifyWonCohort,
  computeDateRangePreset,
  computeLeadQualityBreakdown,
  computePctDelta,
  computePreviousDateRange,
  computeRoiMetrics,
  enrichAndRankCampaigns,
  extractCampaignPrimaryResult,
  extractMetaLeadCount,
  extractMetaLinkClicks,
  normalizeAdAccountId,
  resolveWonDealAmount,
  type CrmAttributionLeadInput,
  type LeadQualityLeadInput,
} from './helpers.ts';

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
}

async function resolveAuth(req: Request, supabase: any): Promise<AuthContext | null> {
  const authHeader = req.headers.get('Authorization') || '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!bearer) return null;

  const { data: userData, error } = await supabase.auth.getUser(bearer);
  if (error || !userData?.user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, company_id, role, is_active, is_platform_owner')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (!profile || profile.is_active === false) return null;
  return {
    userId: profile.id,
    companyId: profile.company_id || null,
    isPlatformAdmin: profile.role === 'super_admin' || profile.is_platform_owner === true,
  };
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

async function fetchJsonWithTimeout(url: string, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('CRM_SUPABASE_URL') || Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, error: 'Missing Supabase env vars' }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    const auth = await resolveAuth(req, supabase);
    if (!auth) return json({ ok: false, error: 'No autorizado' }, 401);

    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action || 'get_insights').trim();
    const companyId = String(payload?.company_id || auth.companyId || '').trim();
    if (!companyId || !canAccessCompany(auth, companyId)) {
      return json({ ok: false, error: 'Empresa no autorizada' }, 403);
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
      if (!accountRowId) return json({ ok: false, error: 'account_row_id es requerido' });
      await supabase
        .from('social_accounts')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('id', accountRowId)
        .eq('company_id', companyId)
        .eq('platform', 'meta_ads');
      return json({ ok: true });
    }

    // ── ACTION: get_campaign_detail (Daily breakdown for single campaign) ────────
    if (action === 'get_campaign_detail') {
      const campaignId = String(payload?.campaign_id || '').trim();
      if (!/^\d+$/.test(campaignId)) {
        return json({ ok: false, error: 'campaign_id inválido' }, 400);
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
      const detailUrl =
        `https://graph.facebook.com/${META_API_VERSION}/${campaignId}/insights` +
        `?fields=date_start,date_stop,spend,impressions,reach,frequency,clicks,inline_link_clicks,ctr,cpc,cpm,actions` +
        `&time_range=${timeRangeParam}&time_increment=1&limit=120&access_token=${tokenParam}`;

      const detailRes = await fetchJsonWithTimeout(detailUrl);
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

      return json({
        ok: true,
        campaign_id: campaignId,
        since,
        until,
        daily,
        ...(metaError ? { meta_error: metaError } : {}),
      });
    }

    // ── ACTION: get_insights (Default) ───────────────────────────────────────────
    const fallbackRange = computeDateRangePreset('mtd');
    const since = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.since || ''))
      ? String(payload.since)
      : fallbackRange.since;
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(payload?.until || ''))
      ? String(payload.until)
      : fallbackRange.until;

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
      'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget,ads.limit(100){id,name,creative{thumbnail_url,image_url}},adsets.limit(50){id,name}';
    const campMetaFieldsMid =
      'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget,ads.limit(50){id,name},adsets.limit(50){id,name}';
    const campMetaFieldsBase =
      'id,name,status,effective_status,objective,start_time,stop_time,daily_budget,lifetime_budget';

    const campMetaUrl =
      `https://graph.facebook.com/${META_API_VERSION}/${activeAcc.account_id}/campaigns` +
      `?fields=${encodeURIComponent(campMetaFieldsFull)}&limit=100&access_token=${tokenParam}`;

    const [dailyRes, campRes, campMetaRes, accountSummaryRes, prevAccountSummaryRes, prevCampRes] = await Promise.all([
      fetchJsonWithTimeout(dailyUrl),
      fetchJsonWithTimeout(campUrl),
      fetchJsonWithTimeout(campMetaUrl),
      fetchJsonWithTimeout(accountSummaryUrl).catch(() => null),
      fetchJsonWithTimeout(prevAccountSummaryUrl).catch(() => null),
      fetchJsonWithTimeout(prevCampUrl).catch(() => null),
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
    const enrichedCampaignData = enrichAndRankCampaigns(
      agg.campaigns,
      metaCampaignRows,
      crmLeadsForAttribution,
      wonItems,
      new Date(),
      rawCampRows,
      since,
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

    return json({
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
      crm: crmStats,
      roi,
      comparison,
      ...(metaError ? { meta_error: metaError } : {}),
    });
  } catch (err: any) {
    console.error('[meta-ads-insights] Error:', err?.message || err);
    return json({ ok: false, error: err?.message || 'Error interno en meta-ads-insights' }, 500);
  }
});
