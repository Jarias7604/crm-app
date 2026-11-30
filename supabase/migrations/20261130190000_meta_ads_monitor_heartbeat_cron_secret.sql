-- =============================================================================
-- Meta Ads Paso 1: monitor heartbeat, cron shared secret, WhatsApp alert flag,
-- and CRM draft activation tracking (never re-activate manually paused children)
-- =============================================================================

-- ── 1. Heartbeat of the 15-min guardrail monitor (visible proof in the UI) ────
CREATE TABLE IF NOT EXISTS public.meta_ads_monitor_heartbeats (
    company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
    last_run_at timestamptz,
    last_cron_run_at timestamptz,
    last_manual_run_at timestamptz,
    last_source text CHECK (last_source IN ('cron', 'manual')),
    last_status text CHECK (last_status IN ('ok', 'error')),
    last_error text,
    checked_campaigns integer NOT NULL DEFAULT 0,
    triggered_count integer NOT NULL DEFAULT 0,
    paused_count integer NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.meta_ads_monitor_heartbeats ENABLE ROW LEVEL SECURITY;

-- Read-only for members of the company (writes only via service_role in the Edge Function)
DROP POLICY IF EXISTS "meta_ads_monitor_heartbeats_select_company" ON public.meta_ads_monitor_heartbeats;
CREATE POLICY "meta_ads_monitor_heartbeats_select_company"
    ON public.meta_ads_monitor_heartbeats
    FOR SELECT
    TO authenticated
    USING (
        company_id = (SELECT company_id FROM public.profiles WHERE id = auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND (role = 'super_admin' OR is_platform_owner = true)
        )
    );

REVOKE INSERT, UPDATE, DELETE ON public.meta_ads_monitor_heartbeats FROM anon, authenticated;

-- ── 2. WhatsApp notification flag on guardrail events ─────────────────────────
ALTER TABLE public.meta_ads_guardrail_events
    ADD COLUMN IF NOT EXISTS notified_whatsapp boolean NOT NULL DEFAULT false;

-- ── 3. CRM draft activation tracking ──────────────────────────────────────────
-- Children (AdSet/Ad) created PAUSED by the CRM are activated only the FIRST time.
ALTER TABLE public.meta_crm_campaigns
    ADD COLUMN IF NOT EXISTS first_activated_at timestamptz;

-- Existing rows: treat as already activated (safe default → never re-activate children
-- that someone may have paused on purpose).
UPDATE public.meta_crm_campaigns
SET first_activated_at = COALESCE(first_activated_at, created_at, now())
WHERE first_activated_at IS NULL;

-- ── 4. Cron shared secret (x-cron-secret) ─────────────────────────────────────
-- Secret is generated INSIDE the database and never committed to git.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS private.app_cron_secrets (
    name text PRIMARY KEY,
    secret text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON private.app_cron_secrets FROM PUBLIC;
REVOKE ALL ON private.app_cron_secrets FROM anon, authenticated;

INSERT INTO private.app_cron_secrets (name, secret)
VALUES (
    'meta_ads_insights',
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
)
ON CONFLICT (name) DO NOTHING;

-- Verification RPC: only service_role (the Edge Function) may call it.
CREATE OR REPLACE FUNCTION public.verify_meta_ads_cron_secret(p_secret text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM private.app_cron_secrets s
        WHERE s.name = 'meta_ads_insights'
          AND p_secret IS NOT NULL
          AND length(p_secret) >= 32
          AND s.secret = p_secret
    );
$$;

REVOKE ALL ON FUNCTION public.verify_meta_ads_cron_secret(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_meta_ads_cron_secret(text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_meta_ads_cron_secret(text) TO service_role;

-- ── 5. Cron triggers now send the secret header ───────────────────────────────
CREATE OR REPLACE FUNCTION public.trigger_meta_ads_guardrail_monitor()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_secret text;
BEGIN
    SELECT secret INTO v_secret FROM private.app_cron_secrets WHERE name = 'meta_ads_insights';
    PERFORM net.http_post(
        url := 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/meta-ads-insights',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', COALESCE(v_secret, '')
        ),
        body := jsonb_build_object('action', 'cron_monitor_meta_guardrails'),
        timeout_milliseconds := 25000
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.trigger_meta_crm_direct_leads_sync()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_secret text;
BEGIN
    SELECT secret INTO v_secret FROM private.app_cron_secrets WHERE name = 'meta_ads_insights';
    PERFORM net.http_post(
        url := 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/meta-ads-insights',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', COALESCE(v_secret, '')
        ),
        body := jsonb_build_object('action', 'cron_sync_crm_direct_leads'),
        timeout_milliseconds := 25000
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trigger_meta_ads_guardrail_monitor() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trigger_meta_ads_guardrail_monitor() FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.trigger_meta_crm_direct_leads_sync() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trigger_meta_crm_direct_leads_sync() FROM anon, authenticated;
