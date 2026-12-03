-- =============================================================================
-- Lead Lifecycle Follow-up Closure (Arias CRM)
-- 1) Adds cancelled_at / cancelled_reason to public.follow_ups so closing a lead
--    (Perdido / Erróneo / Cerrado / Cliente) removes commercial follow-ups from
--    Calendar and Alerts WITHOUT deleting audit history or inflating KPIs.
-- 2) One-time backfill cleans stale next_followup_date and post-closure pending
--    follow-ups on leads already in terminal states.
-- =============================================================================

ALTER TABLE public.follow_ups
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS cancelled_reason text NULL;

CREATE INDEX IF NOT EXISTS idx_follow_ups_active_pending
  ON public.follow_ups (lead_id, date)
  WHERE COALESCE(completed, false) = false AND cancelled_at IS NULL;

DO $$
DECLARE
  v_today_sv_utc timestamptz := (date_trunc('day', NOW() AT TIME ZONE 'America/El_Salvador') AT TIME ZONE 'America/El_Salvador');
  v_leads_cleared int := 0;
  v_followups_cancelled int := 0;
BEGIN
  -- 1) Clear next_followup_date on leads already in terminal states
  UPDATE public.leads
  SET next_followup_date = NULL,
      updated_at = NOW()
  WHERE status IN ('Perdido', 'Erróneo', 'Cerrado', 'Cliente')
    AND next_followup_date IS NOT NULL;
  GET DIAGNOSTICS v_leads_cleared = ROW_COUNT;

  -- 2) Administratively cancel uncompleted today/future OR post-closure follow-ups
  --    for leads already in terminal states (preserves past pre-closure audit history)
  UPDATE public.follow_ups f
  SET cancelled_at = NOW(),
      cancelled_reason = 'status_' || l.status
  FROM public.leads l
  WHERE f.lead_id = l.id
    AND l.status IN ('Perdido', 'Erróneo', 'Cerrado', 'Cliente')
    AND COALESCE(f.completed, false) = false
    AND f.cancelled_at IS NULL
    AND (
      f.date::timestamptz >= v_today_sv_utc
      OR f.date::timestamptz >= COALESCE(l.internal_won_date::timestamptz, l.updated_at, l.created_at) - interval '1 day'
    );
  GET DIAGNOSTICS v_followups_cancelled = ROW_COUNT;

  RAISE NOTICE 'Lead lifecycle backfill complete: leads_cleared=%, followups_cancelled=%',
    v_leads_cleared, v_followups_cancelled;
END $$;
