-- ============================================================================
-- ENTERPRISE MFA / 2FA (TOTP RFC 6238) SAAS MODULE — ARIAS CRM
-- Compatible with Microsoft Authenticator, Sophos Intercept X for Mobile,
-- Google Authenticator, Authy, 1Password, and any RFC 6238 TOTP app.
--
-- ZERO-REGRESSION DESIGN:
--   * All existing companies default to mfa_addon_enabled = false, mfa_policy = 'off',
--     session_timeout_minutes = 30. Zero impact on active users upon deployment.
--   * Recovery code hashes are strictly revoked from PUBLIC/anon/authenticated
--     (accessible ONLY via mfa-management Edge Function using service_role).
--   * profiles and companies SELECT are NEVER gated behind AAL2 so un-enrolled
--     users can always load their policy and complete guided 2FA setup.
-- ============================================================================

-- 1. Commercial Add-on & Policy columns on public.companies
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS mfa_addon_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mfa_policy text NOT NULL DEFAULT 'off',
  ADD COLUMN IF NOT EXISTS session_timeout_minutes integer NOT NULL DEFAULT 30;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'companies_mfa_policy_check'
      AND conrelid = 'public.companies'::regclass
  ) THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_mfa_policy_check
      CHECK (mfa_policy IN ('off', 'optional', 'required_admins', 'required_all'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'companies_session_timeout_minutes_check'
      AND conrelid = 'public.companies'::regclass
  ) THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_session_timeout_minutes_check
      CHECK (session_timeout_minutes BETWEEN 5 AND 480);
  END IF;
END $$;

COMMENT ON COLUMN public.companies.mfa_addon_enabled IS 'SaaS commercial toggle: enables Corporate 2FA Security Add-on for this tenant.';
COMMENT ON COLUMN public.companies.mfa_policy IS 'Tenant 2FA enforcement policy: off | optional | required_admins | required_all.';
COMMENT ON COLUMN public.companies.session_timeout_minutes IS 'Configurable inactivity session timeout in minutes (5-480, default 30).';

-- 2. One-time backup recovery codes (salted SHA-256 hashes ONLY — never plaintext)
CREATE TABLE IF NOT EXISTS public.user_mfa_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  salt text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_mfa_recovery_codes_user_unused
  ON public.user_mfa_recovery_codes (user_id, used_at)
  WHERE used_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_mfa_recovery_codes_company
  ON public.user_mfa_recovery_codes (company_id);

ALTER TABLE public.user_mfa_recovery_codes ENABLE ROW LEVEL SECURITY;

-- Strict zero-exposure lock: browser/PostgREST clients can NEVER read or write hashes
REVOKE ALL ON public.user_mfa_recovery_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.user_mfa_recovery_codes TO service_role;

-- 3. Server-side rate limiting table for recovery code verification attempts
CREATE TABLE IF NOT EXISTS public.user_mfa_recovery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  success boolean NOT NULL DEFAULT false,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_mfa_recovery_attempts_user_time
  ON public.user_mfa_recovery_attempts (user_id, created_at DESC);

ALTER TABLE public.user_mfa_recovery_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_mfa_recovery_attempts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.user_mfa_recovery_attempts TO service_role;

-- 4. Multi-tenant 2FA Security Audit Log
CREATE TABLE IF NOT EXISTS public.mfa_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  target_user_id uuid,
  target_email text,
  target_full_name text,
  actor_user_id uuid,
  actor_email text,
  actor_role text,
  event_type text NOT NULL CHECK (
    event_type IN (
      'enrolled',
      'unenrolled',
      'recovery_codes_generated',
      'recovery_code_used',
      'recovery_code_failed',
      'admin_reset',
      'policy_updated',
      'addon_toggled'
    )
  ),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mfa_audit_logs_company_created
  ON public.mfa_audit_logs (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mfa_audit_logs_target_created
  ON public.mfa_audit_logs (target_user_id, created_at DESC);

ALTER TABLE public.mfa_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mfa_audit_logs_admin_select" ON public.mfa_audit_logs;
CREATE POLICY "mfa_audit_logs_admin_select"
  ON public.mfa_audit_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR p.is_platform_owner = true
          OR (
            p.role = 'company_admin'
            AND p.company_id = mfa_audit_logs.company_id
          )
        )
    )
  );

-- Only service_role (Edge Function mfa-management) may insert/update/delete audit rows
REVOKE INSERT, UPDATE, DELETE ON public.mfa_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mfa_audit_logs TO authenticated;
GRANT ALL ON public.mfa_audit_logs TO service_role;

-- 5. Optional AAL2 Enforcement Helper for business-table RLS hardening
-- NOTE: Never attach to profiles or companies SELECT so un-enrolled users
-- can always load their policy and complete forced 2FA onboarding.
CREATE OR REPLACE FUNCTION public.is_mfa_satisfied_for_company()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_is_owner boolean;
  v_company_id uuid;
  v_addon_enabled boolean;
  v_policy text;
  v_aal text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN true;
  END IF;

  SELECT p.role, COALESCE(p.is_platform_owner, false), p.company_id
    INTO v_role, v_is_owner, v_company_id
  FROM public.profiles p
  WHERE p.id = v_uid
  LIMIT 1;

  -- Platform owners simulating client tenants are never locked out by a tenant's policy
  IF v_is_owner OR v_company_id IS NULL THEN
    RETURN true;
  END IF;

  SELECT COALESCE(c.mfa_addon_enabled, false), COALESCE(c.mfa_policy, 'off')
    INTO v_addon_enabled, v_policy
  FROM public.companies c
  WHERE c.id = v_company_id
  LIMIT 1;

  IF NOT v_addon_enabled OR v_policy IN ('off', 'optional') THEN
    RETURN true;
  END IF;

  IF v_policy = 'required_admins' AND v_role NOT IN ('company_admin', 'super_admin') THEN
    RETURN true;
  END IF;

  v_aal := COALESCE(auth.jwt() ->> 'aal', 'aal1');
  RETURN v_aal = 'aal2';
EXCEPTION WHEN OTHERS THEN
  -- Fail safe: never break unrelated queries on unexpected transient errors
  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_mfa_satisfied_for_company() TO authenticated;
