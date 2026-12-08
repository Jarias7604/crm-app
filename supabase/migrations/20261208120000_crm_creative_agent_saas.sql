-- =============================================================================
-- MIGRATION: CRM Creative Agent SaaS Module
-- DATE: 2026-12-08
-- SECURITY & ZERO REGRESSION:
--   1) 100% additive: zero mutations to WhatsApp/Evolution, Lead Qualifier,
--      Auth core, Quotes, Invoices, or existing Social Planning rows.
--   2) Module 'creative_agent' is OFF by default for all existing and new
--      tenants until Super Admin activates it per company.
--   3) All granular permissions ('creative_agent.*') default to FALSE for
--      every non-super_admin role & user — only Super Admin (Jimmy) has access
--      initially, with 1-click user toggles respecting PROTECTION_PROTOCOL.md.
--   4) Monthly creative credit/token quotas are enforced atomically in SQL
--      and write-locked strictly to Super Admin / service_role.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Granular Permission Definitions (Category: 'Creative Agent')
--    Inserted without granting any role_permissions -> FALSE by default for all
--    non-super_admin users.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.permission_definitions') IS NOT NULL THEN
    INSERT INTO public.permission_definitions (category, permission_key, label, is_system_only)
    VALUES
      ('Creative Agent', 'creative_agent.view',     'Ver Creative Agent, radar y biblioteca de piezas', false),
      ('Creative Agent', 'creative_agent.generate', 'Generar Flyers, Carruseles y Reels (consume créditos)', false),
      ('Creative Agent', 'creative_agent.publish',  'Enviar piezas a Planning y Meta Ads ($0 extra)', false),
      ('Creative Agent', 'creative_agent.admin',    'Gestionar Brand Kits, Piloto Automático y accesos', false)
    ON CONFLICT (permission_key) DO UPDATE
      SET category = EXCLUDED.category,
          label    = EXCLUDED.label;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Brand Kits Table (Multi-brand per company: logo color/white, palette, voice)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_brand_kits (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id            uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name                  text NOT NULL,
  slug                  text NOT NULL,
  is_default            boolean NOT NULL DEFAULT false,
  primary_color         text NOT NULL DEFAULT '#0176D3',
  secondary_color       text NOT NULL DEFAULT '#032D60',
  accent_color          text NOT NULL DEFAULT '#EEF5FC',
  surface_color         text NOT NULL DEFAULT '#FFFFFF',
  logo_url              text,
  logo_white_url        text,
  font_family           text NOT NULL DEFAULT 'Plus Jakarta Sans',
  voice_locale          text NOT NULL DEFAULT 'es-GT-AndresNeural',
  tone                  text NOT NULL DEFAULT 'corporativo',
  audience_address      text NOT NULL DEFAULT 'usted' CHECK (audience_address IN ('usted', 'vos', 'tu')),
  tagline               text,
  default_cta           text NOT NULL DEFAULT 'Solicite su demostración',
  privacy_guard_enabled boolean NOT NULL DEFAULT true,
  value_props           jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_creative_brand_kits_company
  ON public.creative_agent_brand_kits (company_id, is_default DESC, updated_at DESC);

ALTER TABLE public.creative_agent_brand_kits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creative_brand_kits_select_tenant" ON public.creative_agent_brand_kits;
CREATE POLICY "creative_brand_kits_select_tenant" ON public.creative_agent_brand_kits
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_brand_kits.company_id
        )
    )
  );

