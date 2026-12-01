-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: External SaaS Client Requests Portal (Multi-Tenant)
-- Module:    Solicitudes de Clientes (/portal/solicitudes/:slug & /support/solicitudes)
-- Isolation: 100% standalone tables; ZERO changes to existing tickets/leads/whatsapp.
-- ═══════════════════════════════════════════════════════════════════════════════

-- 1. Client Portal Accounts (external client companies — works even for clients of OTHER software)
CREATE TABLE IF NOT EXISTS public.client_portal_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name text NOT NULL,
    slug text NOT NULL,
    software_name text NOT NULL DEFAULT 'Sistema',
    modules jsonb NOT NULL DEFAULT '["Facturación", "Inventario", "Reportes", "Usuarios y Permisos", "Otro"]'::jsonb,
    allowed_domains text[] NOT NULL DEFAULT '{}',
    logo_url text,
    accent_color text NOT NULL DEFAULT '#0f172a',
    is_active boolean NOT NULL DEFAULT true,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT client_portal_accounts_slug_unique UNIQUE (slug)
);

CREATE INDEX IF NOT EXISTS idx_client_portal_accounts_company_id
    ON public.client_portal_accounts(company_id);

-- 2. Authorized External Users per Client Company (e.g. 4 team members sharing the same client board)
CREATE TABLE IF NOT EXISTS public.client_portal_users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    portal_account_id uuid NOT NULL REFERENCES public.client_portal_accounts(id) ON DELETE CASCADE,
    email text NOT NULL,
    full_name text NOT NULL,
    phone text,
    role_label text,
    is_active boolean NOT NULL DEFAULT true,
    last_login_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT client_portal_users_account_email_unique UNIQUE (portal_account_id, email)
);

CREATE INDEX IF NOT EXISTS idx_client_portal_users_account
    ON public.client_portal_users(portal_account_id);
CREATE INDEX IF NOT EXISTS idx_client_portal_users_company
    ON public.client_portal_users(company_id);

-- 3. 6-Digit Email OTP Codes (SHA-256 hashed, 10-min TTL, sent via Resend — service_role only)
CREATE TABLE IF NOT EXISTS public.client_portal_otp_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    portal_account_id uuid NOT NULL REFERENCES public.client_portal_accounts(id) ON DELETE CASCADE,
    email text NOT NULL,
    code_hash text NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_portal_otp_lookup
    ON public.client_portal_otp_codes(portal_account_id, email, created_at DESC);

-- 4. 30-Day Persistent Sessions for External Clients (SHA-256 token hash — service_role only)
CREATE TABLE IF NOT EXISTS public.client_portal_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    portal_account_id uuid NOT NULL REFERENCES public.client_portal_accounts(id) ON DELETE CASCADE,
    portal_user_id uuid NOT NULL REFERENCES public.client_portal_users(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_portal_sessions_user
    ON public.client_portal_sessions(portal_user_id);

-- 5. External Client Requests (Bugs + Customizations/Features with Client-Defined Queue Priority)
CREATE TABLE IF NOT EXISTS public.client_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    portal_account_id uuid NOT NULL REFERENCES public.client_portal_accounts(id) ON DELETE CASCADE,
    requester_user_id uuid REFERENCES public.client_portal_users(id) ON DELETE SET NULL,
    requester_name text NOT NULL,
    requester_email text NOT NULL,
    request_code text NOT NULL,
    request_type text NOT NULL DEFAULT 'bug' CHECK (request_type IN ('bug', 'feature')),
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    module_name text,
    status text NOT NULL DEFAULT 'queued' CHECK (
        status IN ('queued', 'in_review', 'in_progress', 'waiting_client', 'ready_for_approval', 'completed')
    ),
    client_priority_rank integer NOT NULL DEFAULT 1,
    urgency text NOT NULL DEFAULT 'normal' CHECK (urgency IN ('low', 'normal', 'high', 'critical')),
    due_date date,
    assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
    internal_notes text,
    approved_by_name text,
    approved_at timestamptz,
    completed_at timestamptz,
    requested_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_requests_company_status
    ON public.client_requests(company_id, status, client_priority_rank);
CREATE INDEX IF NOT EXISTS idx_client_requests_account_status
    ON public.client_requests(portal_account_id, status, client_priority_rank);

-- 6. Client Request Comments & Activity Updates (public client↔staff + private internal notes)
CREATE TABLE IF NOT EXISTS public.client_request_comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    request_id uuid NOT NULL REFERENCES public.client_requests(id) ON DELETE CASCADE,
    author_type text NOT NULL CHECK (author_type IN ('client', 'staff', 'system')),
    author_name text NOT NULL,
    author_email text,
    staff_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    is_internal boolean NOT NULL DEFAULT false,
    body text NOT NULL,
    attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_request_comments_request
    ON public.client_request_comments(request_id, created_at ASC);

-- ─── Updated-At Triggers ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.touch_client_portal_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_client_portal_accounts_updated_at ON public.client_portal_accounts;
CREATE TRIGGER trg_client_portal_accounts_updated_at
    BEFORE UPDATE ON public.client_portal_accounts
    FOR EACH ROW EXECUTE FUNCTION public.touch_client_portal_updated_at();

DROP TRIGGER IF EXISTS trg_client_requests_updated_at ON public.client_requests;
CREATE TRIGGER trg_client_requests_updated_at
    BEFORE UPDATE ON public.client_requests
    FOR EACH ROW EXECUTE FUNCTION public.touch_client_portal_updated_at();

-- ─── Strict Multi-Tenant Row Level Security ───────────────────────────────────
ALTER TABLE public.client_portal_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_portal_otp_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_portal_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_request_comments ENABLE ROW LEVEL SECURITY;

-- OTP codes & sessions: strictly service_role only (NO authenticated/anon policies).

-- Helper condition: same company_id (or super_admin)
DROP POLICY IF EXISTS "cpa_company_all" ON public.client_portal_accounts;
CREATE POLICY "cpa_company_all" ON public.client_portal_accounts
    FOR ALL TO authenticated
    USING (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    )
    WITH CHECK (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    );

DROP POLICY IF EXISTS "cpu_company_all" ON public.client_portal_users;
CREATE POLICY "cpu_company_all" ON public.client_portal_users
    FOR ALL TO authenticated
    USING (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    )
    WITH CHECK (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    );

DROP POLICY IF EXISTS "cr_company_all" ON public.client_requests;
CREATE POLICY "cr_company_all" ON public.client_requests
    FOR ALL TO authenticated
    USING (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    )
    WITH CHECK (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    );

DROP POLICY IF EXISTS "crc_company_all" ON public.client_request_comments;
CREATE POLICY "crc_company_all" ON public.client_request_comments
    FOR ALL TO authenticated
    USING (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    )
    WITH CHECK (
        company_id = public.get_auth_company_id()
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'super_admin')
    );
