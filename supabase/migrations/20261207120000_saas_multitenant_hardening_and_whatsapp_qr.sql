-- =============================================================================
-- MIGRATION: SaaS Multi-Tenant Security Hardening, Independent Modules
--            (chat & social_planning), Clean Provisioning & Multi-Tenant WhatsApp QR
-- DATE: 2026-12-07
-- ZERO REGRESSION: Keeps Arias Defense (+503 7971-8911), existing tenants, and
--                  all public shared links working identically.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Guard companies.language column (used by Branding + AuthProvider i18n sync)
-- -----------------------------------------------------------------------------
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'es';

-- -----------------------------------------------------------------------------
-- 2. Prevent privilege escalation on public.profiles (non-super_admin cannot
--    mutate role, is_platform_owner, or company_id via PostgREST)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_caller_owner boolean := false;
BEGIN
  -- Allow server/SQL/service_role operations where auth.uid() is NULL
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT role, COALESCE(is_platform_owner, false)
  INTO v_caller_role, v_caller_owner
  FROM public.profiles
  WHERE id = v_caller_id;

  IF v_caller_role = 'super_admin' OR v_caller_owner = true THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR COALESCE(NEW.is_platform_owner, false) IS DISTINCT FROM COALESCE(OLD.is_platform_owner, false) THEN
    RAISE EXCEPTION 'Forbidden: only super_admin may change role or platform owner status';
  END IF;

  -- Non-admins cannot switch company_id; company_admin may only move members within own parent/child hierarchy
  IF NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    IF v_caller_role <> 'company_admin' THEN
      RAISE EXCEPTION 'Forbidden: cannot change company_id';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.companies c
      WHERE c.id = NEW.company_id
        AND (c.id = (SELECT company_id FROM public.profiles WHERE id = v_caller_id)
             OR c.parent_company_id = (SELECT company_id FROM public.profiles WHERE id = v_caller_id))
    ) THEN
      RAISE EXCEPTION 'Forbidden: target company_id outside your organization hierarchy';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_privileged_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_privileged_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_profile_privileged_columns();

-- -----------------------------------------------------------------------------
-- 3. Prevent self-license escalation on public.companies (only super_admin /
--    platform_owner can alter allowed_permissions, max_users, license_status,
--    mfa_addon_enabled; non-admins cannot update companies at all)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_guard_company_license_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_caller_role text;
  v_caller_owner boolean := false;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT role, COALESCE(is_platform_owner, false)
  INTO v_caller_role, v_caller_owner
  FROM public.profiles
  WHERE id = v_caller_id;

  IF v_caller_role = 'super_admin' OR v_caller_owner = true THEN
    RETURN NEW;
  END IF;

  IF v_caller_role <> 'company_admin' THEN
    RAISE EXCEPTION 'Forbidden: only company_admin can update company settings';
  END IF;

  -- Allow child workspace allowed_permissions adjustment by parent company_admin only if subset of parent,
  -- but NEVER allow self-escalating root company license attributes.
  IF OLD.parent_company_id IS NULL THEN
    IF NEW.allowed_permissions IS DISTINCT FROM OLD.allowed_permissions
       OR NEW.max_users IS DISTINCT FROM OLD.max_users
       OR NEW.license_status IS DISTINCT FROM OLD.license_status
       OR COALESCE(NEW.mfa_addon_enabled, false) IS DISTINCT FROM COALESCE(OLD.mfa_addon_enabled, false) THEN
      RAISE EXCEPTION 'Forbidden: license modules, max_users, license_status, and MFA add-on are managed by platform administration';
    END IF;
  ELSE
    IF NEW.max_users IS DISTINCT FROM OLD.max_users
       OR NEW.license_status IS DISTINCT FROM OLD.license_status
       OR COALESCE(NEW.mfa_addon_enabled, false) IS DISTINCT FROM COALESCE(OLD.mfa_addon_enabled, false) THEN
      RAISE EXCEPTION 'Forbidden: workspace license status and quotas are managed by platform administration';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_company_license_columns ON public.companies;
