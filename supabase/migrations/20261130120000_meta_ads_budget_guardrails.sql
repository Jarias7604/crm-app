-- =============================================================================
-- Meta Ads Budget Guardrails, Strict $5/Day Tracking & 15-Min Auto-Pause Monitor
-- =============================================================================

ALTER TABLE public.meta_crm_campaigns
    ADD COLUMN IF NOT EXISTS daily_budget_usd numeric(10,2);

CREATE TABLE IF NOT EXISTS public.meta_ads_guardrail_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    ad_account_id text,
    campaign_id text,
    enabled boolean NOT NULL DEFAULT true,
    max_daily_spend_usd numeric(10,2),
    daily_budget_tolerance_pct integer NOT NULL DEFAULT 120 CHECK (daily_budget_tolerance_pct BETWEEN 105 AND 300),
    max_cpl_usd numeric(10,2) NOT NULL DEFAULT 18.00,
    min_spend_for_cpl_usd numeric(10,2) NOT NULL DEFAULT 20.00,
    block_lifetime_end_rush boolean NOT NULL DEFAULT true,
    lifetime_rush_daily_cap_usd numeric(10,2) NOT NULL DEFAULT 35.00,
    auto_pause_enabled boolean NOT NULL DEFAULT true,
    notify_email text,
    notify_whatsapp_phone text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_ads_guardrail_rules_scope
    ON public.meta_ads_guardrail_rules (company_id, COALESCE(campaign_id, '__default__'));

CREATE INDEX IF NOT EXISTS idx_meta_ads_guardrail_rules_company_enabled
    ON public.meta_ads_guardrail_rules (company_id, enabled);

ALTER TABLE public.meta_ads_guardrail_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_ads_guardrail_rules_select_company" ON public.meta_ads_guardrail_rules;
CREATE POLICY "meta_ads_guardrail_rules_select_company"
    ON public.meta_ads_guardrail_rules
    FOR SELECT
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

DROP POLICY IF EXISTS "meta_ads_guardrail_rules_insert_company" ON public.meta_ads_guardrail_rules;
CREATE POLICY "meta_ads_guardrail_rules_insert_company"
    ON public.meta_ads_guardrail_rules
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

DROP POLICY IF EXISTS "meta_ads_guardrail_rules_update_company" ON public.meta_ads_guardrail_rules;
CREATE POLICY "meta_ads_guardrail_rules_update_company"
    ON public.meta_ads_guardrail_rules
    FOR UPDATE
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    )
    WITH CHECK (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

DROP POLICY IF EXISTS "meta_ads_guardrail_rules_delete_company" ON public.meta_ads_guardrail_rules;
CREATE POLICY "meta_ads_guardrail_rules_delete_company"
    ON public.meta_ads_guardrail_rules
    FOR DELETE
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

CREATE TABLE IF NOT EXISTS public.meta_ads_guardrail_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    ad_account_id text NOT NULL,
    campaign_id text NOT NULL,
    campaign_name text NOT NULL,
    rule_triggered text NOT NULL,
    severity text NOT NULL DEFAULT 'critical',
    action_taken text NOT NULL,
    verified_meta_status text,
    today_spend_usd numeric(10,2) NOT NULL DEFAULT 0,
    today_leads integer NOT NULL DEFAULT 0,
    today_cpl_usd numeric(10,2),
    configured_daily_budget_usd numeric(10,2),
    configured_lifetime_budget_usd numeric(10,2),
    threshold_usd numeric(10,2),
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    notified_email boolean NOT NULL DEFAULT false,
    acknowledged_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_ads_guardrail_events_company_created
    ON public.meta_ads_guardrail_events (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_ads_guardrail_events_cooldown
    ON public.meta_ads_guardrail_events (company_id, campaign_id, rule_triggered, created_at DESC);

ALTER TABLE public.meta_ads_guardrail_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_ads_guardrail_events_select_company" ON public.meta_ads_guardrail_events;
CREATE POLICY "meta_ads_guardrail_events_select_company"
    ON public.meta_ads_guardrail_events
    FOR SELECT
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

DROP POLICY IF EXISTS "meta_ads_guardrail_events_insert_company" ON public.meta_ads_guardrail_events;
CREATE POLICY "meta_ads_guardrail_events_insert_company"
    ON public.meta_ads_guardrail_events
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

DROP POLICY IF EXISTS "meta_ads_guardrail_events_update_company" ON public.meta_ads_guardrail_events;
CREATE POLICY "meta_ads_guardrail_events_update_company"
    ON public.meta_ads_guardrail_events
    FOR UPDATE
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    )
    WITH CHECK (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

-- Seed default active protection rule for companies with connected Meta Ads accounts
INSERT INTO public.meta_ads_guardrail_rules (
    company_id,
    campaign_id,
    enabled,
    daily_budget_tolerance_pct,
    max_cpl_usd,
    min_spend_for_cpl_usd,
    block_lifetime_end_rush,
    lifetime_rush_daily_cap_usd,
    auto_pause_enabled
)
SELECT DISTINCT
    sa.company_id,
    NULL::text,
    true,
    120,
    18.00,
    20.00,
    true,
    35.00,
    true
FROM public.social_accounts sa
WHERE sa.platform = 'meta_ads'
  AND sa.is_active = true
  AND sa.company_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- ── pg_cron + pg_net 15-minute Meta Ads budget & CPL guardrail monitor ────────
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.trigger_meta_ads_guardrail_monitor()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM net.http_post(
        url := 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/meta-ads-insights',
        headers := jsonb_build_object(
            'Content-Type', 'application/json'
        ),
        body := jsonb_build_object('action', 'cron_monitor_meta_guardrails'),
        timeout_milliseconds := 25000
    );
END;
$$;

DO $$
BEGIN
    PERFORM cron.unschedule('meta-ads-guardrail-monitor-15m');
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

SELECT cron.schedule(
    'meta-ads-guardrail-monitor-15m',
    '*/15 * * * *',
    'SELECT public.trigger_meta_ads_guardrail_monitor()'
);
