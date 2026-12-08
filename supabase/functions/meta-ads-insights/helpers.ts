export type MetaAdsPreset = 'mtd' | 'today' | '7d' | '30d' | 'last_month';

export interface MetaActionEntry {
  action_type?: string | null;
  value?: string | number | null;
}

export interface MetaInsightRowLike {
  date_start?: string | null;
  date_stop?: string | null;
  campaign_id?: string | null;
  campaign_name?: string | null;
  objective?: string | null;
  spend?: string | number | null;
  impressions?: string | number | null;
  reach?: string | number | null;
  frequency?: string | number | null;
  clicks?: string | number | null;
  inline_link_clicks?: string | number | null;
  ctr?: string | number | null;
  cpc?: string | number | null;
  cpm?: string | number | null;
  actions?: MetaActionEntry[] | null;
  cost_per_action_type?: MetaActionEntry[] | null;
}

export interface MetaCampaignMetadataLike {
  id?: string | null;
  name?: string | null;
  status?: string | null;
  effective_status?: string | null;
  objective?: string | null;
  start_time?: string | null;
  stop_time?: string | null;
  daily_budget?: string | number | null;
  lifetime_budget?: string | number | null;
  issues_info?: MetaIssueInfoLike[] | null;
  ads?: {
    data?: Array<{
      id?: string | null;
      name?: string | null;
      status?: string | null;
      configured_status?: string | null;
      effective_status?: string | null;
      issues_info?: MetaIssueInfoLike[] | null;
      ad_review_feedback?: Record<string, any> | null;
      creative?: {
        thumbnail_url?: string | null;
        image_url?: string | null;
      } | null;
    }>;
  } | null;
  adsets?: {
    data?: Array<{
      id?: string | null;
      name?: string | null;
      status?: string | null;
      effective_status?: string | null;
      daily_budget?: string | number | null;
      lifetime_budget?: string | number | null;
      start_time?: string | null;
      end_time?: string | null;
      optimization_goal?: string | null;
      issues_info?: MetaIssueInfoLike[] | null;
    }>;
  } | null;
}

export interface MetaIssueInfoLike {
  error_code?: number | string | null;
  error_message?: string | null;
  error_summary?: string | null;
  error_type?: string | null;
  level?: string | null;
}

export type CampaignDeliveryIssueLevel = 'campaign' | 'adset' | 'ad';

export interface CampaignDeliveryIssue {
  level: CampaignDeliveryIssueLevel;
  id: string;
  name: string;
  effective_status: string;
  severity: 'critical' | 'warning';
  message: string;
}

export interface CampaignCrmLeadSummary {
  id: string;
  name: string;
  company_name: string | null;
  status: string;
  amount: number;
  created_date: string;
  is_won: boolean;
  stage_bucket?: LeadStageBucket;
  phone?: string | null;
  lost_notes?: string | null;
}

export type LeadStageBucket = 'won' | 'erroneous' | 'lost' | 'uncontacted' | 'active_pipeline';

export interface LeadQualityLeadInput {
  id: string;
  name: string;
  company_name?: string | null;
  phone?: string | null;
  assigned_to?: string | null;
  advisor_name?: string | null;
  status: string;
  amount: number;
  value?: number;
  created_date: string;
  campaign_label?: string | null;
  lost_notes?: string | null;
  is_won: boolean;
}

export interface ErroneousLeadItem {
  id: string;
  name: string;
  company_name: string | null;
  phone: string | null;
  status: string;
  created_date: string;
  campaign_label: string | null;
  lost_notes: string | null;
}

export interface UncontactedLeadItem {
  id: string;
  name: string;
  company_name: string | null;
  phone: string | null;
  status: string;
  created_date: string;
  days_waiting: number;
  assigned_to: string | null;
  advisor_name: string | null;
  campaign_label: string | null;
}

export interface AdvisorLeadBucketSummary {
  advisor_id: string | null;
  advisor_name: string;
  count: number;
  lead_ids: string[];
}

export interface LeadQualityBreakdown {
  total_leads: number;
  valid_leads: number;
  erroneous_leads: number;
  erroneous_rate_pct: number;
  uncontacted_leads: number;
  active_pipeline_leads: number;
  open_leads: number;
  open_pipeline_amount: number;
  active_pipeline_amount: number;
  lost_leads: number;
  won_leads: number;
  won_amount: number;
  close_rate_total_pct: number;
  close_rate_valid_pct: number;
  effective_valid_cpl: number | null;
  estimated_erroneous_spend: number;
  erroneous_items: ErroneousLeadItem[];
  status_counts: Record<string, number>;
  bucket_lead_ids: {
    active_pipeline: string[];
    uncontacted: string[];
    erroneous: string[];
    lost: string[];
    won: string[];
  };
  uncontacted_items: UncontactedLeadItem[];
  uncontacted_by_advisor: AdvisorLeadBucketSummary[];
}

export interface CampaignWinnerSummary {
  campaign_id: string;
  campaign_name: string;
  headline_metric: string;
  reason: string;
  secondary_note?: string;
}

export type CampaignNormalizedStatus = 'active' | 'paused' | 'completed' | 'other';
export type CampaignResultType = 'leads' | 'messages' | 'visits' | 'reach' | 'clicks' | 'engagement';
export type CampaignBudgetType = 'daily' | 'lifetime' | 'mixed' | 'unknown';

export interface MetaAdSetSummary {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  daily_budget: number | null;
  lifetime_budget: number | null;
  start_time: string | null;
  end_time: string | null;
  optimization_goal: string | null;
}

export interface MetaAdsDailyPoint {
  date: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  link_clicks: number;
  meta_leads: number;
  crm_leads: number;
  cpl: number;
  won_amount: number;
  won_deals: number;
}

export interface MetaAdsCampaignPoint {
  campaign_id: string;
  campaign_name: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  link_clicks: number;
  ctr: number;
  cpc: number;
  meta_leads: number;
  cpl: number;
  status?: string | null;
  effective_status?: string | null;
  normalized_status?: CampaignNormalizedStatus;
  objective?: string | null;
  objective_label?: string | null;
  start_time?: string | null;
  stop_time?: string | null;
  days_left?: number | null;
  daily_budget?: number | null;
  lifetime_budget?: number | null;
  budget_type?: CampaignBudgetType;
  adsets_summary?: MetaAdSetSummary[];
  today_spend?: number;
  today_leads?: number;
  today_cpl?: number;
  click_to_lead_pct?: number;
  lifetime_remaining_usd?: number | null;
  lifetime_spend_usd?: number | null;
  lifetime_rush_risk?: boolean;
  crm_promised_daily_budget?: number | null;
  delivery_issues?: CampaignDeliveryIssue[];
  ads_total?: number;
  ads_active?: number;
  is_zero_spend_placeholder?: boolean;
  thumbnail_url?: string | null;
  frequency?: number;
  cpm?: number;
  result_type?: CampaignResultType;
  result_label?: string;
  results?: number;
  cost_per_result?: number;
  cost_per_result_label?: string;
  crm_leads?: number;
  crm_won_deals?: number;
  crm_won_amount?: number;
  roas?: number | null;
  crm_leads_sample?: CampaignCrmLeadSummary[];
  crm_valid_leads?: number;
  crm_erroneous_leads?: number;
  crm_erroneous_rate_pct?: number;
  crm_open_leads?: number;
  crm_uncontacted_leads?: number;
  crm_active_pipeline_leads?: number;
  crm_open_pipeline_amount?: number;
  crm_lost_leads?: number;
  crm_close_rate_pct?: number;
  crm_close_rate_valid_pct?: number;
  effective_valid_cpl?: number | null;
  estimated_erroneous_spend?: number;
  performance_badge?: 'top' | 'efficient' | 'attention' | null;
  insight_note?: string | null;
}

export interface MetaAdsSummary {
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  clicks: number;
  link_clicks: number;
  meta_leads: number;
  ctr: number;
  cpc: number;
  cpm: number;
  cpl: number;
  lead_campaigns_spend: number;
  lead_campaigns_cpl: number;
  other_campaigns_spend: number;
}

export interface MetaAdsRoiSummary {
  ad_spend: number;
  ai_cost: number;
  total_investment: number;
  won_revenue: number;
  won_deals: number;
  meta_won_revenue: number;
  meta_won_deals: number;
  net_profit: number;
  roi_pct: number | null;
  roas: number | null;
  cac: number | null;
  meta_net_profit: number;
  meta_roi_pct: number | null;
  meta_roas: number | null;
}

export function resolveWonDealAmount(lead: {
  closing_amount?: number | string | null;
  value?: number | string | null;
}): number {
  const rawClosing = lead?.closing_amount;
  if (rawClosing !== null && rawClosing !== undefined && String(rawClosing).trim() !== '') {
    const parsed = Number(rawClosing);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsedVal = Number(lead?.value);
  return Number.isFinite(parsedVal) ? parsedVal : 0;
}

export function computeRoiMetrics(input: {
  adSpend: number;
  aiCost: number;
  wonRevenue: number;
  wonDeals: number;
  metaWonRevenue: number;
  metaWonDeals: number;
}): MetaAdsRoiSummary {
  const adSpend = Number((Number(input.adSpend) || 0).toFixed(2));
  const aiCost = Number((Number(input.aiCost) || 0).toFixed(4));
  const totalInvestment = Number((adSpend + aiCost).toFixed(2));
  const wonRevenue = Number((Number(input.wonRevenue) || 0).toFixed(2));
  const wonDeals = Math.max(0, Math.round(Number(input.wonDeals) || 0));
  const metaWonRevenue = Number((Number(input.metaWonRevenue) || 0).toFixed(2));
  const metaWonDeals = Math.max(0, Math.round(Number(input.metaWonDeals) || 0));

  const netProfit = Number((wonRevenue - totalInvestment).toFixed(2));
  const roiPct =
    totalInvestment > 0
      ? Number((((wonRevenue - totalInvestment) / totalInvestment) * 100).toFixed(1))
      : null;
  const roas = adSpend > 0 ? Number((wonRevenue / adSpend).toFixed(2)) : null;
  const cac = wonDeals > 0 ? Number((totalInvestment / wonDeals).toFixed(2)) : null;

  const metaNetProfit = Number((metaWonRevenue - totalInvestment).toFixed(2));
  const metaRoiPct =
    totalInvestment > 0
      ? Number((((metaWonRevenue - totalInvestment) / totalInvestment) * 100).toFixed(1))
      : null;
  const metaRoas = adSpend > 0 ? Number((metaWonRevenue / adSpend).toFixed(2)) : null;

  return {
    ad_spend: adSpend,
    ai_cost: aiCost,
    total_investment: totalInvestment,
    won_revenue: wonRevenue,
    won_deals: wonDeals,
    meta_won_revenue: metaWonRevenue,
    meta_won_deals: metaWonDeals,
    net_profit: netProfit,
    roi_pct: roiPct,
    roas,
    cac,
    meta_net_profit: metaNetProfit,
    meta_roi_pct: metaRoiPct,
    meta_roas: metaRoas,
  };
}

const DEFAULT_TZ = 'America/El_Salvador';

export function normalizeAdAccountId(raw?: string | null): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (/^act_\d+$/i.test(cleaned)) {
    return `act_${cleaned.replace(/^act_/i, '')}`;
  }
  const digits = cleaned.replace(/\D+/g, '');
  return digits ? `act_${digits}` : '';
}

const LEAD_ACTION_PRIORITY = [
  'onsite_conversion.lead_grouped',
  'lead',
  'leadgen_grouped',
  'offsite_conversion.fb_pixel_lead',
];

export function extractMetaLeadCount(actions?: MetaActionEntry[] | null): number {
  if (!Array.isArray(actions) || actions.length === 0) return 0;
  for (const preferredType of LEAD_ACTION_PRIORITY) {
    let matchedSum = 0;
    let found = false;
    for (const act of actions) {
      if (String(act?.action_type || '').trim() === preferredType) {
        const val = Number(act?.value);
        if (Number.isFinite(val) && val > 0) {
          matchedSum += val;
          found = true;
        }
      }
    }
    if (found && matchedSum > 0) {
      return Math.round(matchedSum);
    }
  }
  return 0;
}

export function extractMetaLinkClicks(row: MetaInsightRowLike | null | undefined): number {
  if (!row || typeof row !== 'object') return 0;
  const inline = Number(row.inline_link_clicks);
  if (Number.isFinite(inline) && inline > 0) return Math.round(inline);

  if (Array.isArray(row.actions)) {
    const lc = row.actions.find((a) => String(a?.action_type || '').trim() === 'link_click');
    const val = Number(lc?.value);
    if (Number.isFinite(val) && val > 0) return Math.round(val);
  }

  const totalClicks = Number(row.clicks);
  return Number.isFinite(totalClicks) && totalClicks > 0 ? Math.round(totalClicks) : 0;
}

export function aggregateMetaInsights(
  dailyRows: MetaInsightRowLike[],
  campaignRows: MetaInsightRowLike[],
  accountSummaryRow?: MetaInsightRowLike | null,
): {
  summary: MetaAdsSummary;
  daily: MetaAdsDailyPoint[];
  campaigns: MetaAdsCampaignPoint[];
} {
  const dailyMap = new Map<string, MetaAdsDailyPoint>();

  for (const r of dailyRows || []) {
    const date = String(r?.date_start || '').slice(0, 10);
    if (!date) continue;
    const spend = Number(r?.spend) || 0;
    const impressions = Math.round(Number(r?.impressions) || 0);
    const reach = Math.round(Number(r?.reach) || 0);
    const clicks = Math.round(Number(r?.clicks) || 0);
    const linkClicks = extractMetaLinkClicks(r);
    const metaLeads = extractMetaLeadCount(r?.actions);

    const prev = dailyMap.get(date) || {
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
    prev.spend = Number((prev.spend + spend).toFixed(2));
    prev.impressions += impressions;
    prev.reach += reach;
    prev.clicks += clicks;
    prev.link_clicks += linkClicks;
    prev.meta_leads += metaLeads;
    prev.cpl = prev.meta_leads > 0 ? Number((prev.spend / prev.meta_leads).toFixed(2)) : 0;
    dailyMap.set(date, prev);
  }

  const daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  const campaigns: MetaAdsCampaignPoint[] = (campaignRows || [])
    .map((r) => {
      const spend = Number((Number(r?.spend) || 0).toFixed(2));
      const impressions = Math.round(Number(r?.impressions) || 0);
      const reach = Math.round(Number(r?.reach) || 0);
      const clicks = Math.round(Number(r?.clicks) || 0);
      const linkClicks = extractMetaLinkClicks(r);
      const metaLeads = extractMetaLeadCount(r?.actions);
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
      const primary = extractCampaignPrimaryResult(r, r?.objective, r?.campaign_name);
      return {
        campaign_id: String(r?.campaign_id || r?.campaign_name || 'unknown'),
        campaign_name: String(r?.campaign_name || 'Campaña sin nombre'),
        spend,
        impressions,
        reach,
        clicks,
        link_clicks: linkClicks,
        ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
        cpc: clicks > 0 ? Number((spend / clicks).toFixed(2)) : 0,
        meta_leads: metaLeads,
        cpl: metaLeads > 0 ? Number((spend / metaLeads).toFixed(2)) : 0,
        objective: r?.objective || null,
        objective_label: r?.objective ? formatCampaignObjectiveLabel(r.objective) : null,
        frequency,
        cpm,
        ...primary,
      };
    })
    .sort((a, b) => b.spend - a.spend);

  const sourceForTotals = daily.length > 0 ? daily : campaigns;
  const totalSpend = Number(
    sourceForTotals.reduce((acc, row) => acc + (Number(row.spend) || 0), 0).toFixed(2),
  );
  const totalImpressions = sourceForTotals.reduce((acc, row) => acc + (Number(row.impressions) || 0), 0);
  // NEVER sum daily reach across days (inflates unique people reached across the period).
  const accountReach = Number(accountSummaryRow?.reach);
  const totalReach =
    Number.isFinite(accountReach) && accountReach > 0
      ? Math.round(accountReach)
      : campaigns.length > 0
        ? Math.max(0, ...campaigns.map((c) => Number(c.reach) || 0))
        : daily.length > 0
          ? Math.max(0, ...daily.map((d) => Number(d.reach) || 0))
          : 0;
  const rawAccFreq = Number(accountSummaryRow?.frequency);
  const frequency =
    Number.isFinite(rawAccFreq) && rawAccFreq > 0
      ? Number(rawAccFreq.toFixed(2))
      : totalReach > 0
        ? Number((totalImpressions / totalReach).toFixed(2))
        : 0;

  const totalClicks = sourceForTotals.reduce((acc, row) => acc + (Number(row.clicks) || 0), 0);
  const totalLinkClicks = sourceForTotals.reduce((acc, row) => acc + (Number(row.link_clicks) || 0), 0);
  const totalMetaLeads = sourceForTotals.reduce((acc, row) => acc + (Number(row.meta_leads) || 0), 0);

  const leadCampaignsSpend = Number(
    campaigns
      .filter((c) => c.meta_leads > 0 || c.result_type === 'leads')
      .reduce((acc, c) => acc + (Number(c.spend) || 0), 0)
      .toFixed(2),
  );
  const leadCampaignsCpl =
    totalMetaLeads > 0 && leadCampaignsSpend > 0
      ? Number((leadCampaignsSpend / totalMetaLeads).toFixed(2))
      : totalMetaLeads > 0
        ? Number((totalSpend / totalMetaLeads).toFixed(2))
        : 0;
  const otherCampaignsSpend = Number(Math.max(0, totalSpend - leadCampaignsSpend).toFixed(2));

  return {
    summary: {
      spend: totalSpend,
      impressions: totalImpressions,
      reach: totalReach,
      frequency,
      clicks: totalClicks,
      link_clicks: totalLinkClicks,
      meta_leads: totalMetaLeads,
      ctr: totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0,
      cpc: totalClicks > 0 ? Number((totalSpend / totalClicks).toFixed(2)) : 0,
      cpm: totalImpressions > 0 ? Number(((totalSpend / totalImpressions) * 1000).toFixed(2)) : 0,
      cpl: totalMetaLeads > 0 ? Number((totalSpend / totalMetaLeads).toFixed(2)) : 0,
      lead_campaigns_spend: leadCampaignsSpend,
      lead_campaigns_cpl: leadCampaignsCpl,
      other_campaigns_spend: otherCampaignsSpend,
    },
    daily,
    campaigns,
  };
}

function toZonedYmd(date: Date, timeZone = DEFAULT_TZ): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export type LeadOriginBucket = 'meta_ads' | 'social' | 'other';
export type WonDealCohort = 'same_period' | 'previous_period';

const CRM_SOURCE_LABELS: Record<string, string> = {
  facebook_ads: 'Facebook Ads',
  redes_sociales: 'Redes Sociales',
  whatsapp: 'WhatsApp',
  referidos: 'Referidos',
  visita_campo: 'Visita Campo',
  sitio_web: 'Sitio Web',
  llamada_fria: 'Llamada Fría',
  evento: 'Evento',
  otro: 'Otros',
};

export function classifyLeadOrigin(lead: {
  source?: string | null;
  meta_campaign_name?: string | null;
  raw_meta_payload?: Record<string, any> | null;
}): {
  bucket: LeadOriginBucket;
  is_meta_or_social: boolean;
  is_meta_ads: boolean;
  source_label: string;
  campaign_label: string | null;
} {
  const rawSource = String(lead?.source || '').trim();
  const srcLower = rawSource.toLowerCase();
  const payload = lead?.raw_meta_payload && typeof lead.raw_meta_payload === 'object' ? lead.raw_meta_payload : null;
  const payloadSrc = String(payload?.source || '').trim().toLowerCase();

  const rawCampaign =
    lead?.meta_campaign_name ||
    payload?.campaign_name ||
    payload?.ad_name ||
    payload?.sheet_name ||
    null;
  const campaignLabel = rawCampaign ? String(rawCampaign).trim() || null : null;

  const hasMetaPayloadHint = Boolean(
    payload?.sheet_name ||
      payload?.campaign_name ||
      payload?.ad_id ||
      payload?.form_id ||
      /facebook|meta|sheet|fb/.test(payloadSrc),
  );
  const hasMetaSource = /facebook|meta|sheet|leadgen|instagram_ads|^fb$/.test(srcLower);
  const isMetaAds = Boolean(String(lead?.meta_campaign_name || '').trim() || hasMetaPayloadHint || hasMetaSource);
  const isSocial = !isMetaAds && /redes_sociales|redes|social|instagram|\big\b|tiktok/.test(srcLower);

  const bucket: LeadOriginBucket = isMetaAds ? 'meta_ads' : isSocial ? 'social' : 'other';
  const mappedLabel = CRM_SOURCE_LABELS[srcLower] || (rawSource || 'Otros');

  return {
    bucket,
    is_meta_or_social: bucket === 'meta_ads' || bucket === 'social',
    is_meta_ads: bucket === 'meta_ads',
    source_label: mappedLabel,
    campaign_label: campaignLabel,
  };
}

export function classifyWonCohort(
  createdDateYmd: string,
  wonDateYmd: string,
  rangeSinceYmd: string,
): { cohort: WonDealCohort; days_to_close: number; has_date_anomaly: boolean } {
  const created = String(createdDateYmd || '').slice(0, 10);
  const won = String(wonDateYmd || '').slice(0, 10);
  const cohort: WonDealCohort = created && rangeSinceYmd && created >= rangeSinceYmd ? 'same_period' : 'previous_period';

  let days = 0;
  let hasDateAnomaly = false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(created) && /^\d{4}-\d{2}-\d{2}$/.test(won)) {
    const cMs = Date.parse(`${created}T12:00:00Z`);
    const wMs = Date.parse(`${won}T12:00:00Z`);
    if (Number.isFinite(cMs) && Number.isFinite(wMs)) {
      hasDateAnomaly = wMs < cMs;
      days = Math.max(0, Math.round((wMs - cMs) / 86_400_000));
    }
  }
  return { cohort, days_to_close: days, has_date_anomaly: hasDateAnomaly };
}

function formatUtcYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function computePreviousDateRange(sinceYmd: string, untilYmd: string): { since: string; until: string } {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(sinceYmd || ''));
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(untilYmd || ''));
  if (!m1 || !m2) {
    return { since: sinceYmd, until: untilYmd };
  }
  const [y1, mo1, d1] = [Number(m1[1]), Number(m1[2]), Number(m1[3])];
  const [y2, mo2, d2] = [Number(m2[1]), Number(m2[2]), Number(m2[3])];

  // Full calendar month or month-to-date range within the same month
  if (d1 === 1 && y1 === y2 && mo1 === mo2) {
    const lastDayCurrMonth = new Date(Date.UTC(y1, mo1, 0, 12, 0, 0)).getUTCDate();
    const prevFirst = new Date(Date.UTC(y1, mo1 - 2, 1, 12, 0, 0));
    const prevLastDate = new Date(Date.UTC(y1, mo1 - 1, 0, 12, 0, 0));
    const prevYear = prevFirst.getUTCFullYear();
    const prevMonthZeroIdx = prevFirst.getUTCMonth();
    const prevLastDay = prevLastDate.getUTCDate();

    if (d2 === lastDayCurrMonth) {
      return { since: formatUtcYmd(prevFirst), until: formatUtcYmd(prevLastDate) };
    }
    const clampedDay = Math.min(d2, prevLastDay);
    return {
      since: formatUtcYmd(prevFirst),
      until: formatUtcYmd(new Date(Date.UTC(prevYear, prevMonthZeroIdx, clampedDay, 12, 0, 0))),
    };
  }

  // Rolling N-day window immediately preceding [since, until]
  const startMs = Date.UTC(y1, mo1 - 1, d1, 12, 0, 0);
  const endMs = Date.UTC(y2, mo2 - 1, d2, 12, 0, 0);
  const spanDays = Math.max(0, Math.round((endMs - startMs) / 86_400_000));
  const prevEndMs = startMs - 86_400_000;
  const prevStartMs = prevEndMs - spanDays * 86_400_000;
  return {
    since: formatUtcYmd(new Date(prevStartMs)),
    until: formatUtcYmd(new Date(prevEndMs)),
  };
}

export function computePctDelta(current: number, previous: number): number | null {
  const curr = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev <= 0) return null;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