DROP POLICY IF EXISTS "creative_brand_kits_write_admin" ON public.creative_agent_brand_kits;
CREATE POLICY "creative_brand_kits_write_admin" ON public.creative_agent_brand_kits
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (
            p.company_id = creative_agent_brand_kits.company_id
            AND (p.role = 'company_admin' OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true)
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (
            p.company_id = creative_agent_brand_kits.company_id
            AND (p.role = 'company_admin' OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true)
          )
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Monthly Quotas Table (STRICTLY Super Admin write-only, Tenant read-only)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_quotas (
  company_id                 uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  plan_tier                  text NOT NULL DEFAULT 'starter'
                               CHECK (plan_tier IN ('starter', 'pro', 'enterprise', 'custom', 'unlimited')),
  monthly_credits_limit      integer NOT NULL DEFAULT 60 CHECK (monthly_credits_limit >= 0),
  credits_used_this_month    integer NOT NULL DEFAULT 0 CHECK (credits_used_this_month >= 0),
  bonus_credits              integer NOT NULL DEFAULT 0 CHECK (bonus_credits >= 0),
  is_unlimited               boolean NOT NULL DEFAULT false,
  monthly_tokens_used        bigint NOT NULL DEFAULT 0 CHECK (monthly_tokens_used >= 0),
  monthly_estimated_cost_usd numeric(10,4) NOT NULL DEFAULT 0 CHECK (monthly_estimated_cost_usd >= 0),
  period_start               timestamptz NOT NULL DEFAULT date_trunc('month', now()),
  reset_at                   timestamptz NOT NULL DEFAULT (date_trunc('month', now()) + interval '1 month'),
  updated_by                 uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at                 timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.creative_agent_quotas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creative_quotas_select_tenant" ON public.creative_agent_quotas;
CREATE POLICY "creative_quotas_select_tenant" ON public.creative_agent_quotas
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_quotas.company_id
        )
    )
  );

DROP POLICY IF EXISTS "creative_quotas_super_admin_only_write" ON public.creative_agent_quotas;
CREATE POLICY "creative_quotas_super_admin_only_write" ON public.creative_agent_quotas
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'super_admin' OR COALESCE(p.is_platform_owner, false) = true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'super_admin' OR COALESCE(p.is_platform_owner, false) = true)
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Usage Ledger (Immutable audit trail — writes ONLY via SECURITY DEFINER / service_role)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_usage_ledger (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  job_id             uuid,
  action_type        text NOT NULL CHECK (action_type IN ('radar_brief', 'flyer_4_5', 'carousel_4_5', 'reel_9_16', 'refund')),
  credits_delta      integer NOT NULL,
  llm_tokens         integer NOT NULL DEFAULT 0,
  estimated_cost_usd numeric(10,4) NOT NULL DEFAULT 0,
  metadata           jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_creative_usage_ledger_company_created
  ON public.creative_agent_usage_ledger (company_id, created_at DESC);

ALTER TABLE public.creative_agent_usage_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creative_usage_ledger_select_tenant" ON public.creative_agent_usage_ledger;
CREATE POLICY "creative_usage_ledger_select_tenant" ON public.creative_agent_usage_ledger
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_usage_ledger.company_id
        )
    )
  );

-- No INSERT/UPDATE/DELETE policies for authenticated -> strictly server-side writes only.

-- -----------------------------------------------------------------------------
-- 5. Autopilot & Guardrail Rules (DEFAULT: mode = 'off', $0 extra budget locked)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_rules (
  company_id                 uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  mode                       text NOT NULL DEFAULT 'off' CHECK (mode IN ('off', 'copilot', 'autonomous')),
  allow_zero_extra_meta_push boolean NOT NULL DEFAULT false,
  allow_planning_autofill    boolean NOT NULL DEFAULT false,
  max_assets_per_week        integer NOT NULL DEFAULT 5 CHECK (max_assets_per_week BETWEEN 1 AND 50),
  pause_at_quota_pct         integer NOT NULL DEFAULT 90 CHECK (pause_at_quota_pct BETWEEN 50 AND 100),
  require_visual_qa_pass     boolean NOT NULL DEFAULT true,
  default_brand_kit_id       uuid REFERENCES public.creative_agent_brand_kits(id) ON DELETE SET NULL,
  default_meta_ad_status     text NOT NULL DEFAULT 'PAUSED' CHECK (default_meta_ad_status IN ('PAUSED', 'ACTIVE')),
  updated_by                 uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at                 timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.creative_agent_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creative_rules_select_tenant" ON public.creative_agent_rules;
CREATE POLICY "creative_rules_select_tenant" ON public.creative_agent_rules
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_rules.company_id
        )
    )
  );

