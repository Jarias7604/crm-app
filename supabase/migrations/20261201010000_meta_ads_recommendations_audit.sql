-- =============================================================================
-- Meta Ads Paso 3: Auditable Recommendations Engine (1-click apply + 7d dismiss)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.meta_ads_recommendation_actions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    ad_account_id text NOT NULL,
    recommendation_key text NOT NULL,
    rule_code text NOT NULL,
    entity_type text NOT NULL CHECK (entity_type IN ('campaign', 'adset', 'ad', 'account')),
    entity_id text NOT NULL,
    entity_name text NOT NULL,
    action_type text NOT NULL CHECK (
        action_type IN ('pause_entity', 'activate_entity', 'scale_budget', 'lower_budget', 'dismiss')
    ),
    status text NOT NULL CHECK (status IN ('applied', 'dismissed', 'failed')),
    actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_name text,
    previous_value jsonb,
    new_value jsonb,
    verified_meta_value jsonb,
    metrics_snapshot jsonb,
    reason text,
    error_message text,
    dismiss_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_ads_rec_actions_company_acc_created
    ON public.meta_ads_recommendation_actions (company_id, ad_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_ads_rec_actions_company_key
    ON public.meta_ads_recommendation_actions (company_id, ad_account_id, recommendation_key, created_at DESC);

ALTER TABLE public.meta_ads_recommendation_actions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_ads_rec_actions_select_company" ON public.meta_ads_recommendation_actions;
CREATE POLICY "meta_ads_rec_actions_select_company"
    ON public.meta_ads_recommendation_actions
    FOR SELECT
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

-- All mutations MUST go through meta-ads-insights Edge Function (Admin RBAC + anti-IDOR + Meta read-back).
REVOKE INSERT, UPDATE, DELETE ON public.meta_ads_recommendation_actions FROM anon, authenticated;