CREATE TRIGGER trg_guard_company_license_columns
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_company_license_columns();

-- -----------------------------------------------------------------------------
-- 4. Close authenticated USING (true) cross-tenant leaks on facturas & marketing_flyers
--    while keeping anon public share links working by UUID
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.facturas') IS NOT NULL THEN
    DROP POLICY IF EXISTS "facturas_public_read" ON public.facturas;
    DROP POLICY IF EXISTS "facturas_anon_public_link" ON public.facturas;
    CREATE POLICY "facturas_anon_public_link" ON public.facturas
      FOR SELECT TO anon
      USING (true);
  END IF;

  IF to_regclass('public.marketing_flyers') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Public can view marketing flyers" ON public.marketing_flyers;
    DROP POLICY IF EXISTS "marketing_flyers_public_read" ON public.marketing_flyers;
    DROP POLICY IF EXISTS "marketing_flyers_anon_public_link" ON public.marketing_flyers;
    CREATE POLICY "marketing_flyers_anon_public_link" ON public.marketing_flyers
      FOR SELECT TO anon
      USING (true);
  END IF;
END $$;

-- Guard get_all_tenant_stats() so only super_admin / platform_owner can enumerate tenants
-- Preserves exact production RETURNS TABLE signature from 20260504180000_billing_subscriptions_system.sql
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_all_tenant_stats'
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.get_all_tenant_stats()
      RETURNS TABLE (
        company_id         uuid,
        company_name       text,
        plan_name          text,
        plan_slug          text,
        status             text,
        user_count         bigint,
        lead_count         bigint,
        quote_count        bigint,
        current_period_end timestamptz,
        price_monthly      numeric
      )
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public
      AS $body$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM public.profiles
          WHERE id = auth.uid()
            AND (role = 'super_admin' OR COALESCE(is_platform_owner, false) = true)
        ) THEN
          RAISE EXCEPTION 'Forbidden: super_admin required';
        END IF;

        RETURN QUERY
        SELECT
          c.id,
          c.name,
          sp.name,
          sp.slug,
          cs.status,
          (SELECT COUNT(*) FROM public.profiles p WHERE p.company_id = c.id AND p.status = 'active'),
          (SELECT COUNT(*) FROM public.leads l WHERE l.company_id = c.id),
          (SELECT COUNT(*) FROM public.quotes q WHERE q.company_id = c.id),
          cs.current_period_end,
          sp.price_monthly
        FROM public.companies c
        LEFT JOIN public.company_subscriptions cs ON cs.company_id = c.id
        LEFT JOIN public.saas_plans sp ON cs.plan_id = sp.id
        ORDER BY c.created_at DESC;
      END;
      $body$;
    $fn$;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Fix marketing_conversations multi-tenant UNIQUE constraint & preserve metadata
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_con record;
BEGIN
  IF to_regclass('public.marketing_conversations') IS NOT NULL THEN
    -- Drop any single-column UNIQUE constraint on external_id
    FOR v_con IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'public'
        AND t.relname = 'marketing_conversations'
        AND c.contype = 'u'
        AND array_length(c.conkey, 1) = 1
        AND EXISTS (
          SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = t.oid AND a.attnum = c.conkey[1] AND a.attname = 'external_id'
        )
    LOOP
      EXECUTE format('ALTER TABLE public.marketing_conversations DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;

    -- Ensure metadata column exists
    ALTER TABLE public.marketing_conversations
      ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

    -- Create proper tenant-scoped unique index
    CREATE UNIQUE INDEX IF NOT EXISTS uq_marketing_conversations_company_channel_ext
      ON public.marketing_conversations (company_id, channel, external_id);
  END IF;
END $$;

-- Update process_incoming_marketing_message to:
--   1) Merge metadata instead of clobbering ai_paused / ai_pause_reason
--   2) Store the prospect's initial WhatsApp message + Facebook ad info directly
--      into next_action_notes & meta_campaign_name so Leads-only clients (no Chat)
--      immediately see full context inside /leads!
CREATE OR REPLACE FUNCTION public.process_incoming_marketing_message(
    p_company_id  UUID,
    p_channel     TEXT,
    p_external_id TEXT,
    p_sender_name TEXT,
    p_content     TEXT,
    p_metadata    JSONB DEFAULT '{}'::jsonb
) RETURNS UUID AS $$
DECLARE
    v_conversation_id    UUID;
    v_lead_id            UUID;
    v_source             TEXT;
    v_product_id         UUID;
    v_phone              TEXT;
    v_ad_headline        TEXT;
    v_initial_note       TEXT;
    v_is_new_lead        BOOLEAN := FALSE;
