-- =============================================================================
-- Shared Campaign Budget Support (`match_scope = 'ad_only'`)
-- Allows Arias CRM to add ads inside an existing active Meta campaign
-- (sharing the exact same daily/lifetime budget with external agency ads)
-- while isolating Direct CRM lead ingestion strictly by `ad_id`.
-- =============================================================================

ALTER TABLE public.meta_crm_campaigns
    ADD COLUMN IF NOT EXISTS match_scope text NOT NULL DEFAULT 'campaign'
    CHECK (match_scope IN ('campaign', 'ad_only'));

ALTER TABLE public.meta_crm_campaigns
    DROP CONSTRAINT IF EXISTS meta_crm_campaigns_company_campaign_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_crm_campaigns_company_ad_unique
    ON public.meta_crm_campaigns (company_id, ad_id)
    WHERE ad_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_crm_campaigns_company_camp_only_unique
    ON public.meta_crm_campaigns (company_id, campaign_id)
    WHERE ad_id IS NULL;
