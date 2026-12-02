-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: Client Requests Portal & Chain-Sync Hardening (Security, Integrity, Perf)
-- Fixes:
--   1. Composite FKs (company_id, parent_id) eliminating cross-tenant FK/RLS confusion.
--   2. Atomic OTP verification RPC (FOR UPDATE) + IP/account rate-limit indexes.
--   3. Atomic request_code sequence + UNIQUE (portal_account_id, request_code).
--   4. Single-statement batch reorder RPC (only mutates changed ranks).
--   5. Active-user + role-scoped RLS policies (prevents deactivated users / non-admins
--      from deleting portal accounts or tampering with allowed_domains).
--   6. Fixes Trigger A lossy status bug (never auto-completes ready_for_approval bugs
--      or overwrites in_review on priority/assignee/due_date edits) & due_date drift.
--   7. Replaces fragile pg_trigger_depth() > 1 with transaction-local GUC guard.
--   8. Mirrors portal account name/slug updates to linked tickets' metadata.
--   9. Adds missing composite & TTL indexes + scheduled cleanup of expired OTPs/sessions.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Composite Unique Constraints & Cross-Tenant-Safe Composite Foreign Keys ─
DO $$
BEGIN
    ALTER TABLE public.client_portal_accounts
        ADD CONSTRAINT client_portal_accounts_company_id_id_unique UNIQUE (company_id, id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE public.client_requests
        ADD CONSTRAINT client_requests_company_id_id_unique UNIQUE (company_id, id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER TABLE public.tickets
        ADD CONSTRAINT tickets_company_id_id_unique UNIQUE (company_id, id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enforce slug format on new/updated rows without breaking any legacy rows
DO $$
BEGIN
    ALTER TABLE public.client_portal_accounts
        ADD CONSTRAINT client_portal_accounts_slug_format_chk
        CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$') NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Composite FK: client_portal_users -> client_portal_accounts (same company_id guaranteed)
DO $$
BEGIN
    ALTER TABLE public.client_portal_users
        ADD CONSTRAINT client_portal_users_company_account_fkey
        FOREIGN KEY (company_id, portal_account_id)
        REFERENCES public.client_portal_accounts (company_id, id)
        ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Composite FK: client_requests -> client_portal_accounts (same company_id guaranteed)
DO $$
BEGIN
    ALTER TABLE public.client_requests
        ADD CONSTRAINT client_requests_company_account_fkey
        FOREIGN KEY (company_id, portal_account_id)
        REFERENCES public.client_portal_accounts (company_id, id)
        ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Composite FK: client_request_comments -> client_requests (same company_id guaranteed)
DO $$
BEGIN
    ALTER TABLE public.client_request_comments
        ADD CONSTRAINT client_request_comments_company_request_fkey
        FOREIGN KEY (company_id, request_id)
        REFERENCES public.client_requests (company_id, id)
        ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ─── 2. Atomic request_code Sequence & UNIQUE Constraint ───────────────────────
ALTER TABLE public.client_portal_accounts
    ADD COLUMN IF NOT EXISTS next_request_seq integer NOT NULL DEFAULT 1;

-- Backfill next_request_seq from existing requests so new codes never collide
UPDATE public.client_portal_accounts cpa
SET next_request_seq = GREATEST(
    cpa.next_request_seq,
    COALESCE((
        SELECT MAX(
            CASE
                WHEN cr.request_code ~ '^SOL-[0-9]+$'
                    THEN substring(cr.request_code FROM '^SOL-([0-9]+)$')::integer
                ELSE 0
            END
        ) + 1
        FROM public.client_requests cr
        WHERE cr.portal_account_id = cpa.id
    ), 1),
    COALESCE((
        SELECT COUNT(*)::integer + 1
        FROM public.client_requests cr
        WHERE cr.portal_account_id = cpa.id
    ), 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_requests_account_code_unique
    ON public.client_requests (portal_account_id, request_code);

CREATE OR REPLACE FUNCTION public.allocate_client_request_slot(p_portal_account_id uuid)
RETURNS TABLE(request_code text, next_rank integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_seq integer;
    v_max_rank integer;
BEGIN
    UPDATE public.client_portal_accounts
    SET next_request_seq = next_request_seq + 1
    WHERE id = p_portal_account_id
    RETURNING next_request_seq - 1 INTO v_seq;

    IF v_seq IS NULL THEN
        RAISE EXCEPTION 'Portal account not found';
    END IF;

    SELECT COALESCE(MAX(cr.client_priority_rank), 0)
    INTO v_max_rank
    FROM public.client_requests cr
    WHERE cr.portal_account_id = p_portal_account_id
      AND cr.status = 'queued';

    request_code := 'SOL-' || lpad(v_seq::text, 3, '0');
    next_rank := v_max_rank + 1;
    RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.allocate_client_request_slot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_client_request_slot(uuid) TO service_role;

-- ─── 3. Atomic OTP Verification RPC + IP Rate Limit Column/Indexes ─────────────
ALTER TABLE public.client_portal_otp_codes
    ADD COLUMN IF NOT EXISTS client_ip text;

CREATE INDEX IF NOT EXISTS idx_client_portal_otp_account_created
    ON public.client_portal_otp_codes (portal_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_client_portal_otp_ip_created
    ON public.client_portal_otp_codes (client_ip, created_at DESC)
    WHERE client_ip IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_client_portal_otp_expires
    ON public.client_portal_otp_codes (expires_at);

CREATE INDEX IF NOT EXISTS idx_client_portal_sessions_expires
    ON public.client_portal_sessions (expires_at);

CREATE OR REPLACE FUNCTION public.verify_and_consume_portal_otp(
    p_portal_account_id uuid,
    p_email text,
    p_code_hash text,
    p_max_attempts integer DEFAULT 5
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_row public.client_portal_otp_codes%ROWTYPE;
BEGIN
    SELECT * INTO v_row
    FROM public.client_portal_otp_codes
    WHERE portal_account_id = p_portal_account_id
      AND email = lower(trim(p_email))
      AND consumed_at IS NULL
      AND expires_at > now()
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN 'not_found';
    END IF;

    IF COALESCE(v_row.attempts, 0) >= GREATEST(1, COALESCE(p_max_attempts, 5)) THEN
        RETURN 'locked';
    END IF;

    IF v_row.code_hash <> p_code_hash THEN
        UPDATE public.client_portal_otp_codes
        SET attempts = COALESCE(attempts, 0) + 1
        WHERE id = v_row.id;
        RETURN 'invalid';
    END IF;

    UPDATE public.client_portal_otp_codes
    SET consumed_at = now()
    WHERE id = v_row.id
      AND consumed_at IS NULL;

    IF NOT FOUND THEN
        RETURN 'not_found';
    END IF;

    RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.verify_and_consume_portal_otp(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_and_consume_portal_otp(uuid, text, text, integer) TO service_role;

-- ─── 4. Single-Statement Batch Queue Reorder RPC (Only Updates Changed Ranks) ──
CREATE OR REPLACE FUNCTION public.reorder_client_request_queue(
    p_portal_account_id uuid,
    p_ids uuid[],
    p_ranks integer[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_updated integer := 0;
BEGIN
    UPDATE public.client_requests cr
    SET client_priority_rank = v.new_rank
    FROM unnest(p_ids, p_ranks) AS v(req_id, new_rank)
    WHERE cr.id = v.req_id
      AND cr.portal_account_id = p_portal_account_id
      AND cr.status = 'queued'
      AND cr.client_priority_rank IS DISTINCT FROM v.new_rank;

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_client_request_queue(uuid, uuid[], integer[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_client_request_queue(uuid, uuid[], integer[]) TO service_role;

-- ─── 5. Missing Composite Performance Indexes ──────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_client_requests_account_rank_created
    ON public.client_requests (portal_account_id, client_priority_rank ASC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_client_requests_company_assigned
    ON public.client_requests (company_id, assigned_to)
    WHERE assigned_to IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_client_requests_company_status_created
    ON public.client_requests (company_id, status, created_at DESC);

-- ─── 6. Tightened Active-User & Role-Scoped RLS Policies ───────────────────────
CREATE OR REPLACE FUNCTION public.is_active_portal_staff(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND COALESCE(p.is_active, true) = true
          AND (
              p.role = 'super_admin'
              OR COALESCE(p.is_platform_owner, false) = true
              OR p.company_id = p_company_id
          )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_active_portal_admin(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND COALESCE(p.is_active, true) = true
          AND (
              p.role = 'super_admin'
              OR COALESCE(p.is_platform_owner, false) = true
              OR (p.company_id = p_company_id AND p.role IN ('company_admin', 'super_admin'))
          )
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_active_portal_staff(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_portal_admin(uuid) TO authenticated;

-- client_portal_accounts: active staff can SELECT; only active admins can mutate
DROP POLICY IF EXISTS "cpa_company_all" ON public.client_portal_accounts;
DROP POLICY IF EXISTS "cpa_company_select" ON public.client_portal_accounts;
DROP POLICY IF EXISTS "cpa_company_admin_write" ON public.client_portal_accounts;

CREATE POLICY "cpa_company_select" ON public.client_portal_accounts
    FOR SELECT TO authenticated
    USING (public.is_active_portal_staff(company_id));

CREATE POLICY "cpa_company_admin_write" ON public.client_portal_accounts
    FOR ALL TO authenticated
    USING (public.is_active_portal_admin(company_id))
    WITH CHECK (public.is_active_portal_admin(company_id));

-- client_portal_users: active staff can SELECT; only active admins can mutate
DROP POLICY IF EXISTS "cpu_company_all" ON public.client_portal_users;
DROP POLICY IF EXISTS "cpu_company_select" ON public.client_portal_users;
DROP POLICY IF EXISTS "cpu_company_admin_write" ON public.client_portal_users;

CREATE POLICY "cpu_company_select" ON public.client_portal_users
    FOR SELECT TO authenticated
    USING (public.is_active_portal_staff(company_id));

CREATE POLICY "cpu_company_admin_write" ON public.client_portal_users
    FOR ALL TO authenticated
    USING (public.is_active_portal_admin(company_id))
    WITH CHECK (public.is_active_portal_admin(company_id));

-- client_requests: active staff can SELECT/INSERT/UPDATE; only active admins can DELETE
DROP POLICY IF EXISTS "cr_company_all" ON public.client_requests;
DROP POLICY IF EXISTS "cr_company_select" ON public.client_requests;
DROP POLICY IF EXISTS "cr_company_insert" ON public.client_requests;
DROP POLICY IF EXISTS "cr_company_update" ON public.client_requests;
DROP POLICY IF EXISTS "cr_company_delete_admin" ON public.client_requests;

CREATE POLICY "cr_company_select" ON public.client_requests
    FOR SELECT TO authenticated
    USING (public.is_active_portal_staff(company_id));

CREATE POLICY "cr_company_insert" ON public.client_requests
    FOR INSERT TO authenticated
    WITH CHECK (public.is_active_portal_staff(company_id));

CREATE POLICY "cr_company_update" ON public.client_requests
    FOR UPDATE TO authenticated
    USING (public.is_active_portal_staff(company_id))
    WITH CHECK (public.is_active_portal_staff(company_id));

CREATE POLICY "cr_company_delete_admin" ON public.client_requests
    FOR DELETE TO authenticated
    USING (public.is_active_portal_admin(company_id));

-- client_request_comments: active staff can SELECT/INSERT; only active admins can UPDATE/DELETE
DROP POLICY IF EXISTS "crc_company_all" ON public.client_request_comments;
DROP POLICY IF EXISTS "crc_company_select" ON public.client_request_comments;
DROP POLICY IF EXISTS "crc_company_insert" ON public.client_request_comments;
DROP POLICY IF EXISTS "crc_company_admin_modify" ON public.client_request_comments;
DROP POLICY IF EXISTS "crc_company_admin_delete" ON public.client_request_comments;

CREATE POLICY "crc_company_select" ON public.client_request_comments
    FOR SELECT TO authenticated
    USING (public.is_active_portal_staff(company_id));

CREATE POLICY "crc_company_insert" ON public.client_request_comments
    FOR INSERT TO authenticated
    WITH CHECK (public.is_active_portal_staff(company_id));

CREATE POLICY "crc_company_admin_modify" ON public.client_request_comments
    FOR UPDATE TO authenticated
    USING (public.is_active_portal_admin(company_id))
    WITH CHECK (public.is_active_portal_admin(company_id));

CREATE POLICY "crc_company_admin_delete" ON public.client_request_comments
    FOR DELETE TO authenticated
    USING (public.is_active_portal_admin(company_id));

-- ─── 7. Fixed Chain-Sync Mapping & GUC-Guarded Triggers ────────────────────────
CREATE OR REPLACE FUNCTION public.map_ticket_status_to_client_request(
    p_ticket_status text,
    p_request_type text,
    p_current_req_status text DEFAULT 'queued',
    p_already_approved boolean DEFAULT false
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    CASE p_ticket_status
        WHEN 'new' THEN
            IF p_current_req_status = 'in_review' THEN
                RETURN 'in_review';
            END IF;
            RETURN 'queued';
        WHEN 'open' THEN
            IF p_current_req_status = 'in_review' THEN
                RETURN 'in_review';
            END IF;
            RETURN 'in_progress';
        WHEN 'pending' THEN
            RETURN 'waiting_client';
        WHEN 'resolved' THEN
            IF NOT COALESCE(p_already_approved, false)
               AND (p_request_type = 'feature' OR p_current_req_status = 'ready_for_approval') THEN
                RETURN 'ready_for_approval';
            END IF;
            RETURN 'completed';
        WHEN 'closed' THEN
            RETURN 'completed';
        ELSE
            RETURN COALESCE(p_current_req_status, 'queued');
    END CASE;
END;
$$;

-- Trigger A: Ticket UPDATE -> linked client_request (GUC guard, status & due_date change guards)
CREATE OR REPLACE FUNCTION public.fn_chain_sync_ticket_to_client_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_req public.client_requests%ROWTYPE;
    v_next_status text;
    v_next_due date;
    v_next_urgency text;
    v_next_completed_at timestamptz;
    v_parts text[] := ARRAY[]::text[];
BEGIN
    IF current_setting('app.portal_chain_sync', true) = 'on' THEN
        RETURN NEW;
    END IF;

    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to
       AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
       AND NEW.priority IS NOT DISTINCT FROM OLD.priority THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_req
    FROM public.client_requests
    WHERE linked_ticket_id = NEW.id
      AND company_id = NEW.company_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    -- Only remap status when Ticket status ACTUALLY changed (never auto-close ready_for_approval on priority edit)
    v_next_status := CASE
        WHEN NEW.status IS DISTINCT FROM OLD.status THEN
            public.map_ticket_status_to_client_request(
                NEW.status,
                v_req.request_type,
                v_req.status,
                (v_req.approved_at IS NOT NULL)
            )
        ELSE v_req.status
    END;

    -- Only recompute due_date when Ticket due_date ACTUALLY changed
    v_next_due := CASE
        WHEN NEW.due_date IS NOT DISTINCT FROM OLD.due_date THEN v_req.due_date
        WHEN NEW.due_date IS NULL THEN NULL
        ELSE (NEW.due_date AT TIME ZONE 'America/El_Salvador')::date
    END;

    v_next_urgency := CASE
        WHEN NEW.priority IS DISTINCT FROM OLD.priority THEN
            public.map_ticket_priority_to_client_urgency(NEW.priority)
        ELSE v_req.urgency
    END;

    v_next_completed_at := CASE
        WHEN v_next_status = 'completed' THEN COALESCE(v_req.completed_at, NEW.resolved_at, now())
        ELSE NULL
    END;

    PERFORM set_config('app.portal_chain_sync', 'on', true);
    BEGIN
        UPDATE public.client_requests
        SET status = v_next_status,
            assigned_to = NEW.assigned_to,
            due_date = v_next_due,
            urgency = v_next_urgency,
            completed_at = v_next_completed_at,
            updated_at = now()
        WHERE id = v_req.id;

        IF v_next_status IS DISTINCT FROM v_req.status THEN
            v_parts := array_append(
                v_parts,
                'Estado actualizado automáticamente a "' || public.client_request_status_label_es(v_next_status) || '"'
            );
        END IF;

        IF v_next_due IS DISTINCT FROM v_req.due_date THEN
            IF v_next_due IS NOT NULL THEN
                v_parts := array_append(
                    v_parts,
                    'Fecha estimada de entrega: ' || to_char(v_next_due, 'DD/MM/YYYY')
                );
            ELSE
                v_parts := array_append(v_parts, 'Fecha estimada de entrega removida');
            END IF;
        END IF;

        IF array_length(v_parts, 1) > 0 THEN
            INSERT INTO public.client_request_comments (
                company_id,
                request_id,
                author_type,
                author_name,
                is_internal,
                body
            ) VALUES (
                v_req.company_id,
                v_req.id,
                'system',
                'Equipo Soporte',
                false,
                array_to_string(v_parts, E'\n')
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.portal_chain_sync', 'off', true);
        RAISE;
    END;
    PERFORM set_config('app.portal_chain_sync', 'off', true);

    RETURN NEW;
END;
$$;

-- Trigger B: client_requests UPDATE -> linked Ticket (GUC guard, due_date change guard)
CREATE OR REPLACE FUNCTION public.fn_chain_sync_client_request_to_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_next_ticket_status text;
    v_next_due timestamptz;
    v_next_priority text;
    v_status_changed boolean;
    v_due_changed boolean;
BEGIN
    IF current_setting('app.portal_chain_sync', true) = 'on' THEN
        RETURN NEW;
    END IF;

    IF NEW.linked_ticket_id IS NULL OR OLD.linked_ticket_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to
       AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
       AND NEW.urgency IS NOT DISTINCT FROM OLD.urgency
       AND NEW.client_priority_rank IS NOT DISTINCT FROM OLD.client_priority_rank THEN
        RETURN NEW;
    END IF;

    v_next_ticket_status := public.map_client_request_status_to_ticket(NEW.status);
    v_status_changed := (NEW.status IS DISTINCT FROM OLD.status);
    v_due_changed := (NEW.due_date IS DISTINCT FROM OLD.due_date);
    v_next_due := CASE
        WHEN NEW.due_date IS NULL THEN NULL
        ELSE (NEW.due_date::text || 'T18:00:00Z')::timestamptz
    END;
    v_next_priority := public.map_client_urgency_to_ticket_priority(NEW.urgency);

    PERFORM set_config('app.portal_chain_sync', 'on', true);
    BEGIN
        UPDATE public.tickets
        SET status = CASE WHEN v_status_changed THEN v_next_ticket_status ELSE status END,
            assigned_to = NEW.assigned_to,
            due_date = CASE WHEN v_due_changed THEN v_next_due ELSE due_date END,
            priority = v_next_priority,
            last_status_change_at = CASE WHEN v_status_changed THEN now() ELSE last_status_change_at END,
            resolved_at = CASE
                WHEN v_status_changed AND v_next_ticket_status IN ('resolved', 'closed')
                    THEN COALESCE(resolved_at, now())
                WHEN v_status_changed AND v_next_ticket_status IN ('new', 'open', 'pending')
                    THEN NULL
                ELSE resolved_at
            END,
            metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
                'client_priority_rank', NEW.client_priority_rank,
                'portal_status', NEW.status,
                'client_request_code', NEW.request_code
            ),
            updated_at = now()
        WHERE id = NEW.linked_ticket_id
          AND company_id = NEW.company_id;
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.portal_chain_sync', 'off', true);
        RAISE;
    END;
    PERFORM set_config('app.portal_chain_sync', 'off', true);

    RETURN NEW;
END;
$$;

-- Trigger C: PUBLIC ticket_comments INSERT -> client_request_comments (NEVER internal notes!)
CREATE OR REPLACE FUNCTION public.fn_chain_sync_public_ticket_comment_to_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_req public.client_requests%ROWTYPE;
    v_author_name text;
    v_author_email text;
BEGIN
    IF current_setting('app.portal_chain_sync', true) = 'on' THEN
        RETURN NEW;
    END IF;

    -- CRITICAL PRIVACY GUARD: Internal notes NEVER cross to external client portal
    IF COALESCE(NEW.is_internal, true) = true THEN
        RETURN NEW;
    END IF;

    IF NEW.author_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_req
    FROM public.client_requests
    WHERE linked_ticket_id = NEW.ticket_id
      AND company_id = NEW.company_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    SELECT full_name, email
    INTO v_author_name, v_author_email
    FROM public.profiles
    WHERE id = NEW.author_id
    LIMIT 1;

    PERFORM set_config('app.portal_chain_sync', 'on', true);
    BEGIN
        INSERT INTO public.client_request_comments (
            company_id,
            request_id,
            author_type,
            author_name,
            author_email,
            staff_user_id,
            is_internal,
            body
        ) VALUES (
            v_req.company_id,
            v_req.id,
            'staff',
            COALESCE(NULLIF(trim(v_author_name), ''), 'Equipo Soporte'),
            v_author_email,
            NEW.author_id,
            false,
            NEW.body
        );
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.portal_chain_sync', 'off', true);
        RAISE;
    END;
    PERFORM set_config('app.portal_chain_sync', 'off', true);

    RETURN NEW;
END;
$$;

-- Trigger D: client_request_comments INSERT -> ticket_comments (surfaces attachment count + same company check)
CREATE OR REPLACE FUNCTION public.fn_chain_sync_request_comment_to_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_linked_ticket_id uuid;
    v_ticket_body text;
    v_att_count integer := 0;
    v_att_suffix text := '';
BEGIN
    IF current_setting('app.portal_chain_sync', true) = 'on' THEN
        RETURN NEW;
    END IF;

    IF NEW.author_type NOT IN ('client', 'staff') THEN
        RETURN NEW;
    END IF;

    SELECT linked_ticket_id INTO v_linked_ticket_id
    FROM public.client_requests
    WHERE id = NEW.request_id
      AND company_id = NEW.company_id
    LIMIT 1;

    IF v_linked_ticket_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF jsonb_typeof(NEW.attachments) = 'array' THEN
        v_att_count := jsonb_array_length(NEW.attachments);
    END IF;
    IF v_att_count > 0 THEN
        v_att_suffix := E'\n📎 ' || v_att_count::text || ' adjunto(s) del portal (ver en ficha de solicitud)';
    END IF;

    PERFORM set_config('app.portal_chain_sync', 'on', true);
    BEGIN
        IF NEW.author_type = 'client' THEN
            v_ticket_body := '🌐 [Cliente · ' || COALESCE(NEW.author_name, 'Cliente') || ']: ' || COALESCE(NEW.body, '') || v_att_suffix;
            INSERT INTO public.ticket_comments (
                ticket_id,
                company_id,
                author_id,
                body,
                is_internal
            ) VALUES (
                v_linked_ticket_id,
                NEW.company_id,
                NULL,
                v_ticket_body,
                false
            );
        ELSE
            INSERT INTO public.ticket_comments (
                ticket_id,
                company_id,
                author_id,
                body,
                is_internal
            ) VALUES (
                v_linked_ticket_id,
                NEW.company_id,
                NEW.staff_user_id,
                COALESCE(NEW.body, '') || v_att_suffix,
                COALESCE(NEW.is_internal, false)
            );
        END IF;
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.portal_chain_sync', 'off', true);
        RAISE;
    END;
    PERFORM set_config('app.portal_chain_sync', 'off', true);

    RETURN NEW;
END;
$$;

-- Trigger E: client_portal_accounts rename/slug update -> keep linked open tickets metadata fresh
CREATE OR REPLACE FUNCTION public.fn_chain_sync_portal_account_rename()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.name IS NOT DISTINCT FROM OLD.name
       AND NEW.slug IS NOT DISTINCT FROM OLD.slug
       AND NEW.software_name IS NOT DISTINCT FROM OLD.software_name THEN
        RETURN NEW;
    END IF;

    PERFORM set_config('app.portal_chain_sync', 'on', true);
    BEGIN
        UPDATE public.tickets t
        SET lead_name = '🌐 ' || NEW.name || ' · ' || cr.request_code,
            metadata = COALESCE(t.metadata, '{}'::jsonb) || jsonb_build_object(
                'portal_account_name', NEW.name,
                'portal_slug', NEW.slug,
                'software_name', NEW.software_name
            ),
            updated_at = now()
        FROM public.client_requests cr
        WHERE cr.portal_account_id = NEW.id
          AND cr.company_id = NEW.company_id
          AND cr.linked_ticket_id = t.id
          AND t.company_id = NEW.company_id;
    EXCEPTION WHEN OTHERS THEN
        PERFORM set_config('app.portal_chain_sync', 'off', true);
        RAISE;
    END;
    PERFORM set_config('app.portal_chain_sync', 'off', true);

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chain_sync_portal_account_rename ON public.client_portal_accounts;
CREATE TRIGGER trg_chain_sync_portal_account_rename
    AFTER UPDATE OF name, slug, software_name ON public.client_portal_accounts
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_chain_sync_portal_account_rename();

-- ─── 8. Scheduled Cleanup for Expired OTPs & Sessions (Daily at 03:15 UTC) ─────
CREATE OR REPLACE FUNCTION public.cleanup_expired_client_portal_auth()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    DELETE FROM public.client_portal_otp_codes
    WHERE expires_at < now() - interval '7 days';

    DELETE FROM public.client_portal_sessions
    WHERE expires_at < now() - interval '7 days'
       OR (revoked_at IS NOT NULL AND revoked_at < now() - interval '7 days');
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_client_portal_auth() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_client_portal_auth() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule(jobid)
        FROM cron.job
        WHERE jobname = 'cleanup-client-portal-expired';

        PERFORM cron.schedule(
            'cleanup-client-portal-expired',
            '15 3 * * *',
            'SELECT public.cleanup_expired_client_portal_auth();'
        );
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