BEGIN
    v_source := COALESCE(
        NULLIF(p_metadata->>'source_slug', ''),
        p_channel
    );
    v_ad_headline := NULLIF(TRIM(COALESCE(p_metadata->>'ad_headline', p_metadata->'referral'->>'headline', '')), '');

    IF p_metadata->>'ad_product' IS NOT NULL THEN
        SELECT id INTO v_product_id
        FROM public.lead_products
        WHERE company_id = p_company_id
          AND UPPER(name) = UPPER(p_metadata->>'ad_product')
          AND is_active = TRUE
        LIMIT 1;
    END IF;

    v_phone := COALESCE(
        NULLIF(p_metadata->>'phone', ''),
        CASE WHEN p_channel = 'whatsapp' AND p_external_id IS NOT NULL THEN
            CASE WHEN p_external_id LIKE '+%' THEN p_external_id ELSE '+' || regexp_replace(p_external_id, '\D', '', 'g') END
        ELSE NULL END
    );

    -- 1. Look for existing conversation scoped to company_id + channel + external_id
    SELECT id, lead_id INTO v_conversation_id, v_lead_id
    FROM public.marketing_conversations
    WHERE company_id  = p_company_id
      AND channel     = p_channel
      AND external_id = p_external_id
    LIMIT 1;

    -- 2. Find or create Lead
    IF v_lead_id IS NULL THEN
        IF v_phone IS NOT NULL THEN
            SELECT id INTO v_lead_id
            FROM public.leads
            WHERE company_id = p_company_id
              AND (
                  phone = v_phone
                  OR regexp_replace(COALESCE(phone, ''), '\D', '', 'g') = regexp_replace(v_phone, '\D', '', 'g')
              )
            LIMIT 1;
        END IF;

        IF v_lead_id IS NULL THEN
            v_initial_note := CASE
                WHEN v_ad_headline IS NOT NULL THEN
                    '[WhatsApp · Anuncio: ' || v_ad_headline || '] ' || LEFT(COALESCE(p_content, ''), 500)
                ELSE
                    '[WhatsApp entrante] ' || LEFT(COALESCE(p_content, ''), 500)
            END;

            INSERT INTO public.leads (
                company_id,
                name,
                status,
                priority,
                source,
                phone,
                interested_product_id,
                next_action_notes,
                meta_campaign_name,
                raw_meta_payload
            )
            VALUES (
                p_company_id,
                COALESCE(NULLIF(TRIM(p_sender_name), ''), v_phone, 'Prospecto WhatsApp'),
                'Prospecto',
                'medium',
                v_source,
                v_phone,
                v_product_id,
                v_initial_note,
                v_ad_headline,
                CASE WHEN p_metadata ? 'referral' THEN p_metadata->'referral' ELSE NULL END
            )
            RETURNING id INTO v_lead_id;
            v_is_new_lead := TRUE;
        ELSE
            UPDATE public.leads
            SET
                phone = COALESCE(phone, v_phone),
                source = CASE
                    WHEN (source IS NULL OR source = 'whatsapp' OR source = '')
                         AND v_source <> 'whatsapp'
                    THEN v_source
                    ELSE source
                END,
                interested_product_id = CASE
                    WHEN interested_product_id IS NULL AND v_product_id IS NOT NULL
                    THEN v_product_id
                    ELSE interested_product_id
                END,
                meta_campaign_name = COALESCE(meta_campaign_name, v_ad_headline)
            WHERE id = v_lead_id;
        END IF;
    END IF;

    -- 3. Create or update conversation (MERGE metadata so ai_paused is never lost)
    IF v_conversation_id IS NULL THEN
        INSERT INTO public.marketing_conversations (
            company_id, lead_id, channel, external_id,
            last_message, last_message_at, metadata
        )
        VALUES (
            p_company_id, v_lead_id, p_channel, p_external_id,
            LEFT(COALESCE(p_content, ''), 400), NOW(), COALESCE(p_metadata, '{}'::jsonb)
        )
        RETURNING id INTO v_conversation_id;
    ELSE
        UPDATE public.marketing_conversations
        SET
            lead_id         = COALESCE(lead_id, v_lead_id),
            last_message    = LEFT(COALESCE(p_content, ''), 400),
            last_message_at = NOW(),
            unread_count    = COALESCE(unread_count, 0) + 1,
            metadata        = COALESCE(metadata, '{}'::jsonb) || COALESCE(p_metadata, '{}'::jsonb)
        WHERE id = v_conversation_id;
    END IF;

    -- 4. Insert inbound message
    INSERT INTO public.marketing_messages (
        conversation_id, content, direction, metadata
    )
    VALUES (
        v_conversation_id, p_content, 'inbound', COALESCE(p_metadata, '{}'::jsonb)
    );

    -- 5. Log first-touch note in lead_notes if table exists and lead is newly created
    IF v_is_new_lead AND to_regclass('public.lead_notes') IS NOT NULL THEN
        BEGIN
            INSERT INTO public.lead_notes (lead_id, company_id, content)
            VALUES (
                v_lead_id,
                p_company_id,
                '💬 Primer mensaje recibido por WhatsApp' ||
                CASE WHEN v_ad_headline IS NOT NULL THEN ' (Facebook Ad: ' || v_ad_headline || ')' ELSE '' END ||
                E':\n' || COALESCE(p_content, '')
            );
        EXCEPTION WHEN OTHERS THEN
            -- Non-blocking if schema differs
            NULL;
        END;
    END IF;

    RETURN v_conversation_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- -----------------------------------------------------------------------------
