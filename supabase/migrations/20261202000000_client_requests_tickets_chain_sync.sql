-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: Lean Automatic Chain Sync (Client Requests Portal <-> Tickets)
-- Goal:
--   1. Single execution engine: every external Client Request automatically lives
--      in `public.tickets` (SLA, Atrasados, Inteligencia QA, single tech queue).
--   2. Zero double-work: PostgreSQL triggers keep `client_requests` and `tickets`
--      100% synchronized in chain (status, assignee, due_date, priority, rank,
--      and public client<->staff comments), while NEVER leaking internal notes.
--   3. Zero regressions: triggers exit immediately for tickets not linked to a
--      client request and use `pg_trigger_depth() > 1` to guarantee zero loops.
-- ═══════════════════════════════════════════════════════════════════════════════

-- 1. Link column on client_requests -> public.tickets
ALTER TABLE public.client_requests
    ADD COLUMN IF NOT EXISTS linked_ticket_id uuid REFERENCES public.tickets(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_requests_linked_ticket_id
    ON public.client_requests(linked_ticket_id)
    WHERE linked_ticket_id IS NOT NULL;

-- 2. Pure deterministic status & priority mapping helpers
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
            RETURN 'in_progress';
        WHEN 'pending' THEN
            RETURN 'waiting_client';
        WHEN 'resolved' THEN
            IF p_request_type = 'feature' AND NOT COALESCE(p_already_approved, false) THEN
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

CREATE OR REPLACE FUNCTION public.map_client_request_status_to_ticket(p_req_status text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    CASE p_req_status
        WHEN 'queued' THEN RETURN 'new';
        WHEN 'in_review' THEN RETURN 'open';
        WHEN 'in_progress' THEN RETURN 'open';
        WHEN 'waiting_client' THEN RETURN 'pending';
        WHEN 'ready_for_approval' THEN RETURN 'resolved';
        WHEN 'completed' THEN RETURN 'closed';
        ELSE RETURN 'new';
    END CASE;
END;
$$;

CREATE OR REPLACE FUNCTION public.map_client_urgency_to_ticket_priority(p_urgency text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    CASE p_urgency
        WHEN 'critical' THEN RETURN 'urgent';
        WHEN 'high' THEN RETURN 'high';
        WHEN 'low' THEN RETURN 'low';
        ELSE RETURN 'medium';
    END CASE;
END;
$$;

CREATE OR REPLACE FUNCTION public.map_ticket_priority_to_client_urgency(p_priority text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    CASE p_priority
        WHEN 'urgent' THEN RETURN 'critical';
        WHEN 'high' THEN RETURN 'high';
        WHEN 'low' THEN RETURN 'low';
        ELSE RETURN 'normal';
    END CASE;
END;
$$;

CREATE OR REPLACE FUNCTION public.client_request_status_label_es(p_status text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    CASE p_status
        WHEN 'queued' THEN RETURN 'En cola';
        WHEN 'in_review' THEN RETURN 'En revisión';
        WHEN 'in_progress' THEN RETURN 'En progreso';
        WHEN 'waiting_client' THEN RETURN 'Esperando tu respuesta';
        WHEN 'ready_for_approval' THEN RETURN 'Listo para aprobar';
        WHEN 'completed' THEN RETURN 'Completado';
        ELSE RETURN COALESCE(p_status, '');
    END CASE;
END;
$$;

-- 3. Trigger A: Ticket UPDATE -> auto-sync linked client_request + audit timeline
CREATE OR REPLACE FUNCTION public.fn_chain_sync_ticket_to_client_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_req public.client_requests%ROWTYPE;
    v_next_status text;
    v_next_due date;
    v_next_urgency text;
    v_next_completed_at timestamptz;
    v_parts text[] := ARRAY[]::text[];
BEGIN
    -- Prevent recursion when updated by the reverse trigger
    IF pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    -- Fast exit if none of the synced fields changed
    IF NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to
       AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
       AND NEW.priority IS NOT DISTINCT FROM OLD.priority THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_req
    FROM public.client_requests
    WHERE linked_ticket_id = NEW.id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    v_next_status := public.map_ticket_status_to_client_request(
        NEW.status,
        v_req.request_type,
        v_req.status,
        (v_req.approved_at IS NOT NULL)
    );
    v_next_due := CASE
        WHEN NEW.due_date IS NULL THEN NULL
        ELSE (NEW.due_date AT TIME ZONE 'America/El_Salvador')::date
    END;
    v_next_urgency := public.map_ticket_priority_to_client_urgency(NEW.priority);
    v_next_completed_at := CASE
        WHEN v_next_status = 'completed' THEN COALESCE(v_req.completed_at, NEW.resolved_at, now())
        ELSE NULL
    END;

    UPDATE public.client_requests
    SET status = v_next_status,
        assigned_to = NEW.assigned_to,
        due_date = v_next_due,
        urgency = v_next_urgency,
        completed_at = v_next_completed_at,
        updated_at = now()
    WHERE id = v_req.id;

    -- Append clean public timeline entry when status or due_date changed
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

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chain_sync_ticket_to_client_request ON public.tickets;
CREATE TRIGGER trg_chain_sync_ticket_to_client_request
    AFTER UPDATE ON public.tickets
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_chain_sync_ticket_to_client_request();

-- 4. Trigger B: client_requests UPDATE -> auto-sync linked Ticket (status, assignee, due_date, priority, rank)
CREATE OR REPLACE FUNCTION public.fn_chain_sync_client_request_to_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_next_ticket_status text;
    v_next_due timestamptz;
    v_next_priority text;
    v_status_changed boolean;
BEGIN
    IF pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    -- Skip if unlinked or if this UPDATE is only attaching linked_ticket_id for the first time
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
    v_next_due := CASE
        WHEN NEW.due_date IS NULL THEN NULL
        ELSE (NEW.due_date::text || 'T18:00:00Z')::timestamptz
    END;
    v_next_priority := public.map_client_urgency_to_ticket_priority(NEW.urgency);

    UPDATE public.tickets
    SET status = CASE WHEN v_status_changed THEN v_next_ticket_status ELSE status END,
        assigned_to = NEW.assigned_to,
        due_date = v_next_due,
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
    WHERE id = NEW.linked_ticket_id;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chain_sync_client_request_to_ticket ON public.client_requests;
CREATE TRIGGER trg_chain_sync_client_request_to_ticket
    AFTER UPDATE ON public.client_requests
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_chain_sync_client_request_to_ticket();

-- 5. Trigger C: PUBLIC ticket_comments INSERT -> mirror to client_request_comments (NEVER internal notes!)
CREATE OR REPLACE FUNCTION public.fn_chain_sync_public_ticket_comment_to_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_req public.client_requests%ROWTYPE;
    v_author_name text;
    v_author_email text;
BEGIN
    IF pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    -- CRITICAL PRIVACY GUARD: Internal notes NEVER cross to external client portal
    IF COALESCE(NEW.is_internal, true) = true THEN
        RETURN NEW;
    END IF;

    -- Only mirror genuine staff replies (client-originated mirrors have author_id IS NULL)
    IF NEW.author_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_req
    FROM public.client_requests
    WHERE linked_ticket_id = NEW.ticket_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    SELECT full_name, email
    INTO v_author_name, v_author_email
    FROM public.profiles
    WHERE id = NEW.author_id
    LIMIT 1;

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

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chain_sync_public_ticket_comment_to_request ON public.ticket_comments;
CREATE TRIGGER trg_chain_sync_public_ticket_comment_to_request
    AFTER INSERT ON public.ticket_comments
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_chain_sync_public_ticket_comment_to_request();

-- 6. Trigger D: client_request_comments INSERT (client or staff) -> mirror to ticket_comments
CREATE OR REPLACE FUNCTION public.fn_chain_sync_request_comment_to_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_linked_ticket_id uuid;
    v_ticket_body text;
BEGIN
    IF pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    IF NEW.author_type NOT IN ('client', 'staff') THEN
        RETURN NEW;
    END IF;

    SELECT linked_ticket_id INTO v_linked_ticket_id
    FROM public.client_requests
    WHERE id = NEW.request_id
    LIMIT 1;

    IF v_linked_ticket_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.author_type = 'client' THEN
        v_ticket_body := '🌐 [Cliente · ' || COALESCE(NEW.author_name, 'Cliente') || ']: ' || COALESCE(NEW.body, '');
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
            COALESCE(NEW.body, ''),
            COALESCE(NEW.is_internal, false)
        );
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chain_sync_request_comment_to_ticket ON public.client_request_comments;
CREATE TRIGGER trg_chain_sync_request_comment_to_ticket
    AFTER INSERT ON public.client_request_comments
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_chain_sync_request_comment_to_ticket();

-- 7. Idempotent backfill: auto-create & link a Ticket for any existing unlinked client_requests (e.g. SOL-001)
DO $$
DECLARE
    r RECORD;
    v_ticket_id uuid;
    v_ticket_status text;
    v_ticket_priority text;
    v_due timestamptz;
BEGIN
    FOR r IN
        SELECT
            cr.*,
            cpa.name AS account_name,
            cpa.slug AS account_slug,
            cpa.software_name AS account_software
        FROM public.client_requests cr
        JOIN public.client_portal_accounts cpa ON cpa.id = cr.portal_account_id
        WHERE cr.linked_ticket_id IS NULL
        ORDER BY cr.created_at ASC
    LOOP
        v_ticket_status := public.map_client_request_status_to_ticket(r.status);
        v_ticket_priority := public.map_client_urgency_to_ticket_priority(r.urgency);
        v_due := CASE
            WHEN r.due_date IS NULL THEN NULL
            ELSE (r.due_date::text || 'T18:00:00Z')::timestamptz
        END;

        INSERT INTO public.tickets (
            company_id,
            assigned_to,
            title,
            description,
            status,
            priority,
            lead_name,
            due_date,
            resolved_at,
            metadata,
            created_at,
            updated_at
        ) VALUES (
            r.company_id,
            r.assigned_to,
            '[' || r.request_code || '] ' || r.title,
            r.description,
            v_ticket_status,
            v_ticket_priority,
            '🌐 ' || r.account_name || ' · ' || r.request_code,
            v_due,
            CASE WHEN v_ticket_status IN ('resolved', 'closed') THEN COALESCE(r.completed_at, now()) ELSE NULL END,
            jsonb_build_object(
                'source', 'client_portal',
                'client_request_id', r.id,
                'client_request_code', r.request_code,
                'portal_account_id', r.portal_account_id,
                'portal_account_name', r.account_name,
                'portal_slug', r.account_slug,
                'software_name', r.account_software,
                'request_type', r.request_type,
                'module_name', r.module_name,
                'requester_name', r.requester_name,
                'requester_email', r.requester_email,
                'client_priority_rank', r.client_priority_rank,
                'portal_status', r.status,
                'portal_attachments', COALESCE(r.attachments, '[]'::jsonb)
            ),
            r.created_at,
            now()
        )
        RETURNING id INTO v_ticket_id;

        UPDATE public.client_requests
        SET linked_ticket_id = v_ticket_id
        WHERE id = r.id;
    END LOOP;
END;
$$;
