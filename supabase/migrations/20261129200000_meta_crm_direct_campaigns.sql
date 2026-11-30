-- =============================================================================
-- Meta CRM Direct Campaigns Registry + 5-Minute Safety-Net Lead Sync
-- Tracks ONLY campaigns created directly inside Arias CRM so Meta Lead Ads
-- go straight into public.leads + Lead Qualifier IA without Google Sheets,
-- leaving external agency campaigns untouched.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.meta_crm_campaigns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    ad_account_id text NOT NULL,
    page_id text NOT NULL,
    campaign_id text NOT NULL,
    campaign_name text NOT NULL,
    adset_id text,
    ad_id text,
    creative_id text,
    form_id text,
    form_name text,
    objective text NOT NULL DEFAULT 'OUTCOME_LEADS',
    intake_mode text NOT NULL DEFAULT 'crm_direct' CHECK (intake_mode IN ('crm_direct', 'external_sheet')),
    webhook_subscribed boolean NOT NULL DEFAULT false,
    last_lead_sync_at timestamptz,
    leads_synced_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT meta_crm_campaigns_company_campaign_unique UNIQUE (company_id, campaign_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_crm_campaigns_company_mode
    ON public.meta_crm_campaigns(company_id, intake_mode);

CREATE INDEX IF NOT EXISTS idx_meta_crm_campaigns_ad_id
    ON public.meta_crm_campaigns(ad_id)
    WHERE ad_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meta_crm_campaigns_form_id
    ON public.meta_crm_campaigns(form_id)
    WHERE form_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meta_crm_campaigns_page_id
    ON public.meta_crm_campaigns(page_id);

ALTER TABLE public.meta_crm_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_crm_campaigns_select_company" ON public.meta_crm_campaigns;
CREATE POLICY "meta_crm_campaigns_select_company"
    ON public.meta_crm_campaigns
    FOR SELECT
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

DROP POLICY IF EXISTS "meta_crm_campaigns_insert_company" ON public.meta_crm_campaigns;
CREATE POLICY "meta_crm_campaigns_insert_company"
    ON public.meta_crm_campaigns
    FOR INSERT
    TO authenticated
    WITH CHECK (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

DROP POLICY IF EXISTS "meta_crm_campaigns_update_company" ON public.meta_crm_campaigns;
CREATE POLICY "meta_crm_campaigns_update_company"
    ON public.meta_crm_campaigns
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

DROP POLICY IF EXISTS "meta_crm_campaigns_delete_company" ON public.meta_crm_campaigns;
CREATE POLICY "meta_crm_campaigns_delete_company"
    ON public.meta_crm_campaigns
    FOR DELETE
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

-- ── pg_cron + pg_net 5-minute safety-net direct leads sync ────────────────────
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.trigger_meta_crm_direct_leads_sync()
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
        body := jsonb_build_object('action', 'cron_sync_crm_direct_leads'),
        timeout_milliseconds := 25000
    );
END;
$$;

DO $$
BEGIN
    PERFORM cron.unschedule('meta-crm-direct-leads-sync-5m');
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

SELECT cron.schedule(
    'meta-crm-direct-leads-sync-5m',
    '*/5 * * * *',
    'SELECT public.trigger_meta_crm_direct_leads_sync()'
);