-- 6. Multi-Tenant WhatsApp QR Instances Table (100% isolated from Arias +503 7971-8911)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_tenant_instances (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id         UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
    provider           TEXT NOT NULL DEFAULT 'evolution_qr'
                         CHECK (provider IN ('evolution_qr', 'meta_cloud')),
    instance_name      TEXT NOT NULL UNIQUE,
    capture_mode       TEXT NOT NULL DEFAULT 'leads_only'
                         CHECK (capture_mode IN ('leads_only', 'leads_and_chat', 'leads_and_ai')),
    connection_status  TEXT NOT NULL DEFAULT 'disconnected'
                         CHECK (connection_status IN ('disconnected', 'connecting', 'open', 'error')),
    connected_phone    TEXT,
    qr_base64          TEXT,
    qr_generated_at    TIMESTAMPTZ,
    webhook_secret     TEXT NOT NULL DEFAULT (replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)),
    lead_intake_filters JSONB NOT NULL DEFAULT '{"accept_all_inbound":true,"allowed_country_codes":[],"block_groups":true,"auto_assign_mode":"unassigned"}'::jsonb,
    last_event_at      TIMESTAMPTZ,
    last_error         TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.whatsapp_tenant_instances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wa_tenant_instances_admin_select" ON public.whatsapp_tenant_instances;
