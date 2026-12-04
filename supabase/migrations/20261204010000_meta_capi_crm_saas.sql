-- =============================================================================
-- Meta Ads SaaS Multi-Tenant Upgrade:
--   1. Allow 'apply_meta_native' in meta_ads_recommendation_actions audit log
--   2. Multi-tenant Meta Conversions API (CAPI) for CRM configuration table
--      (strictly service_role so optional access_token_override never leaks)
--   3. Durable outbox + delivery audit log (public.meta_capi_event_logs)
--   4. Zero-regression AFTER INSERT/UPDATE trigger on public.leads
--   5. 2-minute pg_cron dispatcher authenticated via x-cron-secret
-- =============================================================================

-- ─── 1. Extend recommendation action audit CHECK constraint ──────────────────
ALTER TABLE public.meta_ads_recommendation_actions
    DROP CONSTRAINT IF EXISTS meta_ads_recommendation_actions_action_type_check;

ALTER TABLE public.meta_ads_recommendation_actions
    ADD CONSTRAINT meta_ads_recommendation_actions_action_type_check CHECK (
        action_type IN (
            'pause_entity',
            'activate_entity',
            'scale_budget',
            'lower_budget',
            'dismiss',
            'apply_meta_native'
        )
    );

-- ─── 2. Multi-Tenant CAPI for CRM Configuration (service_role only) ──────────
CREATE TABLE IF NOT EXISTS public.meta_capi_configs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    ad_account_id text NOT NULL,
    dataset_id text NOT NULL,
    dataset_name text,
    access_token_override text,
    enabled boolean NOT NULL DEFAULT false,
    send_mode text NOT NULL DEFAULT 'meta_leads_only'
        CHECK (send_mode IN ('meta_leads_only', 'all_crm_leads')),
    stage_event_map jsonb NOT NULL DEFAULT '{
        "Prospecto":       {"enabled": false, "event_name": "Lead",          "send_value": false},
        "Lead calificado": {"enabled": true,  "event_name": "QualifiedLead", "send_value": false},
        "En seguimiento":  {"enabled": false, "event_name": "Contacted",     "send_value": false},
        "Negociación":     {"enabled": true,  "event_name": "Opportunity",   "send_value": false},
        "Cerrado":         {"enabled": true,  "event_name": "Converted",     "send_value": true},
        "Cliente":         {"enabled": true,  "event_name": "Converted",     "send_value": true},
        "Perdido":         {"enabled": false, "event_name": "Disqualified",  "send_value": false},
        "Erróneo":         {"enabled": true,  "event_name": "Disqualified",  "send_value": false}
    }'::jsonb,
    default_currency text NOT NULL DEFAULT 'USD',
    test_event_code text,
    last_event_sent_at timestamptz,
    last_error text,
    events_sent_count integer NOT NULL DEFAULT 0,
    events_failed_count integer NOT NULL DEFAULT 0,
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT meta_capi_configs_company_account_unique UNIQUE (company_id, ad_account_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_capi_configs_company_enabled
    ON public.meta_capi_configs (company_id, enabled);

-- Lock down completely from browser/PostgREST because access_token_override lives here.
-- All reads (masked) and writes go through meta-ads-insights Edge Function (company isolation + Admin RBAC).
ALTER TABLE public.meta_capi_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meta_capi_configs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.meta_capi_configs TO service_role;

-- ─── 3. Durable CAPI Outbox Queue & Delivery Audit Log ───────────────────────
CREATE TABLE IF NOT EXISTS public.meta_capi_event_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    ad_account_id text NOT NULL,
    dataset_id text NOT NULL,
    lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
    meta_leadgen_id text,
    lead_name text,
    crm_status text NOT NULL,
    meta_event_name text NOT NULL,
    event_id text NOT NULL,
    event_time bigint NOT NULL,
    event_value numeric(12,2),
    currency text NOT NULL DEFAULT 'USD',
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 5,
    next_retry_at timestamptz NOT NULL DEFAULT now(),
    is_test boolean NOT NULL DEFAULT false,
    test_event_code text,
    meta_events_received integer,
    meta_fbtrace_id text,
    error_message text,
    payload_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT meta_capi_event_logs_idempotency UNIQUE (company_id, dataset_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_meta_capi_logs_company_acc_created
    ON public.meta_capi_event_logs (company_id, ad_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_capi_logs_pending_dispatch
    ON public.meta_capi_event_logs (status, next_retry_at)
    WHERE status = 'pending';

ALTER TABLE public.meta_capi_event_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meta_capi_event_logs_select_company" ON public.meta_capi_event_logs;
CREATE POLICY "meta_capi_event_logs_select_company"
    ON public.meta_capi_event_logs
    FOR SELECT
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

REVOKE INSERT, UPDATE, DELETE ON public.meta_capi_event_logs FROM anon, authenticated;

-- ─── 4. Zero-Regression Trigger on public.leads ──────────────────────────────
-- Enqueues CAPI events asynchronously into meta_capi_event_logs whenever a lead
-- transitions into a mapped CRM stage for a company that enabled CAPI.
-- Strictly non-blocking: wrapped in EXCEPTION WHEN OTHERS so lead writes NEVER fail.
CREATE OR REPLACE FUNCTION public.enqueue_meta_capi_lead_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cfg record;
    v_stage_cfg jsonb;
    v_event_name text;
    v_send_value boolean;
    v_leadgen_id text;
    v_is_meta_origin boolean;
    v_has_identifier boolean;
    v_event_id text;
    v_event_val numeric(12,2);
    v_event_time bigint;
    v_source_lower text;
BEGIN
    IF NEW.company_id IS NULL OR NEW.status IS NULL THEN
        RETURN NEW;
    END IF;

    -- On UPDATE, only react when status actually changed
    IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
    END IF;

    -- Ultra-fast exit for companies without active CAPI config
    IF NOT EXISTS (
        SELECT 1
        FROM public.meta_capi_configs c
        WHERE c.company_id = NEW.company_id
          AND c.enabled = true
          AND length(trim(COALESCE(c.dataset_id, ''))) >= 5
    ) THEN
        RETURN NEW;
    END IF;

    v_leadgen_id := NULLIF(
        regexp_replace(
            trim(COALESCE(NEW.raw_meta_payload->>'meta_leadgen_id', NEW.raw_meta_payload->>'leadgen_id', '')),
            '[^0-9]',
            '',
            'g'
        ),
        ''
    );

    v_source_lower := lower(COALESCE(NEW.source, '') || ' ' || COALESCE(NEW.meta_campaign_name, ''));
    v_is_meta_origin := (
        v_leadgen_id IS NOT NULL
        OR NULLIF(trim(COALESCE(NEW.raw_meta_payload->>'campaign_id', '')), '') IS NOT NULL
        OR NULLIF(trim(COALESCE(NEW.raw_meta_payload->>'ad_id', '')), '') IS NOT NULL
        OR NULLIF(trim(COALESCE(NEW.raw_meta_payload->>'form_id', '')), '') IS NOT NULL
        OR lower(COALESCE(NEW.raw_meta_payload->>'source', '')) IN ('meta_direct', 'meta', 'facebook', 'instagram', 'fb_lead')
        OR v_source_lower LIKE '%facebook%'
        OR v_source_lower LIKE '%instagram%'
        OR v_source_lower LIKE '%meta%'
        OR v_source_lower LIKE '%fb_lead%'
    );

    v_has_identifier := (
        v_leadgen_id IS NOT NULL
        OR NULLIF(trim(COALESCE(NEW.email, '')), '') IS NOT NULL
        OR NULLIF(regexp_replace(COALESCE(NEW.phone, ''), '[^0-9]', '', 'g'), '') IS NOT NULL
    );

    IF NOT v_has_identifier THEN
        RETURN NEW;
    END IF;

    v_event_time := floor(extract(epoch FROM now()))::bigint;

    FOR v_cfg IN
        SELECT company_id, ad_account_id, dataset_id, send_mode, stage_event_map, default_currency, test_event_code
        FROM public.meta_capi_configs
        WHERE company_id = NEW.company_id
          AND enabled = true
          AND length(trim(COALESCE(dataset_id, ''))) >= 5
    LOOP
        IF v_cfg.send_mode = 'meta_leads_only' AND NOT v_is_meta_origin THEN
            CONTINUE;
        END IF;

        v_stage_cfg := v_cfg.stage_event_map -> NEW.status;
        IF v_stage_cfg IS NULL OR COALESCE((v_stage_cfg->>'enabled')::boolean, false) = false THEN
            CONTINUE;
        END IF;

        v_event_name := NULLIF(trim(COALESCE(v_stage_cfg->>'event_name', '')), '');
        IF v_event_name IS NULL THEN
            CONTINUE;
        END IF;

        v_send_value := COALESCE((v_stage_cfg->>'send_value')::boolean, false);
        v_event_val := NULL;
        IF v_send_value THEN
            v_event_val := COALESCE(
                NULLIF(NEW.closing_amount, 0),
                NULLIF(NEW.value, 0)
            );
            IF v_event_val IS NOT NULL AND v_event_val <= 0 THEN
                v_event_val := NULL;
            END IF;
        END IF;

        -- Deterministic idempotency key per (lead, normalized Meta event name).
        -- Moving Cerrado -> Cliente (both mapped to Converted) naturally deduplicates!
        v_event_id := 'arias_capi:' || NEW.id::text || ':' ||
            regexp_replace(lower(v_event_name), '[^a-z0-9]+', '_', 'g');

        INSERT INTO public.meta_capi_event_logs (
            company_id,
            ad_account_id,
            dataset_id,
            lead_id,
            meta_leadgen_id,
            lead_name,
            crm_status,
            meta_event_name,
            event_id,
            event_time,
            event_value,
            currency,
            status,
            is_test,
            test_event_code,
            payload_summary
        )
        VALUES (
            NEW.company_id,
            v_cfg.ad_account_id,
            trim(v_cfg.dataset_id),
            NEW.id,
            v_leadgen_id,
            left(COALESCE(NEW.name, 'Lead CRM'), 160),
            NEW.status,
            v_event_name,
            v_event_id,
            v_event_time,
            v_event_val,
            COALESCE(NULLIF(trim(v_cfg.default_currency), ''), 'USD'),
            'pending',
            NULLIF(trim(COALESCE(v_cfg.test_event_code, '')), '') IS NOT NULL,
            NULLIF(trim(COALESCE(v_cfg.test_event_code, '')), ''),
            jsonb_build_object(
                'has_lead_id', v_leadgen_id IS NOT NULL,
                'has_email', NULLIF(trim(COALESCE(NEW.email, '')), '') IS NOT NULL,
                'has_phone', NULLIF(regexp_replace(COALESCE(NEW.phone, ''), '[^0-9]', '', 'g'), '') IS NOT NULL,
                'trigger_op', TG_OP
            )
        )
        ON CONFLICT (company_id, dataset_id, event_id) DO NOTHING;
    END LOOP;

    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- Never block or fail CRM lead operations due to CAPI queue issues
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enqueue_meta_capi_lead_event ON public.leads;
CREATE TRIGGER trg_enqueue_meta_capi_lead_event
    AFTER INSERT OR UPDATE OF status
    ON public.leads
    FOR EACH ROW
    EXECUTE FUNCTION public.enqueue_meta_capi_lead_event();

-- ─── 5. 2-Minute pg_cron Dispatcher (authenticated via x-cron-secret) ────────
CREATE OR REPLACE FUNCTION public.trigger_meta_capi_dispatch()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_secret text;
    v_has_pending boolean;
BEGIN
    -- Avoid unnecessary Edge Function invocations when the queue is completely empty
    SELECT EXISTS (
        SELECT 1
        FROM public.meta_capi_event_logs
        WHERE status = 'pending'
          AND next_retry_at <= now()
        LIMIT 1
    ) INTO v_has_pending;

    IF NOT v_has_pending THEN
        RETURN;
    END IF;

    SELECT secret INTO v_secret FROM private.app_cron_secrets WHERE name = 'meta_ads_insights';
    PERFORM net.http_post(
        url := 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/meta-ads-insights',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', COALESCE(v_secret, '')
        ),
        body := jsonb_build_object('action', 'cron_dispatch_meta_capi'),
        timeout_milliseconds := 25000
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trigger_meta_capi_dispatch() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trigger_meta_capi_dispatch() FROM anon, authenticated;

DO $$
BEGIN
    PERFORM cron.unschedule('meta-capi-dispatch-2m');
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

SELECT cron.schedule(
    'meta-capi-dispatch-2m',
    '*/2 * * * *',
    'SELECT public.trigger_meta_capi_dispatch()'
);