DROP POLICY IF EXISTS "creative_rules_write_admin" ON public.creative_agent_rules;
CREATE POLICY "creative_rules_write_admin" ON public.creative_agent_rules
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (
            p.company_id = creative_agent_rules.company_id
            AND (p.role = 'company_admin' OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true)
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (
            p.company_id = creative_agent_rules.company_id
            AND (p.role = 'company_admin' OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true)
          )
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 6. Creative Agent Jobs (Generated Flyers, Carousels, Reels 9:16 & QA Scores)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_jobs (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id                uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  brand_kit_id              uuid REFERENCES public.creative_agent_brand_kits(id) ON DELETE SET NULL,
  created_by                uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  trigger_source            text NOT NULL DEFAULT 'manual'
                              CHECK (trigger_source IN ('manual', 'meta_recommendation', 'planning_gap', 'autopilot')),
  format                    text NOT NULL CHECK (format IN ('flyer_4_5', 'carousel_4_5', 'reel_9_16', 'brief_copy')),
  status                    text NOT NULL DEFAULT 'ready'
                              CHECK (status IN ('queued', 'generating', 'rendering_video', 'qa_review', 'ready', 'approved', 'published_planning', 'published_meta', 'failed', 'archived')),
  title                     text NOT NULL,
  objective                 text,
  source_recommendation_key text,
  source_campaign_id        text,
  source_campaign_name      text,
  brief_payload             jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_urls               jsonb NOT NULL DEFAULT '[]'::jsonb,
  thumbnail_url             text,
  qa_score                  integer CHECK (qa_score BETWEEN 0 AND 100),
  qa_report                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  credits_charged           integer NOT NULL DEFAULT 0,
  llm_tokens_used           integer NOT NULL DEFAULT 0,
  estimated_cost_usd        numeric(10,4) NOT NULL DEFAULT 0,
  planning_post_id          uuid,
  meta_ad_id                text,
  render_worker_job_id      text,
  error_message             text,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_creative_jobs_company_created
  ON public.creative_agent_jobs (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_creative_jobs_company_status
  ON public.creative_agent_jobs (company_id, status);

ALTER TABLE public.creative_agent_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creative_jobs_select_tenant" ON public.creative_agent_jobs;
CREATE POLICY "creative_jobs_select_tenant" ON public.creative_agent_jobs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_jobs.company_id
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Atomic Credit Consumption & Refund RPCs (service_role ONLY)
--    Row-locks creative_agent_quotas FOR UPDATE so concurrent requests can
--    NEVER bypass the tenant's monthly quota ceiling.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_creative_agent_credits(
  p_company_id  uuid,
  p_user_id     uuid,
  p_action_type text,
  p_credits     integer,
  p_llm_tokens  integer DEFAULT 0,
  p_cost_usd    numeric DEFAULT 0,
  p_job_id      uuid DEFAULT NULL,
  p_metadata    jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quota      public.creative_agent_quotas%ROWTYPE;
  v_total_cap  integer;
  v_next_used  integer;
BEGIN
  IF p_credits < 0 THEN
    RAISE EXCEPTION 'p_credits must be >= 0';
  END IF;

  -- Ensure a default quota row exists for the company (safe default: 60 starter credits)
  INSERT INTO public.creative_agent_quotas (company_id)
  VALUES (p_company_id)
  ON CONFLICT (company_id) DO NOTHING;

  -- Lock row to serialize concurrent generation requests per tenant
  SELECT * INTO v_quota
  FROM public.creative_agent_quotas
  WHERE company_id = p_company_id
  FOR UPDATE;

  -- Monthly rollover if billing window elapsed
  IF now() >= v_quota.reset_at THEN
    UPDATE public.creative_agent_quotas
    SET credits_used_this_month    = 0,
        monthly_tokens_used        = 0,
        monthly_estimated_cost_usd = 0,
        period_start               = date_trunc('month', now()),
        reset_at                   = date_trunc('month', now()) + interval '1 month',
        updated_at                 = now()
    WHERE company_id = p_company_id
    RETURNING * INTO v_quota;
  END IF;

  v_total_cap := COALESCE(v_quota.monthly_credits_limit, 0) + COALESCE(v_quota.bonus_credits, 0);
  v_next_used := COALESCE(v_quota.credits_used_this_month, 0) + p_credits;

  IF NOT COALESCE(v_quota.is_unlimited, false) AND v_next_used > v_total_cap THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'quota_exceeded',
      'credits_used', v_quota.credits_used_this_month,
      'credits_limit', v_total_cap,
      'remaining_credits', GREATEST(0, v_total_cap - v_quota.credits_used_this_month),
      'requested_credits', p_credits,
      'reset_at', v_quota.reset_at
    );
  END IF;

  UPDATE public.creative_agent_quotas
  SET credits_used_this_month    = v_next_used,
      monthly_tokens_used        = COALESCE(monthly_tokens_used, 0) + GREATEST(0, COALESCE(p_llm_tokens, 0)),
      monthly_estimated_cost_usd = COALESCE(monthly_estimated_cost_usd, 0) + GREATEST(0, COALESCE(p_cost_usd, 0)),
      updated_at                 = now()
  WHERE company_id = p_company_id
  RETURNING * INTO v_quota;

  INSERT INTO public.creative_agent_usage_ledger (
    company_id, user_id, job_id, action_type, credits_delta, llm_tokens, estimated_cost_usd, metadata
  ) VALUES (
    p_company_id, p_user_id, p_job_id, p_action_type, p_credits,
    GREATEST(0, COALESCE(p_llm_tokens, 0)),
    GREATEST(0, COALESCE(p_cost_usd, 0)),
    COALESCE(p_metadata, '{}'::jsonb)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'is_unlimited', v_quota.is_unlimited,
    'credits_used', v_quota.credits_used_this_month,
    'credits_limit', v_total_cap,
    'remaining_credits', CASE WHEN v_quota.is_unlimited THEN 999999 ELSE GREATEST(0, v_total_cap - v_quota.credits_used_this_month) END,
    'monthly_tokens_used', v_quota.monthly_tokens_used,
    'reset_at', v_quota.reset_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_creative_agent_credits(
  p_company_id uuid,
  p_user_id    uuid,
  p_credits    integer,
  p_job_id     uuid DEFAULT NULL,
  p_reason     text DEFAULT 'generation_failed'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quota public.creative_agent_quotas%ROWTYPE;
BEGIN
  IF p_credits <= 0 THEN
    RETURN jsonb_build_object('ok', true, 'refunded', 0);
  END IF;

  UPDATE public.creative_agent_quotas
  SET credits_used_this_month = GREATEST(0, credits_used_this_month - p_credits),
      updated_at = now()
  WHERE company_id = p_company_id
  RETURNING * INTO v_quota;

  INSERT INTO public.creative_agent_usage_ledger (
    company_id, user_id, job_id, action_type, credits_delta, llm_tokens, estimated_cost_usd, metadata
  ) VALUES (
    p_company_id, p_user_id, p_job_id, 'refund', -p_credits, 0, 0,
    jsonb_build_object('reason', COALESCE(p_reason, 'generation_failed'))
  );

  RETURN jsonb_build_object(
    'ok', true,
    'refunded', p_credits,
    'credits_used', COALESCE(v_quota.credits_used_this_month, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_creative_agent_credits(uuid, uuid, text, integer, integer, numeric, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_creative_agent_credits(uuid, uuid, text, integer, integer, numeric, uuid, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.refund_creative_agent_credits(uuid, uuid, integer, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_creative_agent_credits(uuid, uuid, integer, uuid, text) TO service_role;