CREATE POLICY "wa_tenant_instances_admin_select" ON public.whatsapp_tenant_instances
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (p.role = 'company_admin' AND p.company_id = whatsapp_tenant_instances.company_id)
        )
    )
  );

DROP POLICY IF EXISTS "wa_tenant_instances_admin_write" ON public.whatsapp_tenant_instances;
CREATE POLICY "wa_tenant_instances_admin_write" ON public.whatsapp_tenant_instances
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (p.role = 'company_admin' AND p.company_id = whatsapp_tenant_instances.company_id)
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
          OR (p.role = 'company_admin' AND p.company_id = whatsapp_tenant_instances.company_id)
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Independent Social Planning Permission Definitions + Backfill (Zero Regression)
-- -----------------------------------------------------------------------------
INSERT INTO public.permission_definitions (category, permission_key, label)
VALUES
  ('Social Planning', 'social_planning',           'Acceso al módulo Social Planning'),
  ('Social Planning', 'social_planning.view',      'Ver Calendario y Planificación'),
  ('Social Planning', 'social_planning.edit',      'Crear y editar publicaciones'),
  ('Social Planning', 'social_planning.publish',   'Aprobar y publicar en redes sociales'),
  ('Social Planning', 'social_planning.meta_ads',  'Gestionar Campañas y Analítica Meta Ads'),
  ('Social Planning', 'social_planning.accounts',  'Conectar y gestionar cuentas sociales')
ON CONFLICT (permission_key) DO NOTHING;

-- Backfill 'social_planning' into companies that already have marketing or ai_content_studio_enabled
UPDATE public.companies
SET allowed_permissions = allowed_permissions || '["social_planning"]'::jsonb
WHERE jsonb_typeof(allowed_permissions) = 'array'
  AND NOT (allowed_permissions ? 'social_planning')
  AND (
    allowed_permissions ? 'marketing'
    OR COALESCE((features->>'ai_content_studio_enabled')::boolean, false) = true
  );

-- -----------------------------------------------------------------------------
-- 8. Default tenant roles seeder + Clean 11-arg provision_new_tenant with
--    automatic company_subscriptions row & default roles (no broken trial wizard)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seed_default_tenant_roles(p_company_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id UUID;
  v_manager_id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.custom_roles WHERE company_id = p_company_id) THEN
    RETURN;
  END IF;

  INSERT INTO public.custom_roles (company_id, name, description, base_role, is_system)
  VALUES (
    p_company_id,
    'Vendedor / Ejecutivo',
    'Gestiona sus propios leads, seguimientos, calendario y cotizaciones.',
    'collaborator',
    false
  )
  RETURNING id INTO v_seller_id;

  UPDATE public.role_permissions
  SET is_enabled = true, updated_at = now()
  WHERE role_id = v_seller_id
    AND permission_key IN ('leads', 'leads_view', 'leads_create', 'leads_edit', 'calendar', 'quotes', 'followups', 'dashboard_full');

  INSERT INTO public.custom_roles (company_id, name, description, base_role, is_system)
  VALUES (
    p_company_id,
    'Supervisor Comercial',
    'Visibilidad completa del equipo, asignación de leads y reportes.',
    'collaborator',
    false
  )
  RETURNING id INTO v_manager_id;

  UPDATE public.role_permissions
  SET is_enabled = true, updated_at = now()
  WHERE role_id = v_manager_id
    AND permission_key IN (
      'leads', 'leads_view', 'leads_view_all', 'leads_create', 'leads_edit',
      'calendar', 'quotes', 'followups', 'reports', 'dashboard_full', 'team_view_assigned'
    );
END;
$$;

