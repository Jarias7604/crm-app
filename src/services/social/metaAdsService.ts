import { supabase } from '../supabase';

export type MetaAdsDatePreset = 'mtd' | 'today' | '7d' | '30d' | 'last_month' | 'custom';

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

export type LeadOriginBucket = 'meta_ads' | 'social' | 'other';
export type WonDealCohort = 'same_period' | 'previous_period';

export interface MetaAdsWonDealItem {
    id: string;
    name: string;
    company_name: string | null;
    advisor_name?: string | null;
    status: string;
    source: string;
    source_label?: string;
    origin_bucket?: LeadOriginBucket;
    is_meta_source: boolean;
    is_meta_ads?: boolean;
    campaign_label?: string | null;
    amount: number;
    value: number;
    created_date?: string;
    won_date: string;
    cohort?: WonDealCohort;
    days_to_close?: number;
    has_date_anomaly?: boolean;
}

export type LeadStageBucket = 'won' | 'erroneous' | 'lost' | 'uncontacted' | 'active_pipeline';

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
    bucket_lead_ids?: {
        active_pipeline: string[];
        uncontacted: string[];
        erroneous: string[];
        lost: string[];
        won: string[];
    };
    uncontacted_items?: UncontactedLeadItem[];
    uncontacted_by_advisor?: AdvisorLeadBucketSummary[];
}

export interface MetaAdsComparisonSummary {
    since: string;
    until: string;
    spend: number;
    lead_campaigns_spend: number;
    meta_leads: number;
    lead_campaigns_cpl: number;
    cpl: number;
    reach: number;
    ctr: number;
    crm_meta_leads: number;
    crm_erroneous_leads: number;
    crm_erroneous_rate_pct: number;
    won_deals_all: number;
    won_amount_all: number;
    won_deals_meta_ads: number;
    won_amount_meta_ads: number;
    won_deals_meta_social: number;
    won_amount_meta_social: number;
    deltas: {
        spend_pct: number | null;
        meta_leads_pct: number | null;
        lead_cpl_pct: number | null;
        won_amount_meta_ads_pct: number | null;
        won_amount_meta_social_pct: number | null;
        won_amount_all_pct: number | null;
        erroneous_rate_diff_pp: number | null;
    };
}

