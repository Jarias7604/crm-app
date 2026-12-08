-- CRM Creative Agent SaaS — Phase 2.1 Super Admin Cloud Budget Guard & Alarm Table
-- Strictly Super Admin only (RLS denies all non-super-admins). Enables a hard USD cap
-- inside creative-agent-engine BEFORE dispatching Cloud Run video renders, plus Resend alarms.

CREATE TABLE IF NOT EXISTS public.creative_agent_platform_budget (
  id text PRIMARY KEY DEFAULT 'global' CHECK (id = 'global'),
  monthly_cloud_cap_usd numeric(10, 2) NOT NULL DEFAULT 5.00 CHECK (monthly_cloud_cap_usd >= 1.00 AND monthly_cloud_cap_usd <= 5000.00),
  warning_threshold_pct integer NOT NULL DEFAULT 80 CHECK (warning_threshold_pct >= 50 AND warning_threshold_pct <= 95),
  hard_stop_enabled boolean NOT NULL DEFAULT true,
  email_alerts_enabled boolean NOT NULL DEFAULT true,
  alert_email text NOT NULL DEFAULT 'jimmy@ariasdefense.com',
  trial_credits_usd numeric(10, 2) NOT NULL DEFAULT 300.00,
  trial_expires_at timestamptz NOT NULL DEFAULT '2027-03-08T06:00:00Z',
  gcp_project_id text NOT NULL DEFAULT 'omega-palace-517116-m1',
  gcp_billing_account_id text NOT NULL DEFAULT '01632B-1CBB3D-2D6C21',
  gcp_budget_id text NOT NULL DEFAULT '42b82f36-7f53-4428-b093-659587f76cf5',
  last_warning_month text,
  last_hard_stop_month text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.creative_agent_platform_budget ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS creative_platform_budget_super_admin_only ON public.creative_agent_platform_budget;
CREATE POLICY creative_platform_budget_super_admin_only
  ON public.creative_agent_platform_budget
  FOR ALL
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

INSERT INTO public.creative_agent_platform_budget (
  id,
  monthly_cloud_cap_usd,
  warning_threshold_pct,
  hard_stop_enabled,
  email_alerts_enabled,
  alert_email,
  trial_credits_usd,
  trial_expires_at,
  gcp_project_id,
  gcp_billing_account_id,
  gcp_budget_id
) VALUES (
  'global',
  5.00,
  80,
  true,
  true,
  'jimmy@ariasdefense.com',
  300.00,
  '2027-03-08T06:00:00Z',
  'omega-palace-517116-m1',
  '01632B-1CBB3D-2D6C21',
  '42b82f36-7f53-4428-b093-659587f76cf5'
) ON CONFLICT (id) DO NOTHING;