export function classifyLeadPipelineStage(status?: string | null): LeadStageBucket {
  const norm = String(status || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (norm === 'cerrado' || norm === 'cliente') return 'won';
  if (
    norm.includes('erroneo') ||
    norm.includes('invalido') ||
    norm.includes('datos erroneos') ||
    norm.includes('numero malo')
  ) {
    return 'erroneous';
  }
  if (norm === 'perdido' || norm === 'descartado' || norm === 'no interesado') return 'lost';
  if (!norm || norm === 'nuevo' || norm === 'prospecto' || norm === 'llamada fria' || norm === 'en nutricion') {
    return 'uncontacted';
  }
  return 'active_pipeline';
}

export function computeLeadQualityBreakdown(
  leads: LeadQualityLeadInput[],
  spendInput?: { leadSpend?: number; baseCpl?: number },
  now = new Date(),
): LeadQualityBreakdown {
  const totalLeads = (leads || []).length;
  let erroneousLeads = 0;
  let uncontactedLeads = 0;
  let activePipelineLeads = 0;
  let activePipelineAmount = 0;
  let uncontactedAmount = 0;
  let lostLeads = 0;
  let wonLeads = 0;
  let wonAmount = 0;
  const statusCounts: Record<string, number> = {};
  const erroneousItems: ErroneousLeadItem[] = [];
  const uncontactedItems: UncontactedLeadItem[] = [];
  const bucketLeadIds: LeadQualityBreakdown['bucket_lead_ids'] = {
    active_pipeline: [],
    uncontacted: [],
    erroneous: [],
    lost: [],
    won: [],
  };
  const advisorMap = new Map<string, AdvisorLeadBucketSummary>();

  const todayYmd = toZonedYmd(now);
  const nowDayMs = Date.parse(`${todayYmd}T12:00:00Z`);

  for (const lead of leads || []) {
    const statusLabel = String(lead?.status || 'Nuevo').trim() || 'Nuevo';
    statusCounts[statusLabel] = (statusCounts[statusLabel] || 0) + 1;
    const bucket = classifyLeadPipelineStage(statusLabel);
    const potentialVal = Number(lead?.value);
    const safePotential = Number.isFinite(potentialVal) && potentialVal > 0 ? potentialVal : 0;
    const closedVal = Number(lead?.amount);
    const safeClosed = Number.isFinite(closedVal) && closedVal > 0 ? closedVal : 0;

    if (lead?.id) {
      bucketLeadIds[bucket].push(lead.id);
    }

    if (bucket === 'won') {
      wonLeads++;
      wonAmount += safeClosed;
    } else if (bucket === 'erroneous') {
      erroneousLeads++;
      erroneousItems.push({
        id: lead.id,
        name: lead.name || 'Lead sin nombre',
        company_name: lead.company_name || null,
        phone: lead.phone || null,
        status: statusLabel,
        created_date: String(lead.created_date || '').slice(0, 10),
        campaign_label: lead.campaign_label || null,
        lost_notes: lead.lost_notes || null,
      });
    } else if (bucket === 'lost') {
      lostLeads++;
    } else if (bucket === 'uncontacted') {
      uncontactedLeads++;
      uncontactedAmount += safePotential;
      const createdDate = String(lead.created_date || '').slice(0, 10);
      let daysWaiting = 0;
      if (/^\d{4}-\d{2}-\d{2}$/.test(createdDate) && Number.isFinite(nowDayMs)) {
        const cMs = Date.parse(`${createdDate}T12:00:00Z`);
        if (Number.isFinite(cMs)) {
          daysWaiting = Math.max(0, Math.floor((nowDayMs - cMs) / 86_400_000));
        }
      }
      const advisorId = lead.assigned_to ? String(lead.assigned_to) : null;
      const advisorName = (lead.advisor_name && String(lead.advisor_name).trim()) || 'Sin asignar';
      uncontactedItems.push({
        id: lead.id,
        name: lead.name || 'Lead sin nombre',
        company_name: lead.company_name || null,
        phone: lead.phone || null,
        status: statusLabel,
        created_date: createdDate,
        days_waiting: daysWaiting,
        assigned_to: advisorId,
        advisor_name: lead.advisor_name || null,
        campaign_label: lead.campaign_label || null,
      });
      const advKey = advisorId || '__unassigned__';
      const existingAdv = advisorMap.get(advKey) || {
        advisor_id: advisorId,
        advisor_name: advisorName,
        count: 0,
        lead_ids: [],
      };
      existingAdv.count += 1;
      if (lead?.id) existingAdv.lead_ids.push(lead.id);
      advisorMap.set(advKey, existingAdv);
    } else {
      activePipelineLeads++;
      activePipelineAmount += safePotential;
    }
  }

  erroneousItems.sort((a, b) => b.created_date.localeCompare(a.created_date));
  uncontactedItems.sort((a, b) => {
    if (b.days_waiting !== a.days_waiting) return b.days_waiting - a.days_waiting;
    return a.created_date.localeCompare(b.created_date);
  });
  const uncontactedByAdvisor = [...advisorMap.values()].sort(
    (a, b) => b.count - a.count || a.advisor_name.localeCompare(b.advisor_name),
  );

  const validLeads = Math.max(0, totalLeads - erroneousLeads);
  const openLeads = uncontactedLeads + activePipelineLeads;
  const openPipelineAmount = Number((activePipelineAmount + uncontactedAmount).toFixed(2));
  const erroneousRatePct = totalLeads > 0 ? Number(((erroneousLeads / totalLeads) * 100).toFixed(1)) : 0;
  const closeRateTotalPct = totalLeads > 0 ? Number(((wonLeads / totalLeads) * 100).toFixed(1)) : 0;
  const closeRateValidPct = validLeads > 0 ? Number(((wonLeads / validLeads) * 100).toFixed(1)) : 0;

  const leadSpend = Number(spendInput?.leadSpend) || 0;
  const baseCpl =
    Number(spendInput?.baseCpl) > 0
      ? Number(spendInput?.baseCpl)
      : totalLeads > 0 && leadSpend > 0
        ? leadSpend / totalLeads
        : 0;
  const effectiveValidCpl = validLeads > 0 && leadSpend > 0 ? Number((leadSpend / validLeads).toFixed(2)) : null;
  const estimatedErroneousSpend = erroneousLeads > 0 && baseCpl > 0 ? Number((erroneousLeads * baseCpl).toFixed(2)) : 0;

  return {
    total_leads: totalLeads,
    valid_leads: validLeads,
    erroneous_leads: erroneousLeads,
    erroneous_rate_pct: erroneousRatePct,
    uncontacted_leads: uncontactedLeads,
    active_pipeline_leads: activePipelineLeads,
    open_leads: openLeads,
    open_pipeline_amount: openPipelineAmount,
    active_pipeline_amount: Number(activePipelineAmount.toFixed(2)),
    lost_leads: lostLeads,
    won_leads: wonLeads,
    won_amount: Number(wonAmount.toFixed(2)),
    close_rate_total_pct: closeRateTotalPct,
    close_rate_valid_pct: closeRateValidPct,
    effective_valid_cpl: effectiveValidCpl,
    estimated_erroneous_spend: estimatedErroneousSpend,
    erroneous_items: erroneousItems.slice(0, 40),
    status_counts: statusCounts,
    bucket_lead_ids: bucketLeadIds,
    uncontacted_items: uncontactedItems.slice(0, 60),
    uncontacted_by_advisor: uncontactedByAdvisor,
  };
}

export function computeDateRangePreset(
  preset: MetaAdsPreset,
  now = new Date(),
  timeZone = DEFAULT_TZ,
): { since: string; until: string } {
  const todayYmd = toZonedYmd(now, timeZone);
  const [y, m, d] = todayYmd.split('-').map(Number);

  if (preset === 'today') {
    return { since: todayYmd, until: todayYmd };
  }
  if (preset === 'mtd') {
    return { since: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`, until: todayYmd };
  }
  if (preset === 'last_month') {
    const firstPrev = new Date(Date.UTC(y, m - 2, 1, 12, 0, 0));
    const lastPrev = new Date(Date.UTC(y, m - 1, 0, 12, 0, 0));
    return { since: toZonedYmd(firstPrev, timeZone), until: toZonedYmd(lastPrev, timeZone) };
  }

  const daysBack = preset === '7d' ? 6 : 29;
  const startRef = new Date(Date.UTC(y, m - 1, d - daysBack, 12, 0, 0));
  return { since: toZonedYmd(startRef, timeZone), until: todayYmd };
}

function round2(n: number): number {
  return Number((Number(n) || 0).toFixed(2));
}

function sumActionsByTypes(actions: MetaActionEntry[] | null | undefined, types: string[]): number {
  if (!Array.isArray(actions) || actions.length === 0) return 0;
  for (const targetType of types) {
    let total = 0;
    let found = false;
    for (const act of actions) {
      if (String(act?.action_type || '').trim() === targetType) {
        const val = Number(act?.value);
        if (Number.isFinite(val) && val > 0) {
          total += val;
          found = true;
        }
      }
    }
    if (found && total > 0) return Math.round(total);
  }
  return 0;
}

export const LIVE_WITH_ISSUES_STATUSES = new Set([
  'WITH_ISSUES',
  'IN_PROCESS',
  'PENDING_REVIEW',
  'PENDING_BILLING_INFO',
  'DISAPPROVED',
]);

/** Returns true when a Meta campaign/adset is configured ON and can still spend money. */
export function isMetaObjectSpendCapable(status?: string | null, effectiveStatus?: string | null): boolean {
  const st = String(status || '').trim().toUpperCase();
  const eff = String(effectiveStatus || '').trim().toUpperCase();
  if (eff === 'ACTIVE') return true;
  if (st !== 'ACTIVE') return false;
  return eff === '' || LIVE_WITH_ISSUES_STATUSES.has(eff);
}

export function normalizeCampaignStatus(
  effectiveStatus?: string | null,
  status?: string | null,
  stopTime?: string | null,
  now = new Date(),
): { normalized_status: CampaignNormalizedStatus; days_left: number | null } {
  const eff = String(effectiveStatus || '').trim().toUpperCase();
  const st = String(status || '').trim().toUpperCase();
  const primary = eff || st;

  const stopMs = stopTime ? Date.parse(String(stopTime)) : NaN;
  const hasValidStop = Number.isFinite(stopMs);

  if (primary === 'COMPLETED' || primary === 'ARCHIVED') {
    return { normalized_status: 'completed', days_left: null };
  }
  if (primary.includes('PAUSED')) {
    if (hasValidStop && stopMs < now.getTime()) {
      return { normalized_status: 'completed', days_left: null };
    }
    return { normalized_status: 'paused', days_left: null };
  }
  if (hasValidStop && stopMs < now.getTime() && (primary === 'ACTIVE' || primary === '' || primary === 'IN_PROCESS')) {
    return { normalized_status: 'completed', days_left: null };
  }
  // Configured ON in Meta but delivering with issues / in review: still able to spend → treat as active.
  const isLiveWithIssues = st === 'ACTIVE' && LIVE_WITH_ISSUES_STATUSES.has(primary);
  if (primary === 'ACTIVE' || isLiveWithIssues) {
    if (isLiveWithIssues && hasValidStop && stopMs < now.getTime()) {
      return { normalized_status: 'completed', days_left: null };
    }
    const daysLeft =
      hasValidStop && stopMs > now.getTime()
        ? Math.max(1, Math.ceil((stopMs - now.getTime()) / 86_400_000))
        : null;
    return { normalized_status: 'active', days_left: daysLeft };
  }
  return { normalized_status: 'other', days_left: null };
}

export function formatCampaignObjectiveLabel(objective?: string | null): string {
  const obj = String(objective || '').trim().toUpperCase();
  if (!obj) return 'Campaña Meta';
  if (obj === 'OUTCOME_LEADS' || obj === 'LEAD_GENERATION') return 'Clientes potenciales';
  if (obj === 'OUTCOME_ENGAGEMENT' || obj === 'POST_ENGAGEMENT' || obj === 'MESSAGES' || obj === 'PAGE_LIKES') {
    return 'Interacción';
  }
  if (obj === 'OUTCOME_AWARENESS' || obj === 'REACH' || obj === 'BRAND_AWARENESS' || obj === 'VIDEO_VIEWS') {
    return 'Alcance';
  }
  if (obj === 'OUTCOME_TRAFFIC' || obj === 'LINK_CLICKS') return 'Tráfico';
  if (obj === 'OUTCOME_SALES' || obj === 'CONVERSIONS' || obj === 'PRODUCT_CATALOG_SALES') return 'Ventas';
  return 'Campaña Meta';
}

export function extractCampaignPrimaryResult(
  row: MetaInsightRowLike | null | undefined,
  objective?: string | null,
  campaignName?: string | null,
): {
  result_type: CampaignResultType;
  result_label: string;
  results: number;
  cost_per_result: number;
  cost_per_result_label: string;
} {
  const spend = Number(row?.spend) || 0;
  const impressions = Math.round(Number(row?.impressions) || 0);
  const reach = Math.round(Number(row?.reach) || 0);
  const clicks = Math.round(Number(row?.clicks) || 0);
  const linkClicks = extractMetaLinkClicks(row);
  const metaLeads = extractMetaLeadCount(row?.actions);
  const obj = String(objective || row?.objective || '').trim().toUpperCase();
  const nameStr = String(campaignName || row?.campaign_name || '');

  // 1. Leads (Form)
  if (metaLeads > 0 || obj === 'OUTCOME_LEADS' || obj === 'LEAD_GENERATION') {
    return {
      result_type: 'leads',
      result_label: 'Leads (Form)',
      results: metaLeads,
      cost_per_result: metaLeads > 0 ? round2(spend / metaLeads) : 0,
      cost_per_result_label: 'Costo por lead',
    };
  }

  // 2. Messaging conversations
  const msgCount = sumActionsByTypes(row?.actions, [
    'onsite_conversion.messaging_conversation_started_7d',
    'messaging_conversation_started_7d',
    'onsite_conversion.messaging_first_reply',
  ]);
  if (msgCount > 0 || obj === 'MESSAGES') {
    return {
      result_type: 'messages',
      result_label: 'Conversaciones',
      results: msgCount,
      cost_per_result: msgCount > 0 ? round2(spend / msgCount) : 0,
      cost_per_result_label: 'Costo por conv.',
    };
  }

  // 3. Awareness / Reach
  const isAwareness =
    obj === 'OUTCOME_AWARENESS' ||
    obj === 'REACH' ||
    obj === 'BRAND_AWARENESS' ||
    /\balcance\b|\bawareness\b|\breach\b/i.test(nameStr);
  if (isAwareness) {
    const reachVal = reach > 0 ? reach : impressions;
    return {
      result_type: 'reach',
      result_label: 'Alcance',
      results: reachVal,
      cost_per_result: reachVal > 0 ? round2((spend / reachVal) * 1000) : 0,
      cost_per_result_label: 'Costo por 1,000',
    };
  }

  // 4. Profile / Page visits or Engagement / Traffic
  const profileVisits = sumActionsByTypes(row?.actions, [
    'instagram_profile_visit',
    'onsite_conversion.profile_visit',
    'page_engagement',
    'post_engagement',
    'landing_page_view',
  ]);
  if (profileVisits > 0) {
    return {
      result_type: 'visits',
      result_label: 'Visitas / Interacc.',
      results: profileVisits,
      cost_per_result: round2(spend / profileVisits),
      cost_per_result_label: 'Costo por visita',
    };
  }

  if (linkClicks > 0) {
    return {
      result_type: 'clicks',
      result_label: 'Clics en enlace',
      results: linkClicks,
      cost_per_result: round2(spend / linkClicks),
      cost_per_result_label: 'Costo por clic',
    };
  }

  return {
    result_type: 'clicks',
    result_label: 'Clics',
    results: clicks,
    cost_per_result: clicks > 0 ? round2(spend / clicks) : 0,
    cost_per_result_label: 'Costo por clic',
  };
}

export function normalizeCampaignKey(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function matchCampaignLabel(leadLabel?: string | null, campaignName?: string | null): boolean {
  const a = normalizeCampaignKey(leadLabel);
  const b = normalizeCampaignKey(campaignName);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 6 && b.length >= 6) {
    return a.includes(b) || b.includes(a);
  }
  return false;
}

export interface CrmAttributionLeadInput {
  id: string;
  name: string;
  company_name?: string | null;
  phone?: string | null;
  status: string;
  amount: number;
  value?: number;
  created_date: string;
  campaign_id?: string | null;
  campaign_label?: string | null;
  ad_name?: string | null;
  sheet_name?: string | null;
  lost_notes?: string | null;
  is_won: boolean;
  is_meta_or_social?: boolean;
  is_meta_ads?: boolean;
}

export interface CrmAttributionWonInput {
  id: string;
  name: string;
  company_name?: string | null;
  status: string;
  amount: number;
  created_date?: string;
  won_date: string;
  campaign_label?: string | null;
  ad_name?: string | null;
  sheet_name?: string | null;
  is_meta_source?: boolean;
  is_meta_ads?: boolean;
}

export interface CampaignTodayMetrics {
  spend: number;
  meta_leads: number;
  cpl: number;
}

export function resolveEffectiveCampaignBudget(
  meta: MetaCampaignMetadataLike | null | undefined,
  fallback?: {
    daily_budget?: number | null;
    lifetime_budget?: number | null;
    stop_time?: string | null;
  },
): {
  daily_budget: number | null;
  lifetime_budget: number | null;
  budget_type: CampaignBudgetType;
  effective_stop_time: string | null;
  adsets_summary: MetaAdSetSummary[];
  budget_level: 'campaign' | 'adset' | 'unknown';
  pool_adset_ids: string[];
} {
  const parseBudgetCents = (val: string | number | null | undefined): number | null => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? round2(n / 100) : null;
  };

  const rawAdsets = Array.isArray(meta?.adsets?.data) ? meta!.adsets!.data! : [];
  const adsets_summary: MetaAdSetSummary[] = rawAdsets
    .filter((as) => as?.id || as?.name)
    .map((as) => ({
      id: String(as?.id || ''),
      name: String(as?.name || 'Conjunto de anuncios'),
      status: String(as?.status || 'UNKNOWN').toUpperCase(),
      effective_status: String(as?.effective_status || as?.status || 'UNKNOWN').toUpperCase(),
      daily_budget: parseBudgetCents(as?.daily_budget),
      lifetime_budget: parseBudgetCents(as?.lifetime_budget),
      start_time: as?.start_time ? String(as.start_time) : null,
      end_time: as?.end_time ? String(as.end_time) : null,
      optimization_goal: as?.optimization_goal ? String(as.optimization_goal) : null,
    }));

  const campStop = meta?.stop_time ?? fallback?.stop_time ?? null;
  let latestAdSetEnd: string | null = null;
  for (const as of adsets_summary) {
    if (as.end_time && (!latestAdSetEnd || Date.parse(as.end_time) > Date.parse(latestAdSetEnd))) {
      latestAdSetEnd = as.end_time;
    }
  }
  const effective_stop_time = campStop || latestAdSetEnd || null;

  const cboDaily = meta ? parseBudgetCents(meta.daily_budget) : fallback?.daily_budget ?? null;
  const cboLifetime = meta ? parseBudgetCents(meta.lifetime_budget) : fallback?.lifetime_budget ?? null;

  if ((cboDaily && cboDaily > 0) || (cboLifetime && cboLifetime > 0)) {
    const budget_type: CampaignBudgetType =
      cboDaily && cboLifetime ? 'mixed' : cboDaily ? 'daily' : 'lifetime';
    return {
      daily_budget: cboDaily ?? null,
      lifetime_budget: cboLifetime ?? null,
      budget_type,
      effective_stop_time,
      adsets_summary,
      budget_level: 'campaign',
      pool_adset_ids: [],
    };
  }

  // AdSet Budget Optimization (ABO): sum AdSet budgets
  const campEff = String(meta?.effective_status || meta?.status || '').toUpperCase();
  const isCampActive = campEff === 'ACTIVE';
  const nonDeleted = adsets_summary.filter((as) => !['DELETED', 'ARCHIVED'].includes(as.effective_status));
  const activeOnly = nonDeleted.filter((as) => as.effective_status === 'ACTIVE' || as.status === 'ACTIVE');
  const pool = isCampActive && activeOnly.length > 0 ? activeOnly : nonDeleted;

  let sumDaily = 0;
  let sumLifetime = 0;
  for (const as of pool) {
    if (as.daily_budget && as.daily_budget > 0) sumDaily += as.daily_budget;
    if (as.lifetime_budget && as.lifetime_budget > 0) sumLifetime += as.lifetime_budget;
  }

  const daily_budget = sumDaily > 0 ? round2(sumDaily) : fallback?.daily_budget ?? null;
  const lifetime_budget = sumLifetime > 0 ? round2(sumLifetime) : fallback?.lifetime_budget ?? null;
  const budget_type: CampaignBudgetType =
    daily_budget && lifetime_budget
      ? 'mixed'
      : daily_budget
        ? 'daily'
        : lifetime_budget
          ? 'lifetime'
          : 'unknown';

  return {
    daily_budget,
    lifetime_budget,
    budget_type,
    effective_stop_time,
    adsets_summary,
    budget_level: sumDaily > 0 || sumLifetime > 0 ? 'adset' : 'unknown',
    pool_adset_ids: pool.map((as) => as.id).filter(Boolean),
  };
}

/**
 * Real remaining lifetime budget using ALL-TIME spend (date_preset=maximum), never the
 * spend of the date range the user is looking at.
 * Returns null for remaining when all-time spend is unknown (honest "no data" instead of a wrong number).
 */
export function computeLifetimeBudgetStatus(input: {
  campaign_id: string;
  lifetime_budget: number | null;
  budget_level: 'campaign' | 'adset' | 'unknown';
  pool_adset_ids: string[];
  adsets_summary: MetaAdSetSummary[];
  lifetimeSpendByCampaignId?: Map<string, number> | null;
  lifetimeSpendByAdSetId?: Map<string, number> | null;
  periodSpend?: number;
  periodCoversWholeLife?: boolean;
}): { lifetime_spend_usd: number | null; lifetime_remaining_usd: number | null } {
  const campSpendKnown = Boolean(input.lifetimeSpendByCampaignId?.has(input.campaign_id));
  const campLifetimeSpend = campSpendKnown
    ? round2(Number(input.lifetimeSpendByCampaignId!.get(input.campaign_id)) || 0)
    : input.periodCoversWholeLife
      ? round2(Number(input.periodSpend) || 0)
      : null;

  const lifetimeBudget = Number(input.lifetime_budget) > 0 ? Number(input.lifetime_budget) : null;
  if (!lifetimeBudget) {
    return { lifetime_spend_usd: campLifetimeSpend, lifetime_remaining_usd: null };
  }

  if (input.budget_level === 'adset' && input.lifetimeSpendByAdSetId) {
    const poolIds = new Set(input.pool_adset_ids);
    let remaining = 0;
    let anyLifetime = false;
    for (const as of input.adsets_summary) {
      if (!poolIds.has(as.id)) continue;
      const asLifetime = Number(as.lifetime_budget) || 0;
      if (asLifetime <= 0) continue;
      anyLifetime = true;
      const asSpend = Number(input.lifetimeSpendByAdSetId.get(as.id)) || 0;
      remaining += Math.max(0, asLifetime - asSpend);
    }
    if (anyLifetime) {
      return { lifetime_spend_usd: campLifetimeSpend, lifetime_remaining_usd: round2(remaining) };
    }
  }

  if (campLifetimeSpend === null) {
    return { lifetime_spend_usd: null, lifetime_remaining_usd: null };
  }
  return {
    lifetime_spend_usd: campLifetimeSpend,
    lifetime_remaining_usd: round2(Math.max(0, lifetimeBudget - campLifetimeSpend)),
  };
}

const ISSUE_EFFECTIVE_STATUS_LABELS: Record<string, { severity: 'critical' | 'warning'; label: string }> = {
  DISAPPROVED: { severity: 'critical', label: 'Rechazado por Meta' },
  WITH_ISSUES: { severity: 'critical', label: 'Con errores de entrega' },
  PENDING_BILLING_INFO: { severity: 'critical', label: 'Pendiente de método de pago' },
  PENDING_REVIEW: { severity: 'warning', label: 'En revisión de Meta' },
  IN_PROCESS: { severity: 'warning', label: 'En proceso en Meta' },
};

function summarizeIssuesInfo(issues?: MetaIssueInfoLike[] | null): string | null {
  if (!Array.isArray(issues) || issues.length === 0) return null;
  const first = issues.find((i) => i?.error_summary || i?.error_message) || issues[0];
  const txt = String(first?.error_summary || first?.error_message || '').trim();
  return txt ? txt.slice(0, 220) : null;
}

function summarizeReviewFeedback(feedback?: Record<string, any> | null): string | null {
  if (!feedback || typeof feedback !== 'object') return null;
  const global = feedback.global && typeof feedback.global === 'object' ? feedback.global : null;
  const source = global || feedback;
  for (const val of Object.values(source)) {
    if (typeof val === 'string' && val.trim()) return val.trim().slice(0, 220);
  }
  return null;
}

/**
 * Extracts rejected / erroring / in-review campaigns, AdSets and Ads that would otherwise be
 * invisible because they have $0 spend. Only considers objects configured ON (status ACTIVE).
 */
export function extractCampaignDeliveryIssues(meta: MetaCampaignMetadataLike | null | undefined): {
  issues: CampaignDeliveryIssue[];
  ads_total: number;
  ads_active: number;
} {
  const issues: CampaignDeliveryIssue[] = [];
  if (!meta) return { issues, ads_total: 0, ads_active: 0 };

  const pushIssue = (
    level: CampaignDeliveryIssueLevel,
    obj: { id?: string | null; name?: string | null; status?: string | null; configured_status?: string | null; effective_status?: string | null; issues_info?: MetaIssueInfoLike[] | null; ad_review_feedback?: Record<string, any> | null },
  ) => {
    const eff = String(obj?.effective_status || '').trim().toUpperCase();
    const configured = String(obj?.configured_status || obj?.status || '').trim().toUpperCase();
    const meta_label = ISSUE_EFFECTIVE_STATUS_LABELS[eff];
    const issueText = summarizeIssuesInfo(obj?.issues_info) || summarizeReviewFeedback(obj?.ad_review_feedback);
    const isPausedByUser = configured === 'PAUSED' || configured === 'ARCHIVED' || configured === 'DELETED';
    if (isPausedByUser) return;
    if (!meta_label && !issueText) return;
    issues.push({
      level,
      id: String(obj?.id || ''),
      name: String(obj?.name || (level === 'ad' ? 'Anuncio' : level === 'adset' ? 'Conjunto' : 'Campaña')),
      effective_status: eff || 'UNKNOWN',
      severity: meta_label?.severity || 'warning',
      message: [meta_label?.label, issueText].filter(Boolean).join(' · ') || 'Problema de entrega en Meta',
    });
  };

  pushIssue('campaign', meta);
  for (const as of meta?.adsets?.data || []) pushIssue('adset', as);

  const ads = Array.isArray(meta?.ads?.data) ? meta!.ads!.data! : [];
  let adsActive = 0;
  for (const ad of ads) {
    const eff = String(ad?.effective_status || '').trim().toUpperCase();
    if (eff === 'ACTIVE') adsActive++;
    pushIssue('ad', ad);
  }

  issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1));
  return { issues: issues.slice(0, 20), ads_total: ads.length, ads_active: adsActive };
}

/**
 * Builds $0-spend placeholder rows for campaigns that are ON in Meta (or have delivery issues)
 * but did not appear in /insights for the selected range — so they are never invisible in the CRM.
 */
export function buildZeroSpendCampaignPoints(
  metadataList: MetaCampaignMetadataLike[] = [],
  existingCampaignIds: Set<string>,
  now = new Date(),
): MetaAdsCampaignPoint[] {
  const out: MetaAdsCampaignPoint[] = [];
  for (const m of metadataList || []) {
    const id = String(m?.id || '').trim();
    if (!id || existingCampaignIds.has(id)) continue;
    if (!isMetaObjectSpendCapable(m?.status, m?.effective_status)) continue;
    const resolved = resolveEffectiveCampaignBudget(m);
    const { normalized_status } = normalizeCampaignStatus(
      m?.effective_status,
      m?.status,
      resolved.effective_stop_time,
      now,
    );
    if (normalized_status === 'completed') continue;
    out.push({
      campaign_id: id,
      campaign_name: String(m?.name || 'Campaña sin nombre'),
      spend: 0,
      impressions: 0,
      reach: 0,
      clicks: 0,
      link_clicks: 0,
      ctr: 0,
      cpc: 0,
      meta_leads: 0,
      cpl: 0,
      objective: m?.objective || null,
      is_zero_spend_placeholder: true,
    });
  }
  return out;
}

export function enrichAndRankCampaigns(
  campaigns: MetaAdsCampaignPoint[],
  metadataList: MetaCampaignMetadataLike[] = [],
  crmLeadsList: CrmAttributionLeadInput[] = [],
  wonItemsList: CrmAttributionWonInput[] = [],
  now = new Date(),
  rawInsightRows: MetaInsightRowLike[] = [],
  rangeSince?: string | null,
  todayInsightsByCampaignId?: Map<string, CampaignTodayMetrics>,
  crmBudgetByCampaignId?: Map<string, number>,
  lifetimeOpts?: {
    lifetimeSpendByCampaignId?: Map<string, number> | null;
    lifetimeSpendByAdSetId?: Map<string, number> | null;
  },
): {
  campaigns: MetaAdsCampaignPoint[];
  winner: CampaignWinnerSummary | null;
  unattributed_crm: { leads: number; won_deals: number; won_amount: number };
} {
  const metaById = new Map<string, MetaCampaignMetadataLike>();
  const metaByName = new Map<string, MetaCampaignMetadataLike>();
  for (const m of metadataList || []) {
    if (m?.id) metaById.set(String(m.id), m);
    const key = normalizeCampaignKey(m?.name);
    if (key) metaByName.set(key, m);
  }

  const insightById = new Map<string, MetaInsightRowLike>();
  for (const r of rawInsightRows || []) {
    if (r?.campaign_id) insightById.set(String(r.campaign_id), r);
  }

  const matchLabelsByCampaignId = new Map<string, string[]>();

  const enriched: MetaAdsCampaignPoint[] = (campaigns || []).map((c) => {
    const meta = metaById.get(c.campaign_id) || metaByName.get(normalizeCampaignKey(c.campaign_name));
    const labels = [c.campaign_name];
    for (const ad of meta?.ads?.data || []) {
      if (ad?.name && String(ad.name).trim()) labels.push(String(ad.name).trim());
    }
    for (const adset of meta?.adsets?.data || []) {
      if (adset?.name && String(adset.name).trim()) labels.push(String(adset.name).trim());
    }
    matchLabelsByCampaignId.set(c.campaign_id, labels);

    const rawInsight = insightById.get(c.campaign_id);
    const effectiveStatus = meta?.effective_status ?? c.effective_status ?? null;
    const status = meta?.status ?? c.status ?? null;
    const resolvedBudget = resolveEffectiveCampaignBudget(meta, c);
    const stopTime = resolvedBudget.effective_stop_time;
    const startTime = meta?.start_time ?? c.start_time ?? null;
    const { normalized_status, days_left } = normalizeCampaignStatus(effectiveStatus, status, stopTime, now);

    const objective = meta?.objective ?? c.objective ?? rawInsight?.objective ?? null;
    const objective_label = formatCampaignObjectiveLabel(objective);

    const daily_budget = resolvedBudget.daily_budget;
    const lifetime_budget = resolvedBudget.lifetime_budget;
    const budget_type = resolvedBudget.budget_type;
    const adsets_summary = resolvedBudget.adsets_summary;

    const todayRow = todayInsightsByCampaignId?.get(c.campaign_id);
    const today_spend = todayRow ? round2(todayRow.spend) : c.today_spend ?? 0;
    const today_leads = todayRow ? Math.max(0, Math.round(todayRow.meta_leads)) : c.today_leads ?? 0;
    const today_cpl = today_leads > 0 ? round2(today_spend / today_leads) : c.today_cpl ?? 0;

    const clickDenominator = c.link_clicks > 0 ? c.link_clicks : c.clicks;
    const click_to_lead_pct =
      clickDenominator > 0 && c.meta_leads > 0
        ? round2((c.meta_leads / clickDenominator) * 100)
        : 0;

    const lifetimeStatus = computeLifetimeBudgetStatus({
      campaign_id: c.campaign_id,
      lifetime_budget,
      budget_level: resolvedBudget.budget_level,
      pool_adset_ids: resolvedBudget.pool_adset_ids,
      adsets_summary,
      lifetimeSpendByCampaignId: lifetimeOpts?.lifetimeSpendByCampaignId ?? null,
      lifetimeSpendByAdSetId: lifetimeOpts?.lifetimeSpendByAdSetId ?? null,
      periodSpend: c.spend,
      periodCoversWholeLife: Boolean(
        rangeSince && startTime && String(startTime).slice(0, 10) >= String(rangeSince).slice(0, 10),
      ),
    });
    const lifetime_remaining_usd = lifetimeStatus.lifetime_remaining_usd;
    const lifetime_spend_usd = lifetimeStatus.lifetime_spend_usd;
    const deliveryInfo = extractCampaignDeliveryIssues(meta);
    const lifetime_rush_risk = Boolean(
      normalized_status === 'active' &&
        lifetime_budget &&
        lifetime_budget > 0 &&
        typeof days_left === 'number' &&
        days_left <= 2 &&
        (today_spend >= 25 || (lifetime_remaining_usd ?? 0) >= 35),
    );
    const crm_promised_daily_budget = crmBudgetByCampaignId?.get(c.campaign_id) ?? c.crm_promised_daily_budget ?? null;

    let thumbnail_url: string | null = c.thumbnail_url || null;
    for (const ad of meta?.ads?.data || []) {
      const url = ad?.creative?.thumbnail_url || ad?.creative?.image_url || null;
      if (url) {
        thumbnail_url = url;
        break;
      }
    }

    const primary = rawInsight
      ? extractCampaignPrimaryResult(rawInsight, objective, c.campaign_name)
      : objective && !c.result_type
        ? extractCampaignPrimaryResult(
            {
              campaign_id: c.campaign_id,
              campaign_name: c.campaign_name,
              spend: c.spend,
              impressions: c.impressions,
              reach: c.reach,
              clicks: c.clicks,
              inline_link_clicks: c.link_clicks,
              actions: c.meta_leads > 0 ? [{ action_type: 'lead', value: c.meta_leads }] : [],
            },
            objective,
            c.campaign_name,
          )
        : objective &&
            (objective.toUpperCase() === 'OUTCOME_AWARENESS' || objective.toUpperCase() === 'REACH') &&
            c.meta_leads === 0 &&
            c.result_type !== 'messages'
          ? {
              result_type: 'reach' as CampaignResultType,
              result_label: 'Alcance',
              results: c.reach > 0 ? c.reach : c.impressions,
              cost_per_result:
                (c.reach > 0 ? c.reach : c.impressions) > 0
                  ? round2((c.spend / (c.reach > 0 ? c.reach : c.impressions)) * 1000)
                  : 0,
              cost_per_result_label: 'Costo por 1,000',
            }
          : {
              result_type: c.result_type || (c.meta_leads > 0 ? 'leads' : 'clicks'),
              result_label: c.result_label || (c.meta_leads > 0 ? 'Leads (Form)' : 'Clics'),
              results: typeof c.results === 'number' ? c.results : c.meta_leads > 0 ? c.meta_leads : c.clicks,
              cost_per_result:
                typeof c.cost_per_result === 'number'
                  ? c.cost_per_result
                  : c.meta_leads > 0
                    ? c.cpl
                    : c.cpc,
              cost_per_result_label:
                c.cost_per_result_label || (c.meta_leads > 0 ? 'Costo por lead' : 'Costo por clic'),
            };

    const frequency =
      typeof c.frequency === 'number' && c.frequency > 0
        ? c.frequency
        : c.reach > 0
          ? round2(c.impressions / c.reach)
          : 0;
    const cpm =
      typeof c.cpm === 'number' && c.cpm > 0
        ? c.cpm
        : c.impressions > 0
          ? round2((c.spend / c.impressions) * 1000)
          : 0;

    return {
      ...c,
      status,
      effective_status: effectiveStatus,
      normalized_status,
      objective,
      objective_label,
      start_time: startTime,
      stop_time: stopTime,
      days_left,
      daily_budget,
      lifetime_budget,
      budget_type,
      adsets_summary,
      today_spend,
      today_leads,
      today_cpl,
      click_to_lead_pct,
      lifetime_remaining_usd,
      lifetime_spend_usd,
      lifetime_rush_risk,
      crm_promised_daily_budget,
      delivery_issues: deliveryInfo.issues,
      ads_total: deliveryInfo.ads_total,
      ads_active: deliveryInfo.ads_active,
      thumbnail_url,
      frequency,
      cpm,
      ...primary,
      crm_leads: 0,
      crm_won_deals: 0,
      crm_won_amount: 0,
      roas: null,
      crm_leads_sample: [],
      crm_valid_leads: 0,
      crm_erroneous_leads: 0,
      crm_erroneous_rate_pct: 0,
      crm_open_leads: 0,
      crm_uncontacted_leads: 0,
      crm_active_pipeline_leads: 0,
      crm_open_pipeline_amount: 0,
      crm_lost_leads: 0,
      crm_close_rate_pct: 0,
      crm_close_rate_valid_pct: 0,
      effective_valid_cpl: null,
      estimated_erroneous_spend: 0,
      performance_badge: null,
      insight_note: null,
    };
  });

  // Attribute CRM leads and won deals per campaign (3-tier: direct campaign/ad/adset, sheet_name, single Lead-Form fallback)
  let unattributedLeads = 0;
  let unattributedWonDeals = 0;
  let unattributedWonAmount = 0;

  const isLeadFormCampaign = (camp: MetaAdsCampaignPoint): boolean => {
    const obj = String(camp.objective || '').toUpperCase();
    return (
      camp.meta_leads > 0 ||
      obj === 'OUTCOME_LEADS' ||
      obj === 'LEAD_GENERATION' ||
      /\bclientes?\s+potenciales\b|\bleads?\b/i.test(camp.campaign_name)
    );
  };
  // Fallback pools only consider campaigns that actually spent in the period ($0 placeholders can't generate leads)
  const leadFormCampaigns = enriched.filter((c) => c.spend > 0 && isLeadFormCampaign(c));

  const findMatchingCampaign = (item: {
    campaign_id?: string | null;
    campaign_label?: string | null;
    ad_name?: string | null;
    sheet_name?: string | null;
    created_date?: string | null;
    is_meta_ads?: boolean;
  }): MetaAdsCampaignPoint | undefined => {
    const cleanCampId = String(item.campaign_id || '').trim();
    if (cleanCampId) {
      const exactCamp = enriched.find((c) => String(c.campaign_id) === cleanCampId);
      if (exactCamp) return exactCamp;
    }

    const candidates = [item.campaign_label, item.ad_name].filter(
      (v): v is string => Boolean(v && String(v).trim()),
    );
    for (const candidate of candidates) {
      for (const camp of enriched) {
        const labels = matchLabelsByCampaignId.get(camp.campaign_id) || [camp.campaign_name];
        if (labels.some((lbl) => matchCampaignLabel(candidate, lbl))) {
          return camp;
        }
      }
    }

    if (item.is_meta_ads && item.sheet_name) {
      const sheetKey = normalizeCampaignKey(item.sheet_name);
      if (sheetKey.length >= 5) {
        const sheetMatches = leadFormCampaigns.filter((camp) =>
          normalizeCampaignKey(camp.campaign_name).includes(sheetKey),
        );
        if (sheetMatches.length === 1) return sheetMatches[0];
      }
    }

    if (item.is_meta_ads && leadFormCampaigns.length === 1) {
      const created = String(item.created_date || '').slice(0, 10);
      if (!rangeSince || (created && created >= rangeSince)) {
        return leadFormCampaigns[0];
      }
    }

    return undefined;
  };

  const sampleMap = new Map<string, CampaignCrmLeadSummary[]>();
  const matchedQualityInputsMap = new Map<string, LeadQualityLeadInput[]>();
  const matchedWonLeadIds = new Map<string, Set<string>>();
  for (const camp of enriched) {
    sampleMap.set(camp.campaign_id, []);
    matchedQualityInputsMap.set(camp.campaign_id, []);
    matchedWonLeadIds.set(camp.campaign_id, new Set<string>());
  }

  for (const lead of crmLeadsList || []) {
    const match = findMatchingCampaign(lead);
    if (match) {
      match.crm_leads = (match.crm_leads || 0) + 1;
      const stageBucket = classifyLeadPipelineStage(lead.status);
      const list = sampleMap.get(match.campaign_id)!;
      list.push({
        id: lead.id,
        name: lead.name || 'Lead sin nombre',
        company_name: lead.company_name || null,
        status: lead.status,
        amount: round2(lead.amount),
        created_date: lead.created_date,
        is_won: Boolean(lead.is_won),
        stage_bucket: stageBucket,
        phone: lead.phone || null,
        lost_notes: lead.lost_notes || null,
      });
      matchedQualityInputsMap.get(match.campaign_id)!.push({
        id: lead.id,
        name: lead.name || 'Lead sin nombre',
        company_name: lead.company_name || null,
        phone: lead.phone || null,
        status: lead.status,
        amount: round2(lead.amount),
        value: Number(lead.value) || 0,
        created_date: lead.created_date,
        campaign_label: lead.campaign_label || lead.ad_name || null,
        lost_notes: lead.lost_notes || null,
        is_won: Boolean(lead.is_won),
      });
      if (lead.is_won) {
        const wonIds = matchedWonLeadIds.get(match.campaign_id)!;
        if (!wonIds.has(lead.id)) {
          wonIds.add(lead.id);
          match.crm_won_deals = (match.crm_won_deals || 0) + 1;
          match.crm_won_amount = round2((match.crm_won_amount || 0) + (Number(lead.amount) || 0));
        }
      }
    } else if (lead.is_meta_or_social || lead.is_meta_ads || lead.campaign_label) {
      unattributedLeads++;
    }
  }

  for (const won of wonItemsList || []) {
    const match = findMatchingCampaign(won);
    if (match) {
      const wonIds = matchedWonLeadIds.get(match.campaign_id)!;
      if (!wonIds.has(won.id)) {
        wonIds.add(won.id);
        match.crm_won_deals = (match.crm_won_deals || 0) + 1;
        match.crm_won_amount = round2((match.crm_won_amount || 0) + (Number(won.amount) || 0));
        const list = sampleMap.get(match.campaign_id)!;
        const existingIdx = list.findIndex((item) => item.id === won.id);
        if (existingIdx >= 0) {
          list[existingIdx].is_won = true;
          list[existingIdx].stage_bucket = 'won';
          list[existingIdx].amount = round2(won.amount);
        } else {
          list.push({
            id: won.id,
            name: won.name || 'Lead sin nombre',
            company_name: won.company_name || null,
            status: won.status,
            amount: round2(won.amount),
            created_date: won.won_date || won.created_date || '',
            is_won: true,
            stage_bucket: 'won',
          });
        }
      }
    } else if (won.is_meta_source || won.is_meta_ads || won.campaign_label) {
      unattributedWonDeals++;
      unattributedWonAmount = round2(unattributedWonAmount + (Number(won.amount) || 0));
    }
  }

  for (const camp of enriched) {
    if (camp.spend > 0 && (camp.crm_won_amount || 0) > 0) {
      camp.roas = round2((camp.crm_won_amount || 0) / camp.spend);
    }
    const qInputs = matchedQualityInputsMap.get(camp.campaign_id) || [];
    const quality = computeLeadQualityBreakdown(qInputs, {
      leadSpend: camp.spend,
      baseCpl: camp.meta_leads > 0 ? camp.cpl : camp.spend / Math.max(1, camp.crm_leads || 1),
    });
    camp.crm_valid_leads = quality.valid_leads;
    camp.crm_erroneous_leads = quality.erroneous_leads;
    camp.crm_erroneous_rate_pct = quality.erroneous_rate_pct;
    camp.crm_open_leads = quality.open_leads;
    camp.crm_uncontacted_leads = quality.uncontacted_leads;
    camp.crm_active_pipeline_leads = quality.active_pipeline_leads;
    camp.crm_open_pipeline_amount = quality.open_pipeline_amount;
    camp.crm_lost_leads = quality.lost_leads;
    camp.crm_close_rate_pct = quality.close_rate_total_pct;
    camp.crm_close_rate_valid_pct = quality.close_rate_valid_pct;
    camp.effective_valid_cpl = quality.effective_valid_cpl;
    camp.estimated_erroneous_spend = quality.estimated_erroneous_spend;

    const list = sampleMap.get(camp.campaign_id) || [];
    const rankBucket = (item: CampaignCrmLeadSummary): number => {
      if (item.is_won) return 0;
      if (item.stage_bucket === 'erroneous') return 1;
      if (item.stage_bucket === 'active_pipeline') return 2;
      if (item.stage_bucket === 'uncontacted') return 3;
      return 4;
    };
    list.sort((a, b) => {
      const ra = rankBucket(a);
      const rb = rankBucket(b);
      if (ra !== rb) return ra - rb;
      return String(b.created_date).localeCompare(String(a.created_date));
    });
    camp.crm_leads_sample = list.slice(0, 60);
  }

  // Average CPL across lead campaigns for benchmarking
  const leadCamps = enriched.filter((c) => c.meta_leads > 0 && c.spend > 0);
  const totalLeadSpend = leadCamps.reduce((acc, c) => acc + c.spend, 0);
  const totalMetaLeads = leadCamps.reduce((acc, c) => acc + c.meta_leads, 0);
  const avgCpl = totalMetaLeads > 0 ? totalLeadSpend / totalMetaLeads : 0;

  // Deterministic performance notes
  for (const camp of enriched) {
    if ((camp.frequency || 0) >= 3.0) {
      camp.performance_badge = 'attention';
      camp.insight_note = `Frecuencia alta (${camp.frequency}x) — conviene rotar creativo`;
    } else if (camp.spend >= 30 && (camp.results || 0) === 0) {
      camp.performance_badge = 'attention';
      camp.insight_note = 'Gasto sin resultados registrados en el período';
    } else if (camp.meta_leads > 0 && avgCpl > 0 && camp.cpl <= avgCpl * 0.85 && leadCamps.length >= 2) {
      const pctCheaper = Math.round(((avgCpl - camp.cpl) / avgCpl) * 100);
      camp.performance_badge = 'efficient';
      camp.insight_note = `CPL ${pctCheaper}% más barato que el promedio`;
    }
  }

  // Select Winner Campaign
  let winner: CampaignWinnerSummary | null = null;
  const campsWithSales = enriched.filter((c) => (c.crm_won_amount || 0) > 0 && c.spend > 0);

  if (campsWithSales.length > 0) {
    const best = [...campsWithSales].sort((a, b) => {
      const roasDiff = (b.roas || 0) - (a.roas || 0);
      if (Math.abs(roasDiff) > 0.05) return roasDiff;
      return (b.crm_won_amount || 0) - (a.crm_won_amount || 0);
    })[0];
    const parts = [
      `ROAS ${best.roas}x con ${best.crm_won_deals} venta(s) CRM ($${(best.crm_won_amount || 0).toFixed(2)})`,
    ];
    if (best.meta_leads > 0) parts.push(`CPL $${best.cpl.toFixed(2)}`);
    winner = {
      campaign_id: best.campaign_id,
      campaign_name: best.campaign_name,
      headline_metric: `${best.roas}x ROAS`,
      reason: parts.join(' · '),
      secondary_note: best.meta_leads > 0 ? `${best.meta_leads} leads Meta · $${best.spend.toFixed(2)} gastado` : undefined,
    };
    best.performance_badge = 'top';
    best.insight_note = winner.reason;
  } else if (leadCamps.length > 0) {
    const multiLead = leadCamps.filter((c) => c.meta_leads >= 2);
    const pool = multiLead.length > 0 ? multiLead : leadCamps;
    const best = [...pool].sort((a, b) => a.cpl - b.cpl || b.meta_leads - a.meta_leads)[0];
    let reason = `${best.meta_leads} leads a $${best.cpl.toFixed(2)} por lead`;
    if (leadCamps.length >= 2 && avgCpl > 0 && best.cpl < avgCpl) {
      const pctCheaper = Math.round(((avgCpl - best.cpl) / avgCpl) * 100);
      reason = `CPL $${best.cpl.toFixed(2)}, ${pctCheaper}% más barato que el promedio · ${best.meta_leads} leads`;
    } else if ((best.crm_leads || 0) > 0) {
      reason += ` · ${best.crm_leads} en el CRM`;
    }
    winner = {
      campaign_id: best.campaign_id,
      campaign_name: best.campaign_name,
      headline_metric: `$${best.cpl.toFixed(2)} / lead`,
      reason,
      secondary_note: `$${best.spend.toFixed(2)} invertidos`,
    };
    best.performance_badge = 'top';
    best.insight_note = reason;
  } else {
    const withResults = enriched.filter((c) => (c.results || 0) > 0 && c.spend > 0);
    if (withResults.length > 0) {
      const best = [...withResults].sort(
        (a, b) => (a.cost_per_result || Infinity) - (b.cost_per_result || Infinity) || (b.results || 0) - (a.results || 0),
      )[0];
      const costStr = `$${(best.cost_per_result || 0).toFixed(2)}`;
      const unitLabel = best.result_type === 'reach' ? 'por 1,000 alcance' : 'por resultado';
      winner = {
        campaign_id: best.campaign_id,
        campaign_name: best.campaign_name,
        headline_metric: `${costStr} ${unitLabel}`,
        reason: `${(best.results || 0).toLocaleString()} ${best.result_label || 'resultados'} al mejor costo unitario ($${best.spend.toFixed(2)} gastado)`,
      };
      best.performance_badge = 'top';
      best.insight_note = winner.reason;
    }
  }

  return {
    campaigns: enriched,
    winner,
    unattributed_crm: {
      leads: unattributedLeads,
      won_deals: unattributedWonDeals,
      won_amount: round2(unattributedWonAmount),
    },
  };
}

export interface MetaCampaignHealthAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  type:
    | 'no_active_campaigns'
    | 'ending_soon'
    | 'creative_fatigue'
    | 'lifetime_end_rush'
    | 'daily_overspend'
    | 'high_cpl_spike'
    | 'delivery_issue'
    | 'active_no_delivery';
  title: string;
  description: string;
  campaign_id?: string;
  campaign_name?: string;
  cta_label: string;
}

export function computeCampaignHealthAlerts(
  campaigns: Array<{
    campaign_id: string;
    campaign_name: string;
    normalized_status?: string;
    objective?: string | null;
    result_type?: string;
    days_left?: number | null;
    frequency?: number | null;
    spend?: number;
    daily_budget?: number | null;
    lifetime_budget?: number | null;
    crm_promised_daily_budget?: number | null;
    today_spend?: number;
    today_leads?: number;
    today_cpl?: number;
    lifetime_remaining_usd?: number | null;
    start_time?: string | null;
    delivery_issues?: CampaignDeliveryIssue[];
    ads_total?: number;
    ads_active?: number;
  }>,
  opts?: { maxCplUsd?: number; minSpendForCplUsd?: number; dailyTolerancePct?: number; now?: Date },
): MetaCampaignHealthAlert[] {
  const alerts: MetaCampaignHealthAlert[] = [];
  if (!Array.isArray(campaigns) || campaigns.length === 0) return alerts;

  const maxCplUsd = Number(opts?.maxCplUsd) > 0 ? Number(opts!.maxCplUsd) : 18;
  const minSpendForCpl = Number(opts?.minSpendForCplUsd) > 0 ? Number(opts!.minSpendForCplUsd) : 20;
  const tolPct = Number(opts?.dailyTolerancePct) >= 105 ? Number(opts!.dailyTolerancePct) : 120;

  const activeCampaigns = campaigns.filter((c) => c.normalized_status === 'active');
  if (activeCampaigns.length === 0) {
    alerts.push({
      id: 'no_active_campaigns',
      severity: 'critical',
      type: 'no_active_campaigns',
      title: 'Sin campañas activas en este momento',
      description:
        'Actualmente tienes 0 campañas activas generando prospectos. Crea una campaña nueva ($5/día · Siempre activa) para no cortar el flujo de leads.',
      campaign_id: campaigns[0]?.campaign_id,
      campaign_name: campaigns[0]?.campaign_name,
      cta_label: 'Crear campaña',
    });
  }

  for (const camp of activeCampaigns) {
    const todaySpend = Number(camp.today_spend) || 0;
    const todayLeads = Number(camp.today_leads) || 0;

    const issues = Array.isArray(camp.delivery_issues) ? camp.delivery_issues : [];
    const criticalIssues = issues.filter((i) => i.severity === 'critical');
    if (issues.length > 0) {
      const top = criticalIssues[0] || issues[0];
      const levelLabel = top.level === 'ad' ? 'Anuncio' : top.level === 'adset' ? 'Conjunto' : 'Campaña';
      alerts.push({
        id: `delivery_${camp.campaign_id}`,
        severity: criticalIssues.length > 0 ? 'critical' : 'warning',
        type: 'delivery_issue',
        title:
          criticalIssues.length > 0
            ? `${criticalIssues.length} problema(s) de entrega en Meta: ${camp.campaign_name}`
            : `En revisión de Meta: ${camp.campaign_name}`,
        description: `${levelLabel} "${top.name}": ${top.message}`,
        campaign_id: camp.campaign_id,
        campaign_name: camp.campaign_name,
        cta_label: 'Ver detalle',
      });
    }

    const nowMs = (opts?.now || new Date()).getTime();
    const startMs = camp.start_time ? Date.parse(String(camp.start_time)) : NaN;
    const runningOver24h = !Number.isFinite(startMs) || nowMs - startMs >= 24 * 3600_000;
    const hasNoActiveAds = typeof camp.ads_total === 'number' && camp.ads_total > 0 && (camp.ads_active ?? 0) === 0;
    if ((Number(camp.spend) || 0) === 0 && todaySpend === 0 && (runningOver24h || hasNoActiveAds) && issues.length === 0) {
      alerts.push({
        id: `no_delivery_${camp.campaign_id}`,
        severity: 'warning',
        type: 'active_no_delivery',
        title: `Activa pero sin gastar ($0): ${camp.campaign_name}`,
        description: hasNoActiveAds
          ? 'La campaña está encendida pero ninguno de sus anuncios está activo. Activa un anuncio o pausa la campaña.'
          : 'La campaña está encendida en Meta pero no ha entregado anuncios en este período. Revisa públicos, puja o anuncios.',
        campaign_id: camp.campaign_id,
        campaign_name: camp.campaign_name,
        cta_label: 'Ver detalle',
      });
    }
    const todayCpl = todayLeads > 0 ? todaySpend / todayLeads : Number(camp.today_cpl) || 0;
    const dailyCap =
      camp.crm_promised_daily_budget && camp.crm_promised_daily_budget > 0 && camp.daily_budget && camp.daily_budget > 0
        ? Math.min(camp.crm_promised_daily_budget, camp.daily_budget)
        : camp.daily_budget && camp.daily_budget > 0
          ? camp.daily_budget
          : camp.crm_promised_daily_budget && camp.crm_promised_daily_budget > 0
            ? camp.crm_promised_daily_budget
            : null;

    if (dailyCap && dailyCap > 0 && todaySpend > Math.max(dailyCap * (tolPct / 100), dailyCap + 1.5)) {
      alerts.push({
        id: `overspend_${camp.campaign_id}`,
        severity: 'critical',
        type: 'daily_overspend',
        title: `Sobregasto hoy ($${todaySpend.toFixed(2)} vs $${dailyCap.toFixed(2)}/día): ${camp.campaign_name}`,
        description:
          'El gasto de hoy ya superó el presupuesto diario configurado. Pausa o revisa los conjuntos de anuncios en Meta.',
        campaign_id: camp.campaign_id,
        campaign_name: camp.campaign_name,
        cta_label: 'Pausar campaña',
      });
    }

    if (
      camp.lifetime_budget &&
      camp.lifetime_budget > 0 &&
      typeof camp.days_left === 'number' &&
      camp.days_left >= 0 &&
      camp.days_left <= 2 &&
      (todaySpend >= 25 || (camp.lifetime_remaining_usd ?? 0) >= 35)
    ) {
      alerts.push({
        id: `lifetime_rush_${camp.campaign_id}`,
        severity: 'critical',
        type: 'lifetime_end_rush',
        title: `Riesgo de quemado final (${camp.days_left}d): ${camp.campaign_name}`,
        description: `Presupuesto total de $${camp.lifetime_budget.toFixed(2)} entrando en cierre (hoy lleva $${todaySpend.toFixed(2)}). Meta acelera el saldo restante y dispara el CPL.`,
        campaign_id: camp.campaign_id,
        campaign_name: camp.campaign_name,
        cta_label: 'Pausar campaña',
      });
    }

    const obj = String(camp.objective || '').toUpperCase();
    const isLeads = obj === 'OUTCOME_LEADS' || obj === 'LEAD_GENERATION' || camp.result_type === 'leads';
    if (isLeads && todaySpend >= minSpendForCpl) {
      if (todayLeads === 0 || todayCpl > maxCplUsd) {
        alerts.push({
          id: `high_cpl_${camp.campaign_id}`,
          severity: todaySpend >= minSpendForCpl * 1.5 ? 'critical' : 'warning',
          type: 'high_cpl_spike',
          title:
            todayLeads === 0
              ? `Gasto hoy $${todaySpend.toFixed(2)} con 0 leads: ${camp.campaign_name}`
              : `CPL disparado hoy ($${todayCpl.toFixed(2)} > $${maxCplUsd.toFixed(2)}): ${camp.campaign_name}`,
          description: `Lleva $${todaySpend.toFixed(2)} gastados hoy con ${todayLeads} lead(s). Conviene pausar o cambiar a campaña diaria fija de $5/día.`,
          campaign_id: camp.campaign_id,
          campaign_name: camp.campaign_name,
          cta_label: 'Pausar campaña',
        });
      }
    }

    if (typeof camp.days_left === 'number' && camp.days_left >= 0 && camp.days_left <= 3) {
      alerts.push({
        id: `ending_${camp.campaign_id}`,
        severity: 'warning',
        type: 'ending_soon',
        title:
          camp.days_left === 0
            ? `Termina hoy: ${camp.campaign_name}`
            : `Termina en ${camp.days_left} día${camp.days_left === 1 ? '' : 's'}: ${camp.campaign_name}`,
        description:
          'Programa el relevo antes de que finalice para mantener el aprendizaje de Meta y evitar quedarte en 0.',
        campaign_id: camp.campaign_id,
        campaign_name: camp.campaign_name,
        cta_label: 'Programar relevo',
      });
    }
  }

  const fatiguePool = activeCampaigns.length > 0 ? activeCampaigns : campaigns;
  for (const camp of fatiguePool) {
    const freq = Number(camp.frequency) || 0;
    if ((Number(camp.spend) || 0) > 0 && freq >= 2.5) {
      alerts.push({
        id: `fatigue_${camp.campaign_id}`,
        severity: 'warning',
        type: 'creative_fatigue',
        title: `Fatiga de anuncio (${freq.toFixed(2)}x): ${camp.campaign_name}`,
        description:
          'La misma persona ya vio este anuncio más de 2.5 veces. Conviene rotar imagen o video para que no suba el costo por lead.',
        campaign_id: camp.campaign_id,
        campaign_name: camp.campaign_name,
        cta_label: 'Crear relevo',
      });
    }
  }

  return alerts;
}

export function isSharedBudgetCampaignRisky(
  campaign: {
    status?: string | null;
    effective_status?: string | null;
    stop_time?: string | null;
    daily_budget_usd?: number | null;
    lifetime_budget_usd?: number | null;
    adsets?: Array<{
      status?: string | null;
      effective_status?: string | null;
      end_time?: string | null;
      daily_budget_usd?: number | null;
      lifetime_budget_usd?: number | null;
    }>;
  },
  nowMs = Date.now(),
): { risky: boolean; reason: string | null } {
  const eff = String(campaign.effective_status || campaign.status || '').toUpperCase();
  if (eff !== 'ACTIVE') {
    return { risky: true, reason: 'La campaña está pausada o inactiva en Meta.' };
  }

  const checkStop = (iso?: string | null): number | null => {
    if (!iso) return null;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return null;
    return (ms - nowMs) / 3600000;
  };

  const hoursLeftCamp = checkStop(campaign.stop_time);
  if (hoursLeftCamp !== null && hoursLeftCamp <= 48) {
    return {
      risky: true,
      reason:
        hoursLeftCamp <= 0
          ? 'La campaña ya venció.'
          : `La campaña vence en ${Math.max(1, Math.round(hoursLeftCamp))}h; Meta aceleraría el gasto restante.`,
    };
  }

  const adsets = Array.isArray(campaign.adsets) ? campaign.adsets : [];
  const activeAdSets = adsets.filter((a) => String(a.effective_status || a.status || '').toUpperCase() === 'ACTIVE');
  const targetAdSets = activeAdSets.length > 0 ? activeAdSets : adsets;

  for (const as of targetAdSets) {
    const hLeft = checkStop(as.end_time);
    const hasLifetime = (Number(as.lifetime_budget_usd) || 0) > 0 || (Number(campaign.lifetime_budget_usd) || 0) > 0;
    if (hLeft !== null && hLeft <= (hasLifetime ? 72 : 48)) {
      return {
        risky: true,
        reason: hasLifetime
          ? 'Usa presupuesto total (lifetime) próximo a vencer — riesgo de quemado rápido.'
          : 'Un conjunto vence en menos de 48 horas.',
      };
    }
  }

  return { risky: false, reason: null };
}

export interface MetaAdsGuardrailRuleLike {
  enabled: boolean;
  max_daily_spend_usd?: number | null;
  daily_budget_tolerance_pct?: number | null;
  max_cpl_usd?: number | null;
  min_spend_for_cpl_usd?: number | null;
  block_lifetime_end_rush?: boolean | null;
  lifetime_rush_daily_cap_usd?: number | null;
  auto_pause_enabled?: boolean | null;
}

export interface GuardrailEvaluationInput {
  campaign_id: string;
  campaign_name: string;
  objective?: string | null;
  effective_status?: string | null;
  daily_budget?: number | null;
  lifetime_budget?: number | null;
  crm_promised_daily_budget?: number | null;
  days_left?: number | null;
  today_spend: number;
  today_leads: number;
}

export type GuardrailRuleTriggered =
  | 'daily_overspend'
  | 'max_daily_spend'
  | 'lifetime_end_rush'
  | 'zero_leads_high_spend'
  | 'high_cpl';

export interface GuardrailEvaluationResult {
  triggered: boolean;
  rule_triggered: GuardrailRuleTriggered | null;
  severity: 'warning' | 'critical';
  threshold_usd: number | null;
  reason: string | null;
  today_cpl: number | null;
}

export function evaluateCampaignGuardrails(
  input: GuardrailEvaluationInput,
  rule: MetaAdsGuardrailRuleLike,
): GuardrailEvaluationResult {
  const spend = round2(Number(input.today_spend) || 0);
  const leads = Math.max(0, Math.round(Number(input.today_leads) || 0));
  const todayCpl = leads > 0 ? round2(spend / leads) : null;

  if (!rule.enabled) {
    return { triggered: false, rule_triggered: null, severity: 'warning', threshold_usd: null, reason: null, today_cpl: todayCpl };
  }

  const eff = String(input.effective_status || '').toUpperCase();
  if (eff && eff !== 'ACTIVE') {
    return { triggered: false, rule_triggered: null, severity: 'warning', threshold_usd: null, reason: null, today_cpl: todayCpl };
  }

  const dailyBudget = Number(input.daily_budget) > 0 ? Number(input.daily_budget) : null;
  const promised = Number(input.crm_promised_daily_budget) > 0 ? Number(input.crm_promised_daily_budget) : null;
  const effectiveCap =
    dailyBudget && promised ? Math.min(dailyBudget, promised) : dailyBudget ?? promised ?? null;
  const tolPct = Number(rule.daily_budget_tolerance_pct) >= 105 ? Number(rule.daily_budget_tolerance_pct) : 120;

  if (effectiveCap && effectiveCap > 0) {
    const allowedMax = round2(Math.max(effectiveCap * (tolPct / 100), effectiveCap + 1.5));
    if (spend > allowedMax) {
      return {
        triggered: true,
        rule_triggered: 'daily_overspend',
        severity: 'critical',
        threshold_usd: allowedMax,
        reason: `Gasto hoy ($${spend.toFixed(2)}) superó el límite de $${allowedMax.toFixed(2)} (${tolPct}% de $${effectiveCap.toFixed(2)}/día).`,
        today_cpl: todayCpl,
      };
    }
  }

  const maxDaily = Number(rule.max_daily_spend_usd);
  if (Number.isFinite(maxDaily) && maxDaily > 0 && spend >= maxDaily) {
    return {
      triggered: true,
      rule_triggered: 'max_daily_spend',
      severity: 'critical',
      threshold_usd: round2(maxDaily),
      reason: `Gasto hoy ($${spend.toFixed(2)}) alcanzó el tope diario máximo de $${maxDaily.toFixed(2)}.`,
      today_cpl: todayCpl,
    };
  }

  const lifetimeBudget = Number(input.lifetime_budget) > 0 ? Number(input.lifetime_budget) : null;
  const rushCap = Number(rule.lifetime_rush_daily_cap_usd) > 0 ? Number(rule.lifetime_rush_daily_cap_usd) : 35;
  if (
    rule.block_lifetime_end_rush !== false &&
    lifetimeBudget &&
    typeof input.days_left === 'number' &&
    input.days_left >= 0 &&
    input.days_left <= 1 &&
    spend >= rushCap
  ) {
    return {
      triggered: true,
      rule_triggered: 'lifetime_end_rush',
      severity: 'critical',
      threshold_usd: round2(rushCap),
      reason: `Campaña con presupuesto total ($${lifetimeBudget.toFixed(2)}) en último día gastó $${spend.toFixed(2)} (tope $${rushCap.toFixed(2)}).`,
      today_cpl: todayCpl,
    };
  }

  const obj = String(input.objective || '').toUpperCase();
  const isLeadsCampaign = obj === 'OUTCOME_LEADS' || obj === 'LEAD_GENERATION' || obj === '';
  const maxCpl = Number(rule.max_cpl_usd) > 0 ? Number(rule.max_cpl_usd) : 18;
  const minSpendForCpl = Number(rule.min_spend_for_cpl_usd) > 0 ? Number(rule.min_spend_for_cpl_usd) : 20;

  if (isLeadsCampaign) {
    const zeroLeadsFloor = round2(Math.max(minSpendForCpl, maxCpl));
    if (leads === 0 && spend >= zeroLeadsFloor) {
      return {
        triggered: true,
        rule_triggered: 'zero_leads_high_spend',
        severity: 'critical',
        threshold_usd: zeroLeadsFloor,
        reason: `Lleva $${spend.toFixed(2)} gastados hoy sin ningún lead registrado (límite $${zeroLeadsFloor.toFixed(2)}).`,
        today_cpl: null,
      };
    }
    if (leads > 0 && spend >= minSpendForCpl && todayCpl !== null && todayCpl > maxCpl) {
      return {
        triggered: true,
        rule_triggered: 'high_cpl',
        severity: 'critical',
        threshold_usd: round2(maxCpl),
        reason: `CPL de hoy ($${todayCpl.toFixed(2)} con ${leads} lead${leads === 1 ? '' : 's'}) superó el tope de $${maxCpl.toFixed(2)}/lead.`,
        today_cpl: todayCpl,
      };
    }
  }

  return { triggered: false, rule_triggered: null, severity: 'warning', threshold_usd: null, reason: null, today_cpl: todayCpl };
}

export function buildStandardizedCampaignName(
  brandOrProduct: string,
  objective: 'OUTCOME_LEADS' | 'OUTCOME_ENGAGEMENT' | string,
  mode: 'always_on' | 'scheduled_relay',
  countryCode = 'SV',
): string {
  const slug = String(brandOrProduct || 'CRM')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18) || 'CRM';
  const objTag = objective === 'OUTCOME_ENGAGEMENT' ? 'CRECIMIENTO' : 'LEADS';
  const modeTag = mode === 'always_on' ? 'ALWAYS_ON' : 'RELEVO';
  const country = String(countryCode || 'SV')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4) || 'SV';
  return `${slug}_${objTag}_${modeTag}_${country}`;
}

export interface MetaLeadFormQuestionSummary {
  kind: 'standard' | 'custom';
  type: string;
  key: string;
  label: string;
  crm_target: string;
  options?: string[];
}

export interface ExtractedLeadFormOption {
  id: string;
  name: string;
  status: string;
  leads_count?: number;
  source?: 'page_api' | 'ad_creative' | 'crm_history';
  origin?: 'crm_created' | 'meta_existing';
  questions?: MetaLeadFormQuestionSummary[];
}

const STANDARD_META_QUESTION_MAP: Record<string, { label: string; crm_target: string }> = {
  FULL_NAME: { label: 'Nombre completo', crm_target: 'Nombre' },
  FIRST_NAME: { label: 'Nombre', crm_target: 'Nombre' },
  LAST_NAME: { label: 'Apellido', crm_target: 'Nombre' },
  PHONE: { label: 'WhatsApp / Teléfono', crm_target: 'WhatsApp' },
  PHONE_NUMBER: { label: 'WhatsApp / Teléfono', crm_target: 'WhatsApp' },
  EMAIL: { label: 'Correo electrónico', crm_target: 'Email' },
  WORK_EMAIL: { label: 'Correo laboral', crm_target: 'Email' },
  COMPANY_NAME: { label: 'Empresa o negocio', crm_target: 'Empresa' },
  JOB_TITLE: { label: 'Cargo o puesto', crm_target: 'Cargo' },
  CITY: { label: 'Ciudad / Depto.', crm_target: 'Ciudad' },
};

function inferCustomQuestionCrmTarget(rawKey: string, rawLabel: string): string {
  const txt = `${rawKey} ${rawLabel}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/rubro|industria|sector|giro/.test(txt)) return 'Industria';
  if (/factura|documento|volumen|empleados|tamano/.test(txt)) return 'Facturas Anuales';
  if (/gestion|metodo|operaciones|sistema actual|llevas actualmente/.test(txt)) return 'Gestión Actual';
  if (/mejorar|punto_de_mejora|area|dolor|necesidad|problema/.test(txt)) return 'Dolor + IA';
  if (/urgencia|cuando|plazo|implementar/.test(txt)) return 'Prioridad IA';
  if (/proyecto|lotific/.test(txt)) return 'Proyectos SIPLE';
  if (/comentario|nota|algo mas|detalle/.test(txt)) return 'Notas CRM';
  return 'Diagnóstico CRM';
}

export function normalizeMetaFormQuestions(
  rawQuestions?: any[] | null,
): MetaLeadFormQuestionSummary[] {
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) return [];
  const out: MetaLeadFormQuestionSummary[] = [];

  for (const q of rawQuestions) {
    if (!q || typeof q !== 'object') continue;
    const rawType = String(q.type || '').toUpperCase().trim();
    const rawKey = String(q.key || '').trim();
    const rawLabel = String(q.label || '').trim();

    const stdMeta = STANDARD_META_QUESTION_MAP[rawType];
    if (stdMeta) {
      out.push({
        kind: 'standard',
        type: rawType === 'PHONE_NUMBER' ? 'PHONE' : rawType,
        key: rawKey || rawType.toLowerCase(),
        label: stdMeta.label,
        crm_target: stdMeta.crm_target,
      });
      continue;
    }

    const options = Array.isArray(q.options)
      ? q.options
          .map((o: any) =>
            typeof o === 'string'
              ? o.trim()
              : String(o?.value || o?.label || '').trim(),
          )
          .filter(Boolean)
      : [];

    const label = rawLabel || rawKey || 'Pregunta personalizada';
    out.push({
      kind: 'custom',
      type: rawType || 'CUSTOM',
      key: rawKey || 'custom',
      label,
      crm_target: inferCustomQuestionCrmTarget(rawKey, label),
      ...(options.length > 0 ? { options } : {}),
    });
  }

  return out;
}

export function extractLeadFormsFromAds(ads: any[], targetPageId?: string): ExtractedLeadFormOption[] {
  if (!Array.isArray(ads) || ads.length === 0) return [];

  const cleanTargetPageId = String(targetPageId || '').trim();
  const candidates: Array<{
    id: string;
    contextName: string;
    leadsCount: number;
    matchesPage: boolean;
  }> = [];

  for (const ad of ads) {
    if (!ad || typeof ad !== 'object') continue;
    const creative = ad.creative && typeof ad.creative === 'object' ? ad.creative : null;
    const spec = creative?.object_story_spec && typeof creative.object_story_spec === 'object'
      ? creative.object_story_spec
      : null;
    const specPageId = String(spec?.page_id || '').trim();

    const foundIds: string[] = [];
    if (ad.leadgen_form_id) foundIds.push(String(ad.leadgen_form_id).trim());

    for (const blockKey of ['link_data', 'video_data', 'photo_data', 'template_data']) {
      const formId = spec?.[blockKey]?.call_to_action?.value?.lead_gen_form_id;
      if (formId) foundIds.push(String(formId).trim());
    }

    const assetCtas = creative?.asset_feed_spec?.call_to_actions;
    if (Array.isArray(assetCtas)) {
      for (const cta of assetCtas) {
        const formId = cta?.value?.lead_gen_form_id;
        if (formId) foundIds.push(String(formId).trim());
      }
    }

    const uniqueAdIds = [...new Set(foundIds.filter(Boolean))];
    if (uniqueAdIds.length === 0) continue;

    const adLeads = extractMetaLeadCount(ad?.insights?.data?.[0]?.actions);
    const contextName = String(ad.name || ad.adset?.name || ad.campaign?.name || '').trim();

    for (const id of uniqueAdIds) {
      candidates.push({
        id,
        contextName,
        leadsCount: adLeads,
        matchesPage: Boolean(cleanTargetPageId && specPageId === cleanTargetPageId),
      });
    }
  }

  if (candidates.length === 0) return [];

  const hasPageMatch = Boolean(cleanTargetPageId) && candidates.some((c) => c.matchesPage);
  const filtered = hasPageMatch ? candidates.filter((c) => c.matchesPage) : candidates;

  const grouped = new Map<
    string,
    { id: string; bestContextName: string; bestAdLeads: number; totalLeads: number }
  >();
  for (const item of filtered) {
    const existing = grouped.get(item.id);
    if (!existing) {
      grouped.set(item.id, {
        id: item.id,
        bestContextName: item.contextName,
        bestAdLeads: item.leadsCount,
        totalLeads: item.leadsCount,
      });
    } else {
      existing.totalLeads += item.leadsCount;
      if (
        item.leadsCount > existing.bestAdLeads ||
        (!existing.bestContextName && item.contextName)
      ) {
        existing.bestContextName = item.contextName || existing.bestContextName;
        existing.bestAdLeads = item.leadsCount;
      }
    }
  }

  return [...grouped.values()]
    .sort((a, b) => b.totalLeads - a.totalLeads)
    .map((entry) => {
      const shortContext =
        entry.bestContextName.length > 42
          ? `${entry.bestContextName.slice(0, 39).trimEnd()}...`
          : entry.bestContextName;
      const tail = `(#...${entry.id.slice(-6)})`;
      const name = shortContext ? `${shortContext} ${tail}` : `Formulario activo ${tail}`;
      return {
        id: entry.id,
        name,
        status: 'ACTIVE',
        ...(entry.totalLeads > 0 ? { leads_count: entry.totalLeads } : {}),
        source: 'ad_creative' as const,
      };
    });
}

export interface MetaAdPerformanceDigest {
  name: string;
  campaign_name: string;
  status: string;
  spend: number;
  leads: number;
  cpl: number | null;
  ctr: number;
  frequency: number;
  headline: string;
  primary_text: string;
  fatigued: boolean;
}

export interface AiCampaignDataContext {
  brand_name: string;
  page_name: string;
  country_name: string;
  products: string[];
  total_leads: number;
  won_count: number;
  won_revenue: number;
  avg_ticket: number;
  serious_count: number;
  erroneous_count: number;
  lost_count: number;
  serious_pains: string[];
  serious_roles: string[];
  serious_methods: string[];
  serious_volumes: string[];
  serious_urgencies: string[];
  winning_crm_ads: string[];
  lost_reasons: string[];
  top_meta_ads: MetaAdPerformanceDigest[];
  fatigued_meta_ads: MetaAdPerformanceDigest[];
  account_cpl: number | null;
  avg_ctr: number;
  serious_buyer_profile: string;
}

const COUNTRY_NAME_MAP: Record<string, string> = {
  SV: 'El Salvador',
  GT: 'Guatemala',
  HN: 'Honduras',
  CR: 'Costa Rica',
  US: 'Estados Unidos',
};

function normFieldKey(k: string): string {
  return String(k || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function findStructuredField(
  fields: Record<string, any> | null | undefined,
  patterns: string[],
  notesBlock: string,
  noteLabel?: string,
): string {
  if (fields && typeof fields === 'object') {
    const entries = Object.entries(fields);
    for (const pat of patterns) {
      const target = normFieldKey(pat);
      for (const [k, v] of entries) {
        if (v === undefined || v === null) continue;
        const val = String(v).trim();
        if (!val) continue;
        const nk = normFieldKey(k);
        if (nk === target || nk.includes(target)) return val;
      }
    }
  }
  if (noteLabel && notesBlock) {
    const m = notesBlock.match(new RegExp(`${noteLabel}\\s*:\\s*([^\\n|]+)`, 'i'));
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return '';
}

function addWeightedScore(map: Map<string, number>, rawVal: string, weight: number, maxLen = 90) {
  const val = String(rawVal || '').trim().replace(/\s+/g, ' ');
  if (!val || val.length < 2 || val.length > maxLen) return;
  map.set(val, (map.get(val) || 0) + weight);
}

function topWeightedKeys(map: Map<string, number>, limit = 5): string[] {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([k]) => k);
}

export function buildAiCampaignContext(input: {
  companyName: string;
  pageName?: string;
  countryCode?: string;
  products?: string[];
  leads: any[];
  productMap?: Map<string, string>;
  metaAds?: any[];
}): AiCampaignDataContext {
  const brandName = String(input.companyName || 'Nuestra Empresa').trim() || 'Nuestra Empresa';
  const pageName = String(input.pageName || '').trim() || brandName;
  const code = String(input.countryCode || 'SV').trim().toUpperCase();
  const countryName = COUNTRY_NAME_MAP[code] || 'Latinoamérica';
  const products = (input.products || []).map((p) => String(p || '').trim()).filter(Boolean);
  const leads = Array.isArray(input.leads) ? input.leads : [];
  const productMap = input.productMap instanceof Map ? input.productMap : new Map<string, string>();
  const metaAdsRaw = Array.isArray(input.metaAds) ? input.metaAds : [];

  let wonCount = 0;
  let wonRevenue = 0;
  let seriousCount = 0;
  let erroneousCount = 0;
  let lostCount = 0;

  const painScores = new Map<string, number>();
  const roleScores = new Map<string, number>();
  const methodScores = new Map<string, number>();
  const volumeScores = new Map<string, number>();
  const urgencyScores = new Map<string, number>();
  const adScores = new Map<string, number>();
  const productScores = new Map<string, number>();
  const lostReasonCounts = new Map<string, number>();

  for (const l of leads) {
    if (!l || typeof l !== 'object') continue;
    const stage = classifyLeadPipelineStage(l.status);
    if (stage === 'won') {
      wonCount++;
      wonRevenue += resolveWonDealAmount(l);
    } else if (stage === 'active_pipeline') {
      seriousCount++;
    } else if (stage === 'erroneous') {
      erroneousCount++;
    } else if (stage === 'lost') {
      lostCount++;
    }

    if (stage === 'erroneous' || stage === 'lost') {
      const reason = String(l.lost_notes || '').trim();
      if (reason && reason.length <= 100) {
        lostReasonCounts.set(reason, (lostReasonCounts.get(reason) || 0) + 1);
      }
      continue;
    }

    // Prioritize closed-won (3x) and active serious pipeline (2x) over uncontacted (1x)
    const weight = stage === 'won' ? 3 : stage === 'active_pipeline' ? 2 : 1;
    const fields = l.raw_meta_payload?.fields && typeof l.raw_meta_payload.fields === 'object'
      ? l.raw_meta_payload.fields
      : null;
    const notesBlock = `${l.next_action_notes || ''}\n${l.notes || ''}`;

    const pain = findStructuredField(
      fields,
      ['PUNTO DE MEJORA', 'AREA DE MEJORA', 'NECESIDAD'],
      notesBlock,
      'Punto de Mejora',
    );
    const role = findStructuredField(fields, ['CARGO', 'PUESTO', 'ROL'], notesBlock, 'Cargo');
    const method = findStructuredField(
      fields,
      ['METODO DE GESTION ACTUAL', 'METODO ACTUAL'],
      notesBlock,
      'Método actual',
    );
    const volume = findStructuredField(
      fields,
      ['FACTURAS ANUAL', 'FACTURAS ANUALES'],
      notesBlock,
      'Facturas anuales',
    );
    const urgency = findStructuredField(
      fields,
      ['URGENCIA DE PROYECTO', 'URGENCIA DE PROJECTO', 'URGENCIA', 'PLAZO'],
      notesBlock,
      'Urgencia',
    );
    const convAd =
      String(l.meta_campaign_name || '').trim() ||
      findStructuredField(fields, ['ANUNCIO DE CONVERSION', 'ANUNCIO', 'CAMPAIGN'], notesBlock);

    const linkedProduct = l.interested_product_id ? productMap.get(String(l.interested_product_id)) || '' : '';

    addWeightedScore(painScores, pain, weight, 85);
    addWeightedScore(roleScores, role, weight, 60);
    addWeightedScore(methodScores, method, weight, 70);
    addWeightedScore(volumeScores, volume, weight, 50);
    addWeightedScore(urgencyScores, urgency, weight, 50);
    addWeightedScore(productScores, linkedProduct, weight, 70);
    if (stage === 'won' || stage === 'active_pipeline') {
      addWeightedScore(adScores, convAd, weight, 90);
    }
  }

  const seriousPains = topWeightedKeys(painScores, 4);
  const seriousRoles = topWeightedKeys(roleScores, 4);
  const seriousMethods = topWeightedKeys(methodScores, 3);
  const seriousVolumes = topWeightedKeys(volumeScores, 3);
  const seriousUrgencies = topWeightedKeys(urgencyScores, 3);
  const winningCrmAds = topWeightedKeys(adScores, 4);
  const topLeadProducts = topWeightedKeys(productScores, 3);
  const lostReasons = topWeightedKeys(lostReasonCounts, 4);

  const parsedMetaAds: MetaAdPerformanceDigest[] = [];
  let totalMetaSpend = 0;
  let totalMetaLeads = 0;
  let totalMetaClicks = 0;
  let totalMetaImpressions = 0;

  for (const ad of metaAdsRaw) {
    if (!ad || typeof ad !== 'object') continue;
    const row = ad?.insights?.data?.[0] || null;
    const spend = Number(row?.spend) || 0;
    const impressions = Number(row?.impressions) || 0;
    const clicks = Number(row?.clicks) || 0;
    const frequency = Number(row?.frequency) || 0;
    const ctrVal = Number(row?.ctr) || (impressions > 0 ? (clicks / impressions) * 100 : 0);
    const leadsCount = extractMetaLeadCount(row?.actions);
    const cpl = leadsCount > 0 && spend > 0 ? Number((spend / leadsCount).toFixed(2)) : null;

    totalMetaSpend += spend;
    totalMetaLeads += leadsCount;
    totalMetaClicks += clicks;
    totalMetaImpressions += impressions;

    const creative = ad.creative && typeof ad.creative === 'object' ? ad.creative : null;
    const spec = creative?.object_story_spec && typeof creative.object_story_spec === 'object'
      ? creative.object_story_spec
      : null;
    const linkData = spec?.link_data || {};
    const videoData = spec?.video_data || {};
    const photoData = spec?.photo_data || {};

    const headline = String(
      creative?.title || linkData?.name || videoData?.title || photoData?.name || '',
    ).trim();
    const primaryText = String(
      creative?.body || linkData?.message || videoData?.message || photoData?.message || '',
    ).trim();

    parsedMetaAds.push({
      name: String(ad.name || 'Anuncio Meta').trim(),
      campaign_name: String(ad.campaign?.name || '').trim(),
      status: String(ad.status || 'UNKNOWN').trim(),
      spend: Number(spend.toFixed(2)),
      leads: leadsCount,
      cpl,
      ctr: Number(ctrVal.toFixed(2)),
      frequency: Number(frequency.toFixed(2)),
      headline: headline.slice(0, 120),
      primary_text: primaryText.slice(0, 260),
      fatigued: frequency >= 2.5 && spend > 0,
    });
  }

  const topMetaAds = [...parsedMetaAds]
    .sort((a, b) => {
      if (b.leads !== a.leads) return b.leads - a.leads;
      if (a.cpl !== null && b.cpl !== null) return a.cpl - b.cpl;
      if (a.cpl !== null) return -1;
      if (b.cpl !== null) return 1;
      return b.spend - a.spend;
    })
    .slice(0, 5);

  const fatiguedMetaAds = parsedMetaAds
    .filter((a) => a.fatigued)
    .sort((a, b) => b.frequency - a.frequency)
    .slice(0, 3);

  const avgTicket = wonCount > 0 ? Number((wonRevenue / wonCount).toFixed(2)) : 0;
  const accountCpl = totalMetaLeads > 0 && totalMetaSpend > 0
    ? Number((totalMetaSpend / totalMetaLeads).toFixed(2))
    : null;
  const avgCtr = totalMetaImpressions > 0
    ? Number(((totalMetaClicks / totalMetaImpressions) * 100).toFixed(2))
    : 0;

  const profileParts: string[] = [];
  if (seriousRoles.length > 0) profileParts.push(seriousRoles.slice(0, 2).join(' / '));
  if (seriousPains.length > 0) profileParts.push(`busca resolver ${seriousPains.slice(0, 2).join(' y ')}`);
  const displayProducts = topLeadProducts.length > 0 ? topLeadProducts : products.slice(0, 2);
  if (displayProducts.length > 0) profileParts.push(`en ${displayProducts.slice(0, 2).join(', ')}`);
  if (seriousVolumes.length > 0) profileParts.push(`volumen ${seriousVolumes[0]}`);
  const seriousBuyerProfile =
    profileParts.length > 0
      ? `${pageName} (${countryName}): ${profileParts.join(' · ')}.`
      : `${pageName} (${countryName}): ${wonCount} cierre(s) y ${seriousCount} prospecto(s) serios activos en seguimiento.`;

  return {
    brand_name: brandName,
    page_name: pageName,
    country_name: countryName,
    products: products.length > 0 ? products : topLeadProducts,
    total_leads: leads.length,
    won_count: wonCount,
    won_revenue: Number(wonRevenue.toFixed(2)),
    avg_ticket: avgTicket,
    serious_count: seriousCount,
    erroneous_count: erroneousCount,
    lost_count: lostCount,
    serious_pains: seriousPains,
    serious_roles: seriousRoles,
    serious_methods: seriousMethods,
    serious_volumes: seriousVolumes,
    serious_urgencies: seriousUrgencies,
    winning_crm_ads: winningCrmAds,
    lost_reasons: lostReasons,
    top_meta_ads: topMetaAds,
    fatigued_meta_ads: fatiguedMetaAds,
    account_cpl: accountCpl,
    avg_ctr: avgCtr,
    serious_buyer_profile: seriousBuyerProfile,
  };
}

export function isMetaLeadgenTosError(errObj: any): boolean {
  if (!errObj || typeof errObj !== 'object') return false;
  const subcode = Number(errObj?.error_subcode);
  if ([1487390, 1815195, 1885316].includes(subcode)) return true;
  const combined = [errObj?.error_user_msg, errObj?.error_user_title, errObj?.message]
    .filter((v) => typeof v === 'string' && v.trim())
    .join(' ');
  return /leadgen.*tos|terms of service|lead.*generation.*(?:tos|terms)|condiciones del servicio.*clientes potenciales|aceptar las condiciones.*clientes potenciales/i.test(
    combined,
  );
}

export function isMetaScheduleExpired(
  endTime?: string | null,
  effectiveStatus?: string | null,
  nowMs = Date.now(),
): boolean {
  const eff = String(effectiveStatus || '').toUpperCase().trim();
  if (eff === 'COMPLETED' || eff === 'ARCHIVED' || eff === 'DELETED') {
    return true;
  }
  const cleanEnd = String(endTime || '').trim();
  if (cleanEnd) {
    const parsedEnd = Date.parse(cleanEnd);
    if (Number.isFinite(parsedEnd) && parsedEnd <= nowMs) {
      return true;
    }
  }
  return false;
}

export function formatMetaGraphError(errObj: any, fallback: string): string {
  const baseMsg = String(
    errObj?.error_user_msg || errObj?.error_user_title || errObj?.message || fallback,
  ).trim() || fallback;
  if (isMetaLeadgenTosError(errObj)) {
    return `${baseMsg} Acepta las condiciones de clientes potenciales para esta página en https://www.facebook.com/legal/leadgen/tos/ y verifica en Business Manager que el Usuario del Sistema tenga asignada esta página.`;
  }
  return baseMsg;
}

export function parseDataUrlToBase64(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!/^data:image\/[^;]+;base64,/i.test(trimmed)) return null;
  const idx = trimmed.indexOf(',');
  if (idx === -1) return null;
  const payload = trimmed.slice(idx + 1).replace(/\s+/g, '');
  return payload.length > 0 ? payload : null;
}

export interface CleanLibraryMediaItem {
  id: string;
  label: string;
  url: string;
  media_type: 'image' | 'video';
  source: 'chatgpt' | 'planning' | 'ai' | 'studio';
  created_at: string;
}

const LIBRARY_BRAND_STOP_WORDS = new Set([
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
]);

export function normalizeBrandKey(text: unknown): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokenizeBrandName(text: unknown): string[] {
  const clean = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();
  if (!clean) return [];
  return clean.split(' ').filter((t) => t.length >= 3 && !LIBRARY_BRAND_STOP_WORDS.has(t));
}

export function brandsMatchForLibrary(aName: string, bName: string): boolean {
  const aNorm = normalizeBrandKey(aName);
  const bNorm = normalizeBrandKey(bName);
  if (!aNorm || !bNorm) return false;

  if (aNorm.length >= 4 && bNorm.length >= 4) {
    if (bNorm.includes(aNorm) || aNorm.includes(bNorm)) return true;
  }

  const aCompact = aNorm.replace(/\s+/g, '');
  const bCompact = bNorm.replace(/\s+/g, '');
  if (aCompact.length >= 6 && bCompact.length >= 6) {
    if (aCompact.includes(bCompact) || bCompact.includes(aCompact)) return true;
  }

  const aTokens = tokenizeBrandName(aName);
  const bTokens = tokenizeBrandName(bName);
  if (aTokens.length === 0 || bTokens.length === 0) return false;

  const bSet = new Set(bTokens);
  const shared = aTokens.filter((t) => bSet.has(t));

  if (aTokens.length === 1 || bTokens.length === 1) {
    return shared.some((t) => t.length >= 5) || (shared.length >= 1 && aTokens.length === bTokens.length);
  }
  return shared.length >= 2;
}

function escapeRegExpForBrand(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function filterLibraryMediaByPage(input: {
  selectedPageId: string;
  selectedPageName: string;
  socialAccounts: Array<{
    id?: string;
    platform: string;
    account_id?: string | null;
    account_name?: string | null;
    display_name?: string | null;
    metadata?: Record<string, any> | null;
  }>;
  socialPosts: Array<{
    id: string;
    topic?: string | null;
    content_url?: string | null;
    content_type?: string | null;
    source?: string | null;
    target_account_ids?: any;
    editorial_line?: string | null;
    captions?: Record<string, any> | null;
    created_at?: string | null;
  }>;
  aiFlyers: Array<{
    id: string;
    prompt_used?: string | null;
    selected_url?: string | null;
    image_urls?: string[] | null;
    created_at?: string | null;
  }>;
  studioFlyers: Array<{
    id: string;
    name?: string | null;
    thumbnail_url?: string | null;
    created_at?: string | null;
  }>;
}): CleanLibraryMediaItem[] {
  const cleanPageId = String(input.selectedPageId || '').trim();
  const cleanPageName = String(input.selectedPageName || '').trim();
  const selectedNorm = normalizeBrandKey(cleanPageName);
  const selectedCompact = selectedNorm.replace(/\s+/g, '');
  const selectedTokens = tokenizeBrandName(cleanPageName);

  const publishableAccounts = (input.socialAccounts || []).filter((a) => a && a.platform !== 'meta_ads');
  const matchedAccountIds = new Set<string>();
  if (cleanPageId) matchedAccountIds.add(cleanPageId);

  for (const acc of publishableAccounts) {
    const accId = String(acc.account_id || '').trim();
    const rowId = String(acc.id || '').trim();
    const metaPageId = String(acc.metadata?.page_id || '').trim();
    const accName = String(acc.display_name || acc.account_name || '').trim();

    const isSamePageId = Boolean(
      cleanPageId && (accId === cleanPageId || rowId === cleanPageId || metaPageId === cleanPageId),
    );
    const isSameBrand = Boolean(cleanPageName && accName && brandsMatchForLibrary(cleanPageName, accName));

    if (isSamePageId || isSameBrand) {
      if (accId) matchedAccountIds.add(accId);
      if (rowId) matchedAccountIds.add(rowId);
      if (metaPageId) matchedAccountIds.add(metaPageId);
    }
  }

  const otherBrandEntries: Array<{ norm: string; compact: string }> = [];
  const otherDistinctiveTokens = new Set<string>();
  const selectedTokenSet = new Set(selectedTokens);

  for (const acc of publishableAccounts) {
    const accId = String(acc.account_id || '').trim();
    const rowId = String(acc.id || '').trim();
    const metaPageId = String(acc.metadata?.page_id || '').trim();
    const inMatched =
      (accId && matchedAccountIds.has(accId)) ||
      (rowId && matchedAccountIds.has(rowId)) ||
      (metaPageId && matchedAccountIds.has(metaPageId));
    if (inMatched) continue;

    const rawName = String(acc.display_name || acc.account_name || '').trim();
    if (!rawName) continue;
    if (cleanPageName && brandsMatchForLibrary(cleanPageName, rawName)) continue;

    const norm = normalizeBrandKey(rawName);
    if (norm.length >= 4 && !otherBrandEntries.some((b) => b.norm === norm)) {
      otherBrandEntries.push({ norm, compact: norm.replace(/\s+/g, '') });
    }
    for (const tok of tokenizeBrandName(rawName)) {
      if (tok.length >= 6 && !selectedTokenSet.has(tok)) {
        otherDistinctiveTokens.add(tok);
      }
    }
  }

  const mentionsOtherBrand = (text: string, editorialLine?: string | null): boolean => {
    const norm = normalizeBrandKey(text);
    const compact = norm.replace(/\s+/g, '');
    const edNorm = normalizeBrandKey(editorialLine || '');
    const isPersonalLeanPage = selectedNorm.includes('lean') || selectedNorm.includes('jimmy');

    if (!isPersonalLeanPage) {
      if (norm.includes('ai lean') || compact.includes('ailean')) return true;
      if (edNorm.includes('lean') && (norm.includes('episodio') || norm.includes('lean'))) return true;
    }

    if (!norm) return false;
    for (const other of otherBrandEntries) {
      if (isPersonalLeanPage && (other.norm === 'ai lean' || other.compact === 'ailean')) {
        continue;
      }
      if (other.norm.length >= 5) {
        const rx = new RegExp(`(?:^|\\s)${escapeRegExpForBrand(other.norm)}(?:$|\\s)`);
        if (rx.test(norm) || (other.norm.length >= 6 && norm.includes(other.norm))) {
          return true;
        }
      }
      if (other.compact.length >= 6 && compact.includes(other.compact)) {
        return true;
      }
    }

    const tokens = tokenizeBrandName(text);
    for (const tok of tokens) {
      if (otherDistinctiveTokens.has(tok)) return true;
    }
    return false;
  };

  const matchesSelectedBrandText = (text: string): boolean => {
    if (!cleanPageName) return true;
    const norm = normalizeBrandKey(text);
    if (!norm) return false;
    const compact = norm.replace(/\s+/g, '');
    if (selectedNorm.length >= 4 && norm.includes(selectedNorm)) return true;
    if (selectedCompact.length >= 6 && compact.includes(selectedCompact)) return true;
    if (brandsMatchForLibrary(cleanPageName, text)) return true;
    const primaryToken = selectedTokens.find((t) => t.length >= 4);
    if (primaryToken) {
      const rx = new RegExp(`(?:^|\\s)${escapeRegExpForBrand(primaryToken)}(?:$|\\s)`);
      if (rx.test(norm)) return true;
    }
    return false;
  };

  const rawItems: CleanLibraryMediaItem[] = [];

  for (const row of input.socialPosts || []) {
    const url = String(row?.content_url || '').trim();
    if (!url) continue;

    const captionParts =
      row?.captions && typeof row.captions === 'object'
        ? Object.values(row.captions).filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        : [];
    const postText = [row?.topic || '', ...captionParts].join(' ').trim();
    const targets = Array.isArray(row?.target_account_ids) ? row.target_account_ids : [];

    if (cleanPageId || cleanPageName) {
      if (targets.length > 0) {
        const hasTargetMatch = targets.some((t: any) => {
          const tid = String(t?.account_id || '').trim();
          const tname = String(t?.account_name || '').trim();
          if (tid && matchedAccountIds.has(tid)) return true;
          if (cleanPageName && tname && brandsMatchForLibrary(cleanPageName, tname)) return true;
          return false;
        });
        if (!hasTargetMatch) continue;
        if (mentionsOtherBrand(postText, row?.editorial_line)) continue;
      } else {
        if (mentionsOtherBrand(postText, row?.editorial_line)) continue;
        if (otherBrandEntries.length > 0 && !matchesSelectedBrandText(postText)) continue;
      }
    }

    const mediaType: 'image' | 'video' =
      row?.content_type === 'video' || /\.(mp4|mov|webm)(\?|$)/i.test(url) ? 'video' : 'image';
    const src: 'chatgpt' | 'planning' = row?.source === 'chatgpt' ? 'chatgpt' : 'planning';

    rawItems.push({
      id: `sp_${row.id}`,
      label: String(row?.topic || (src === 'chatgpt' ? 'Creado en ChatGPT' : 'Social Planning')).slice(0, 60),
      url,
      media_type: mediaType,
      source: src,
      created_at: String(row?.created_at || ''),
    });
  }

  for (const f of input.aiFlyers || []) {
    const url = String(f?.selected_url || (Array.isArray(f?.image_urls) ? f.image_urls[0] : '') || '').trim();
    if (!url) continue;
    const labelText = String(f?.prompt_used || 'Flyer IA').trim();
    if (otherBrandEntries.length > 0 && (cleanPageId || cleanPageName)) {
      if (mentionsOtherBrand(labelText) || !matchesSelectedBrandText(labelText)) continue;
    }
    rawItems.push({
      id: `ai_${f.id}`,
      label: labelText.slice(0, 60),
      url,
      media_type: 'image',
      source: 'ai',
      created_at: String(f?.created_at || ''),
    });
  }

  for (const f of input.studioFlyers || []) {
    const url = String(f?.thumbnail_url || '').trim();
    if (!url) continue;
    const labelText = String(f?.name || 'Flyer Studio').trim();
    if (otherBrandEntries.length > 0 && (cleanPageId || cleanPageName)) {
      if (mentionsOtherBrand(labelText) || !matchesSelectedBrandText(labelText)) continue;
    }
    rawItems.push({
      id: `st_${f.id}`,
      label: labelText.slice(0, 60),
      url,
      media_type: 'image',
      source: 'studio',
      created_at: String(f?.created_at || ''),
    });
  }

  return filterCleanLibraryMedia(rawItems);
}

export function filterCleanLibraryMedia(items: CleanLibraryMediaItem[]): CleanLibraryMediaItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const seenUrls = new Set<string>();
  const out: CleanLibraryMediaItem[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const url = String(item.url || '').trim();
    if (!url || /^data:/i.test(url)) continue;
    if (!/^https?:\/\//i.test(url)) continue;
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    out.push({
      ...item,
      url,
      label: String(item.label || 'Creativo').trim().slice(0, 60) || 'Creativo',
    });
    if (out.length >= 24) break;
  }
  return out;
}

export function buildCarouselChildAttachments(input: {
  imageHashes: string[];
  headline: string;
  description?: string;
  ctaType: string;
  ctaLink: string;
  leadFormId?: string;
  destinationUrl: string;
}): Array<Record<string, any>> {
  const hashes = (input.imageHashes || [])
    .map((h) => String(h || '').trim())
    .filter(Boolean)
    .slice(0, 5);
  return hashes.map((image_hash) => ({
    link: input.ctaLink,
    image_hash,
    name: input.headline,
    ...(input.description ? { description: input.description } : {}),
    call_to_action: {
      type: input.ctaType,
      value: input.leadFormId ? { lead_gen_form_id: input.leadFormId } : { link: input.destinationUrl },
    },
  }));
}

export interface MetaLeadFormFieldSpec {
  kind: 'standard' | 'custom';
  meta_type?: 'FULL_NAME' | 'PHONE' | 'EMAIL' | 'COMPANY_NAME' | 'JOB_TITLE' | 'CITY' | string;
  key?: string;
  label?: string;
  options?: string[];
  required?: boolean;
}

const ALLOWED_META_STANDARD_TYPES = new Set([
  'FULL_NAME',
  'PHONE',
  'EMAIL',
  'COMPANY_NAME',
  'JOB_TITLE',
  'CITY',
]);

export function buildMetaLeadFormQuestions(
  fields?: MetaLeadFormFieldSpec[] | null,
  legacyCustomQuestion?: string | null,
  opts?: { strictSelection?: boolean },
): Array<Record<string, any>> {
  const strict = Boolean(opts?.strictSelection);
  const out: Array<Record<string, any>> = strict ? [] : [{ type: 'FULL_NAME' }, { type: 'PHONE' }];
  const seenStandard = new Set<string>(strict ? [] : ['FULL_NAME', 'PHONE']);
  const seenCustomKeys = new Set<string>();

  if (Array.isArray(fields) && fields.length > 0) {
    for (const f of fields) {
      if (!f || typeof f !== 'object') continue;
      if (f.kind === 'standard') {
        const metaType = String(f.meta_type || '').toUpperCase().trim();
        if (!ALLOWED_META_STANDARD_TYPES.has(metaType) || seenStandard.has(metaType)) continue;
        seenStandard.add(metaType);
        out.push({ type: metaType });
        continue;
      }
      if (f.kind === 'custom') {
        const cleanKey = String(f.key || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 48);
        let cleanLabel = String(f.label || '').trim().slice(0, 140);
        if (!cleanKey || !cleanLabel || seenCustomKeys.has(cleanKey)) continue;
        seenCustomKeys.add(cleanKey);

        const isOptional = f.required === false;
        if (isOptional && !/\(?\s*opcional\s*\)?/i.test(cleanLabel)) {
          const suffix = ' (Opcional)';
          cleanLabel = `${cleanLabel.slice(0, 140 - suffix.length).trimEnd()}${suffix}`;
        }

        const cleanOptions = Array.isArray(f.options)
          ? f.options.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 12)
          : [];

        if (
          isOptional &&
          cleanOptions.length >= 2 &&
          cleanOptions.length < 12 &&
          !cleanOptions.some((opt) => /no\s+aplica|prefiero\s+no|omitir|n\/a/i.test(opt))
        ) {
          cleanOptions.push('Prefiero no responder');
        }

        if (cleanOptions.length >= 2) {
          out.push({
            type: 'CUSTOM',
            key: cleanKey,
            label: cleanLabel,
            options: cleanOptions.map((val, idx) => ({
              value: val.slice(0, 80),
              key: `${cleanKey}_opt_${idx + 1}`,
            })),
          });
        } else {
          out.push({
            type: 'CUSTOM',
            key: cleanKey,
            label: cleanLabel,
          });
        }
      }
    }

    if (strict && !seenStandard.has('PHONE') && !seenStandard.has('EMAIL')) {
      seenStandard.add('PHONE');
      out.unshift({ type: 'PHONE' });
    }
    return out;
  }

  for (const defType of strict ? ['FULL_NAME', 'PHONE', 'EMAIL', 'COMPANY_NAME', 'JOB_TITLE'] : ['EMAIL', 'COMPANY_NAME', 'JOB_TITLE']) {
    if (!seenStandard.has(defType)) {
      seenStandard.add(defType);
      out.push({ type: defType });
    }
  }
  const cleanLegacy = String(legacyCustomQuestion || '').trim().slice(0, 140);
  if (cleanLegacy) {
    out.push({ type: 'CUSTOM', key: 'punto_de_mejora', label: cleanLegacy });
  }
  return out;
}

// ── Security & notification helpers (Meta Ads guardrails) ─────────────────────

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

export const META_ADS_MANAGER_ROLES = ['super_admin', 'company_admin', 'admin'];

/** Only admins may change guardrail rules or turn campaigns ON/OFF in Meta from the CRM. */
export function canManageMetaAdsRole(role?: string | null, isPlatformOwner?: boolean | null): boolean {
  if (isPlatformOwner === true) return true;
  return META_ADS_MANAGER_ROLES.includes(String(role || '').trim().toLowerCase());
}

/** Normalizes a WhatsApp number to international digits (8-digit SV numbers get 503). */
export function normalizeWhatsAppDigits(raw?: string | null): string {
  const d = String(raw || '').replace(/\D+/g, '');
  if (!d) return '';
  if (d.length === 8 && /^[267]/.test(d)) return `503${d}`;
  if (d.length < 8 || d.length > 15) return '';
  return d;
}

export function buildGuardrailWhatsAppText(input: {
  campaignName: string;
  reason: string;
  actionTaken: string;
  verifiedStatus: string | null;
  todaySpend: number;
  todayLeads: number;
  todayCpl: number | null;
}): string {
  const header =
    input.actionTaken === 'auto_paused'
      ? '🛑 Arias CRM · Campaña auto-pausada'
      : input.actionTaken === 'pause_failed'
        ? '⚠️ Arias CRM · NO se pudo pausar la campaña'
        : '⚠️ Arias CRM · Alerta de presupuesto Meta';
  const lines = [
    header,
    `Campaña: ${String(input.campaignName || '').slice(0, 120)}`,
    `Motivo: ${String(input.reason || '').slice(0, 240)}`,
    `Hoy: $${(Number(input.todaySpend) || 0).toFixed(2)} · ${input.todayLeads} lead(s) · CPL ${
      input.todayCpl !== null && input.todayCpl !== undefined ? `$${Number(input.todayCpl).toFixed(2)}` : 'sin leads'
    }`,
  ];
  if (input.actionTaken === 'auto_paused') {
    lines.push(`Estado verificado en Meta: ${input.verifiedStatus || 'PAUSED'}`);
  } else if (input.actionTaken === 'pause_failed') {
    lines.push('Revisa y pausa manualmente en el CRM o Meta Ads Manager AHORA.');
  }
  lines.push('Ver: https://www.ariascrm.com/marketing/planning');
  return lines.join('\n');
}

// ── Paso 2: AdSet & Ad-level breakdown + daily budget edit validation ─────────

export type AdPerformanceTag = 'winner' | 'loser' | 'issue' | 'paused' | null;

export interface MetaAdSetPerformance {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  normalized_status: CampaignNormalizedStatus;
  daily_budget: number | null;
  lifetime_budget: number | null;
  can_edit_daily_budget: boolean;
  start_time: string | null;
  end_time: string | null;
  optimization_goal: string | null;
  spend: number;
  today_spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  link_clicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  frequency: number;
  meta_leads: number;
  today_leads: number;
  cpl: number;
  results: number;
  result_label: string;
  cost_per_result: number;
  click_to_lead_pct: number;
  ads_count: number;
  ads_active_count: number;
  delivery_issue: string | null;
}

export interface MetaAdPerformance {
  id: string;
  name: string;
  adset_id: string | null;
  adset_name: string | null;
  status: string;
  effective_status: string;
  normalized_status: CampaignNormalizedStatus;
  thumbnail_url: string | null;
  headline: string | null;
  primary_text: string | null;
  spend: number;
  today_spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  link_clicks: number;
  ctr: number;
  cpc: number;
  cpm: number;
  frequency: number;
  meta_leads: number;
  today_leads: number;
  cpl: number;
  results: number;
  result_label: string;
  cost_per_result: number;
  click_to_lead_pct: number;
  crm_leads: number;
  crm_valid_leads: number;
  crm_erroneous_leads: number;
  crm_won_deals: number;
  crm_won_amount: number;
  roas: number | null;
  performance_tag: AdPerformanceTag;
  performance_reason: string | null;
  delivery_issue: string | null;
}

export interface BudgetEditValidationResult {
  ok: boolean;
  error: string | null;
  daily_budget_usd: number;
  daily_budget_cents: number;
  learning_reset_warning: string | null;
}

/**
 * Validates editing daily_budget on a Meta Campaign (CBO) or AdSet (ABO).
 * Enforces [$2, $500] range, blocks lifetime-only objects cleanly, and warns on >30% jumps.
 */
export function validateEntityBudgetEdit(input: {
  currentDailyBudget?: number | null;
  currentLifetimeBudget?: number | null;
  nextDailyBudgetUsd: number;
  minUsd?: number;
  maxUsd?: number;
}): BudgetEditValidationResult {
  const minUsd = Number(input.minUsd) > 0 ? Number(input.minUsd) : 2;
  const maxUsd = Number(input.maxUsd) > 0 ? Number(input.maxUsd) : 500;
  const nextVal = Number(input.nextDailyBudgetUsd);

  if (!Number.isFinite(nextVal) || nextVal < minUsd || nextVal > maxUsd) {
    return {
      ok: false,
      error: `Define un presupuesto diario válido entre $${minUsd} y $${maxUsd} USD.`,
      daily_budget_usd: 0,
      daily_budget_cents: 0,
      learning_reset_warning: null,
    };
  }

  const curDaily = Number(input.currentDailyBudget) || 0;
  const curLifetime = Number(input.currentLifetimeBudget) || 0;
  if (curLifetime > 0 && curDaily <= 0) {
    return {
      ok: false,
      error:
        'Esta campaña/conjunto usa presupuesto total (lifetime). Meta no permite cambiarlo a diario en vivo; pausa este y crea uno nuevo con presupuesto diario ($5/día).',
      daily_budget_usd: 0,
      daily_budget_cents: 0,
      learning_reset_warning: null,
    };
  }

  const cleanUsd = round2(nextVal);
  const cents = Math.round(cleanUsd * 100);
  let warning: string | null = null;
  if (curDaily > 0) {
    const pctDelta = ((cleanUsd - curDaily) / curDaily) * 100;
    if (pctDelta > 30) {
      warning = `Aumento de +${Math.round(pctDelta)}% ($${curDaily.toFixed(2)} → $${cleanUsd.toFixed(2)}/día). Meta puede reiniciar la fase de aprendizaje si subes más de 30% de golpe.`;
    }
  }

  return {
    ok: true,
    error: null,
    daily_budget_usd: cleanUsd,
    daily_budget_cents: cents,
    learning_reset_warning: warning,
  };
}

export interface AdLevelCrmLeadInput {
  id: string;
  status: string;
  amount: number;
  is_won: boolean;
  ad_id?: string | null;
  ad_name?: string | null;
}

export function buildCampaignEntityBreakdown(input: {
  campaignMeta?: {
    id?: string | null;
    name?: string | null;
    status?: string | null;
    effective_status?: string | null;
    objective?: string | null;
    daily_budget?: string | number | null;
    lifetime_budget?: string | number | null;
    stop_time?: string | null;
  } | null;
  adsetsMeta?: Array<Record<string, any>>;
  adsetsInsights?: Array<MetaInsightRowLike & { adset_id?: string | null; adset_name?: string | null }>;
  adsetsToday?: Array<MetaInsightRowLike & { adset_id?: string | null }>;
  adsMeta?: Array<Record<string, any>>;
  adsInsights?: Array<MetaInsightRowLike & { ad_id?: string | null; ad_name?: string | null; adset_id?: string | null }>;
  adsToday?: Array<MetaInsightRowLike & { ad_id?: string | null }>;
  crmLeads?: AdLevelCrmLeadInput[];
  wonLeads?: AdLevelCrmLeadInput[];
  objective?: string | null;
  campaignName?: string | null;
  now?: Date;
}): {
  budget_level: 'campaign' | 'adset' | 'unknown';
  campaign_daily_budget: number | null;
  campaign_lifetime_budget: number | null;
  can_edit_campaign_budget: boolean;
  adsets: MetaAdSetPerformance[];
  ads: MetaAdPerformance[];
} {
  const now = input.now || new Date();
  const objective = input.campaignMeta?.objective || input.objective || null;
  const campaignName = String(input.campaignMeta?.name || input.campaignName || '').trim();
  const parseCents = (val: unknown): number | null => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? round2(n / 100) : null;
  };

  const cboDaily = parseCents(input.campaignMeta?.daily_budget);
  const cboLifetime = parseCents(input.campaignMeta?.lifetime_budget);
  const isCbo = Boolean((cboDaily && cboDaily > 0) || (cboLifetime && cboLifetime > 0));

  const adsetInsMap = new Map<string, MetaInsightRowLike>();
  for (const r of input.adsetsInsights || []) {
    if (r?.adset_id) adsetInsMap.set(String(r.adset_id), r);
  }
  const adsetTodayMap = new Map<string, { spend: number; leads: number }>();
  for (const r of input.adsetsToday || []) {
    if (!r?.adset_id) continue;
    adsetTodayMap.set(String(r.adset_id), {
      spend: round2(Number(r.spend) || 0),
      leads: extractMetaLeadCount(r.actions),
    });
  }

  const adInsMap = new Map<string, MetaInsightRowLike>();
  for (const r of input.adsInsights || []) {
    if (r?.ad_id) adInsMap.set(String(r.ad_id), r);
  }
  const adTodayMap = new Map<string, { spend: number; leads: number }>();
  for (const r of input.adsToday || []) {
    if (!r?.ad_id) continue;
    adTodayMap.set(String(r.ad_id), {
      spend: round2(Number(r.spend) || 0),
      leads: extractMetaLeadCount(r.actions),
    });
  }

  // Count ads per AdSet and resolve AdSet names
  const adsetNameById = new Map<string, string>();
  const adsCountByAdSet = new Map<string, { total: number; active: number }>();
  for (const ad of input.adsMeta || []) {
    const asId = String(ad?.adset_id || '').trim();
    if (!asId) continue;
    const prev = adsCountByAdSet.get(asId) || { total: 0, active: 0 };
    prev.total++;
    if (String(ad?.effective_status || '').toUpperCase() === 'ACTIVE') prev.active++;
    adsCountByAdSet.set(asId, prev);
  }

  const adsets: MetaAdSetPerformance[] = (input.adsetsMeta || [])
    .filter((as) => as?.id && !['DELETED', 'ARCHIVED'].includes(String(as?.effective_status || '').toUpperCase()))
    .map((as) => {
      const id = String(as.id);
      const name = String(as.name || 'Conjunto de anuncios');
      adsetNameById.set(id, name);
      const status = String(as.status || 'UNKNOWN').toUpperCase();
      const effective_status = String(as.effective_status || status).toUpperCase();
      const endTime = as.end_time ? String(as.end_time) : null;
      const { normalized_status } = normalizeCampaignStatus(effective_status, status, endTime, now);
      const daily_budget = parseCents(as.daily_budget);
      const lifetime_budget = parseCents(as.lifetime_budget);

      const ins = adsetInsMap.get(id);
      const today = adsetTodayMap.get(id) || { spend: 0, leads: 0 };
      const spend = round2(Number(ins?.spend) || 0);
      const impressions = Math.round(Number(ins?.impressions) || 0);
      const reach = Math.round(Number(ins?.reach) || 0);
      const clicks = Math.round(Number(ins?.clicks) || 0);
      const link_clicks = extractMetaLinkClicks(ins);
      const meta_leads = extractMetaLeadCount(ins?.actions);
      const ctr = impressions > 0 ? round2((clicks / impressions) * 100) : 0;
      const cpc = clicks > 0 ? round2(spend / clicks) : 0;
      const rawCpm = Number(ins?.cpm);
      const cpm = Number.isFinite(rawCpm) && rawCpm > 0 ? round2(rawCpm) : impressions > 0 ? round2((spend / impressions) * 1000) : 0;
      const rawFreq = Number(ins?.frequency);
      const frequency = Number.isFinite(rawFreq) && rawFreq > 0 ? round2(rawFreq) : reach > 0 ? round2(impressions / reach) : 0;
      const cpl = meta_leads > 0 ? round2(spend / meta_leads) : 0;
      const clickDenom = link_clicks > 0 ? link_clicks : clicks;
      const click_to_lead_pct = clickDenom > 0 && meta_leads > 0 ? round2((meta_leads / clickDenom) * 100) : 0;
      const primary = ins
        ? extractCampaignPrimaryResult(ins, objective, name || campaignName)
        : {
            result_type: 'leads' as CampaignResultType,
            result_label: 'Leads (Form)',
            results: 0,
            cost_per_result: 0,
            cost_per_result_label: 'Costo por lead',
          };

      const issueLabel = ISSUE_EFFECTIVE_STATUS_LABELS[effective_status]?.label || null;
      const issueDetail = summarizeIssuesInfo(as.issues_info);
      const delivery_issue =
        status !== 'PAUSED' && (issueLabel || issueDetail)
          ? [issueLabel, issueDetail].filter(Boolean).join(' · ')
          : null;

      const counts = adsCountByAdSet.get(id) || { total: 0, active: 0 };
      return {
        id,
        name,
        status,
        effective_status,
        normalized_status,
        daily_budget,
        lifetime_budget,
        can_edit_daily_budget: !isCbo && Boolean(daily_budget && daily_budget > 0) && normalized_status !== 'completed',
        start_time: as.start_time ? String(as.start_time) : null,
        end_time: endTime,
        optimization_goal: as.optimization_goal ? String(as.optimization_goal) : null,
        spend,
        today_spend: today.spend,
        impressions,
        reach,
        clicks,
        link_clicks,
        ctr,
        cpc,
        cpm,
        frequency,
        meta_leads,
        today_leads: today.leads,
        cpl,
        results: primary.results,
        result_label: primary.result_label,
        cost_per_result: primary.cost_per_result,
        click_to_lead_pct,
        ads_count: counts.total,
        ads_active_count: counts.active,
        delivery_issue,
      };
    })
    .sort((a, b) => b.spend - a.spend || (a.normalized_status === 'active' ? -1 : 1));

  // Build Ad-level rows
  const ads: MetaAdPerformance[] = (input.adsMeta || [])
    .filter((ad) => ad?.id && !['DELETED', 'ARCHIVED'].includes(String(ad?.effective_status || '').toUpperCase()))
    .map((ad) => {
      const id = String(ad.id);
      const name = String(ad.name || 'Anuncio');
      const adset_id = ad.adset_id ? String(ad.adset_id) : null;
      const adset_name = adset_id ? adsetNameById.get(adset_id) || null : null;
      const status = String(ad.configured_status || ad.status || 'UNKNOWN').toUpperCase();
      const effective_status = String(ad.effective_status || status).toUpperCase();
      const { normalized_status } = normalizeCampaignStatus(effective_status, status, null, now);
      const creative = ad.creative && typeof ad.creative === 'object' ? ad.creative : null;
      const thumbnail_url = creative?.thumbnail_url || creative?.image_url || null;
      const headline = creative?.title ? String(creative.title).trim().slice(0, 120) : null;
      const primary_text = creative?.body ? String(creative.body).trim().slice(0, 180) : null;

      const ins = adInsMap.get(id);
      const today = adTodayMap.get(id) || { spend: 0, leads: 0 };
      const spend = round2(Number(ins?.spend) || 0);
      const impressions = Math.round(Number(ins?.impressions) || 0);
      const reach = Math.round(Number(ins?.reach) || 0);
      const clicks = Math.round(Number(ins?.clicks) || 0);
      const link_clicks = extractMetaLinkClicks(ins);
      const meta_leads = extractMetaLeadCount(ins?.actions);
      const ctr = impressions > 0 ? round2((clicks / impressions) * 100) : 0;
      const cpc = clicks > 0 ? round2(spend / clicks) : 0;
      const rawCpm = Number(ins?.cpm);
      const cpm = Number.isFinite(rawCpm) && rawCpm > 0 ? round2(rawCpm) : impressions > 0 ? round2((spend / impressions) * 1000) : 0;
      const rawFreq = Number(ins?.frequency);
      const frequency = Number.isFinite(rawFreq) && rawFreq > 0 ? round2(rawFreq) : reach > 0 ? round2(impressions / reach) : 0;
      const cpl = meta_leads > 0 ? round2(spend / meta_leads) : 0;
      const clickDenom = link_clicks > 0 ? link_clicks : clicks;
      const click_to_lead_pct = clickDenom > 0 && meta_leads > 0 ? round2((meta_leads / clickDenom) * 100) : 0;
      const primary = ins
        ? extractCampaignPrimaryResult(ins, objective, name || campaignName)
        : {
            result_type: 'leads' as CampaignResultType,
            result_label: 'Leads (Form)',
            results: 0,
            cost_per_result: 0,
            cost_per_result_label: 'Costo por lead',
          };

      const issueLabel = ISSUE_EFFECTIVE_STATUS_LABELS[effective_status]?.label || null;
      const issueDetail = summarizeIssuesInfo(ad.issues_info) || summarizeReviewFeedback(ad.ad_review_feedback);
      const delivery_issue =
        status !== 'PAUSED' && (issueLabel || issueDetail)
          ? [issueLabel, issueDetail].filter(Boolean).join(' · ')
          : null;

      return {
        id,
        name,
        adset_id,
        adset_name,
        status,
        effective_status,
        normalized_status,
        thumbnail_url,
        headline,
        primary_text,
        spend,
        today_spend: today.spend,
        impressions,
        reach,
        clicks,
        link_clicks,
        ctr,
        cpc,
        cpm,
        frequency,
        meta_leads,
        today_leads: today.leads,
        cpl,
        results: primary.results,
        result_label: primary.result_label,
        cost_per_result: primary.cost_per_result,
        click_to_lead_pct,
        crm_leads: 0,
        crm_valid_leads: 0,
        crm_erroneous_leads: 0,
        crm_won_deals: 0,
        crm_won_amount: 0,
        roas: null,
        performance_tag: null as AdPerformanceTag,
        performance_reason: null as string | null,
        delivery_issue,
      };
    });

  // Attribute CRM leads and won deals per Ad (exact ad_id first, then capacity-aware ad_name match)
  const adById = new Map(ads.map((a) => [a.id, a]));
  const matchAd = (item: AdLevelCrmLeadInput, distributeByCapacity = false): MetaAdPerformance | undefined => {
    const cleanId = String(item.ad_id || '').trim();
    if (cleanId && adById.has(cleanId)) return adById.get(cleanId);
    const lbl = String(item.ad_name || '').trim();
    if (!lbl) return undefined;
    const normLbl = normalizeCampaignKey(lbl);
    const exactMatches = ads.filter((a) => normalizeCampaignKey(a.name) === normLbl);
    const pool = exactMatches.length > 0 ? exactMatches : ads.filter((a) => matchCampaignLabel(lbl, a.name));
    if (pool.length === 0) return undefined;
    if (distributeByCapacity && pool.length > 1) {
      const underCap = pool.find((a) => a.meta_leads > 0 && a.crm_leads < a.meta_leads);
      if (underCap) return underCap;
    }
    return pool[0];
  };

  const wonIdsByAd = new Map<string, Set<string>>(ads.map((a) => [a.id, new Set<string>()]));
  const sortedCrmLeads = [...(input.crmLeads || [])].sort((a, b) => {
    const aExact = a?.ad_id && adById.has(String(a.ad_id).trim()) ? 0 : 1;
    const bExact = b?.ad_id && adById.has(String(b.ad_id).trim()) ? 0 : 1;
    return aExact - bExact;
  });
  for (const lead of sortedCrmLeads) {
    const target = matchAd(lead, true);
    if (!target) continue;
    target.crm_leads++;
    const stage = classifyLeadPipelineStage(lead.status);
    if (stage === 'erroneous') target.crm_erroneous_leads++;
    else target.crm_valid_leads++;
    if (lead.is_won) {
      const set = wonIdsByAd.get(target.id)!;
      if (!set.has(lead.id)) {
        set.add(lead.id);
        target.crm_won_deals++;
        target.crm_won_amount = round2(target.crm_won_amount + (Number(lead.amount) || 0));
      }
    }
  }
  for (const won of input.wonLeads || []) {
    const target = matchAd(won);
    if (!target) continue;
    const set = wonIdsByAd.get(target.id)!;
    if (!set.has(won.id)) {
      set.add(won.id);
      target.crm_won_deals++;
      target.crm_won_amount = round2(target.crm_won_amount + (Number(won.amount) || 0));
    }
  }

  for (const ad of ads) {
    if (ad.spend > 0 && ad.crm_won_amount > 0) {
      ad.roas = round2(ad.crm_won_amount / ad.spend);
    }
  }

  // Tag winner / loser / issue / paused deterministically
  const leadAds = ads.filter((a) => a.meta_leads > 0 && a.spend > 0);
  const totalLeadAdSpend = leadAds.reduce((acc, a) => acc + a.spend, 0);
  const totalLeadAdCount = leadAds.reduce((acc, a) => acc + a.meta_leads, 0);
  const avgAdCpl = totalLeadAdCount > 0 ? totalLeadAdSpend / totalLeadAdCount : 0;

  let winnerAdId: string | null = null;
  const adsWithSales = ads.filter((a) => a.crm_won_amount > 0 && a.spend > 0);
  if (adsWithSales.length > 0) {
    const best = [...adsWithSales].sort((a, b) => (b.roas || 0) - (a.roas || 0) || b.crm_won_amount - a.crm_won_amount)[0];
    winnerAdId = best.id;
    best.performance_tag = 'winner';
    best.performance_reason = `Ganador · ROAS ${best.roas}x (${best.crm_won_deals} venta${best.crm_won_deals === 1 ? '' : 's'} CRM)`;
  } else if (leadAds.length >= 2) {
    const multi = leadAds.filter((a) => a.meta_leads >= 2);
    const pool = multi.length > 0 ? multi : leadAds;
    const best = [...pool].sort((a, b) => a.cpl - b.cpl || b.meta_leads - a.meta_leads)[0];
    winnerAdId = best.id;
    best.performance_tag = 'winner';
    best.performance_reason = `Mejor CPL ($${best.cpl.toFixed(2)} · ${best.meta_leads} leads)`;
  }

  const isLeadsObj =
    String(objective || '').toUpperCase() === 'OUTCOME_LEADS' ||
    String(objective || '').toUpperCase() === 'LEAD_GENERATION' ||
    totalLeadAdCount > 0;

  for (const ad of ads) {
    if (ad.delivery_issue) {
      ad.performance_tag = 'issue';
      ad.performance_reason = ad.delivery_issue;
      continue;
    }
    if (ad.id === winnerAdId) continue;
    if (ad.status === 'PAUSED') {
      ad.performance_tag = 'paused';
      ad.performance_reason = 'Pausado manualmente';
      continue;
    }
    if (isLeadsObj && ad.spend >= 15 && ad.meta_leads === 0) {
      ad.performance_tag = 'loser';
      ad.performance_reason = `Gastó $${ad.spend.toFixed(2)} sin leads — conviene pausar`;
    } else if (isLeadsObj && ad.meta_leads > 0 && avgAdCpl > 0 && ad.cpl >= Math.max(avgAdCpl * 1.4, 18)) {
      ad.performance_tag = 'loser';
      ad.performance_reason = `CPL alto ($${ad.cpl.toFixed(2)} vs prom. $${avgAdCpl.toFixed(2)})`;
    } else if (ad.spend >= 10 && ad.frequency >= 3.0) {
      ad.performance_tag = 'loser';
      ad.performance_reason = `Fatiga creativa (${ad.frequency}x) — rotar anuncio`;
    }
  }

  ads.sort((a, b) => b.spend - a.spend || (a.normalized_status === 'active' ? -1 : 1));

  const hasAdSetBudget = adsets.some((as) => (as.daily_budget || 0) > 0 || (as.lifetime_budget || 0) > 0);
  const budget_level: 'campaign' | 'adset' | 'unknown' = isCbo ? 'campaign' : hasAdSetBudget ? 'adset' : 'unknown';

  return {
    budget_level,
    campaign_daily_budget: cboDaily,
    campaign_lifetime_budget: cboLifetime,
    can_edit_campaign_budget:
      budget_level === 'campaign' &&
      Boolean(cboDaily && cboDaily > 0) &&
      normalizeCampaignStatus(
        input.campaignMeta?.effective_status,
        input.campaignMeta?.status,
        input.campaignMeta?.stop_time,
        now,
      ).normalized_status !== 'completed',
    adsets,
    ads,
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// PASO 3: MOTOR AUTOMÁTICO DE RECOMENDACIONES META + CRM (DETERMINISTA)
// ═════════════════════════════════════════════════════════════════════════════

export type MetaRecommendationCategory = 'critical' | 'opportunity' | 'warning' | 'crm_quality';

export type MetaRecommendationRuleCode =
  | 'delivery_issue'
  | 'meta_pending_review'
  | 'ad_burning_no_leads'
  | 'ad_high_cpl_bleed'
  | 'adset_high_cpl_bleed'
  | 'lower_bleeding_budget'
  | 'scale_winner_budget'
  | 'replicate_winner_creative'
  | 'ad_creative_fatigue'
  | 'crm_high_erroneous_leads'
  | 'crm_uncontacted_leads'
  | 'meta_native_opportunity';

export type MetaRecommendationActionType =
  | 'pause_entity'
  | 'scale_budget'
  | 'lower_budget'
  | 'launch_relay'
  | 'open_detail'
  | 'open_leads_erroneous'
  | 'open_leads_uncontacted'
  | 'configure_capi'
  | 'apply_meta_native'
  | 'none';

export interface MetaRecommendationItem {
  key: string;
  rule_code: MetaRecommendationRuleCode;
  category: MetaRecommendationCategory;
  severity: 'critical' | 'high' | 'medium' | 'positive';
  priority_score: number;
  source: 'meta_crm' | 'crm' | 'meta_api';
  title: string;
  summary: string;
  why_numbers: string[];
  entity_type: 'campaign' | 'adset' | 'ad' | 'account';
  entity_id: string;
  entity_name: string;
  campaign_id: string | null;
  campaign_name: string | null;
  campaign_status: CampaignNormalizedStatus | null;
  thumbnail_url: string | null;
  action_type: MetaRecommendationActionType;
  action_label: string;
  is_live_meta_action: boolean;
  current_value_label: string | null;
  target_value_label: string | null;
  target_daily_budget_usd: number | null;
  estimated_savings_usd: number | null;
  opportunity_score_lift?: number | null;
  meta_recommendation_signature?: string | null;
  meta_recommendation_type?: string | null;
  meta_external_url?: string | null;
  dismissed: boolean;
}

export interface MetaRecommendationsSummary {
  total: number;
  active_count: number;
  dismissed_count: number;
  critical_count: number;
  opportunity_count: number;
  warning_count: number;
  crm_quality_count: number;
  meta_native_count: number;
  live_actionable_count: number;
  estimated_savings_usd: number;
  opportunity_score: number | null;
  potential_score_lift: number;
  potential_opportunity_score: number | null;
  meta_native_endpoint_ok?: boolean;
  meta_native_error?: string | null;
  analyzed_campaigns: number;
  analyzed_adsets: number;
  analyzed_ads: number;
  generated_at: string;
}

export interface CampaignBreakdownBundle {
  campaign: MetaAdsCampaignPoint;
  budget_level: 'campaign' | 'adset' | 'unknown';
  campaign_daily_budget: number | null;
  campaign_lifetime_budget: number | null;
  can_edit_campaign_budget: boolean;
  adsets: MetaAdSetPerformance[];
  ads: MetaAdPerformance[];
}

export interface MetaNativeRecommendationLike {
  type?: string | null;
  recommendation_type?: string | null;
  title?: string | null;
  message?: string | null;
  description?: string | null;
  recommendation_content?: {
    title?: string | null;
    headline?: string | null;
    body?: string | null;
    description?: string | null;
    message?: string | null;
    lift_estimate?: string | number | Record<string, any> | null;
    opportunity_score_lift?: number | string | null;
    url?: string | null;
  } | null;
  object_ids?: string[] | null;
  importance?: string | null;
  confidence?: string | null;
  lift_estimate?: string | number | Record<string, any> | null;
  opportunity_score_lift?: number | string | null;
  score_lift?: number | string | null;
  recommendation_signature?: string | null;
  url?: string | null;
  recommendation_url?: string | null;
  blame_field?: string | null;
  code?: number | string | null;
  campaign_id?: string | null;
}

/**
 * Computes a safe +20% daily budget increase (strictly <= +25% so Meta never resets
 * the learning phase) clamped within [$2, $500].
 */
export function computeSafeScaleBudgetUsd(currentDailyUsd: number, maxUsd = 500): number {
  const cur = Number(currentDailyUsd) || 0;
  if (cur <= 0) return 5;
  const raw = cur >= 5 ? Math.round(cur * 1.2) : round2(cur * 1.2);
  const clamped = Math.min(maxUsd, Math.max(cur >= 5 ? cur + 1 : round2(cur + 0.5), raw));
  return round2(clamped);
}

/**
 * Computes a controlled -20% daily budget trim (minimum $3/día) to slow down
 * an expensive active AdSet/Campaign without abruptly killing delivery.
 */
export function computeSafeLowerBudgetUsd(currentDailyUsd: number, minUsd = 3): number {
  const cur = Number(currentDailyUsd) || 0;
  if (cur <= minUsd) return round2(Math.max(2, cur));
  const raw = cur >= 6 ? Math.floor(cur * 0.8) : round2(cur * 0.8);
  return round2(Math.max(minUsd, Math.min(cur - 0.5, raw)));
}

/**
 * Validates a 1-click recommendation mutation request on the server before calling Meta API.
 */
export function validateRecommendationActionRequest(input: {
  actionType: string;
  entityType: string;
  entityId: string;
  currentDailyBudget?: number | null;
  currentLifetimeBudget?: number | null;
  targetDailyBudgetUsd?: number | null;
}): {
  ok: boolean;
  error: string | null;
  daily_budget_usd?: number;
  daily_budget_cents?: number;
  learning_reset_warning?: string | null;
} {
  const actionType = String(input.actionType || '').trim();
  const entityType = String(input.entityType || '').trim();
  const entityId = String(input.entityId || '').trim();

  if (actionType === 'dismiss') {
    if (!entityId) return { ok: false, error: 'entity_id requerido para descartar.' };
    return { ok: true, error: null };
  }

  if (!/^\d+$/.test(entityId)) {
    return { ok: false, error: 'ID de entidad Meta inválido.' };
  }

  if (actionType === 'pause_entity' || actionType === 'activate_entity') {
    if (!['campaign', 'adset', 'ad'].includes(entityType)) {
      return { ok: false, error: 'entity_type inválido para cambiar estado.' };
    }
    return { ok: true, error: null };
  }

  if (actionType === 'scale_budget' || actionType === 'lower_budget') {
    if (!['campaign', 'adset'].includes(entityType)) {
      return { ok: false, error: 'Solo campañas CBO o conjuntos ABO permiten editar presupuesto.' };
    }
    const target = Number(input.targetDailyBudgetUsd);
    const budgetCheck = validateEntityBudgetEdit({
      currentDailyBudget: input.currentDailyBudget,
      currentLifetimeBudget: input.currentLifetimeBudget,
      nextDailyBudgetUsd: target,
    });
    if (!budgetCheck.ok) {
      return { ok: false, error: budgetCheck.error };
    }
    const curDaily = Number(input.currentDailyBudget) || 0;
    if (curDaily > 0) {
      if (actionType === 'scale_budget') {
        if (budgetCheck.daily_budget_usd <= curDaily) {
          return { ok: false, error: 'El presupuesto para escalar debe ser mayor al actual.' };
        }
        const pct = ((budgetCheck.daily_budget_usd - curDaily) / curDaily) * 100;
        if (pct > 30) {
          return {
            ok: false,
            error: `El escalado seguro en 1 clic permite máximo +30% (solicitado +${Math.round(pct)}%). Usa el editor manual si deseas un salto mayor.`,
          };
        }
      } else if (actionType === 'lower_budget' && budgetCheck.daily_budget_usd >= curDaily) {
        return { ok: false, error: 'El presupuesto reducido debe ser menor al actual.' };
      }
    }
    return {
      ok: true,
      error: null,
      daily_budget_usd: budgetCheck.daily_budget_usd,
      daily_budget_cents: budgetCheck.daily_budget_cents,
      learning_reset_warning: budgetCheck.learning_reset_warning,
    };
  }

  return { ok: false, error: `Acción de recomendación no soportada: ${actionType}` };
}

/**
 * Deterministic Meta Ads + CRM Recommendation Engine (Paso 3).
 * Produces auditable, prioritized recommendations with exact numeric proof and safe 1-click actions.
 */
export function buildMetaAdsRecommendations(input: {
  campaigns: MetaAdsCampaignPoint[];
  bundles: CampaignBreakdownBundle[];
  metaQuality?: LeadQualityBreakdown | null;
  guardrailRule?: {
    max_cpl_usd?: number | null;
    min_spend_for_cpl_usd?: number | null;
    daily_budget_tolerance_pct?: number | null;
  } | null;
  metaNativeRecommendations?: MetaNativeRecommendationLike[] | null;
  opportunityScore?: number | null;
  capiEnabled?: boolean;
  metaNativeEndpointOk?: boolean;
  metaNativeError?: string | null;
  dismissedKeys?: Set<string> | string[] | null;
  now?: Date;
}): {
  recommendations: MetaRecommendationItem[];
  summary: MetaRecommendationsSummary;
} {
  const now = input.now || new Date();
  const maxCplUsd = Number(input.guardrailRule?.max_cpl_usd) > 0 ? Number(input.guardrailRule!.max_cpl_usd) : 18;
  const minSpendForCpl =
    Number(input.guardrailRule?.min_spend_for_cpl_usd) > 0 ? Number(input.guardrailRule!.min_spend_for_cpl_usd) : 20;
  const dismissedSet =
    input.dismissedKeys instanceof Set
      ? input.dismissedKeys
      : new Set<string>(Array.isArray(input.dismissedKeys) ? input.dismissedKeys : []);

  const items: MetaRecommendationItem[] = [];
  const seenKeys = new Set<string>();
  const flaggedAdIds = new Set<string>();
  const flaggedAdSetIds = new Set<string>();

  const pushRec = (rec: Omit<MetaRecommendationItem, 'dismissed'>) => {
    if (seenKeys.has(rec.key)) return;
    seenKeys.add(rec.key);
    items.push({
      ...rec,
      dismissed: dismissedSet.has(rec.key),
    });
  };

  let analyzedAdSets = 0;
  let analyzedAds = 0;

  // Global lead campaign average CPL across account for fair relative comparison
  const leadCampaigns = (input.campaigns || []).filter(
    (c) =>
      c.meta_leads > 0 ||
      c.result_type === 'leads' ||
      String(c.objective || '').toUpperCase() === 'OUTCOME_LEADS' ||
      String(c.objective || '').toUpperCase() === 'LEAD_GENERATION',
  );
  const acctLeadSpend = leadCampaigns.reduce((acc, c) => acc + (Number(c.spend) || 0), 0);
  const acctLeadCount = leadCampaigns.reduce((acc, c) => acc + (Number(c.meta_leads) || 0), 0);
  const acctAvgCpl = acctLeadCount > 0 ? round2(acctLeadSpend / acctLeadCount) : 0;

  const hasAnyActiveCampaign = (input.campaigns || []).some((c) => c.normalized_status === 'active');

  // ── 1. Delivery Issues (DISAPPROVED / WITH_ISSUES / BILLING) vs Normal Review ──
  for (const camp of input.campaigns || []) {
    const issues = camp.delivery_issues || [];
    if (issues.length === 0) continue;
    const crit = issues.find((i) => i.severity === 'critical') || issues[0];
    const effUpper = String(crit.effective_status || '').toUpperCase();
    const isNormalMetaReview =
      crit.severity === 'warning' && (effUpper === 'PENDING_REVIEW' || effUpper === 'IN_PROCESS');
    const isCompleted = camp.normalized_status === 'completed';
    const canPauseAd = !isNormalMetaReview && !isCompleted && crit.level === 'ad' && /^\d+$/.test(crit.id);
    pushRec({
      key: `delivery_issue:${crit.level}:${crit.id}`,
      rule_code: isNormalMetaReview ? 'meta_pending_review' : 'delivery_issue',
      category: isNormalMetaReview ? 'warning' : 'critical',
      severity: isNormalMetaReview ? 'medium' : 'critical',
      priority_score: isNormalMetaReview ? 42 : 98,
      source: 'meta_crm',
      title: isNormalMetaReview
        ? `En revisión de Meta: ${crit.name}`
        : `Entrega bloqueada en Meta: ${crit.name}`,
      summary: isNormalMetaReview
        ? `${crit.message}. Es el proceso normal de aprobación de Meta para anuncios recién subidos; no necesitas pausarlo.`
        : `${crit.message}. Revisa o reemplaza este creativo para no frenar la entrega de "${camp.campaign_name}".`,
      why_numbers: [
        `Estado Meta: ${crit.effective_status}`,
        isNormalMetaReview
          ? 'Revisión normal en curso'
          : `${issues.length} alerta${issues.length === 1 ? '' : 's'} de entrega`,
        `Gastado período: $${camp.spend.toFixed(2)}`,
      ],
      entity_type: crit.level,
      entity_id: crit.id,
      entity_name: crit.name,
      campaign_id: camp.campaign_id,
      campaign_name: camp.campaign_name,
      campaign_status: camp.normalized_status || 'other',
      thumbnail_url: camp.thumbnail_url || null,
      action_type: canPauseAd ? 'pause_entity' : 'open_detail',
      action_label: canPauseAd
        ? 'Pausar anuncio con error'
        : isNormalMetaReview
          ? 'Ver estado en CRM'
          : 'Ver detalle en CRM',
      is_live_meta_action: canPauseAd,
      current_value_label: canPauseAd ? crit.effective_status : null,
      target_value_label: canPauseAd ? 'PAUSADO' : null,
      target_daily_budget_usd: null,
      estimated_savings_usd: null,
    });
    if (crit.level === 'ad') flaggedAdIds.add(crit.id);
  }

  // ── 2. Per-Campaign Breakdown Rules (Ads + AdSets + Scaling) ─────────────────
  for (const bundle of input.bundles || []) {
    const camp = bundle.campaign;
    const isCompleted = camp.normalized_status === 'completed';
    const isCampaignActive = camp.normalized_status === 'active';
    const isLeadsCampaign =
      String(camp.objective || '').toUpperCase() === 'OUTCOME_LEADS' ||
      String(camp.objective || '').toUpperCase() === 'LEAD_GENERATION' ||
      camp.result_type === 'leads' ||
      camp.meta_leads > 0;

    const adsets = bundle.adsets || [];
    const ads = bundle.ads || [];
    analyzedAdSets += adsets.length;
    analyzedAds += ads.length;

    const campLeadAds = ads.filter((a) => a.meta_leads > 0 && a.spend > 0);
    const campAdSpend = campLeadAds.reduce((acc, a) => acc + a.spend, 0);
    const campAdLeads = campLeadAds.reduce((acc, a) => acc + a.meta_leads, 0);
    const campAvgCpl = campAdLeads > 0 ? round2(campAdSpend / campAdLeads) : acctAvgCpl;
    const campErrRate = Number(camp.crm_erroneous_rate_pct) || 0;
    const campCrmLeads = Number(camp.crm_leads) || 0;

    // 2A. Burning Ads (spend >= threshold with 0 leads) & High-CPL Ads
    for (const ad of ads) {
      if (ad.status === 'PAUSED' && !isCompleted) continue;
      if (flaggedAdIds.has(ad.id)) continue;

      const adIsActiveLive = !isCompleted && isCampaignActive && ad.status === 'ACTIVE' && /^\d+$/.test(ad.id);

      if (isLeadsCampaign && ad.spend >= Math.max(15, round2(maxCplUsd * 0.85)) && ad.meta_leads === 0) {
        flaggedAdIds.add(ad.id);
        pushRec({
          key: `ad_burning_no_leads:${ad.id}`,
          rule_code: 'ad_burning_no_leads',
          category: 'critical',
          severity: 'critical',
          priority_score: adIsActiveLive ? 95 : 74,
          source: 'meta_crm',
          title: adIsActiveLive
            ? `Pausar anuncio sin resultados: ${ad.name}`
            : `Anuncio quemó presupuesto sin leads: ${ad.name}`,
          summary: adIsActiveLive
            ? `Lleva $${ad.spend.toFixed(2)} gastados con 0 leads en "${camp.campaign_name}". Pausarlo libera presupuesto para los anuncios que sí convierten.`
            : `Campaña finalizada: este anuncio gastó $${ad.spend.toFixed(2)} sin generar ningún lead. No lo repitas en el próximo relevo.`,
          why_numbers: [
            `Gastado: $${ad.spend.toFixed(2)}`,
            ...(ad.today_spend > 0 ? [`Hoy: $${ad.today_spend.toFixed(2)}`] : []),
            `Leads Meta: 0`,
            `CTR: ${ad.ctr}%`,
          ],
          entity_type: 'ad',
          entity_id: ad.id,
          entity_name: ad.name,
          campaign_id: camp.campaign_id,
          campaign_name: camp.campaign_name,
          campaign_status: camp.normalized_status || 'other',
          thumbnail_url: ad.thumbnail_url || camp.thumbnail_url || null,
          action_type: adIsActiveLive ? 'pause_entity' : 'open_detail',
          action_label: adIsActiveLive ? 'Pausar anuncio' : 'Ver detalle',
          is_live_meta_action: adIsActiveLive,
          current_value_label: adIsActiveLive ? 'ACTIVO' : 'FINALIZADA',
          target_value_label: adIsActiveLive ? 'PAUSADO' : null,
          target_daily_budget_usd: null,
          estimated_savings_usd: ad.spend,
        });
        continue;
      }

      const cplThreshold = Math.max(maxCplUsd, campAvgCpl > 0 ? round2(campAvgCpl * 1.45) : maxCplUsd);
      const todaySpike = ad.today_spend >= 15 && (ad.today_leads === 0 || ad.today_spend / Math.max(1, ad.today_leads) >= maxCplUsd * 1.3);
      if (isLeadsCampaign && ad.spend >= 15 && ad.meta_leads > 0 && (ad.cpl >= cplThreshold || todaySpike) && ad.crm_won_deals === 0) {
        flaggedAdIds.add(ad.id);
        const excessCost = campAvgCpl > 0 && ad.cpl > campAvgCpl
          ? round2((ad.cpl - campAvgCpl) * ad.meta_leads)
          : round2(ad.spend * 0.4);
        pushRec({
          key: `ad_high_cpl_bleed:${ad.id}`,
          rule_code: 'ad_high_cpl_bleed',
          category: 'critical',
          severity: adIsActiveLive || ad.today_spend >= 20 ? 'critical' : 'high',
          priority_score: adIsActiveLive ? 91 : ad.today_spend >= 20 ? 82 : 71,
          source: 'meta_crm',
          title: adIsActiveLive
            ? `Pausar anuncio con CPL caro: ${ad.name}`
            : `Anuncio encareció el CPL: ${ad.name}`,
          summary: adIsActiveLive
            ? `CPL de $${ad.cpl.toFixed(2)} (vs prom. $${(campAvgCpl || maxCplUsd).toFixed(2)}) y 0 ventas en CRM. Pausarlo concentra el presupuesto en tu ganador.`
            : `Campaña finalizada: generó leads a $${ad.cpl.toFixed(2)} (${campAvgCpl > 0 ? `vs prom. $${campAvgCpl.toFixed(2)}` : `límite $${maxCplUsd}`})${ad.today_spend > 0 ? ` y quemó $${ad.today_spend.toFixed(2)} hoy` : ''}. Exclúyelo al lanzar tu próxima campaña.`,
          why_numbers: [
            `CPL: $${ad.cpl.toFixed(2)}${campAvgCpl > 0 ? ` (prom. $${campAvgCpl.toFixed(2)})` : ''}`,
            `Gastado: $${ad.spend.toFixed(2)}${ad.today_spend > 0 ? ` · Hoy $${ad.today_spend.toFixed(2)}` : ''}`,
            `${ad.meta_leads} lead${ad.meta_leads === 1 ? '' : 's'} · 0 ventas CRM`,
            ...(ad.crm_erroneous_leads > 0 ? [`${ad.crm_erroneous_leads} erróneo(s) CRM`] : []),
          ],
          entity_type: 'ad',
          entity_id: ad.id,
          entity_name: ad.name,
          campaign_id: camp.campaign_id,
          campaign_name: camp.campaign_name,
          campaign_status: camp.normalized_status || 'other',
          thumbnail_url: ad.thumbnail_url || camp.thumbnail_url || null,
          action_type: adIsActiveLive ? 'pause_entity' : 'open_detail',
          action_label: adIsActiveLive ? 'Pausar anuncio' : 'Ver en campaña',
          is_live_meta_action: adIsActiveLive,
          current_value_label: adIsActiveLive ? 'ACTIVO' : 'FINALIZADA',
          target_value_label: adIsActiveLive ? 'PAUSADO' : null,
          target_daily_budget_usd: null,
          estimated_savings_usd: excessCost > 0 ? excessCost : null,
        });
        continue;
      }

      // 2B. Creative Fatigue (frequency >= 3.0)
      if (ad.spend >= 10 && ad.frequency >= 3.0 && ad.performance_tag !== 'winner') {
        flaggedAdIds.add(ad.id);
        pushRec({
          key: `ad_creative_fatigue:${ad.id}`,
          rule_code: 'ad_creative_fatigue',
          category: 'warning',
          severity: 'medium',
          priority_score: adIsActiveLive ? 64 : 45,
          source: 'meta_crm',
          title: `Fatiga creativa (${ad.frequency}x): ${ad.name}`,
          summary: adIsActiveLive
            ? `La misma audiencia ya vio este anuncio ${ad.frequency} veces. Pausa y rota imagen/video antes de que suba el CPL.`
            : `Alcanzó frecuencia ${ad.frequency}x en el período. Si lo reutilizas, refresca el flyer o el gancho visual.`,
          why_numbers: [
            `Frecuencia: ${ad.frequency}x`,
            `Gastado: $${ad.spend.toFixed(2)}`,
            `CTR: ${ad.ctr}%`,
          ],
          entity_type: 'ad',
          entity_id: ad.id,
          entity_name: ad.name,
          campaign_id: camp.campaign_id,
          campaign_name: camp.campaign_name,
          campaign_status: camp.normalized_status || 'other',
          thumbnail_url: ad.thumbnail_url || camp.thumbnail_url || null,
          action_type: adIsActiveLive ? 'pause_entity' : 'open_detail',
          action_label: adIsActiveLive ? 'Pausar para rotar' : 'Ver anuncio',
          is_live_meta_action: adIsActiveLive,
          current_value_label: adIsActiveLive ? 'ACTIVO' : null,
          target_value_label: adIsActiveLive ? 'PAUSADO' : null,
          target_daily_budget_usd: null,
          estimated_savings_usd: null,
        });
      }
    }

    // 2C. Per-AdSet Bleed & Scaling (ABO)
    const adsetLeadRows = adsets.filter((s) => s.meta_leads > 0 && s.spend > 0);
    const avgAdSetCpl =
      adsetLeadRows.length > 0
        ? round2(
            adsetLeadRows.reduce((a, s) => a + s.spend, 0) /
              Math.max(1, adsetLeadRows.reduce((a, s) => a + s.meta_leads, 0)),
          )
        : campAvgCpl;

    for (const adset of adsets) {
      if (adset.status === 'PAUSED' && !isCompleted) continue;
      if (flaggedAdSetIds.has(adset.id)) continue;

      const asIsActiveLive = !isCompleted && isCampaignActive && adset.status === 'ACTIVE' && /^\d+$/.test(adset.id);
      const severeCplThreshold = Math.max(round2(maxCplUsd * 1.4), avgAdSetCpl > 0 ? round2(avgAdSetCpl * 1.55) : maxCplUsd * 1.4);
      const mildCplThreshold = Math.max(round2(maxCplUsd * 1.2), avgAdSetCpl > 0 ? round2(avgAdSetCpl * 1.3) : maxCplUsd * 1.2);

      // Bleeding AdSet
      if (
        isLeadsCampaign &&
        adset.spend >= Math.max(25, minSpendForCpl) &&
        (adset.meta_leads === 0 || adset.cpl >= severeCplThreshold)
      ) {
        flaggedAdSetIds.add(adset.id);
        const excess =
          adset.meta_leads === 0
            ? adset.spend
            : avgAdSetCpl > 0 && adset.cpl > avgAdSetCpl
              ? round2((adset.cpl - avgAdSetCpl) * adset.meta_leads)
              : round2(adset.spend * 0.4);
        pushRec({
          key: `adset_high_cpl_bleed:${adset.id}`,
          rule_code: 'adset_high_cpl_bleed',
          category: 'critical',
          severity: 'critical',
          priority_score: asIsActiveLive ? 93 : adset.today_spend >= 20 ? 84 : 72,
          source: 'meta_crm',
          title: asIsActiveLive
            ? `Pausar conjunto con fuga: ${adset.name}`
            : `Audiencia cara detectada: ${adset.name}`,
          summary: asIsActiveLive
            ? `Este conjunto está en ${adset.meta_leads > 0 ? `$${adset.cpl.toFixed(2)}/lead` : '$0 resultados'} con $${adset.spend.toFixed(2)} gastados. Pausarlo frena la fuga de inmediato.`
            : `Campaña finalizada: esta audiencia registró ${adset.meta_leads > 0 ? `CPL $${adset.cpl.toFixed(2)}` : '0 leads'}${adset.today_spend > 0 ? ` y quemó $${adset.today_spend.toFixed(2)} solo hoy` : ''}. No la uses en tu próxima campaña.`,
          why_numbers: [
            `Gastado: $${adset.spend.toFixed(2)}${adset.today_spend > 0 ? ` · Hoy $${adset.today_spend.toFixed(2)}` : ''}`,
            adset.meta_leads > 0 ? `CPL: $${adset.cpl.toFixed(2)} (${adset.meta_leads} leads)` : '0 leads Meta',
            ...(avgAdSetCpl > 0 && adset.meta_leads > 0 ? [`Prom. cuenta: $${avgAdSetCpl.toFixed(2)}`] : []),
            `CTR: ${adset.ctr}%`,
          ],
          entity_type: 'adset',
          entity_id: adset.id,
          entity_name: adset.name,
          campaign_id: camp.campaign_id,
          campaign_name: camp.campaign_name,
          campaign_status: camp.normalized_status || 'other',
          thumbnail_url: camp.thumbnail_url || null,
          action_type: asIsActiveLive ? 'pause_entity' : 'open_detail',
          action_label: asIsActiveLive ? 'Pausar conjunto' : 'Ver conjunto',
          is_live_meta_action: asIsActiveLive,
          current_value_label: asIsActiveLive ? 'ACTIVO' : 'FINALIZADA',
          target_value_label: asIsActiveLive ? 'PAUSADO' : null,
          target_daily_budget_usd: null,
          estimated_savings_usd: excess > 0 ? excess : null,
        });
        continue;
      }

      // Mildly expensive ACTIVE daily AdSet -> Lower daily budget -20% instead of killing delivery
      if (
        isLeadsCampaign &&
        asIsActiveLive &&
        adset.can_edit_daily_budget &&
        (adset.daily_budget || 0) >= 6 &&
        adset.spend >= minSpendForCpl &&
        adset.meta_leads >= 2 &&
        adset.cpl >= mildCplThreshold &&
        adset.cpl < severeCplThreshold
      ) {
        const curDaily = adset.daily_budget!;
        const lowered = computeSafeLowerBudgetUsd(curDaily);
        if (lowered < curDaily) {
          flaggedAdSetIds.add(adset.id);
          pushRec({
            key: `lower_bleeding_budget:adset:${adset.id}`,
            rule_code: 'lower_bleeding_budget',
            category: 'warning',
            severity: 'high',
            priority_score: 79,
            source: 'meta_crm',
            title: `Reducir presupuesto -20% en conjunto: ${adset.name}`,
            summary: `Trae leads pero a CPL $${adset.cpl.toFixed(2)} (arriba del objetivo $${maxCplUsd}). Reducirlo de $${curDaily.toFixed(2)} a $${lowered.toFixed(2)}/día controla el gasto sin matar la entrega.`,
            why_numbers: [
              `Actual: $${curDaily.toFixed(2)}/día`,
              `Sugerido: $${lowered.toFixed(2)}/día`,
              `CPL: $${adset.cpl.toFixed(2)} (${adset.meta_leads} leads)`,
            ],
            entity_type: 'adset',
            entity_id: adset.id,
            entity_name: adset.name,
            campaign_id: camp.campaign_id,
            campaign_name: camp.campaign_name,
            campaign_status: camp.normalized_status || 'other',
            thumbnail_url: camp.thumbnail_url || null,
            action_type: 'lower_budget',
            action_label: `Bajar a $${lowered.toFixed(2)}/día`,
            is_live_meta_action: true,
            current_value_label: `$${curDaily.toFixed(2)}/día`,
            target_value_label: `$${lowered.toFixed(2)}/día (-20%)`,
            target_daily_budget_usd: lowered,
            estimated_savings_usd: round2((curDaily - lowered) * 7),
          });
          continue;
        }
      }

      // Winning ACTIVE daily AdSet -> Safe Scale +20% (NEVER on lifetime, NEVER if erroneous >= 25%)
      const isGoodQuality = campCrmLeads < 4 || campErrRate < 25;
      const isStrongLeadAdSet =
        isLeadsCampaign &&
        adset.meta_leads >= 3 &&
        adset.cpl > 0 &&
        adset.cpl <= Math.min(round2(maxCplUsd * 0.75), avgAdSetCpl > 0 ? round2(avgAdSetCpl * 0.9) : maxCplUsd * 0.75) &&
        (adset.frequency === 0 || adset.frequency < 2.8);
      if (
        asIsActiveLive &&
        adset.can_edit_daily_budget &&
        (adset.daily_budget || 0) >= 2 &&
        (adset.daily_budget || 0) < 500 &&
        isGoodQuality &&
        isStrongLeadAdSet
      ) {
        const curDaily = adset.daily_budget!;
        const nextDaily = computeSafeScaleBudgetUsd(curDaily);
        if (nextDaily > curDaily) {
          const pctUp = Math.round(((nextDaily - curDaily) / curDaily) * 100);
          flaggedAdSetIds.add(adset.id);
          pushRec({
            key: `scale_winner_budget:adset:${adset.id}`,
            rule_code: 'scale_winner_budget',
            category: 'opportunity',
            severity: 'positive',
            priority_score: 86,
            source: 'meta_crm',
            title: `Escalar conjunto ganador (+${pctUp}%): ${adset.name}`,
            summary: `Rendimiento comprobado (${adset.meta_leads} leads a $${adset.cpl.toFixed(2)}/lead y baja fatiga ${adset.frequency || '—'}x). Subir +${pctUp}% escala sin reiniciar el aprendizaje de Meta.`,
            why_numbers: [
              `CPL: $${adset.cpl.toFixed(2)} (${adset.meta_leads} leads)`,
              `Presupuesto: $${curDaily.toFixed(2)} → $${nextDaily.toFixed(2)}/día`,
              ...(adset.frequency > 0 ? [`Frecuencia sana: ${adset.frequency}x`] : []),
              ...(camp.crm_won_deals ? [`${camp.crm_won_deals} venta(s) CRM`] : []),
            ],
            entity_type: 'adset',
            entity_id: adset.id,
            entity_name: adset.name,
            campaign_id: camp.campaign_id,
            campaign_name: camp.campaign_name,
            campaign_status: camp.normalized_status || 'other',
            thumbnail_url: camp.thumbnail_url || null,
            action_type: 'scale_budget',
            action_label: `Escalar a $${nextDaily.toFixed(2)}/día (+${pctUp}%)`,
            is_live_meta_action: true,
            current_value_label: `$${curDaily.toFixed(2)}/día`,
            target_value_label: `$${nextDaily.toFixed(2)}/día (+${pctUp}%)`,
            target_daily_budget_usd: nextDaily,
            estimated_savings_usd: null,
          });
        }
      }
    }

    // 2D. Winning ACTIVE CBO Campaign -> Safe Scale +20%
    const isGoodCampaignQuality = campCrmLeads < 4 || campErrRate < 25;
    const isCboWinner =
      isCampaignActive &&
      bundle.can_edit_campaign_budget &&
      (bundle.campaign_daily_budget || 0) >= 2 &&
      (bundle.campaign_daily_budget || 0) < 500 &&
      isGoodCampaignQuality &&
      (((camp.crm_won_deals || 0) >= 1 && (camp.roas || 0) >= 2.0) ||
        (isLeadsCampaign &&
          camp.meta_leads >= 3 &&
          camp.cpl > 0 &&
          camp.cpl <= round2(maxCplUsd * 0.75) &&
          (camp.frequency || 0) < 2.8));

    if (isCboWinner) {
      const curDaily = bundle.campaign_daily_budget!;
      const nextDaily = computeSafeScaleBudgetUsd(curDaily);
      if (nextDaily > curDaily) {
        const pctUp = Math.round(((nextDaily - curDaily) / curDaily) * 100);
        pushRec({
          key: `scale_winner_budget:campaign:${camp.campaign_id}`,
          rule_code: 'scale_winner_budget',
          category: 'opportunity',
          severity: 'positive',
          priority_score: 88,
          source: 'meta_crm',
          title: `Escalar campaña ganadora (+${pctUp}%): ${camp.campaign_name}`,
          summary: `${(camp.crm_won_deals || 0) > 0 ? `ROAS ${camp.roas}x con ${camp.crm_won_deals} cierre(s) CRM` : `${camp.meta_leads} leads a $${camp.cpl.toFixed(2)} CPL`}. Escalar +${pctUp}% protege la fase de aprendizaje y actualiza el monitor 15m.`,
          why_numbers: [
            `Presupuesto: $${curDaily.toFixed(2)} → $${nextDaily.toFixed(2)}/día`,
            ...(camp.roas ? [`ROAS CRM: ${camp.roas}x ($${(camp.crm_won_amount || 0).toFixed(0)})`] : []),
            `CPL: $${camp.cpl.toFixed(2)} (${camp.meta_leads} leads)`,
          ],
          entity_type: 'campaign',
          entity_id: camp.campaign_id,
          entity_name: camp.campaign_name,
          campaign_id: camp.campaign_id,
          campaign_name: camp.campaign_name,
          campaign_status: camp.normalized_status || 'other',
          thumbnail_url: camp.thumbnail_url || null,
          action_type: 'scale_budget',
          action_label: `Escalar a $${nextDaily.toFixed(2)}/día (+${pctUp}%)`,
          is_live_meta_action: true,
          current_value_label: `$${curDaily.toFixed(2)}/día`,
          target_value_label: `$${nextDaily.toFixed(2)}/día (+${pctUp}%)`,
          target_daily_budget_usd: nextDaily,
          estimated_savings_usd: null,
        });
      }
    }

    // 2E. Winning Ad in completed/paused campaign (or when 0 active campaigns) -> Replicate at $5/day!
    const winnerAd = ads.find((a) => a.performance_tag === 'winner' && (a.meta_leads >= 3 || a.crm_won_deals >= 1));
    if (winnerAd && (isCompleted || camp.normalized_status === 'paused' || !hasAnyActiveCampaign)) {
      pushRec({
        key: `replicate_winner_creative:${winnerAd.id}`,
        rule_code: 'replicate_winner_creative',
        category: 'opportunity',
        severity: 'positive',
        priority_score: !hasAnyActiveCampaign ? 90 : 80,
        source: 'meta_crm',
        title: `Replicar creativo ganador ($5/día): ${winnerAd.name}`,
        summary: `${!hasAnyActiveCampaign ? 'No tienes campañas activas hoy. ' : ''}Este fue tu mejor anuncio${winnerAd.adset_name ? ` (en "${winnerAd.adset_name}")` : ''}. Lanza un relevo diario desde $5/día usando este ángulo ganador y descarta los anuncios caros.`,
        why_numbers: [
          winnerAd.crm_won_deals > 0
            ? `ROAS ${winnerAd.roas}x (${winnerAd.crm_won_deals} venta${winnerAd.crm_won_deals === 1 ? '' : 's'})`
            : `CPL ganador: $${winnerAd.cpl.toFixed(2)}`,
          `${winnerAd.meta_leads} leads Meta`,
          ...(winnerAd.click_to_lead_pct > 0 ? [`Conv. form: ${winnerAd.click_to_lead_pct}%`] : []),
          ...(winnerAd.adset_name ? [`Audiencia: ${winnerAd.adset_name.slice(0, 38)}`] : []),
        ],
        entity_type: 'ad',
        entity_id: winnerAd.id,
        entity_name: winnerAd.name,
        campaign_id: camp.campaign_id,
        campaign_name: camp.campaign_name,
        campaign_status: camp.normalized_status || 'other',
        thumbnail_url: winnerAd.thumbnail_url || camp.thumbnail_url || null,
        action_type: 'launch_relay',
        action_label: 'Crear relevo ($5/día)',
        is_live_meta_action: false,
        current_value_label: isCompleted ? 'FINALIZADA' : 'PAUSADA',
        target_value_label: 'Nueva campaña $5/día',
        target_daily_budget_usd: 5,
        estimated_savings_usd: null,
      });
    }
  }

  // ── 3. CRM-Side Quality & Conversion Leaks (What Meta Ads Manager CANNOT See!) ──
  const mq = input.metaQuality || null;
  if (mq && mq.total_leads >= 5 && mq.erroneous_rate_pct >= 15) {
    pushRec({
      key: 'crm_high_erroneous_leads:account',
      rule_code: 'crm_high_erroneous_leads',
      category: 'crm_quality',
      severity: mq.erroneous_rate_pct >= 25 ? 'high' : 'medium',
      priority_score: mq.erroneous_rate_pct >= 25 ? 81 : 68,
      source: 'crm',
      title: `${mq.erroneous_rate_pct}% de tus leads Meta llegaron con datos erróneos`,
      summary: `${mq.erroneous_leads} de ${mq.total_leads} leads entraron con teléfono inválido o datos falsos (~$${mq.estimated_erroneous_spend.toFixed(2)} perdidos). Agrega 1 pregunta filtro obligatoria en el formulario instantáneo para subir calidad.`,
      why_numbers: [
        `${mq.erroneous_leads} erróneos (${mq.erroneous_rate_pct}%)`,
        `Gasto perdido est.: $${mq.estimated_erroneous_spend.toFixed(2)}`,
        ...(mq.effective_valid_cpl ? [`CPL válido real: $${mq.effective_valid_cpl.toFixed(2)}`] : []),
      ],
      entity_type: 'account',
      entity_id: 'crm_erroneous',
      entity_name: 'Calidad de formularios Meta',
      campaign_id: null,
      campaign_name: null,
      campaign_status: null,
      thumbnail_url: null,
      action_type: 'open_leads_erroneous',
      action_label: `Ver ${mq.erroneous_leads} erróneos en CRM`,
      is_live_meta_action: false,
      current_value_label: `${mq.erroneous_rate_pct}% erróneos`,
      target_value_label: '< 10% erróneos',
      target_daily_budget_usd: null,
      estimated_savings_usd: mq.estimated_erroneous_spend > 0 ? mq.estimated_erroneous_spend : null,
    });
  }

  if (mq && mq.uncontacted_leads >= 3) {
    const staleCount = (mq.uncontacted_items || []).filter((i) => i.days_waiting >= 2).length;
    pushRec({
      key: 'crm_uncontacted_leads:account',
      rule_code: 'crm_uncontacted_leads',
      category: 'crm_quality',
      severity: staleCount >= 3 || mq.uncontacted_leads >= 8 ? 'high' : 'medium',
      priority_score: staleCount >= 3 ? 83 : 66,
      source: 'crm',
      title: `${mq.uncontacted_leads} leads de Meta siguen sin contactar en el CRM`,
      summary: `${staleCount > 0 ? `${staleCount} ${staleCount === 1 ? 'lleva' : 'llevan'} 2+ días esperando respuesta. ` : ''}Antes de subir inversión en Meta, atiende estos prospectos pagados para mejorar tu tasa de cierre real.`,
      why_numbers: [
        `Sin contactar: ${mq.uncontacted_leads} leads`,
        ...(staleCount > 0 ? [`2+ días esperando: ${staleCount}`] : []),
        `Válidos del período: ${mq.valid_leads}`,
      ],
      entity_type: 'account',
      entity_id: 'crm_uncontacted',
      entity_name: 'Seguimiento comercial CRM',
      campaign_id: null,
      campaign_name: null,
      campaign_status: null,
      thumbnail_url: null,
      action_type: 'open_leads_uncontacted',
      action_label: `Abrir ${mq.uncontacted_leads} pendientes`,
      is_live_meta_action: false,
      current_value_label: `${mq.uncontacted_leads} sin contactar`,
      target_value_label: '0 pendientes > 24h',
      target_daily_budget_usd: null,
      estimated_savings_usd: null,
    });
  }

  // ── 4. Meta Graph API Native Recommendations (Opportunity Score & Tips) ────
  // Map every campaign, adset, and ad ID back to its parent campaign so native
  // Meta recommendations attach cleanly to the exact campaign row in the CRM.
  const campById = new Map<string, MetaAdsCampaignPoint>();
  const campByObjectId = new Map<string, MetaAdsCampaignPoint>();
  for (const c of input.campaigns || []) {
    const cid = String(c.campaign_id);
    campById.set(cid, c);
    campByObjectId.set(cid, c);
  }
  for (const b of input.bundles || []) {
    const c = b.campaign;
    campByObjectId.set(String(c.campaign_id), c);
    for (const s of b.adsets || []) {
      if (s?.id) campByObjectId.set(String(s.id), c);
    }
    for (const a of b.ads || []) {
      if (a?.id) campByObjectId.set(String(a.id), c);
    }
  }

  // Deduplicate repeated identical Meta native recommendations on the same campaign
  // (e.g., Meta API emits 3 identical "GEN_AI_MVP" items for 3 ads in the same campaign).
  const dedupedNativeMap = new Map<string, { rec: Omit<MetaRecommendationItem, 'dismissed'>; count: number }>();
  for (const nativeRec of input.metaNativeRecommendations || []) {
    const normalized = normalizeMetaNativeRecommendation(nativeRec, campByObjectId, {
      capiEnabled: Boolean(input.capiEnabled),
    });
    if (!normalized) continue;
    const dedupeSig = `${normalized.title.toLowerCase()}::${normalized.campaign_id || 'account'}::${normalized.action_type}`;
    const existing = dedupedNativeMap.get(dedupeSig);
    if (!existing) {
      dedupedNativeMap.set(dedupeSig, { rec: normalized, count: 1 });
    } else {
      existing.count += 1;
      // Sum opportunity score lift cleanly (preserving exact total potential lift!)
      const prevLift = Number(existing.rec.opportunity_score_lift) || 0;
      const addLift = Number(normalized.opportunity_score_lift) || 0;
      if (prevLift + addLift > 0) {
        existing.rec.opportunity_score_lift = round2(prevLift + addLift);
        existing.rec.why_numbers = existing.rec.why_numbers.map((chip) =>
          /^\+\d+(?:\.\d+)?\s+pts\s+Puntuación de oportunidad/i.test(chip)
            ? `+${existing.rec.opportunity_score_lift} pts Puntuación de oportunidad`
            : chip,
        );
      }
      if (!existing.rec.why_numbers.some((c) => c.startsWith('Aplica a '))) {
        existing.rec.why_numbers.splice(1, 0, `Aplica a ${existing.count} anuncios/conjuntos`);
      } else {
        existing.rec.why_numbers = existing.rec.why_numbers.map((c) =>
          c.startsWith('Aplica a ') ? `Aplica a ${existing.count} anuncios/conjuntos` : c,
        );
      }
    }
  }
  for (const { rec } of dedupedNativeMap.values()) {
    pushRec(rec);
  }

  // Sort: non-dismissed first, then highest priority_score, then estimated savings
  items.sort((a, b) => {
    if (a.dismissed !== b.dismissed) return a.dismissed ? 1 : -1;
    if (b.priority_score !== a.priority_score) return b.priority_score - a.priority_score;
    return (b.estimated_savings_usd || 0) - (a.estimated_savings_usd || 0);
  });

  const activeItems = items.filter((r) => !r.dismissed);
  // Avoid double-counting overlapping Ad + AdSet + CRM waste inside the same campaign.
  const adSavingsByCamp = new Map<string, number>();
  const adsetSavingsByCamp = new Map<string, number>();
  let crmSavings = 0;
  for (const r of activeItems) {
    const val = Number(r.estimated_savings_usd) || 0;
    if (val <= 0) continue;
    if (r.rule_code === 'crm_high_erroneous_leads') {
      crmSavings += val;
    } else if (r.entity_type === 'ad') {
      const ck = r.campaign_id || 'unknown';
      adSavingsByCamp.set(ck, (adSavingsByCamp.get(ck) || 0) + val);
    } else if (r.entity_type === 'adset' || r.entity_type === 'campaign') {
      const ck = r.campaign_id || r.entity_id || 'unknown';
      adsetSavingsByCamp.set(ck, (adsetSavingsByCamp.get(ck) || 0) + val);
    }
  }
  const campKeys = new Set([...adSavingsByCamp.keys(), ...adsetSavingsByCamp.keys()]);
  let metaNonOverlappingSavings = 0;
  for (const ck of campKeys) {
    metaNonOverlappingSavings += Math.max(adSavingsByCamp.get(ck) || 0, adsetSavingsByCamp.get(ck) || 0);
  }
  const totalSavings = round2(Math.max(metaNonOverlappingSavings, crmSavings));

  const activeMetaNative = activeItems.filter((r) => r.source === 'meta_api');
  const rawOppScore =
    typeof input.opportunityScore === 'number' && Number.isFinite(input.opportunityScore)
      ? Math.max(0, Math.min(100, Math.round(input.opportunityScore)))
      : null;
  const potentialLift = round2(
    activeMetaNative.reduce((acc, r) => acc + (Number(r.opportunity_score_lift) > 0 ? Number(r.opportunity_score_lift) : 0), 0),
  );
  const potentialOppScore =
    rawOppScore !== null && potentialLift > 0 ? Math.min(100, Math.round(rawOppScore + potentialLift)) : rawOppScore;

  return {
    recommendations: items,
    summary: {
      total: items.length,
      active_count: activeItems.length,
      dismissed_count: items.length - activeItems.length,
      critical_count: activeItems.filter((r) => r.category === 'critical').length,
      opportunity_count: activeItems.filter((r) => r.category === 'opportunity').length,
      warning_count: activeItems.filter((r) => r.category === 'warning').length,
      crm_quality_count: activeItems.filter((r) => r.category === 'crm_quality').length,
      meta_native_count: activeMetaNative.length,
      live_actionable_count: activeItems.filter((r) => r.is_live_meta_action).length,
      estimated_savings_usd: totalSavings,
      opportunity_score: rawOppScore,
      potential_score_lift: potentialLift,
      potential_opportunity_score: potentialOppScore,
      ...(typeof input.metaNativeEndpointOk === 'boolean'
        ? { meta_native_endpoint_ok: input.metaNativeEndpointOk }
        : {}),
      ...(input.metaNativeError ? { meta_native_error: input.metaNativeError } : {}),
      analyzed_campaigns: (input.campaigns || []).length,
      analyzed_adsets: analyzedAdSets,
      analyzed_ads: analyzedAds,
      generated_at: now.toISOString(),
    },
  };
}

// =============================================================================
// META NATIVE RECOMMENDATIONS NORMALIZER (Opportunity Score & Graph API v22+)
// =============================================================================

const META_REC_TYPE_LABELS_ES: Record<string, string> = {
  CAPI_CRM_SETUP: 'Conecta tu CRM con la API de conversiones de Meta',
  CONVERSIONS_API: 'Conecta tu CRM con la API de conversiones de Meta',
  CONVERSIONS_API_CRM: 'Conecta tu CRM con la API de conversiones de Meta',
  CRM_INTEGRATION: 'Conecta tu CRM con la API de conversiones de Meta',
  CONVERSION_LEADS: 'Optimiza con clientes potenciales de conversión (CAPI CRM)',
  REELS_PC_RECOMMENDATION: 'Agregar video vertical 9:16 con audio para Reels',
  REELS_PLACEMENT: 'Agregar video vertical 9:16 con audio para Reels',
  REELS_CREATIVE: 'Optimizar creativos verticales 9:16 para Reels',
  GEN_AI_MVP: 'Agregar variaciones creativas con IA de Meta',
  GENERATIVE_AI: 'Agregar variaciones creativas con IA de Meta',
  MUSIC: 'Agregar música automática a tus anuncios',
  ADD_MUSIC: 'Agregar música automática a tus anuncios',
  ADVANTAGE_PLUS_AUDIENCE: 'Activar audiencia Advantage+',
  ADVANTAGE_PLUS_CREATIVE: 'Activar mejoras creativas Advantage+',
  ADVANTAGE_PLUS_PLACEMENTS: 'Usar ubicaciones Advantage+',
  CREATIVE_FATIGUE: 'Renovar creativo con fatiga',
  CREATIVE_LIMITED: 'Anuncio limitado por creativo',
  BUDGET_LIMITED: 'Presupuesto limitado en entrega',
  BUDGET_AND_BIDDING: 'Ajustar presupuesto o puja sugerida por Meta',
  AUCTION_OVERLAP: 'Reducir superposición de subastas',
  FRAGMENTATION: 'Consolidar conjuntos de anuncios fragmentados',
  LEARNING_LIMITED: 'Salir de fase de aprendizaje limitado',
  ZERO_IMPRESSION: 'Anuncio sin impresiones',
};

export function cleanMetaNativeSummary(raw: string): string {
  return String(raw || '')
    .replace(/\s*(Información sobre las relaciones de aspecto|Información sobre el seguimiento de las conversiones|Ver Condiciones|Más información|Learn more)\s*\.?$/i, '')
    .trim();
}

export function humanizeMetaRecommendationType(rawType?: string | null): string {
  const clean = String(rawType || '').trim();
  if (!clean) return 'Recomendación oficial de Meta Ads';
  const upper = clean.toUpperCase().replace(/[\s-]+/g, '_');
  if (META_REC_TYPE_LABELS_ES[upper]) return META_REC_TYPE_LABELS_ES[upper];
  for (const [k, label] of Object.entries(META_REC_TYPE_LABELS_ES)) {
    if (upper.includes(k)) return label;
  }
  const readable = clean.replace(/[_-]+/g, ' ').trim();
  return readable.charAt(0).toUpperCase() + readable.slice(1).toLowerCase();
}

export function formatMetaLiftEstimate(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw === 0) return null;
    return `${raw > 0 ? '+' : ''}${round2(raw)}%`;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed ? trimmed.slice(0, 120) : null;
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, any>;
    if (typeof obj.formatted_lift === 'string' && obj.formatted_lift.trim()) {
      return obj.formatted_lift.trim().slice(0, 120);
    }
    if (typeof obj.text === 'string' && obj.text.trim()) {
      return obj.text.trim().slice(0, 120);
    }
    if (typeof obj.estimated_additional_conversions === 'number' && obj.estimated_additional_conversions > 0) {
      return `+${round2(obj.estimated_additional_conversions)} conversiones est.`;
    }
    if (typeof obj.cost_per_result_reduction_pct === 'number' && obj.cost_per_result_reduction_pct > 0) {
      return `-${round2(obj.cost_per_result_reduction_pct)}% costo por resultado`;
    }
    const entries = Object.entries(obj)
      .filter(([, v]) => (typeof v === 'string' && v.trim()) || (typeof v === 'number' && Number.isFinite(v)))
      .slice(0, 2);
    if (entries.length > 0) {
      return entries.map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ').slice(0, 120);
    }
  }
  return null;
}

export function isMetaCapiRecommendation(raw: {
  type?: string | null;
  title?: string | null;
  message?: string | null;
}): boolean {
  const hay = `${raw.type || ''} ${raw.title || ''} ${raw.message || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    hay.includes('conversions_api') ||
    hay.includes('conversions api') ||
    hay.includes('api de conversiones') ||
    hay.includes('conversion_leads') ||
    hay.includes('conversion leads') ||
    hay.includes('crm_integration') ||
    hay.includes('capi') ||
    (hay.includes('crm') && (hay.includes('conversion') || hay.includes('dataset') || hay.includes('pixel')))
  );
}

export function parseNumericOpportunityLift(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return round2(raw);
  }
  if (typeof raw === 'string') {
    const m = raw.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) return round2(n);
    }
  }
  return null;
}

export function normalizeMetaNativeRecommendation(
  nativeRec: MetaNativeRecommendationLike | null | undefined,
  campByObjectId: Map<string, MetaAdsCampaignPoint>,
  opts: { capiEnabled?: boolean } = {},
): Omit<MetaRecommendationItem, 'dismissed'> | null {
  if (!nativeRec || typeof nativeRec !== 'object') return null;

  const content =
    nativeRec.recommendation_content && typeof nativeRec.recommendation_content === 'object'
      ? nativeRec.recommendation_content
      : null;

  const rawType = String(nativeRec.type || nativeRec.recommendation_type || '').trim();
  const rawTitle = String(
    nativeRec.title ||
      content?.title ||
      content?.headline ||
      '',
  ).trim();
  const title = rawTitle
    ? humanizeMetaRecommendationType(rawTitle) === rawTitle && !/^[A-Z0-9_\s-]+$/.test(rawTitle)
      ? rawTitle
      : humanizeMetaRecommendationType(rawType || rawTitle)
    : rawType
      ? humanizeMetaRecommendationType(rawType)
      : '';
  const message = cleanMetaNativeSummary(
    String(
      nativeRec.message ||
        content?.body ||
        content?.description ||
        content?.message ||
        nativeRec.description ||
        '',
    ),
  );

  if (!title && !message) return null;

  const objectIds: string[] = [];
  if (Array.isArray(nativeRec.object_ids)) {
    for (const oid of nativeRec.object_ids) {
      const s = String(oid || '').trim();
      if (s) objectIds.push(s);
    }
  }
  if (nativeRec.campaign_id) {
    const cid = String(nativeRec.campaign_id).trim();
    if (cid && !objectIds.includes(cid)) objectIds.unshift(cid);
  }

  let matchedCampaign: MetaAdsCampaignPoint | null = null;
  for (const oid of objectIds) {
    const hit = campByObjectId.get(oid);
    if (hit) {
      matchedCampaign = hit;
      break;
    }
  }

  const primaryObjId = objectIds[0] || (matchedCampaign ? String(matchedCampaign.campaign_id) : 'account');
  const signature = String(nativeRec.recommendation_signature || '').trim() || null;
  const externalUrl = String(nativeRec.url || nativeRec.recommendation_url || content?.url || '').trim() || null;
  const scoreLift =
    parseNumericOpportunityLift(nativeRec.opportunity_score_lift) ??
    parseNumericOpportunityLift(content?.opportunity_score_lift) ??
    parseNumericOpportunityLift(nativeRec.score_lift) ??
    null;
  const liftText =
    formatMetaLiftEstimate(nativeRec.lift_estimate) ?? formatMetaLiftEstimate(content?.lift_estimate) ?? null;

  const isCapi = isMetaCapiRecommendation({ type: rawType, title, message });
  const imp = String(nativeRec.importance || nativeRec.confidence || '').toUpperCase();
  const isHigh = imp === 'HIGH' || (scoreLift !== null && scoreLift >= 5) || isCapi;

  const keySlug = (rawType || nativeRec.code || title || 'tip')
    .toString()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  const key = `meta_native:${keySlug || 'tip'}:${primaryObjId}`;

  const whyNumbers: string[] = ['Fuente: Meta Ads oficial'];
  if (scoreLift !== null) {
    whyNumbers.push(`+${scoreLift} pts Puntuación de oportunidad`);
  }
  if (liftText) {
    whyNumbers.push(`Impacto est.: ${liftText}`);
  }
  if (nativeRec.blame_field) {
    whyNumbers.push(`Área: ${String(nativeRec.blame_field)}`);
  }
  if (isCapi && opts.capiEnabled) {
    whyNumbers.push('CAPI ya activo en Arias CRM');
  }

  let actionType: MetaRecommendationActionType = 'none';
  let actionLabel = 'Ver en Meta';
  let isLiveMetaAction = false;

  if (isCapi) {
    actionType = 'configure_capi';
    actionLabel = opts.capiEnabled ? 'Ver estado CAPI' : 'Configurar CAPI en CRM';
    isLiveMetaAction = false;
  } else if (signature) {
    actionType = 'apply_meta_native';
    actionLabel = 'Aplicar en Meta';
    isLiveMetaAction = true;
  } else if (matchedCampaign) {
    actionType = 'open_detail';
    actionLabel = 'Revisar campaña';
  }

  return {
    key,
    rule_code: 'meta_native_opportunity',
    category: isHigh ? 'opportunity' : 'warning',
    severity: isCapi && opts.capiEnabled ? 'positive' : isHigh ? 'high' : 'medium',
    priority_score: isCapi
      ? opts.capiEnabled
        ? 36
        : 78
      : scoreLift !== null && scoreLift >= 8
        ? 74
        : isHigh
          ? 64
          : 50,
    source: 'meta_api',
    title: title || 'Recomendación oficial de Meta Ads',
    summary: message || title,
    why_numbers: whyNumbers,
    entity_type: matchedCampaign ? 'campaign' : 'account',
    entity_id: matchedCampaign ? String(matchedCampaign.campaign_id) : primaryObjId,
    entity_name: matchedCampaign ? matchedCampaign.campaign_name : title || 'Cuenta Meta Ads',
    campaign_id: matchedCampaign ? String(matchedCampaign.campaign_id) : null,
    campaign_name: matchedCampaign ? matchedCampaign.campaign_name : null,
    campaign_status: matchedCampaign?.normalized_status || null,
    thumbnail_url: matchedCampaign?.thumbnail_url || null,
    action_type: actionType,
    action_label: actionLabel,
    is_live_meta_action: isLiveMetaAction,
    current_value_label: isCapi ? (opts.capiEnabled ? 'CAPI CRM activo' : 'CAPI CRM sin conectar') : null,
    target_value_label: isCapi
      ? opts.capiEnabled
        ? 'Enviando etapas automáticamente'
        : scoreLift
          ? `+${scoreLift} pts · Optimizar por calidad`
          : 'Optimizar por leads calificados y cierres'
      : scoreLift
        ? `+${scoreLift} pts oportunidad`
        : null,
    target_daily_budget_usd: null,
    estimated_savings_usd: null,
    opportunity_score_lift: scoreLift,
    meta_recommendation_signature: signature,
    meta_recommendation_type: rawType || null,
    meta_external_url: externalUrl,
  };
}

// =============================================================================
// META CONVERSIONS API (CAPI) FOR CRM — MULTI-TENANT SAAS HELPERS
// =============================================================================

export interface MetaCapiStageMappingEntry {
  enabled: boolean;
  event_name: string;
  send_value?: boolean;
}

export type MetaCapiStageMap = Record<string, MetaCapiStageMappingEntry>;

export const DEFAULT_META_CAPI_STAGE_MAP: MetaCapiStageMap = {
  Prospecto: { enabled: false, event_name: 'Lead', send_value: false },
  'Lead calificado': { enabled: true, event_name: 'QualifiedLead', send_value: false },
  'En seguimiento': { enabled: false, event_name: 'Contacted', send_value: false },
  Negociación: { enabled: true, event_name: 'Opportunity', send_value: false },
  Cerrado: { enabled: true, event_name: 'Converted', send_value: true },
  Cliente: { enabled: true, event_name: 'Converted', send_value: true },
  Perdido: { enabled: false, event_name: 'Disqualified', send_value: false },
  Erróneo: { enabled: true, event_name: 'Disqualified', send_value: false },
};

export function normalizeMetaDatasetId(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '').trim();
  if (digits.length < 5 || digits.length > 30) return '';
  return digits;
}

export function sanitizeMetaCapiStageMap(raw: unknown): MetaCapiStageMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_META_CAPI_STAGE_MAP };
  }
  const out: MetaCapiStageMap = {};
  const entries = Object.entries(raw as Record<string, any>).slice(0, 30);
  for (const [stageName, cfg] of entries) {
    const cleanStage = String(stageName || '').trim().slice(0, 64);
    if (!cleanStage || !cfg || typeof cfg !== 'object') continue;
    const rawEvent = String(cfg.event_name || '')
      .trim()
      .replace(/[^a-zA-Z0-9 _-]/g, '')
      .slice(0, 64);
    if (!rawEvent) continue;
    out[cleanStage] = {
      enabled: Boolean(cfg.enabled),
      event_name: rawEvent,
      send_value: Boolean(cfg.send_value),
    };
  }
  return Object.keys(out).length > 0 ? out : { ...DEFAULT_META_CAPI_STAGE_MAP };
}

export function normalizeEmailForMetaCapi(raw?: string | null): string | null {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return clean;
}

export function normalizePhoneForMetaCapi(raw?: string | null, defaultCountryCode = ''): string | null {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }
  if (digits.length === 8 && defaultCountryCode) {
    digits = `${defaultCountryCode.replace(/\D/g, '')}${digits}`;
  }
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

export function maskSecretTokenHint(raw?: string | null): string | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  if (clean.length <= 6) return '••••••';
  return `••••${clean.slice(-4)}`;
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function computeCapiRetryDelayMinutes(attempts: number): number {
  const table = [2, 10, 30, 120, 360];
  const idx = Math.max(0, Math.min(table.length - 1, (Number(attempts) || 1) - 1));
  return table[idx];
}

export function buildDeterministicCapiEventId(leadId: string, metaEventName: string): string {
  const slug = String(metaEventName || 'event')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `arias_capi:${String(leadId).trim()}:${slug || 'event'}`;
}

export interface MetaCapiEventBuildInput {
  event_name: string;
  event_time: number;
  event_id: string;
  crm_status?: string | null;
  meta_leadgen_id?: string | null;
  email?: string | null;
  phone?: string | null;
  default_country_code?: string;
  value?: number | null;
  currency?: string | null;
  lead_event_source?: string;
  nowSec?: number;
}

/**
 * Builds a Meta Conversions API for CRM event compliant with Meta Graph API specs:
 * - action_source = "system_generated"
 * - custom_data.event_source = "crm"
 * - user_data.lead_id UNHASHED (15-17 digit Facebook leadgen_id)
 * - user_data.em / user_data.ph SHA-256 hashed fallback/match keys
 */
export async function buildMetaCapiEventPayload(input: MetaCapiEventBuildInput): Promise<
  | {
      ok: true;
      event: Record<string, any>;
      match_keys: { has_lead_id: boolean; has_email: boolean; has_phone: boolean };
    }
  | { ok: false; reason: string }
> {
  const eventName = String(input.event_name || '').trim();
  const eventId = String(input.event_id || '').trim();
  if (!eventName || !eventId) {
    return { ok: false, reason: 'Falta event_name o event_id' };
  }

  const nowSec = Math.floor(input.nowSec ?? Date.now() / 1000);
  // Meta rejects future event_time; clamp to nowSec and ensure positive Unix timestamp.
  const rawTime = Math.floor(Number(input.event_time) || nowSec);
  const eventTime = Math.min(nowSec, Math.max(1_600_000_000, rawTime));

  const userData: Record<string, any> = {};
  const leadgenDigits = String(input.meta_leadgen_id || '').replace(/\D/g, '');
  const hasLeadId = leadgenDigits.length >= 10 && leadgenDigits.length <= 25;
  if (hasLeadId) {
    // Per Meta CAPI for CRM spec, lead_id MUST NOT be hashed.
    userData.lead_id = leadgenDigits;
  }

  const normEmail = normalizeEmailForMetaCapi(input.email);
  const hasEmail = Boolean(normEmail);
  if (normEmail) {
    userData.em = [await sha256Hex(normEmail)];
  }

  const normPhone = normalizePhoneForMetaCapi(input.phone, input.default_country_code || '');
  const hasPhone = Boolean(normPhone);
  if (normPhone) {
    userData.ph = [await sha256Hex(normPhone)];
  }

  if (!hasLeadId && !hasEmail && !hasPhone) {
    return { ok: false, reason: 'Lead sin lead_id de Meta, correo ni teléfono válido para emparejar' };
  }

  const customData: Record<string, any> = {
    event_source: 'crm',
    lead_event_source: String(input.lead_event_source || 'Arias CRM').trim() || 'Arias CRM',
  };
  if (input.crm_status) {
    customData.crm_stage = String(input.crm_status).trim();
  }
  const numericVal = Number(input.value);
  if (Number.isFinite(numericVal) && numericVal > 0) {
    customData.value = round2(numericVal);
    customData.currency = String(input.currency || 'USD').trim().toUpperCase().slice(0, 3) || 'USD';
  }

  return {
    ok: true,
    event: {
      event_name: eventName,
      event_time: eventTime,
      event_id: eventId,
      action_source: 'system_generated',
      user_data: userData,
      custom_data: customData,
    },
    match_keys: {
      has_lead_id: hasLeadId,
      has_email: hasEmail,
      has_phone: hasPhone,
    },
  };
}

// =============================================================================
// MULTI-ADSET B2B TARGETING + MULTI-TENANT SAAS AGENCY MODE HELPERS
// =============================================================================

export interface MetaTargetingItem {
  id: string;
  name: string;
}

export interface MetaAdSetTargetingInput {
  countries?: string[] | null;
  age_min?: number | null;
  age_max?: number | null;
  advantage_audience?: boolean | number | null;
  interests?: MetaTargetingItem[] | null;
  work_positions?: MetaTargetingItem[] | null;
  behaviors?: MetaTargetingItem[] | null;
}

function sanitizeTargetingItems(raw?: MetaTargetingItem[] | null, maxItems = 25): MetaTargetingItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: MetaTargetingItem[] = [];
  for (const item of raw) {
    const id = String(item?.id || '').trim();
    const name = String(item?.name || '').trim();
    if (!/^\d{4,30}$/.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: name.slice(0, 140) });
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Builds a valid Meta Marketing API v22.0 AdSet targeting JSON object supporting:
 * - Open audience (country + age + optional Advantage+ Audience)
 * - Detailed B2B targeting via `flexible_spec` (interests, work_positions, behaviors)
 */
export function buildMetaAdSetTargeting(input: MetaAdSetTargetingInput): Record<string, any> {
  const countries =
    Array.isArray(input.countries) && input.countries.length > 0
      ? [...new Set(input.countries.map((c) => String(c || '').toUpperCase().trim()).filter((c) => /^[A-Z]{2}$/.test(c)))]
      : ['SV'];
  const ageMin = Math.max(18, Math.min(65, Math.round(Number(input.age_min) || 24)));
  const ageMax = Math.max(ageMin, Math.min(65, Math.round(Number(input.age_max) || 65)));
  const advantageOn = input.advantage_audience === true || input.advantage_audience === 1 ? 1 : 0;

  const interests = sanitizeTargetingItems(input.interests);
  const workPositions = sanitizeTargetingItems(input.work_positions);
  const behaviors = sanitizeTargetingItems(input.behaviors);

  const spec: Record<string, any> = {
    geo_locations: {
      countries: countries.length > 0 ? countries : ['SV'],
      location_types: ['home', 'recent'],
    },
    age_min: ageMin,
    age_max: ageMax,
    targeting_automation: {
      advantage_audience: advantageOn,
    },
  };

  if (interests.length > 0 || workPositions.length > 0 || behaviors.length > 0) {
    const flexBucket: Record<string, MetaTargetingItem[]> = {};
    if (interests.length > 0) flexBucket.interests = interests;
    if (workPositions.length > 0) flexBucket.work_positions = workPositions;
    if (behaviors.length > 0) flexBucket.behaviors = behaviors;
    spec.flexible_spec = [flexBucket];
  }

  return spec;
}

export interface SocialAgencyScope {
  enabled: boolean;
  user_id: string;
  company_id: string;
  can_planning: boolean;
  can_publish: boolean;
  can_meta_ads: boolean;
  publish_requires_approval: boolean;
  allowed_account_ids: string[];
  allowed_page_ids: string[];
  campaign_scope: 'own_and_assigned' | 'all_account';
  assigned_campaign_ids: string[];
  owned_campaign_ids: string[];
  max_daily_budget_usd: number | null;
}

export function validateAgencyDailyBudgetCap(
  dailyBudgetUsd: number,
  maxDailyBudgetUsd: number | null | undefined,
): { ok: true } | { ok: false; error: string } {
  const cap = Number(maxDailyBudgetUsd);
  if (!Number.isFinite(cap) || cap <= 0) return { ok: true };
  if (dailyBudgetUsd > cap) {
    return {
      ok: false,
      error: `Tu límite de presupuesto diario como Agencia es de $${cap.toFixed(2)} USD/día. Solicita al Administrador aumentar tu tope para publicar $${dailyBudgetUsd.toFixed(2)}/día.`,
    };
  }
  return { ok: true };
}

export function isCampaignVisibleToAgency(
  campaignId: string | null | undefined,
  scope: SocialAgencyScope | null | undefined,
): boolean {
  if (!scope || !scope.enabled) return true;
  if (!scope.can_meta_ads) return false;
  const cleanId = String(campaignId || '').trim();
  if (!cleanId) return false;
  if (scope.campaign_scope === 'all_account') return true;
  if (scope.assigned_campaign_ids.includes(cleanId)) return true;
  if (scope.owned_campaign_ids.includes(cleanId)) return true;
  return false;
}

/**
 * Strips private CRM PII (lead names, phones, companies, lost_notes) and
 * financial/revenue/ROI figures from a campaign point before returning it to
 * an external Agency user. Agencies keep full Meta Ads performance metrics plus
 * aggregate lead counts (total / valid / erroneous) so they can optimize ads.
 */
export function sanitizeCampaignForAgency(camp: MetaAdsCampaignPoint): MetaAdsCampaignPoint {
  return {
    ...camp,
    crm_won_deals: 0,
    crm_won_amount: 0,
    roas: null,
    crm_open_pipeline_amount: 0,
    crm_close_rate_pct: 0,
    crm_close_rate_valid_pct: 0,
    crm_leads_sample: [],
  };
}

export function sanitizeCampaignDetailForAgency<T extends Record<string, any>>(detail: T): T {
  const ads = Array.isArray(detail.ads)
    ? detail.ads.map((ad: any) => ({
        ...ad,
        crm_won_deals: 0,
        crm_won_amount: 0,
        roas: null,
      }))
    : detail.ads;
  const funnel =
    detail.funnel && typeof detail.funnel === 'object'
      ? {
          ...detail.funnel,
          open_pipeline_amount: 0,
          won_deals: 0,
          won_amount: 0,
        }
      : detail.funnel;
  return {
    ...detail,
    ads,
    funnel,
    leads: [],
    agency_scoped: true,
  };
}

export function sanitizeAgencyInsightsResponse(payload: Record<string, any>, scope: SocialAgencyScope): Record<string, any> {
  const allCampaigns: MetaAdsCampaignPoint[] = Array.isArray(payload.campaigns) ? payload.campaigns : [];
  const allowedCampaigns = allCampaigns
    .filter((c) => isCampaignVisibleToAgency(c.campaign_id, scope))
    .map((c) => sanitizeCampaignForAgency(c));

  const spend = round2(allowedCampaigns.reduce((s, c) => s + (Number(c.spend) || 0), 0));
  const impressions = allowedCampaigns.reduce((s, c) => s + (Number(c.impressions) || 0), 0);
  const reach = allowedCampaigns.reduce((m, c) => Math.max(m, Number(c.reach) || 0), 0);
  const clicks = allowedCampaigns.reduce((s, c) => s + (Number(c.clicks) || 0), 0);
  const linkClicks = allowedCampaigns.reduce((s, c) => s + (Number(c.link_clicks) || 0), 0);
  const metaLeads = allowedCampaigns.reduce((s, c) => s + (Number(c.meta_leads) || 0), 0);
  const leadSpend = round2(
    allowedCampaigns
      .filter((c) => c.meta_leads > 0 || c.result_type === 'leads')
      .reduce((s, c) => s + (Number(c.spend) || 0), 0),
  );
  const crmTotal = allowedCampaigns.reduce((s, c) => s + (Number(c.crm_leads) || 0), 0);
  const crmValid = allowedCampaigns.reduce((s, c) => s + (Number(c.crm_valid_leads) || 0), 0);
  const crmErr = allowedCampaigns.reduce((s, c) => s + (Number(c.crm_erroneous_leads) || 0), 0);

  return {
    ...payload,
    agency_scoped: true,
    agency_scope: {
      can_planning: scope.can_planning,
      can_publish: scope.can_publish,
      can_meta_ads: scope.can_meta_ads,
      campaign_scope: scope.campaign_scope,
      max_daily_budget_usd: scope.max_daily_budget_usd,
      allowed_page_ids: scope.allowed_page_ids,
    },
    campaigns: allowedCampaigns,
    campaign_winner:
      payload.campaign_winner && isCampaignVisibleToAgency(payload.campaign_winner.campaign_id, scope)
        ? payload.campaign_winner
        : null,
    winner: payload.winner && isCampaignVisibleToAgency(payload.winner.campaign_id, scope) ? payload.winner : null,
    comparison: null,
    guardrail_rule: null,
    guardrail_campaign_rules: [],
    guardrail_events: [],
    monitor_heartbeat: null,
    summary: {
      ...(payload.summary || {}),
      spend,
      impressions,
      reach,
      frequency: reach > 0 ? round2(impressions / reach) : 0,
      clicks,
      link_clicks: linkClicks,
      meta_leads: metaLeads,
      ctr: impressions > 0 ? round2((clicks / impressions) * 100) : 0,
      cpc: clicks > 0 ? round2(spend / clicks) : 0,
      cpm: impressions > 0 ? round2((spend / impressions) * 1000) : 0,
      cpl: metaLeads > 0 ? round2(spend / metaLeads) : 0,
      lead_campaigns_spend: leadSpend,
      lead_campaigns_cpl: metaLeads > 0 ? round2((leadSpend || spend) / metaLeads) : 0,
      other_campaigns_spend: round2(Math.max(0, spend - leadSpend)),
    },
    daily: [],
    unattributed_crm: { leads: 0, won_deals: 0, won_amount: 0 },
    crm: {
      total_leads: crmTotal,
      meta_sheet_leads: crmTotal,
      meta_ads_leads: crmTotal,
      won_deals: 0,
      won_closed_count: 0,
      won_client_count: 0,
      won_amount: 0,
      won_potential: 0,
      won_meta_deals: 0,
      won_meta_amount: 0,
      cohort_summary: {
        same_period_deals: 0,
        same_period_amount: 0,
        previous_period_deals: 0,
        previous_period_amount: 0,
        meta_ads_deals: 0,
        meta_ads_amount: 0,
        social_deals: 0,
        social_amount: 0,
        other_deals: 0,
        other_amount: 0,
      },
      won_items: [],
      meta_lead_quality: {
        total_leads: crmTotal,
        valid_leads: crmValid,
        erroneous_leads: crmErr,
        erroneous_rate_pct: crmTotal > 0 ? Number(((crmErr / crmTotal) * 100).toFixed(1)) : 0,
        uncontacted_leads: 0,
        active_pipeline_leads: 0,
        open_leads: crmValid,
        open_pipeline_amount: 0,
        active_pipeline_amount: 0,
        lost_leads: 0,
        won_leads: 0,
        won_amount: 0,
        close_rate_total_pct: 0,
        close_rate_valid_pct: 0,
        effective_valid_cpl: crmValid > 0 ? round2((leadSpend || spend) / crmValid) : null,
        estimated_erroneous_spend: 0,
        erroneous_items: [],
        status_counts: {},
        bucket_lead_ids: { active_pipeline: [], uncontacted: [], erroneous: [], lost: [], won: [] },
        uncontacted_items: [],
        uncontacted_by_advisor: [],
      },
      all_lead_quality: null,
      ai_cost_usd: 0,
      ai_calls: 0,
    },
    roi: {
      ad_spend: spend,
      ai_cost: 0,
      total_investment: spend,
      won_revenue: 0,
      won_deals: 0,
      meta_won_revenue: 0,
      meta_won_deals: 0,
      net_profit: 0,
      roi_pct: null,
      roas: null,
      cac: null,
      meta_net_profit: 0,
      meta_roi_pct: null,
      meta_roas: null,
    },
    guardrails: null,
    capi_status: null,
    crm_direct_campaigns: Array.isArray(payload.crm_direct_campaigns)
      ? payload.crm_direct_campaigns.filter((c: any) => isCampaignVisibleToAgency(c?.campaign_id, scope))
      : [],
  };
}