export interface MetaAdsCohortSummary {
    same_period_deals: number;
    same_period_amount: number;
    previous_period_deals: number;
    previous_period_amount: number;
    meta_ads_deals: number;
    meta_ads_amount: number;
    social_deals: number;
    social_amount: number;
    other_deals: number;
    other_amount: number;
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

export interface MetaAdsGuardrailRule {
    id?: string;
    company_id?: string;
    ad_account_id?: string | null;
    campaign_id?: string | null;
    enabled: boolean;
    max_daily_spend_usd: number | null;
    daily_budget_tolerance_pct: number;
    max_cpl_usd: number;
    min_spend_for_cpl_usd: number;
    block_lifetime_end_rush: boolean;
    lifetime_rush_daily_cap_usd: number;
    auto_pause_enabled: boolean;
    notify_email: string | null;
    notify_whatsapp_phone?: string | null;
    updated_at?: string;
}

export interface MetaAdsMonitorHeartbeat {
    company_id: string;
    last_run_at: string | null;
    last_cron_run_at: string | null;
    last_manual_run_at: string | null;
    last_source: 'cron' | 'manual' | null;
    last_status: 'ok' | 'error' | null;
    last_error: string | null;
    checked_campaigns: number;
    triggered_count: number;
    paused_count: number;
    updated_at: string;
}

export interface CampaignDeliveryIssue {
    level: 'campaign' | 'adset' | 'ad';
    id: string;
    name: string;
    effective_status: string;
    severity: 'critical' | 'warning';
    message: string;
}

export interface MetaAdsGuardrailEvent {
    id: string;
    company_id: string;
    ad_account_id: string;
    campaign_id: string;
    campaign_name: string;
    rule_triggered: string;
    severity: string;
    action_taken: string;
    verified_meta_status: string | null;
    today_spend_usd: number;
    today_leads: number;
    today_cpl_usd: number | null;
    configured_daily_budget_usd: number | null;
    configured_lifetime_budget_usd: number | null;
    threshold_usd: number | null;
    details?: {
        reason?: string;
        budget_type?: string;
        crm_promised_daily_budget?: number | null;
    };
    notified_email: boolean;
    notified_whatsapp?: boolean;
    acknowledged_at: string | null;
    created_at: string;
}

export interface MetaGuardrailCheckResult {
    ok: boolean;
    checked_campaigns: number;
    triggered_count: number;
    paused_count: number;
    accounts_checked?: number;
    meta_errors?: string[];
    error?: string | null;
    results: Array<{
        campaign_id: string;
        campaign_name: string;
        status: string;
        verified_meta_status?: string | null;
        rule_triggered?: string;
        reason?: string | null;
        today_spend?: number;
        today_leads?: number;
        today_cpl?: number | null;
    }>;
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

export interface CampaignWinnerSummary {
    campaign_id: string;
    campaign_name: string;
    headline_metric: string;
    reason: string;
    secondary_note?: string;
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

export interface MetaCampaignDailyPoint {
    date: string;
    spend: number;
    impressions: number;
    reach: number;
    clicks: number;
    link_clicks: number;
    meta_leads: number;
    results: number;
    frequency: number;
    cpm: number;
}

export interface MetaCampaignDetailResponse {
    ok: boolean;
    campaign_id: string;
    since: string;
    until: string;
    daily: MetaCampaignDailyPoint[];
    budget_level?: 'campaign' | 'adset' | 'unknown';
    campaign_daily_budget?: number | null;
    campaign_lifetime_budget?: number | null;
    can_edit_campaign_budget?: boolean;
    adsets?: MetaAdSetPerformance[];
    ads?: MetaAdPerformance[];
    can_manage_meta_ads?: boolean;
    meta_error?: string | null;
}

export type MetaRecommendationCategory = 'critical' | 'opportunity' | 'warning' | 'crm_quality';

export type MetaRecommendationRuleCode =
    | 'delivery_issue'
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
    meta_native_count?: number;
    live_actionable_count: number;
    estimated_savings_usd: number;
    opportunity_score?: number | null;
    potential_score_lift?: number;
    potential_opportunity_score?: number | null;
    meta_native_endpoint_ok?: boolean;
    meta_native_error?: string | null;
    analyzed_campaigns: number;
    analyzed_adsets: number;
    analyzed_ads: number;
    generated_at: string;
}

export interface MetaRecommendationAuditEntry {
    id: string;
    company_id: string;
    ad_account_id: string;
    recommendation_key: string;
    rule_code: string;
    entity_type: 'campaign' | 'adset' | 'ad' | 'account';
    entity_id: string;
    entity_name: string;
    action_type: 'pause_entity' | 'activate_entity' | 'scale_budget' | 'lower_budget' | 'dismiss' | 'apply_meta_native';
    status: 'applied' | 'dismissed' | 'failed';
    actor_user_id: string | null;
    actor_name: string | null;
    previous_value: Record<string, any> | null;
    new_value: Record<string, any> | null;
    verified_meta_value: Record<string, any> | null;
    metrics_snapshot: Record<string, any> | null;
    reason: string | null;
    error_message: string | null;
    dismiss_until: string | null;
    created_at: string;
}

export interface MetaCapiStageMappingEntry {
    enabled: boolean;
    event_name: string;
    send_value?: boolean;
}

export type MetaCapiStageMap = Record<string, MetaCapiStageMappingEntry>;

export interface MetaCapiStatusSummary {
    configured: boolean;
    enabled: boolean;
    dataset_id: string | null;
    dataset_name: string | null;
    send_mode: 'meta_leads_only' | 'all_crm_leads';
    is_test_mode: boolean;
    events_sent_count: number;
    events_failed_count: number;
    last_event_sent_at: string | null;
    last_error: string | null;
}

export interface MetaCapiConfig {
    id?: string;
    company_id?: string;
    ad_account_id: string;
    dataset_id: string;
    dataset_name: string | null;
    has_custom_token: boolean;
    custom_token_hint: string | null;
    enabled: boolean;
    send_mode: 'meta_leads_only' | 'all_crm_leads';
    stage_event_map: MetaCapiStageMap;
    default_currency: string;
    test_event_code: string | null;
    last_event_sent_at: string | null;
    last_error: string | null;
    events_sent_count: number;
    events_failed_count: number;
    updated_at?: string;
}

export interface MetaCapiEventLog {
    id: string;
    ad_account_id: string;
    dataset_id: string;
    lead_id: string | null;
    meta_leadgen_id: string | null;
    lead_name: string | null;
    crm_status: string;
    meta_event_name: string;
    event_id: string;
    event_time: number;
    event_value: number | null;
    currency: string;
    status: 'pending' | 'sent' | 'failed' | 'skipped';
    attempts: number;
    is_test: boolean;
    test_event_code: string | null;
    meta_events_received: number | null;
    meta_fbtrace_id: string | null;
    error_message: string | null;
    payload_summary?: {
        has_lead_id?: boolean;
        has_email?: boolean;
        has_phone?: boolean;
        manual_test?: boolean;
        backfill?: boolean;
    };
    sent_at: string | null;
    created_at: string;
}

export interface MetaCapiDatasetOption {
    id: string;
    name: string;
    is_crm: boolean;
    creation_time: string | null;
    last_fired_time: string | null;
    source: string;
}

export interface MetaCapiConfigResponse {
    ok: boolean;
    connected: boolean;
    ad_account_id: string | null;
    ad_account_name?: string | null;
    config: MetaCapiConfig | null;
    logs: MetaCapiEventLog[];
    stats: {
        pending: number;
        sent: number;
        failed: number;
        eligible_recent_leads: number;
    };
    default_stage_map: MetaCapiStageMap;
    can_manage: boolean;
}

export interface MetaRecommendationsResponse {
    ok: boolean;
    connected: boolean;
    since: string;
    until: string;
    ad_account_id: string | null;
    recommendations: MetaRecommendationItem[];
    summary: MetaRecommendationsSummary;
    audit_log: MetaRecommendationAuditEntry[];
    can_manage_meta_ads?: boolean;
    meta_error?: string | null;
}

export interface MetaAdsAccountSummary {
    id: string;
    account_id: string;
    account_name: string;
    is_default?: boolean;
    currency: string;
    connection_mode: string;
}

export interface MetaTargetingItem {
    id: string;
    name: string;
}

export interface MetaTargetingSearchOption extends MetaTargetingItem {
    type: 'interest' | 'work_position';
    topic?: string | null;
    audience_size_lower_bound?: number | null;
    audience_size_upper_bound?: number | null;
}

export interface MetaB2bTargetingPreset {
    id: string;
    label: string;
    description: string;
    advantage_audience: boolean;
    interests: MetaTargetingItem[];
    work_positions: MetaTargetingItem[];
    behaviors: MetaTargetingItem[];
}

export const META_B2B_TARGETING_PRESETS: MetaB2bTargetingPreset[] = [
    {
        id: 'b2b_pymes',
        label: 'PyMEs y Dueños B2B',
        description: 'Dueños, Gerentes generales, Comerciantes y PyMEs (ERP / B2B)',
        advantage_audience: true,
        interests: [
            { id: '6003136069408', name: 'Pequeñas y medianas empresas (negocios y finanzas)' },
            { id: '6003207638812', name: 'Empresario (historia)' },
            { id: '6014483580000', name: 'Negocios Y Emprendimientos' },
        ],
        work_positions: [
            { id: '110722838955052', name: 'Dueño' },
            { id: '112506898760777', name: 'Comerciante' },
            { id: '131462966897408', name: 'Gerente Propietario' },
            { id: '210836798933397', name: 'Gerente general' },
        ],
        behaviors: [
            { id: '6002714898572', name: 'Small business owners' },
        ],
    },
    {
        id: 'b2b_real_estate',
        label: 'Bienes Raíces y Construcción',
        description: 'Inmobiliarias, lotificadoras, arquitectura, construcción y gerencia',
        advantage_audience: true,
        interests: [
            { id: '6002986908368', name: 'Casa (bienes raíces)' },
            { id: '6003395414271', name: 'Construcción (sector)' },
            { id: '6004140335706', name: 'Arquitectura (arquitectura)' },
            { id: '6003136069408', name: 'Pequeñas y medianas empresas (negocios y finanzas)' },
            { id: '6014483580000', name: 'Negocios Y Emprendimientos' },
        ],
        work_positions: [
            { id: '110722838955052', name: 'Dueño' },
            { id: '131462966897408', name: 'Gerente Propietario' },
            { id: '210836798933397', name: 'Gerente general' },
        ],
        behaviors: [
            { id: '6002714898572', name: 'Small business owners' },
        ],
    },
];

export interface MetaAdsInsightsResponse {
    ok: boolean;
    connected: boolean;
    agency_scoped?: boolean;
    agency_scope?: {
        can_planning: boolean;
        can_publish: boolean;
        can_meta_ads: boolean;
        campaign_scope: 'own_and_assigned' | 'all_account';
        max_daily_budget_usd: number | null;
        allowed_page_ids: string[];
    };
    since: string;
    until: string;
    active_account: MetaAdsAccountSummary | null;
    ad_accounts: MetaAdsAccountSummary[];
    summary: {
        spend: number;
        impressions: number;
        reach: number;
        frequency?: number;
        clicks: number;
        link_clicks: number;
        meta_leads: number;
        ctr: number;
        cpc: number;
        cpm: number;
        cpl: number;
        lead_campaigns_spend?: number;
        lead_campaigns_cpl?: number;
        other_campaigns_spend?: number;
    };
    daily: MetaAdsDailyPoint[];
    campaigns: MetaAdsCampaignPoint[];
    campaign_winner?: CampaignWinnerSummary | null;
    unattributed_crm?: {
        leads: number;
        won_deals: number;
        won_amount: number;
    };
    crm_direct_campaigns?: Array<{
        campaign_id: string;
        intake_mode: string;
        form_id?: string | null;
        webhook_subscribed: boolean;
        leads_synced_count: number;
        last_lead_sync_at: string | null;
    }>;
    guardrail_rule?: MetaAdsGuardrailRule | null;
    guardrail_campaign_rules?: MetaAdsGuardrailRule[];
    guardrail_events?: MetaAdsGuardrailEvent[];
    monitor_heartbeat?: MetaAdsMonitorHeartbeat | null;
    capi_status?: MetaCapiStatusSummary | null;
    can_manage_meta_ads?: boolean;
    lifetime_spend_available?: boolean;
    crm: {
        total_leads: number;
        meta_sheet_leads: number;
        meta_ads_leads?: number;
        won_deals: number;
        won_closed_count?: number;
        won_client_count?: number;
        won_amount: number;
        won_potential?: number;
        won_meta_deals?: number;
        won_meta_amount?: number;
        cohort_summary?: MetaAdsCohortSummary;
        won_items?: MetaAdsWonDealItem[];
        meta_lead_quality?: LeadQualityBreakdown;
        all_lead_quality?: LeadQualityBreakdown;
        ai_cost_usd: number;
        ai_calls: number;
    };
    roi?: MetaAdsRoiSummary;
    comparison?: MetaAdsComparisonSummary;
    meta_error?: string | null;
    error?: string;
}

function toSvYmd(date: Date): string {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/El_Salvador',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(date);
    } catch {
        return date.toISOString().slice(0, 10);
    }
}

export function getMetaAdsPresetRange(preset: Exclude<MetaAdsDatePreset, 'custom'>): {
    since: string;
    until: string;
} {
    const today = toSvYmd(new Date());
    const [y, m, d] = today.split('-').map(Number);

    if (preset === 'today') return { since: today, until: today };
    if (preset === 'mtd') {
        return { since: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`, until: today };
    }
    if (preset === 'last_month') {
        const firstPrev = new Date(Date.UTC(y, m - 2, 1, 12, 0, 0));
        const lastPrev = new Date(Date.UTC(y, m - 1, 0, 12, 0, 0));
        return { since: toSvYmd(firstPrev), until: toSvYmd(lastPrev) };
    }
    const back = preset === '7d' ? 6 : 29;
    const ref = new Date(Date.UTC(y, m - 1, d - back, 12, 0, 0));
    return { since: toSvYmd(ref), until: today };
}

export interface MetaLaunchPageOption {
    id: string;
    name: string;
    avatar_url?: string | null;
}

export interface MetaLeadFormFieldInput {
    kind: 'standard' | 'custom';
    meta_type?: 'FULL_NAME' | 'PHONE' | 'EMAIL' | 'COMPANY_NAME' | 'JOB_TITLE' | 'CITY';
    key?: string;
    label?: string;
    options?: string[];
    required?: boolean;
}

export interface MetaLeadFormQuestionSummary {
    kind: 'standard' | 'custom';
    type: string;
    key: string;
    label: string;
    crm_target: string;
    options?: string[];
}

export interface MetaLeadFormOption {
    id: string;
    name: string;
    status: string;
    leads_count?: number;
    source?: 'page_api' | 'ad_creative' | 'crm_history';
    origin?: 'crm_created' | 'meta_existing';
    questions?: MetaLeadFormQuestionSummary[];
}

export interface MetaFlyerOption {
    id: string;
    label: string;
    url: string;
    media_type?: 'image' | 'video';
    thumbnail_url?: string | null;
    source: 'chatgpt' | 'planning' | 'ai' | 'studio' | 'creative_agent';
    created_at: string;
    creative_job_id?: string | null;
    headline?: string | null;
    primary_text?: string | null;
    cta?: string | null;
    carousel_urls?: string[] | null;
}

export interface MetaExistingAdSetOption {
    id: string;
    name: string;
    status: string;
    effective_status: string;
    daily_budget_usd: number;
    lifetime_budget_usd: number;
    end_time?: string | null;
    optimization_goal?: string | null;
    page_id?: string | null;
}

export interface MetaExistingCampaignOption {
    id: string;
    name: string;
    objective: string;
    status: string;
    effective_status: string;
    stop_time?: string | null;
    daily_budget_usd: number;
    lifetime_budget_usd: number;
    budget_type?: CampaignBudgetType;
    is_risky_shared?: boolean;
    shared_budget_warning?: string | null;
    adsets: MetaExistingAdSetOption[];
}

export interface MetaLaunchResourcesResponse {
    ok: boolean;
    has_write_permission: boolean;
    has_leads_permission?: boolean;
    leadgen_tos_accepted?: boolean | null;
    ad_account: {
        account_id: string;
        account_name: string;
        currency: string;
    };
    pages: MetaLaunchPageOption[];
    lead_forms: MetaLeadFormOption[];
    flyers: MetaFlyerOption[];
    existing_campaigns?: MetaExistingCampaignOption[];
}

export interface AiCampaignVariation {
    label: string;
    headline: string;
    primary_text: string;
    description: string;
    cta: 'LEARN_MORE' | 'SIGN_UP' | string;
    video_script?: string;
    why_it_works?: string;
}

export interface AiCampaignAnalysisSummary {
    page_name: string;
    country_name: string;
    leads_analyzed: number;
    won_deals: number;
    won_revenue: number;
    serious_leads: number;
    erroneous_leads: number;
    meta_ads_analyzed: number;
    top_ad_name: string | null;
    top_pains: string[];
    serious_buyer_profile: string;
}

export interface AiCampaignProposal {
    campaign_name: string;
    strategy_mode: 'always_on' | 'scheduled_relay';
    daily_budget_usd: number;
    recommended_angle: string;
    ad_variations: AiCampaignVariation[];
    video_script: string;
    anti_error_tips: string[];
    analysis_summary?: AiCampaignAnalysisSummary;
}

export const metaAdsService = {
    async invoke<T = any>(body: Record<string, any>): Promise<T> {
        const getFreshToken = async (forceRefresh = false): Promise<string | null> => {
            try {
                if (forceRefresh) {
                    const { data: refreshed } = await supabase.auth.refreshSession();
                    return refreshed.session?.access_token || null;
                }
                const { data: current } = await supabase.auth.getSession();
                const sess = current.session;
                if (!sess?.access_token) {
                    const { data: refreshed } = await supabase.auth.refreshSession();
                    return refreshed.session?.access_token || null;
                }
                const nowSec = Math.floor(Date.now() / 1000);
                if (sess.expires_at && sess.expires_at - nowSec < 60) {
                    const { data: refreshed } = await supabase.auth.refreshSession();
                    return refreshed.session?.access_token || sess.access_token;
                }
                return sess.access_token;
            } catch {
                return null;
            }
        };

        const runOnce = async (token: string | null) =>
            supabase.functions.invoke('meta-ads-insights', {
                body,
                ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
            });

        const initialToken = await getFreshToken(false);
        let { data, error } = await runOnce(initialToken);

        // If 401 (stale/rotated JWT after tab idle or reload), refresh session once and retry cleanly
        const errStatus = Number((error as any)?.context?.status || 0);
        if (error && errStatus === 401) {
            const refreshedToken = await getFreshToken(true);
            if (refreshedToken && refreshedToken !== initialToken) {
                const retry = await runOnce(refreshedToken);
                data = retry.data;
                error = retry.error;
            }
        }

        if (error) {
            let detailedMessage = '';
            let authReason = '';
            let needsWrite = false;
            let needsLeads = false;
            let needsTos = false;
            let expiredAdSet = false;
            let tosUrl = '';
            try {
                const errJson = await (error as any).context?.json?.();
                detailedMessage = String(errJson?.error || errJson?.message || '').trim();
                authReason = String(errJson?.auth_reason || '').trim();
                needsWrite = Boolean(errJson?.needs_write_permission);
                needsLeads = Boolean(errJson?.needs_leads_permission);
                needsTos = Boolean(errJson?.needs_leadgen_tos);
                expiredAdSet = Boolean(errJson?.expired_adset);
                tosUrl = String(errJson?.leadgen_tos_url || '').trim();
            } catch {
                // Ignore response body parse failure
            }
            if (authReason) {
                console.warn('[metaAdsService] 401 auth_reason:', authReason);
            }
            const err = new Error(detailedMessage || error.message || 'Error al consultar Meta Ads') as Error & {
                needs_write_permission?: boolean;
                needs_leads_permission?: boolean;
                needs_leadgen_tos?: boolean;
                expired_adset?: boolean;
                leadgen_tos_url?: string;
                auth_reason?: string;
            };
            if (needsWrite) err.needs_write_permission = true;
            if (needsLeads) err.needs_leads_permission = true;
            if (needsTos) err.needs_leadgen_tos = true;
            if (expiredAdSet) err.expired_adset = true;
            if (tosUrl) err.leadgen_tos_url = tosUrl;
            if (authReason) err.auth_reason = authReason;
            throw err;
        }
        if (data && data.ok === false) {
            const err = new Error(data.error || 'Error en Meta Ads') as Error & {
                needs_write_permission?: boolean;
                needs_leads_permission?: boolean;
                needs_leadgen_tos?: boolean;
                expired_adset?: boolean;
                leadgen_tos_url?: string;
            };
            if (data.needs_write_permission) err.needs_write_permission = true;
            if (data.needs_leads_permission) err.needs_leads_permission = true;
            if (data.needs_leadgen_tos) err.needs_leadgen_tos = true;
            if (data.expired_adset) err.expired_adset = true;
            if (data.leadgen_tos_url) err.leadgen_tos_url = String(data.leadgen_tos_url);
            throw err;
        }
        return data as T;
    },

    async connectWithToken(companyId: string, accessToken: string, adAccountId?: string) {
        return this.invoke<{ ok: boolean; connected: number; accounts: any[] }>({
            action: 'connect_token',
            company_id: companyId,
            access_token: accessToken,
            ad_account_id: adAccountId || '',
        });
    },

    async exchangeOAuth(companyId: string, code: string, redirectUri: string) {
        return this.invoke<{ ok: boolean; connected: number; accounts: any[] }>({
            action: 'exchange_oauth',
            company_id: companyId,
            code,
            redirect_uri: redirectUri,
        });
    },

    async getInsights(
        companyId: string,
        params: { since: string; until: string; ad_account_id?: string | null; force_refresh?: boolean },
    ): Promise<MetaAdsInsightsResponse> {
        return this.invoke<MetaAdsInsightsResponse>({
            action: 'get_insights',
            company_id: companyId,
            since: params.since,
            until: params.until,
            ...(params.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
            ...(params.force_refresh ? { force_refresh: true } : {}),
        });
    },

    async getCampaignDetail(
        companyId: string,
        params: {
            campaign_id: string;
            since: string;
            until: string;
            objective?: string | null;
            ad_account_id?: string | null;
        },
    ): Promise<MetaCampaignDetailResponse> {
        return this.invoke<MetaCampaignDetailResponse>({
            action: 'get_campaign_detail',
            company_id: companyId,
            campaign_id: params.campaign_id,
            since: params.since,
            until: params.until,
            ...(params.objective ? { objective: params.objective } : {}),
            ...(params.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
        });
    },

    async disconnect(companyId: string, accountRowId: string) {
        return this.invoke<{ ok: boolean }>({
            action: 'disconnect',
            company_id: companyId,
            account_row_id: accountRowId,
        });
    },

    async getLaunchResources(
        companyId: string,
        params?: { ad_account_id?: string | null; page_id?: string | null },
    ): Promise<MetaLaunchResourcesResponse> {
        return this.invoke<MetaLaunchResourcesResponse>({
            action: 'get_launch_resources',
            company_id: companyId,
            ...(params?.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
            ...(params?.page_id ? { page_id: params.page_id } : {}),
        });
    },

    async generateAiCampaignProposal(
        companyId: string,
        params?: {
            objective?: string;
            source_campaign_name?: string | null;
            ad_account_id?: string | null;
            page_id?: string | null;
            page_name?: string | null;
            country_code?: string | null;
            lead_form_name?: string | null;
        },
    ): Promise<{ ok: boolean; ai_powered: boolean; estimated_cost_usd?: number; proposal: AiCampaignProposal }> {
        return this.invoke({
            action: 'generate_ai_campaign_proposal',
            company_id: companyId,
            ...(params?.objective ? { objective: params.objective } : {}),
            ...(params?.source_campaign_name ? { source_campaign_name: params.source_campaign_name } : {}),
            ...(params?.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
            ...(params?.page_id ? { page_id: params.page_id } : {}),
            ...(params?.page_name ? { page_name: params.page_name } : {}),
            ...(params?.country_code ? { country_code: params.country_code } : {}),
            ...(params?.lead_form_name ? { lead_form_name: params.lead_form_name } : {}),
        });
    },

    async createMetaCampaign(
        companyId: string,
        payload: {
            ad_account_id?: string | null;
            launch_mode?: 'existing_budget' | 'new_adset_in_campaign' | 'new_campaign';
            existing_campaign_id?: string;
            existing_adset_id?: string;
            existing_campaign_name?: string;
            page_id: string;
            campaign_name: string;
            adset_name?: string;
            ad_name?: string;
            objective: 'OUTCOME_LEADS' | 'OUTCOME_ENGAGEMENT';
            daily_budget_usd?: number;
            countries: string[];
            age_min: number;
            age_max: number;
            advantage_audience?: boolean;
            targeting_interests?: MetaTargetingItem[];
            targeting_work_positions?: MetaTargetingItem[];
            targeting_behaviors?: MetaTargetingItem[];
            strategy_mode: 'always_on' | 'scheduled_relay';
            start_time?: string;
            stop_time?: string;
            publish_status: 'PAUSED' | 'ACTIVE';
            lead_form_id?: string;
            lead_form_name?: string;
            headline: string;
            primary_text: string;
            description?: string;
            cta: string;
            media_url: string;
            media_type: 'image' | 'video' | 'carousel';
            carousel_urls?: string[];
            destination_url?: string;
        },
    ): Promise<{
        ok: boolean;
        campaign_id: string;
        adset_id: string;
        creative_id: string;
        ad_id: string;
        campaign_name: string;
        status: 'PAUSED' | 'ACTIVE';
        shared_budget?: boolean;
        crm_direct_registered?: boolean;
        webhook_subscribed?: boolean;
    }> {
        return this.invoke({
            action: 'create_meta_campaign',
            company_id: companyId,
            ...payload,
        });
    },

    async searchTargeting(
        companyId: string,
        query: string,
        adAccountId?: string | null,
    ): Promise<{ ok: boolean; items: MetaTargetingSearchOption[] }> {
        return this.invoke({
            action: 'search_targeting',
            company_id: companyId,
            query,
            ...(adAccountId ? { ad_account_id: adAccountId } : {}),
        });
    },

    async createMetaAdSet(
        companyId: string,
        payload: {
            ad_account_id?: string | null;
            campaign_id: string;
            adset_name: string;
            page_id: string;
            daily_budget_usd?: number;
            countries?: string[];
            age_min?: number;
            age_max?: number;
            advantage_audience?: boolean;
            targeting_interests?: MetaTargetingItem[];
            targeting_work_positions?: MetaTargetingItem[];
            targeting_behaviors?: MetaTargetingItem[];
            start_time?: string;
            stop_time?: string;
            publish_status?: 'PAUSED' | 'ACTIVE';
            objective?: 'OUTCOME_LEADS' | 'OUTCOME_ENGAGEMENT';
        },
    ): Promise<{
        ok: boolean;
        adset: {
            id: string;
            name: string;
            campaign_id: string;
            daily_budget_usd: number | null;
            inherits_cbo: boolean;
            status: 'PAUSED' | 'ACTIVE';
        };
    }> {
        return this.invoke({
            action: 'create_meta_adset',
            company_id: companyId,
            ...payload,
        });
    },

    async createLeadForm(
        companyId: string,
        params: {
            ad_account_id?: string | null;
            page_id: string;
            page_name?: string | null;
            form_name?: string | null;
            headline?: string | null;
            custom_question?: string | null;
            fields?: MetaLeadFormFieldInput[];
            strict_fields?: boolean;
            thank_you_title?: string | null;
            thank_you_body?: string | null;
        },
    ): Promise<{ ok: boolean; form: MetaLeadFormOption }> {
        return this.invoke({
            action: 'create_lead_form',
            company_id: companyId,
            ...params,
        });
    },

    async syncCrmCampaignLeads(
        companyId: string,
        adAccountId?: string | null,
    ): Promise<{
        ok: boolean;
        campaigns_checked: number;
        created: number;
        existing: number;
        skipped: number;
        needs_leads_permission?: boolean;
        error_hint?: string | null;
    }> {
        return this.invoke({
            action: 'sync_crm_campaign_leads',
            company_id: companyId,
            ...(adAccountId ? { ad_account_id: adAccountId } : {}),
        });
    },

    async toggleCampaignStatus(
        companyId: string,
        params: { campaign_id: string; status: 'ACTIVE' | 'PAUSED'; ad_account_id?: string | null },
    ): Promise<{
        ok: boolean;
        campaign_id: string;
        status: 'ACTIVE' | 'PAUSED';
        verified_status?: string;
        verified_effective_status?: string;
        draft_children_activated?: number;
        paused_children_ads?: number;
        active_ads_after?: number | null;
    }> {
        return this.invoke({
            action: 'toggle_campaign_status',
            company_id: companyId,
            campaign_id: params.campaign_id,
            status: params.status,
            ...(params.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
        });
    },

    async toggleEntityStatus(
        companyId: string,
        params: {
            entity_type: 'adset' | 'ad';
            entity_id: string;
            status: 'ACTIVE' | 'PAUSED';
            ad_account_id?: string | null;
        },
    ): Promise<{
        ok: boolean;
        entity_type: 'adset' | 'ad';
        entity_id: string;
        entity_name?: string;
        status: 'ACTIVE' | 'PAUSED';
        verified_status?: string;
        verified_effective_status?: string;
    }> {
        return this.invoke({
            action: 'toggle_entity_status',
            company_id: companyId,
            entity_type: params.entity_type,
            entity_id: params.entity_id,
            status: params.status,
            ...(params.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
        });
    },

    async updateEntityBudget(
        companyId: string,
        params: {
            entity_type: 'campaign' | 'adset';
            entity_id: string;
            daily_budget_usd: number;
            ad_account_id?: string | null;
        },
    ): Promise<{
        ok: boolean;
        entity_type: 'campaign' | 'adset';
        entity_id: string;
        entity_name?: string;
        previous_daily_budget_usd?: number | null;
        verified_daily_budget_usd: number;
        learning_reset_warning?: string | null;
    }> {
        return this.invoke({
            action: 'update_entity_budget',
            company_id: companyId,
            entity_type: params.entity_type,
            entity_id: params.entity_id,
            daily_budget_usd: params.daily_budget_usd,
            ...(params.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
        });
    },

    async getGuardrailStatus(companyId: string): Promise<{
        ok: boolean;
        default_rule: MetaAdsGuardrailRule | null;
        campaign_rules: MetaAdsGuardrailRule[];
        events: MetaAdsGuardrailEvent[];
        monitor_heartbeat?: MetaAdsMonitorHeartbeat | null;
        can_manage?: boolean;
    }> {
        return this.invoke({
            action: 'get_guardrail_status',
            company_id: companyId,
        });
    },

    async saveGuardrailRule(
        companyId: string,
        rule: Partial<MetaAdsGuardrailRule> & { ad_account_id?: string | null },
    ): Promise<{ ok: boolean; rule: MetaAdsGuardrailRule }> {
        return this.invoke({
            action: 'save_guardrail_rule',
            company_id: companyId,
            ...rule,
        });
    },

    async runGuardrailCheckNow(
        companyId: string,
        params?: { ad_account_id?: string | null; dry_run?: boolean },
    ): Promise<MetaGuardrailCheckResult> {
        return this.invoke({
            action: 'run_guardrail_check_now',
            company_id: companyId,
            ...(params?.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
            ...(params?.dry_run !== undefined ? { dry_run: params.dry_run } : {}),
        });
    },

    async acknowledgeGuardrailEvent(companyId: string, eventId: string): Promise<{ ok: boolean }> {
        return this.invoke({
            action: 'acknowledge_guardrail_event',
            company_id: companyId,
            event_id: eventId,
        });
    },

    async sendGuardrailTestAlert(
        companyId: string,
        notifyWhatsappPhone?: string | null,
    ): Promise<{ ok: boolean; outbox_id: string; number: string }> {
        return this.invoke({
            action: 'send_guardrail_test_alert',
            company_id: companyId,
            ...(notifyWhatsappPhone ? { notify_whatsapp_phone: notifyWhatsappPhone } : {}),
        });
    },

    async getGuardrailTestAlertStatus(
        companyId: string,
        outboxId: string,
    ): Promise<{
        ok: boolean;
        outbox: { id: string; status: string; error: string | null; created_at: string; dispatched_at: string | null; acked_at: string | null };
    }> {
        return this.invoke({
            action: 'get_guardrail_test_alert_status',
            company_id: companyId,
            outbox_id: outboxId,
        });
    },

    async getRecommendations(
        companyId: string,
        params: { since: string; until: string; ad_account_id?: string | null },
    ): Promise<MetaRecommendationsResponse> {
        return this.invoke<MetaRecommendationsResponse>({
            action: 'get_recommendations',
            company_id: companyId,
            since: params.since,
            until: params.until,
            ...(params.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
        });
    },

    async applyRecommendation(
        companyId: string,
        params: {
            recommendation_key: string;
            rule_code: string;
            action_type: 'pause_entity' | 'activate_entity' | 'scale_budget' | 'lower_budget' | 'dismiss' | 'apply_meta_native';
            entity_type: 'campaign' | 'adset' | 'ad' | 'account';
            entity_id: string;
            entity_name: string;
            target_daily_budget_usd?: number | null;
            recommendation_signature?: string | null;
            extra_data?: Record<string, any> | null;
            reason?: string | null;
            metrics_snapshot?: Record<string, any> | null;
            ad_account_id?: string | null;
        },
    ): Promise<{
        ok: boolean;
        action_id?: string | null;
        recommendation_key: string;
        action_type: string;
        entity_type?: string;
        entity_id?: string;
        entity_name?: string;
        previous_value?: Record<string, any> | null;
        new_value?: Record<string, any> | null;
        verified_meta_value?: Record<string, any> | null;
        learning_reset_warning?: string | null;
        dismiss_until?: string | null;
    }> {
        return this.invoke({
            action: 'apply_recommendation',
            company_id: companyId,
            ...params,
        });
    },

    async restoreRecommendation(
        companyId: string,
        params: { recommendation_key: string; ad_account_id?: string | null },
    ): Promise<{ ok: boolean; recommendation_key: string }> {
        return this.invoke({
            action: 'restore_recommendation',
            company_id: companyId,
            recommendation_key: params.recommendation_key,
            ...(params.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
        });
    },

    async getCapiConfig(companyId: string, adAccountId?: string | null): Promise<MetaCapiConfigResponse> {
        return this.invoke<MetaCapiConfigResponse>({
            action: 'get_capi_config',
            company_id: companyId,
            ...(adAccountId ? { ad_account_id: adAccountId } : {}),
        });
    },

    async listCapiDatasets(
        companyId: string,
        adAccountId?: string | null,
    ): Promise<{
        ok: boolean;
        ad_account_id: string;
        business_name?: string | null;
        datasets: MetaCapiDatasetOption[];
        warning?: string | null;
    }> {
        return this.invoke({
            action: 'list_capi_datasets',
            company_id: companyId,
            ...(adAccountId ? { ad_account_id: adAccountId } : {}),
        });
    },

    async createCapiDataset(
        companyId: string,
        params?: { ad_account_id?: string | null; name?: string | null },
    ): Promise<{ ok: boolean; dataset: MetaCapiDatasetOption }> {
        return this.invoke({
            action: 'create_capi_dataset',
            company_id: companyId,
            ...(params?.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
            ...(params?.name ? { name: params.name } : {}),
        });
    },

    async saveCapiConfig(
        companyId: string,
        params: {
            ad_account_id?: string | null;
            dataset_id: string;
            dataset_name?: string | null;
            enabled: boolean;
            send_mode: 'meta_leads_only' | 'all_crm_leads';
            stage_event_map: MetaCapiStageMap;
            default_currency?: string;
            test_event_code?: string | null;
            access_token_override?: string | null;
            clear_custom_token?: boolean;
        },
    ): Promise<{ ok: boolean; config: MetaCapiConfig }> {
        return this.invoke({
            action: 'save_capi_config',
            company_id: companyId,
            ...params,
        });
    },

    async sendCapiTestEvent(
        companyId: string,
        params: {
            ad_account_id?: string | null;
            dataset_id?: string | null;
            test_event_code?: string | null;
            access_token_override?: string | null;
            event_name?: string;
        },
    ): Promise<{
        ok: boolean;
        dataset_id: string;
        event_id: string;
        event_name: string;
        events_received: number;
        fbtrace_id: string | null;
        used_real_lead_id: boolean;
        test_event_code: string | null;
    }> {
        return this.invoke({
            action: 'send_capi_test_event',
            company_id: companyId,
            ...params,
        });
    },

    async backfillCapiEvents(
        companyId: string,
        params?: { ad_account_id?: string | null; days?: number },
    ): Promise<{
        ok: boolean;
        scanned: number;
        queued_candidates: number;
        processed: number;
        sent: number;
        failed: number;
        skipped: number;
        errors: string[];
    }> {
        return this.invoke({
            action: 'backfill_capi_events',
            company_id: companyId,
            ...(params?.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
            ...(params?.days ? { days: params.days } : {}),
        });
    },

    async dispatchCapiQueueNow(
        companyId: string,
        params?: { ad_account_id?: string | null; retry_failed?: boolean },
    ): Promise<{
        ok: boolean;
        processed: number;
        sent: number;
        failed: number;
        skipped: number;
        errors: string[];
    }> {
        return this.invoke({
            action: 'dispatch_capi_queue_now',
            company_id: companyId,
            ...(params?.ad_account_id ? { ad_account_id: params.ad_account_id } : {}),
            ...(params?.retry_failed !== undefined ? { retry_failed: params.retry_failed } : {}),
        });
    },
};
