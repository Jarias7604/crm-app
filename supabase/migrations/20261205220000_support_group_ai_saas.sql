-- =============================================================================
-- Asistente IA Soporte para Grupos WhatsApp (Multi-Tenant SaaS)
-- 100% isolated per company_id with strict RLS, Realtime escalations,
-- dynamic per-company SLA alerts, and anti-ban guardrails.
-- =============================================================================

-- ─── 1. Per-Company Configuration (OFF by default for every SaaS tenant) ─────
CREATE TABLE IF NOT EXISTS public.support_ai_configs (
    company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
    mode text NOT NULL DEFAULT 'off' CHECK (mode IN ('off', 'copilot', 'auto')),
    confidence_threshold numeric(3,2) NOT NULL DEFAULT 0.85 CHECK (confidence_threshold >= 0.50 AND confidence_threshold <= 0.99),
    group_scope text NOT NULL DEFAULT 'all_client_groups' CHECK (group_scope IN ('all_client_groups', 'selected')),
    selected_group_jids text[] NOT NULL DEFAULT '{}'::text[],
    human_pause_minutes integer NOT NULL DEFAULT 10 CHECK (human_pause_minutes >= 0 AND human_pause_minutes <= 120),
    auto_reply_delay_seconds integer NOT NULL DEFAULT 30 CHECK (auto_reply_delay_seconds >= 0 AND auto_reply_delay_seconds <= 180),
    max_auto_replies_per_hour integer NOT NULL DEFAULT 8 CHECK (max_auto_replies_per_hour >= 1 AND max_auto_replies_per_hour <= 12),
    alarm_sound_enabled boolean NOT NULL DEFAULT true,
    alarm_repeat_minutes integer NOT NULL DEFAULT 2 CHECK (alarm_repeat_minutes >= 1 AND alarm_repeat_minutes <= 30),
    sla_minutes integer NOT NULL DEFAULT 10 CHECK (sla_minutes >= 1 AND sla_minutes <= 120),
    sla_notify_user_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
    updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- ─── 2. Per-Company Knowledge Base ("Base de Soluciones") ────────────────────
CREATE TABLE IF NOT EXISTS public.support_ai_solutions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    title text NOT NULL,
    category text NOT NULL DEFAULT 'General',
    symptom_summary text NOT NULL DEFAULT '',
    symptom_keywords text[] NOT NULL DEFAULT '{}'::text[],
    answer_text text NOT NULL,
    media_items jsonb NOT NULL DEFAULT '[]'::jsonb,
    auto_approved boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    usage_count integer NOT NULL DEFAULT 0,
    source_ticket_id uuid REFERENCES public.tickets(id) ON DELETE SET NULL,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_ai_solutions_company_active
    ON public.support_ai_solutions (company_id, is_active, auto_approved);

-- ─── 3. Live Copilot Suggestions, Queued Auto-Replies & Escalation Alarms ────
CREATE TABLE IF NOT EXISTS public.support_ai_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
    group_jid text NOT NULL,
    group_name text NOT NULL DEFAULT '',
    trigger_wa_message_id text,
    trigger_sender_name text NOT NULL DEFAULT '',
    trigger_text text NOT NULL DEFAULT '',
    trigger_media_path text,
    status text NOT NULL CHECK (status IN ('draft_ready', 'auto_queued', 'auto_sent', 'needs_tech', 'taken', 'dismissed', 'ignored')),
    confidence numeric(4,3) NOT NULL DEFAULT 0,
    reason text NOT NULL DEFAULT '',
    escalation_kind text,
    matched_solution_id uuid REFERENCES public.support_ai_solutions(id) ON DELETE SET NULL,
    suggested_reply text,
    suggested_media jsonb NOT NULL DEFAULT '[]'::jsonb,
    auto_send_after timestamptz,
    taken_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    taken_by_name text,
    taken_at timestamptz,
    sla_notified_at timestamptz,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_support_ai_events_idempotent_msg
    ON public.support_ai_events (company_id, trigger_wa_message_id)
    WHERE trigger_wa_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_support_ai_events_company_status
    ON public.support_ai_events (company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_ai_events_ticket_status
    ON public.support_ai_events (ticket_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_ai_events_cron_auto
    ON public.support_ai_events (status, auto_send_after)
    WHERE status = 'auto_queued';

CREATE INDEX IF NOT EXISTS idx_support_ai_events_cron_sla
    ON public.support_ai_events (status, sla_notified_at, created_at)
    WHERE status = 'needs_tech' AND sla_notified_at IS NULL;

-- ─── 4. Strict Multi-Tenant RLS ──────────────────────────────────────────────
ALTER TABLE public.support_ai_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ai_solutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ai_events ENABLE ROW LEVEL SECURITY;

-- support_ai_configs: same company can read; only company_admin / super_admin can write
DROP POLICY IF EXISTS "support_ai_configs_select_company" ON public.support_ai_configs;
CREATE POLICY "support_ai_configs_select_company"
    ON public.support_ai_configs FOR SELECT TO authenticated
    USING (company_id = public.get_auth_company_id() OR public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "support_ai_configs_write_admin" ON public.support_ai_configs;
CREATE POLICY "support_ai_configs_write_admin"
    ON public.support_ai_configs FOR ALL TO authenticated
    USING (
        (company_id = public.get_auth_company_id() AND public.get_my_role() IN ('company_admin', 'super_admin'))
        OR public.get_my_role() = 'super_admin'
    )
    WITH CHECK (
        (company_id = public.get_auth_company_id() AND public.get_my_role() IN ('company_admin', 'super_admin'))
        OR public.get_my_role() = 'super_admin'
    );

-- support_ai_solutions: same company can read; admins manage all, staff can insert draft solutions
DROP POLICY IF EXISTS "support_ai_solutions_select_company" ON public.support_ai_solutions;
CREATE POLICY "support_ai_solutions_select_company"
    ON public.support_ai_solutions FOR SELECT TO authenticated
    USING (company_id = public.get_auth_company_id() OR public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "support_ai_solutions_write_admin" ON public.support_ai_solutions;
CREATE POLICY "support_ai_solutions_write_admin"
    ON public.support_ai_solutions FOR ALL TO authenticated
    USING (
        (company_id = public.get_auth_company_id() AND public.get_my_role() IN ('company_admin', 'super_admin'))
        OR public.get_my_role() = 'super_admin'
    )
    WITH CHECK (
        (company_id = public.get_auth_company_id() AND public.get_my_role() IN ('company_admin', 'super_admin'))
        OR public.get_my_role() = 'super_admin'
    );

-- support_ai_events: same company can read & update status (take case / dismiss)
DROP POLICY IF EXISTS "support_ai_events_select_company" ON public.support_ai_events;
CREATE POLICY "support_ai_events_select_company"
    ON public.support_ai_events FOR SELECT TO authenticated
    USING (company_id = public.get_auth_company_id() OR public.get_my_role() = 'super_admin');

DROP POLICY IF EXISTS "support_ai_events_update_company" ON public.support_ai_events;
CREATE POLICY "support_ai_events_update_company"
    ON public.support_ai_events FOR UPDATE TO authenticated
    USING (company_id = public.get_auth_company_id() OR public.get_my_role() = 'super_admin')
    WITH CHECK (company_id = public.get_auth_company_id() OR public.get_my_role() = 'super_admin');

-- ─── 5. Realtime Publication for Instant Escalation Alarms & Copilot Drafts ──
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'support_ai_events'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.support_ai_events;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

-- ─── 6. Dedicated Cron Secret, RPC Verifier & 1-Minute Sweeper ───────────────
DO $$
BEGIN
    IF to_regclass('private.app_cron_secrets') IS NOT NULL THEN
        INSERT INTO private.app_cron_secrets (name, secret)
        VALUES ('support_group_ai', encode(extensions.gen_random_bytes(32), 'hex'))
        ON CONFLICT (name) DO NOTHING;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

CREATE OR REPLACE FUNCTION public.verify_support_group_ai_cron_secret(p_secret text)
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
    SELECT secret INTO v_expected
    FROM private.app_cron_secrets
    WHERE name = 'support_group_ai';
    IF v_expected IS NULL OR v_expected = '' THEN
        SELECT secret INTO v_expected
        FROM private.app_cron_secrets
        WHERE name = 'meta_ads_insights';
    END IF;
    RETURN v_expected IS NOT NULL AND v_expected = p_secret;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_support_group_ai_cron_secret(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_support_group_ai_cron_secret(text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_support_group_ai_cron_secret(text) TO service_role;

CREATE OR REPLACE FUNCTION public.trigger_support_group_ai_sweep()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_secret text;
    v_has_work boolean;
BEGIN
    -- Zero-overhead gate: skip HTTP call if no queued auto-reply or pending SLA escalation exists
    SELECT EXISTS (
        SELECT 1
        FROM public.support_ai_events
        WHERE (status = 'auto_queued' AND auto_send_after <= now())
           OR (status = 'needs_tech' AND sla_notified_at IS NULL)
        LIMIT 1
    ) INTO v_has_work;

    IF NOT v_has_work THEN
        RETURN;
    END IF;

    SELECT secret INTO v_secret FROM private.app_cron_secrets WHERE name = 'support_group_ai';
    IF v_secret IS NULL OR v_secret = '' THEN
        SELECT secret INTO v_secret FROM private.app_cron_secrets WHERE name = 'meta_ads_insights';
    END IF;

    PERFORM net.http_post(
        url := 'https://mtxqqamitglhehaktgxm.supabase.co/functions/v1/support-group-ai',
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', COALESCE(v_secret, '')
        ),
        body := jsonb_build_object('action', 'cron_sweep'),
        timeout_milliseconds := 25000
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trigger_support_group_ai_sweep() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.trigger_support_group_ai_sweep() FROM anon, authenticated;

DO $$
BEGIN
    PERFORM cron.unschedule('support-group-ai-sweep-1m');
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;

SELECT cron.schedule(
    'support-group-ai-sweep-1m',
    '* * * * *',
    'SELECT public.trigger_support_group_ai_sweep()'
);
