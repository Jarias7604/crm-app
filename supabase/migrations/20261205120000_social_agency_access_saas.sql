-- =============================================================================
-- Multi-Tenant SaaS Social & Meta Ads Agency Access Control
-- -----------------------------------------------------------------------------
-- Enables ANY tenant company in Arias CRM SaaS to grant external marketing
-- agencies / media buyers strictly scoped access to ONLY:
--   1. Planning (Calendario / Lista / Eliminados) — filtered to assigned brands
--   2. Panel de Publicación — filtered to assigned brands (optional draft-only)
--   3. Campañas Meta Ads — filtered to own/assigned campaigns, aggregate KPIs
--      only (zero CRM PII / zero sales revenue / zero ROI), optional daily
--      budget ceiling.
--
-- Excluded by design for Agency users:
--   - Flyer Studio, Cuentas Conectadas / OAuth Tokens, Conectar ChatGPT,
--     Dashboard CRM, Leads, Clientes, WhatsApp, Cotizaciones, Facturas, Equipo.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.social_agency_access (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    enabled boolean NOT NULL DEFAULT true,
    can_planning boolean NOT NULL DEFAULT true,
    can_publish boolean NOT NULL DEFAULT true,
    can_meta_ads boolean NOT NULL DEFAULT true,
    publish_requires_approval boolean NOT NULL DEFAULT false,
    allowed_account_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
    allowed_page_ids text[] NOT NULL DEFAULT '{}'::text[],
    campaign_scope text NOT NULL DEFAULT 'own_and_assigned'
        CHECK (campaign_scope IN ('own_and_assigned', 'all_account')),
    assigned_campaign_ids text[] NOT NULL DEFAULT '{}'::text[],
    max_daily_budget_usd numeric(10, 2) CHECK (max_daily_budget_usd IS NULL OR max_daily_budget_usd >= 2),
    notes text,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT social_agency_access_company_user_unique UNIQUE (company_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_social_agency_access_user
    ON public.social_agency_access(user_id)
    WHERE enabled = true;

CREATE INDEX IF NOT EXISTS idx_social_agency_access_company
    ON public.social_agency_access(company_id);

ALTER TABLE public.social_agency_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_agency_access_select_own_or_admin" ON public.social_agency_access;
CREATE POLICY "social_agency_access_select_own_or_admin"
    ON public.social_agency_access
    FOR SELECT
    TO authenticated
    USING (
        (
            user_id = auth.uid()
            AND company_id = (SELECT p.company_id FROM public.profiles p WHERE p.id = auth.uid())
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND COALESCE(p.is_active, true) = true
              AND (
                  p.role = 'super_admin'
                  OR COALESCE(p.is_platform_owner, false) = true
                  OR (p.role = 'company_admin' AND p.company_id = social_agency_access.company_id)
              )
        )
    );

DROP POLICY IF EXISTS "social_agency_access_admin_insert" ON public.social_agency_access;
CREATE POLICY "social_agency_access_admin_insert"
    ON public.social_agency_access
    FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND COALESCE(p.is_active, true) = true
              AND (
                  p.role = 'super_admin'
                  OR COALESCE(p.is_platform_owner, false) = true
                  OR (p.role = 'company_admin' AND p.company_id = social_agency_access.company_id)
              )
        )
    );

DROP POLICY IF EXISTS "social_agency_access_admin_update" ON public.social_agency_access;
CREATE POLICY "social_agency_access_admin_update"
    ON public.social_agency_access
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND COALESCE(p.is_active, true) = true
              AND (
                  p.role = 'super_admin'
                  OR COALESCE(p.is_platform_owner, false) = true
                  OR (p.role = 'company_admin' AND p.company_id = social_agency_access.company_id)
              )
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND COALESCE(p.is_active, true) = true
              AND (
                  p.role = 'super_admin'
                  OR COALESCE(p.is_platform_owner, false) = true
                  OR (p.role = 'company_admin' AND p.company_id = social_agency_access.company_id)
              )
        )
    );

DROP POLICY IF EXISTS "social_agency_access_admin_delete" ON public.social_agency_access;
CREATE POLICY "social_agency_access_admin_delete"
    ON public.social_agency_access
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND COALESCE(p.is_active, true) = true
              AND (
                  p.role = 'super_admin'
                  OR COALESCE(p.is_platform_owner, false) = true
                  OR (p.role = 'company_admin' AND p.company_id = social_agency_access.company_id)
              )
        )
    );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.social_agency_access TO authenticated;
GRANT ALL ON public.social_agency_access TO service_role;