-- Enhance 11-arg provision_new_tenant (called by adminService.provisionNewTenant)
-- so it also creates company_subscriptions, default roles, and sets industry so
-- paying tenants skip the broken trial card wizard.
CREATE OR REPLACE FUNCTION public.provision_new_tenant(
  p_company_name          text,
  p_license_status        text         DEFAULT 'active',
  p_rnc                   text         DEFAULT NULL,
  p_telefono              text         DEFAULT NULL,
  p_email                 text         DEFAULT NULL,
  p_direccion             text         DEFAULT NULL,
  p_max_users             int          DEFAULT 10,
  p_allowed_permissions   text[]       DEFAULT ARRAY['leads','quotes','calendar'],
  p_admin_email           text         DEFAULT NULL,
  p_admin_password        text         DEFAULT NULL,
  p_admin_full_name       text         DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_role    text;
  v_caller_is_platform_owner boolean;
  v_company_id     uuid;
  v_plan_id        uuid;
  v_sub_status     text;
  v_has_planning   boolean;
BEGIN
  SELECT role, COALESCE(is_platform_owner, false)
  INTO v_caller_role, v_caller_is_platform_owner
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role <> 'super_admin' AND NOT v_caller_is_platform_owner THEN
    RAISE EXCEPTION 'Only super_admin or platform_owner can provision new tenants';
  END IF;

  v_has_planning := ('social_planning' = ANY(COALESCE(p_allowed_permissions, ARRAY[]::text[])));

  INSERT INTO public.companies (
    id,
    name,
    license_status,
    rnc,
    telefono,
    email,
    direccion,
    max_users,
    allowed_permissions,
    industry,
    language,
    features,
    created_at
  ) VALUES (
    gen_random_uuid(),
    p_company_name,
    COALESCE(NULLIF(p_license_status, ''), 'active'),
    p_rnc,
    p_telefono,
    p_email,
    p_direccion,
    GREATEST(1, COALESCE(p_max_users, 5)),
    to_jsonb(COALESCE(p_allowed_permissions, ARRAY['leads','calendar'])),
    'Comercial',
    'es',
    jsonb_build_object(
      'marketing', ('marketing' = ANY(COALESCE(p_allowed_permissions, ARRAY[]::text[]))),
      'chat', ('chat' = ANY(COALESCE(p_allowed_permissions, ARRAY[]::text[]))),
      'ai_content_studio_enabled', v_has_planning
    ),
    now()
  ) RETURNING id INTO v_company_id;

  -- Create subscription record aligned with company_subscriptions_status_check
  SELECT id INTO v_plan_id
  FROM public.saas_plans
  WHERE is_active = true
  ORDER BY CASE WHEN slug = 'pro' THEN 0 WHEN slug = 'starter' THEN 1 ELSE 2 END, sort_order ASC
  LIMIT 1;

  v_sub_status := CASE
    WHEN p_license_status = 'trial' THEN 'trialing'
    WHEN p_license_status IN ('expired', 'suspended') THEN 'paused'
    ELSE 'active'
  END;

  IF v_plan_id IS NOT NULL THEN
    INSERT INTO public.company_subscriptions (
      company_id, plan_id, status, billing_cycle,
      trial_ends_at, current_period_start, current_period_end, created_at
    ) VALUES (
      v_company_id,
      v_plan_id,
      v_sub_status,
      'monthly',
      CASE WHEN v_sub_status = 'trialing' THEN now() + interval '14 days' ELSE NULL END,
      now(),
      now() + interval '30 days',
      now()
    )
    ON CONFLICT (company_id) DO NOTHING;
  END IF;

  -- Seed starter custom roles so the client admin can immediately assign roles to team members
  PERFORM public.seed_default_tenant_roles(v_company_id);

  RETURN jsonb_build_object(
    'company_id', v_company_id,
    'company_name', p_company_name,
    'license_status', p_license_status,
    'status', 'provisioned'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.provision_new_tenant(text, text, text, text, text, text, int, text[], text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provision_new_tenant(text, text, text, text, text, text, int, text[], text, text, text) TO authenticated;
