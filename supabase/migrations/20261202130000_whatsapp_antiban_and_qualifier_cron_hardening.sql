-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: Lead Qualifier Cron Secret Auth + WhatsApp Outbox Category & Atomic Anti-Ban Slot
-- Fixes:
--   1. Replaces unauthenticated pg_cron POST to lead-qualifier-engine with a shared
--      x-cron-secret stored in private.app_cron_secrets (service_role verified).
--   2. Adds outbox_category column & DESC index on whatsapp_outbox so cold AI
--      quota counts never misclassify warm replies/advisor alerts/errors or
--      truncate the newest hour.
--   3. Adds atomic claim_reactivation_rate_slot RPC (pg_advisory_xact_lock) to
--      prevent concurrent multi-tab reactivation TOCTOU bypasses.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Private Cron Secret for lead-qualifier-engine ─────────────────────────
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private.app_cron_secrets (
    name text PRIMARY KEY,
    secret text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE private.app_cron_secrets FROM PUBLIC, anon, authenticated;

INSERT INTO private.app_cron_secrets (name, secret)
VALUES ('lead_qualifier_cron', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.verify_lead_qualifier_cron_secret(p_secret text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_expected text;
BEGIN
    IF p_secret IS NULL OR length(p_secret) < 32 THEN
        RETURN false;
    END IF;
    SELECT s.secret INTO v_expected
    FROM private.app_cron_secrets s
    WHERE s.name = 'lead_qualifier_cron';
    RETURN v_expected IS NOT NULL AND v_expected = p_secret;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_lead_qualifier_cron_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_lead_qualifier_cron_secret(text) TO service_role;

-- Upgrade trigger_lead_qualifier_followups() to pass x-cron-secret header with SET search_path = ''
CREATE OR REPLACE FUNCTION public.trigger_lead_qualifier_followups()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_secret text;
BEGIN
    SELECT s.secret INTO v_secret
    FROM private.app_cron_secrets s
    WHERE s.name = 'lead_qualifier_cron';

    IF v_secret IS NULL THEN
        RAISE WARNING 'lead_qualifier_cron secret missing in private.app_cron_secrets';
        RETURN;
    END IF;

    PERFORM net.http_post(
        url := 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/lead-qualifier-engine',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', v_secret
        ),
        body := jsonb_build_object('action', 'run_silent_followups'),
        timeout_milliseconds := 25000
    );
END;
$$;

-- ─── 2. Outbox Category + High-Speed Anti-Ban Quota Index ─────────────────────
ALTER TABLE public.whatsapp_outbox
    ADD COLUMN IF NOT EXISTS outbox_category text;

CREATE INDEX IF NOT EXISTS idx_whatsapp_outbox_created_desc_ok
    ON public.whatsapp_outbox (created_at DESC)
    WHERE status <> 'error';

-- ─── 3. Atomic Team Reactivation Rate Slot Claim (Eliminates TOCTOU Race) ─────
CREATE OR REPLACE FUNCTION public.claim_reactivation_rate_slot(
    p_max_hour integer DEFAULT 8,
    p_max_day integer DEFAULT 20,
    p_min_gap_seconds integer DEFAULT 45
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_now timestamptz := now();
    v_hour_cutoff timestamptz := v_now - interval '1 hour';
    v_day_cutoff timestamptz := v_now - interval '24 hours';
    v_state jsonb;
    v_ts_arr timestamptz[] := ARRAY[]::timestamptz[];
    v_ts timestamptz;
    v_item text;
    v_hour_cnt integer := 0;
    v_day_cnt integer := 0;
    v_latest timestamptz := NULL;
    v_next_arr jsonb;
BEGIN
    -- Serialize concurrent reactivation claims on +503 7971-8911 across all browser tabs/advisors
    PERFORM pg_advisory_xact_lock(79718911);

    SELECT value INTO v_state
    FROM public.whatsapp_bridge_state
    WHERE key = 'reactivation_rate'
    FOR UPDATE;

    IF v_state IS NOT NULL AND jsonb_typeof(v_state->'timestamps') = 'array' THEN
        FOR v_item IN SELECT jsonb_array_elements_text(v_state->'timestamps')
        LOOP
            BEGIN
                v_ts := v_item::timestamptz;
                IF v_ts >= v_day_cutoff THEN
                    v_ts_arr := array_append(v_ts_arr, v_ts);
                    v_day_cnt := v_day_cnt + 1;
                    IF v_ts >= v_hour_cutoff THEN
                        v_hour_cnt := v_hour_cnt + 1;
                    END IF;
                    IF v_latest IS NULL OR v_ts > v_latest THEN
                        v_latest := v_ts;
                    END IF;
                END IF;
            EXCEPTION WHEN OTHERS THEN
                NULL;
            END;
        END LOOP;
    END IF;

    IF v_day_cnt >= p_max_day THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'team_daily_limit');
    END IF;

    IF v_hour_cnt >= p_max_hour THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'team_hourly_limit');
    END IF;

    IF v_latest IS NOT NULL AND EXTRACT(EPOCH FROM (v_now - v_latest)) < p_min_gap_seconds THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'reason', 'min_gap_cooldown',
            'wait_seconds', CEIL(p_min_gap_seconds - EXTRACT(EPOCH FROM (v_now - v_latest)))
        );
    END IF;

    v_ts_arr := array_append(v_ts_arr, v_now);
    -- Keep at most 120 most recent timestamps
    SELECT COALESCE(jsonb_agg(to_char(t AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ORDER BY t ASC), '[]'::jsonb)
    INTO v_next_arr
    FROM (
        SELECT unnest(v_ts_arr) AS t
        ORDER BY t DESC
        LIMIT 120
    ) sub;

    INSERT INTO public.whatsapp_bridge_state (key, value, updated_at)
    VALUES (
        'reactivation_rate',
        jsonb_build_object('timestamps', v_next_arr, 'updated_at', v_now),
        v_now
    )
    ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value,
        updated_at = EXCLUDED.updated_at;

    RETURN jsonb_build_object('allowed', true, 'claimed_at', v_now);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_reactivation_rate_slot(integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reactivation_rate_slot(integer, integer, integer) TO service_role;
