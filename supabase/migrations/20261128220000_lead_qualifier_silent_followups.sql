-- =============================================================================
-- Auto-Seguimiento IA Anti-Silencio (Dynamic Cadence, Business Hours, Budget
-- Guard, Recovery Telemetry, & 15-minute pg_cron Sweep)
-- =============================================================================

ALTER TABLE public.lead_qualifier_configs
    ADD COLUMN IF NOT EXISTS followup_enabled boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS followup_only_business_hours boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS followup_max_attempts integer NOT NULL DEFAULT 3,
    ADD COLUMN IF NOT EXISTS followup_delays_hours jsonb NOT NULL DEFAULT '[3, 24, 48]'::jsonb,
    ADD COLUMN IF NOT EXISTS followup_prompt text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS followup_escalate_on_exhausted boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS followup_enforce_budget boolean NOT NULL DEFAULT true;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_lead_qualifier_configs_followup_max_attempts'
    ) THEN
        ALTER TABLE public.lead_qualifier_configs
            ADD CONSTRAINT chk_lead_qualifier_configs_followup_max_attempts
            CHECK (followup_max_attempts BETWEEN 1 AND 6);
    END IF;
END $$;

ALTER TABLE public.lead_qualifier_sessions
    ADD COLUMN IF NOT EXISTS followup_count integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_ai_sent_at timestamptz,
    ADD COLUMN IF NOT EXISTS last_lead_reply_at timestamptz,
    ADD COLUMN IF NOT EXISTS last_followup_at timestamptz,
    ADD COLUMN IF NOT EXISTS followup_exhausted_at timestamptz,
    ADD COLUMN IF NOT EXISTS recovered_after_followup boolean NOT NULL DEFAULT false;

-- Backfill last_ai_sent_at for currently active sessions so silence hours calculate cleanly
UPDATE public.lead_qualifier_sessions
SET last_ai_sent_at = COALESCE(last_ai_sent_at, updated_at)
WHERE status = 'active'
  AND last_ai_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_lead_qualifier_sessions_followup_due
    ON public.lead_qualifier_sessions(company_id, status, followup_count, last_ai_sent_at)
    WHERE status = 'active' AND followup_exhausted_at IS NULL;

-- Turn on silent follow-ups only for tenants already running live in Auto mode
UPDATE public.lead_qualifier_configs
SET followup_enabled = true
WHERE is_enabled = true
  AND mode = 'auto'
  AND followup_enabled = false;

-- ── pg_cron + pg_net 15-minute sweep ──────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.trigger_lead_qualifier_followups()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM net.http_post(
        url := 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/lead-qualifier-engine',
        headers := jsonb_build_object(
            'Content-Type', 'application/json'
        ),
        body := jsonb_build_object('action', 'run_silent_followups'),
        timeout_milliseconds := 25000
    );
END;
$$;

DO $$
BEGIN
    PERFORM cron.unschedule('lead-qualifier-silent-followups-15m');
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

SELECT cron.schedule(
    'lead-qualifier-silent-followups-15m',
    '*/15 * * * *',
    'SELECT public.trigger_lead_qualifier_followups()'
);
