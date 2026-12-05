-- =============================================================================
-- Tiered Dynamic Escalation Toggle for Calificador IA (SaaS Multi-Tenant)
-- Tier 1 (Minute 0): routing rule advisor + configured extra recipients.
-- Tier 2 Immediate: friction/decline alerts -> Tier 1 + SLA backup + active company_admins (24/7).
-- Tier 2 Delayed: SLA overdue (handed_off / max_turns) -> SLA backup + active company_admins.
-- Optional switch: notify_admins_on_all_handoffs = true copies admins at Minute 0 too.
-- =============================================================================

ALTER TABLE public.lead_qualifier_configs
  ADD COLUMN IF NOT EXISTS notify_admins_on_all_handoffs boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.lead_qualifier_configs.notify_admins_on_all_handoffs IS
  'When false (default tiered mode), normal handoffs notify only Tier 1 rule assignees/extras while SLA backup + company_admins are notified on friction alerts or SLA breach. When true, admins are copied on every handoff at minute 0.';
