-- ============================================================================
-- Migration: Enterprise Blind Anti-Duplicate Radar, Global Search & Atomic Merge
-- Date: 2026-12-05
-- Description:
--   1. Adds multi-tenant SaaS policy `companies.duplicate_policy` ('block_exact' | 'warn_only')
--   2. Pure IMMUTABLE normalization helpers for phone (last 8 digits) & unaccented text
--   3. SECURITY DEFINER RPC `check_lead_duplicates_global` (Pilar 1: Blind Create Radar)
--   4. SECURITY DEFINER RPC `search_leads_blind_global` (Pilar 2: "Existe en otra cartera")
--   5. SECURITY DEFINER RPC `request_lead_transfer` (1-click in-app notification to owner + admins)
--   6. SECURITY DEFINER RPC `merge_duplicate_leads` (Pilar 3: Admin-only atomic dynamic FK merge)
--   7. SECURITY DEFINER RPC `update_company_duplicate_policy` (Admin SaaS policy toggle)
-- ============================================================================

-- 1. SaaS Company Policy Column
ALTER TABLE public.companies
    ADD COLUMN IF NOT EXISTS duplicate_policy text NOT NULL DEFAULT 'block_exact';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'companies_duplicate_policy_check'
          AND conrelid = 'public.companies'::regclass
    ) THEN
        ALTER TABLE public.companies
            ADD CONSTRAINT companies_duplicate_policy_check
            CHECK (duplicate_policy IN ('block_exact', 'warn_only'));
    END IF;
END $$;

COMMENT ON COLUMN public.companies.duplicate_policy IS
    'Política anti-duplicados del tenant: block_exact (bloquea duplicados exactos por teléfono/email) o warn_only (solo advierte con confirmación explícita).';

-- 2. Pure IMMUTABLE Normalization Helpers (no extension dependency)
CREATE OR REPLACE FUNCTION public.normalize_phone_dedupe(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_digits text;
BEGIN
    v_digits := regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g');
    IF length(v_digits) < 7 THEN
        RETURN '';
    END IF;
    IF length(v_digits) >= 8 THEN
        RETURN right(v_digits, 8);
    END IF;
    RETURN v_digits;
END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_text_dedupe(p_raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT translate(
        lower(trim(regexp_replace(coalesce(p_raw, ''), '\s+', ' ', 'g'))),
        'áéíóúüñàèìòùâêîôûäëïöç',
        'aeiouunaeiouaeiouaeioc'
    );
$$;

-- Helpful lookup indexes for fast company-scoped deduplication
CREATE INDEX IF NOT EXISTS idx_leads_company_norm_phone
    ON public.leads (company_id, public.normalize_phone_dedupe(phone))
    WHERE phone IS NOT NULL AND trim(phone) <> '';

CREATE INDEX IF NOT EXISTS idx_leads_company_lower_email
    ON public.leads (company_id, lower(trim(email)))
    WHERE email IS NOT NULL AND trim(email) <> '';

-- 3. PILAR 1: Global Real-Time Blind Duplicate Radar (on Lead Creation)
-- Bypasses advisor-level RLS safely inside caller's tenant and returns ONLY non-sensitive metadata.
CREATE OR REPLACE FUNCTION public.check_lead_duplicates_global(
    p_company_id uuid DEFAULT NULL,
    p_phone text DEFAULT NULL,
    p_email text DEFAULT NULL,
    p_name text DEFAULT NULL,
    p_company_name text DEFAULT NULL,
    p_exclude_lead_id uuid DEFAULT NULL
)
RETURNS TABLE (
    lead_id uuid,
    name text,
    company_name text,
    status text,
    assigned_to uuid,
    assigned_to_name text,
    last_follow_up_at timestamptz,
    created_at timestamptz,
    match_reasons text[],
    match_strength text,
    is_mine boolean,
    duplicate_policy text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_caller_company_id uuid;
    v_caller_role text;
    v_is_owner boolean := false;
    v_target_company_id uuid;
    v_policy text := 'block_exact';
    v_norm_phone text := public.normalize_phone_dedupe(p_phone);
    v_norm_email text := lower(trim(coalesce(p_email, '')));
    v_norm_name text := public.normalize_text_dedupe(p_name);
    v_norm_company text := public.normalize_text_dedupe(p_company_name);
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT p.company_id, p.role::text, COALESCE(p.is_platform_owner, false)
    INTO v_caller_company_id, v_caller_role, v_is_owner
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF v_caller_company_id IS NULL AND NOT (v_caller_role = 'super_admin' OR v_is_owner) THEN
        RETURN;
    END IF;

    -- Strict tenant isolation: only super_admin / platform owner may specify another company_id
    IF v_caller_role = 'super_admin' OR v_is_owner THEN
        v_target_company_id := COALESCE(p_company_id, v_caller_company_id);
    ELSE
        v_target_company_id := v_caller_company_id;
    END IF;

    IF v_target_company_id IS NULL THEN
        RETURN;
    END IF;

    SELECT COALESCE(c.duplicate_policy, 'block_exact')
    INTO v_policy
    FROM public.companies c
    WHERE c.id = v_target_company_id;

    v_policy := COALESCE(v_policy, 'block_exact');

    -- Validate minimum thresholds to avoid noisy matches
    IF position('@' in v_norm_email) = 0 OR length(v_norm_email) < 5 THEN
        v_norm_email := '';
    END IF;
    IF length(v_norm_name) < 4 THEN
        v_norm_name := '';
    END IF;
    IF length(v_norm_company) < 5 THEN
        v_norm_company := '';
    END IF;

    IF v_norm_phone = '' AND v_norm_email = '' AND v_norm_name = '' AND v_norm_company = '' THEN
        RETURN;
    END IF;

    RETURN QUERY
    WITH candidates AS (
        SELECT
            l.id AS c_lead_id,
            l.name AS c_name,
            l.company_name AS c_company_name,
            l.status::text AS c_status,
            l.assigned_to AS c_assigned_to,
            COALESCE(NULLIF(trim(pr.full_name), ''), pr.email, 'Sin asignar') AS c_assigned_to_name,
            l.last_follow_up_at AS c_last_follow_up_at,
            l.created_at AS c_created_at,
            (v_norm_phone <> '' AND public.normalize_phone_dedupe(l.phone) = v_norm_phone) AS m_phone,
            (v_norm_email <> '' AND lower(trim(coalesce(l.email, ''))) = v_norm_email) AS m_email,
            (
                v_norm_name <> ''
                AND public.normalize_text_dedupe(l.name) <> ''
                AND (
                    public.normalize_text_dedupe(l.name) = v_norm_name
                    OR (
                        length(v_norm_name) >= 6
                        AND length(public.normalize_text_dedupe(l.name)) >= 6
                        AND (
                            public.normalize_text_dedupe(l.name) LIKE '%' || v_norm_name || '%'
                            OR v_norm_name LIKE '%' || public.normalize_text_dedupe(l.name) || '%'
                        )
                    )
                )
            ) AS m_name,
            (
                v_norm_company <> ''
                AND public.normalize_text_dedupe(l.company_name) = v_norm_company
            ) AS m_company
        FROM public.leads l
        LEFT JOIN public.profiles pr ON pr.id = l.assigned_to
        WHERE l.company_id = v_target_company_id
          AND (p_exclude_lead_id IS NULL OR l.id <> p_exclude_lead_id)
    ),
    matched AS (
        SELECT
            c.*,
            array_remove(ARRAY[
                CASE WHEN c.m_phone THEN 'exact_phone' END,
                CASE WHEN c.m_email THEN 'exact_email' END,
                CASE WHEN c.m_name THEN 'similar_name' END,
                CASE WHEN c.m_company THEN 'similar_company' END
            ], NULL) AS reasons,
            CASE WHEN (c.m_phone OR c.m_email) THEN 'exact' ELSE 'possible' END AS strength
        FROM candidates c
        WHERE c.m_phone OR c.m_email OR c.m_name OR c.m_company
    )
    SELECT
        m.c_lead_id,
        m.c_name,
        m.c_company_name,
        m.c_status,
        m.c_assigned_to,
        m.c_assigned_to_name,
        m.c_last_follow_up_at,
        m.c_created_at,
        m.reasons,
        m.strength,
        (m.c_assigned_to = v_uid) AS is_mine,
        v_policy AS duplicate_policy
    FROM matched m
    ORDER BY
        CASE WHEN m.strength = 'exact' THEN 0 ELSE 1 END,
        COALESCE(m.c_last_follow_up_at, m.c_created_at) DESC
    LIMIT 8;
END;
$$;

-- 4. PILAR 2: Blind Global Search ("Existe en otra cartera")
CREATE OR REPLACE FUNCTION public.search_leads_blind_global(
    p_company_id uuid DEFAULT NULL,
    p_query text DEFAULT ''
)
RETURNS TABLE (
    lead_id uuid,
    name text,
    company_name text,
    status text,
    assigned_to uuid,
    assigned_to_name text,
    last_follow_up_at timestamptz,
    created_at timestamptz,
    match_field text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_caller_company_id uuid;
    v_caller_role text;
    v_is_owner boolean := false;
    v_target_company_id uuid;
    v_raw_q text := trim(coalesce(p_query, ''));
    v_norm_q text := public.normalize_text_dedupe(p_query);
    v_low_q text := lower(trim(coalesce(p_query, '')));
    v_digits text := regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g');
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF length(v_raw_q) < 3 THEN
        RETURN;
    END IF;

    SELECT p.company_id, p.role::text, COALESCE(p.is_platform_owner, false)
    INTO v_caller_company_id, v_caller_role, v_is_owner
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF v_caller_role = 'super_admin' OR v_is_owner THEN
        v_target_company_id := COALESCE(p_company_id, v_caller_company_id);
    ELSE
        v_target_company_id := v_caller_company_id;
    END IF;

    IF v_target_company_id IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        l.id AS lead_id,
        l.name,
        l.company_name,
        l.status::text AS status,
        l.assigned_to,
        COALESCE(NULLIF(trim(pr.full_name), ''), pr.email, 'Sin asignar') AS assigned_to_name,
        l.last_follow_up_at,
        l.created_at,
        CASE
            WHEN length(v_digits) >= 4 AND regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%' THEN 'phone'
            WHEN v_low_q LIKE '%@%' AND lower(coalesce(l.email, '')) LIKE '%' || v_low_q || '%' THEN 'email'
            WHEN length(v_norm_q) >= 3 AND public.normalize_text_dedupe(l.name) LIKE '%' || v_norm_q || '%' THEN 'name'
            WHEN length(v_norm_q) >= 3 AND public.normalize_text_dedupe(l.company_name) LIKE '%' || v_norm_q || '%' THEN 'company'
            ELSE 'email'
        END AS match_field
    FROM public.leads l
    LEFT JOIN public.profiles pr ON pr.id = l.assigned_to
    WHERE l.company_id = v_target_company_id
      AND (l.assigned_to IS NULL OR l.assigned_to <> v_uid)
      AND (
          (length(v_digits) >= 4 AND regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%')
          OR (length(v_low_q) >= 3 AND lower(coalesce(l.email, '')) LIKE '%' || v_low_q || '%')
          OR (length(v_norm_q) >= 3 AND public.normalize_text_dedupe(l.name) LIKE '%' || v_norm_q || '%')
          OR (length(v_norm_q) >= 3 AND public.normalize_text_dedupe(l.company_name) LIKE '%' || v_norm_q || '%')
      )
    ORDER BY COALESCE(l.last_follow_up_at, l.created_at) DESC
    LIMIT 5;
END;
$$;

-- 5. 1-Click Transfer / Coordination Request (Notifies Owner + Company Admins)
CREATE OR REPLACE FUNCTION public.request_lead_transfer(
    p_lead_id uuid,
    p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_req record;
    v_lead record;
    v_req_label text;
    v_owner_label text;
    v_title text;
    v_body text;
    v_notified_count integer := 0;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT p.id, p.company_id, p.full_name, p.email, p.role::text AS role, COALESCE(p.is_platform_owner, false) AS is_owner
    INTO v_req
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF v_req.id IS NULL THEN
        RAISE EXCEPTION 'Requester profile not found';
    END IF;

    SELECT l.id, l.company_id, l.name, l.company_name, l.assigned_to, l.status::text AS status,
           COALESCE(NULLIF(trim(owner_p.full_name), ''), owner_p.email, 'Sin asignar') AS owner_name
    INTO v_lead
    FROM public.leads l
    LEFT JOIN public.profiles owner_p ON owner_p.id = l.assigned_to
    WHERE l.id = p_lead_id;

    IF v_lead.id IS NULL THEN
        RAISE EXCEPTION 'Lead not found';
    END IF;

    IF v_lead.company_id <> v_req.company_id AND NOT (v_req.role = 'super_admin' OR v_req.is_owner) THEN
        RAISE EXCEPTION 'Cross-tenant access denied';
    END IF;

    v_req_label := COALESCE(NULLIF(trim(v_req.full_name), ''), v_req.email, 'Un asesor');
    v_owner_label := v_lead.owner_name;
    v_title := 'Solicitud de coordinación: ' || COALESCE(v_lead.name, 'Prospecto');
    v_body := v_req_label
        || ' detectó al prospecto "' || COALESCE(v_lead.name, 'Sin nombre') || '"'
        || CASE WHEN NULLIF(trim(v_lead.company_name), '') IS NOT NULL THEN ' (' || trim(v_lead.company_name) || ')' ELSE '' END
        || ' en cartera de ' || v_owner_label
        || ' (Estado: ' || COALESCE(v_lead.status, 'Prospecto') || ') y solicita transferencia o coordinación.'
        || CASE WHEN NULLIF(trim(coalesce(p_note, '')), '') IS NOT NULL THEN ' Nota: ' || trim(p_note) ELSE '' END;

    WITH recipients AS (
        SELECT DISTINCT r.user_id
        FROM (
            SELECT v_lead.assigned_to AS user_id
            WHERE v_lead.assigned_to IS NOT NULL AND v_lead.assigned_to <> v_uid
            UNION ALL
            SELECT p.id AS user_id
            FROM public.profiles p
            WHERE p.company_id = v_lead.company_id
              AND p.role::text IN ('company_admin', 'super_admin')
              AND COALESCE(p.is_active, true) = true
              AND p.id <> v_uid
        ) r
    )
    INSERT INTO public.notifications (user_id, lead_id, type, title, body, read, scheduled_for)
    SELECT rec.user_id, v_lead.id, 'alert', v_title, v_body, false, now()
    FROM recipients rec;

    GET DIAGNOSTICS v_notified_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'success', true,
        'notified_count', v_notified_count,
        'lead_id', v_lead.id,
        'lead_name', v_lead.name,
        'owner_name', v_owner_label
    );
END;
$$;

-- 6. PILAR 3: Atomic Admin Duplicate Lead Merge (Dynamic FK Reassignment + Row-by-Row Unique Safety)
CREATE OR REPLACE FUNCTION public.merge_duplicate_leads(
    p_winner_id uuid,
    p_duplicate_id uuid,
    p_field_overrides jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_caller record;
    v_winner public.leads%ROWTYPE;
    v_dup public.leads%ROWTYPE;
    v_fk record;
    v_row_count integer := 0;
    v_moved_total integer := 0;
    v_tables_updated text[] := ARRAY[]::text[];
    v_merged_notes text;
    v_merged_last_fu timestamptz;
    v_merged_first_fu timestamptz;
    v_caller_label text;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF p_winner_id IS NULL OR p_duplicate_id IS NULL OR p_winner_id = p_duplicate_id THEN
        RAISE EXCEPTION 'Invalid merge target: winner and duplicate must be distinct leads';
    END IF;

    SELECT p.id, p.company_id, p.full_name, p.email, p.role::text AS role, p.custom_role_id, COALESCE(p.is_platform_owner, false) AS is_owner
    INTO v_caller
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF v_caller.id IS NULL THEN
        RAISE EXCEPTION 'Caller profile not found';
    END IF;

    SELECT * INTO v_winner FROM public.leads WHERE id = p_winner_id FOR UPDATE;
    SELECT * INTO v_dup FROM public.leads WHERE id = p_duplicate_id FOR UPDATE;

    IF v_winner.id IS NULL OR v_dup.id IS NULL THEN
        RAISE EXCEPTION 'One or both leads no longer exist';
    END IF;

    IF v_winner.company_id <> v_dup.company_id THEN
        RAISE EXCEPTION 'Cannot merge leads from different companies';
    END IF;

    -- Strict Admin RBAC check
    IF NOT (
        v_caller.role = 'super_admin'
        OR v_caller.is_owner
        OR (v_caller.role = 'company_admin' AND v_caller.custom_role_id IS NULL AND v_caller.company_id = v_winner.company_id)
    ) THEN
        RAISE EXCEPTION 'Only company administrators can merge duplicate leads';
    END IF;

    v_caller_label := COALESCE(NULLIF(trim(v_caller.full_name), ''), v_caller.email, 'Administrador');

    -- Merge next_action_notes cleanly without losing information
    IF NULLIF(trim(coalesce(v_winner.next_action_notes, '')), '') IS NOT NULL
       AND NULLIF(trim(coalesce(v_dup.next_action_notes, '')), '') IS NOT NULL
       AND trim(v_winner.next_action_notes) <> trim(v_dup.next_action_notes) THEN
        v_merged_notes := trim(v_winner.next_action_notes) || E'\n---\n[Fusionado de ' || COALESCE(v_dup.name, 'duplicado') || ']: ' || trim(v_dup.next_action_notes);
    ELSE
        v_merged_notes := COALESCE(NULLIF(trim(coalesce(v_winner.next_action_notes, '')), ''), NULLIF(trim(coalesce(v_dup.next_action_notes, '')), ''));
    END IF;

    -- Preserve latest last_follow_up_at & earliest first_follow_up_at
    v_merged_last_fu := CASE
        WHEN v_winner.last_follow_up_at IS NULL THEN v_dup.last_follow_up_at
        WHEN v_dup.last_follow_up_at IS NULL THEN v_winner.last_follow_up_at
        ELSE GREATEST(v_winner.last_follow_up_at, v_dup.last_follow_up_at)
    END;

    v_merged_first_fu := CASE
        WHEN v_winner.first_follow_up_at IS NULL THEN v_dup.first_follow_up_at
        WHEN v_dup.first_follow_up_at IS NULL THEN v_winner.first_follow_up_at
        ELSE LEAST(v_winner.first_follow_up_at, v_dup.first_follow_up_at)
    END;

    -- 0. Release unique-indexed columns on the soon-to-be-deleted duplicate row first
    --    (prevents 23505 collisions on idx_leads_google_place_id or meta_leadgen_id unique indexes)
    UPDATE public.leads
    SET
        google_place_id = NULL,
        raw_meta_payload = NULL
    WHERE id = p_duplicate_id;

    -- 1. Consolidate winner lead fields (fill blanks from duplicate, respect explicit overrides)
    UPDATE public.leads
    SET
        name = COALESCE(NULLIF(trim(p_field_overrides->>'name'), ''), NULLIF(trim(v_winner.name), ''), v_dup.name),
        company_name = COALESCE(NULLIF(trim(p_field_overrides->>'company_name'), ''), NULLIF(trim(v_winner.company_name), ''), v_dup.company_name),
        email = COALESCE(NULLIF(trim(p_field_overrides->>'email'), ''), NULLIF(trim(v_winner.email), ''), v_dup.email),
        phone = COALESCE(NULLIF(trim(p_field_overrides->>'phone'), ''), NULLIF(trim(v_winner.phone), ''), v_dup.phone),
        address = COALESCE(NULLIF(trim(p_field_overrides->>'address'), ''), NULLIF(trim(v_winner.address), ''), v_dup.address),
        industry = COALESCE(NULLIF(trim(p_field_overrides->>'industry'), ''), NULLIF(trim(v_winner.industry), ''), v_dup.industry),
        source = COALESCE(NULLIF(trim(p_field_overrides->>'source'), ''), NULLIF(trim(v_winner.source), ''), v_dup.source),
        assigned_to = COALESCE(
            NULLIF(trim(p_field_overrides->>'assigned_to'), '')::uuid,
            v_winner.assigned_to,
            v_dup.assigned_to
        ),
        interested_product_id = COALESCE(
            NULLIF(trim(p_field_overrides->>'interested_product_id'), '')::uuid,
            v_winner.interested_product_id,
            v_dup.interested_product_id
        ),
        value = GREATEST(COALESCE(v_winner.value, 0), COALESCE(v_dup.value, 0)),
        closing_amount = GREATEST(COALESCE(v_winner.closing_amount, 0), COALESCE(v_dup.closing_amount, 0)),
        contact_count = COALESCE(v_winner.contact_count, 0) + COALESCE(v_dup.contact_count, 0),
        last_follow_up_at = v_merged_last_fu,
        first_follow_up_at = v_merged_first_fu,
        next_followup_date = COALESCE(v_winner.next_followup_date, v_dup.next_followup_date),
        next_followup_assignee = COALESCE(v_winner.next_followup_assignee, v_dup.next_followup_assignee),
        next_action_notes = v_merged_notes,
        meta_campaign_name = COALESCE(NULLIF(trim(v_winner.meta_campaign_name), ''), v_dup.meta_campaign_name),
        raw_meta_payload = COALESCE(v_winner.raw_meta_payload, v_dup.raw_meta_payload),
        google_place_id = COALESCE(v_winner.google_place_id, v_dup.google_place_id),
        document_path = COALESCE(v_winner.document_path, v_dup.document_path)
    WHERE id = p_winner_id;

    -- 2. Dynamically reassign ALL foreign keys referencing public.leads(id)
    FOR v_fk IN
        SELECT
            n.nspname AS table_schema,
            c.relname AS table_name,
            a.attname AS column_name
        FROM pg_constraint con
        JOIN pg_class c ON c.oid = con.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
        WHERE con.contype = 'f'
          AND con.confrelid = 'public.leads'::regclass
          AND array_length(con.conkey, 1) = 1
          AND NOT (n.nspname = 'public' AND c.relname = 'leads')
    LOOP
        BEGIN
            EXECUTE format(
                'UPDATE %I.%I SET %I = $1 WHERE %I = $2',
                v_fk.table_schema, v_fk.table_name, v_fk.column_name, v_fk.column_name
            ) USING p_winner_id, p_duplicate_id;
            GET DIAGNOSTICS v_row_count = ROW_COUNT;
            IF v_row_count > 0 THEN
                v_moved_total := v_moved_total + v_row_count;
                v_tables_updated := array_append(v_tables_updated, v_fk.table_name || ':' || v_row_count::text);
            END IF;
        EXCEPTION WHEN unique_violation THEN
            -- Row-by-row fallback: preserves every non-conflicting row and only drops colliding 1-to-1 / composite-unique rows
            DECLARE
                v_ctid tid;
                v_moved_partial integer := 0;
                v_deduped_partial integer := 0;
            BEGIN
                FOR v_ctid IN EXECUTE format(
                    'SELECT ctid FROM %I.%I WHERE %I = $1',
                    v_fk.table_schema, v_fk.table_name, v_fk.column_name
                ) USING p_duplicate_id
                LOOP
                    BEGIN
                        EXECUTE format(
                            'UPDATE %I.%I SET %I = $1 WHERE ctid = $2',
                            v_fk.table_schema, v_fk.table_name, v_fk.column_name
                        ) USING p_winner_id, v_ctid;
                        v_moved_partial := v_moved_partial + 1;
                    EXCEPTION WHEN unique_violation THEN
                        EXECUTE format(
                            'DELETE FROM %I.%I WHERE ctid = $1',
                            v_fk.table_schema, v_fk.table_name
                        ) USING v_ctid;
                        v_deduped_partial := v_deduped_partial + 1;
                    END;
                END LOOP;
                v_moved_total := v_moved_total + v_moved_partial;
                v_tables_updated := array_append(
                    v_tables_updated,
                    v_fk.table_name || ':' || v_moved_partial::text || '(deduped:' || v_deduped_partial::text || ')'
                );
            END;
        END;
    END LOOP;

    -- Catch notifications.lead_id even if not constrained by a formal FK
    BEGIN
        UPDATE public.notifications
        SET lead_id = p_winner_id
        WHERE lead_id = p_duplicate_id;
        GET DIAGNOSTICS v_row_count = ROW_COUNT;
        IF v_row_count > 0 THEN
            v_moved_total := v_moved_total + v_row_count;
            v_tables_updated := array_append(v_tables_updated, 'notifications:' || v_row_count::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    -- 3. Record audit trail (best-effort; never blocks merge commit)
    BEGIN
        INSERT INTO public.call_activities (
            company_id, user_id, lead_id, call_date, outcome, action_type, notes, status_before, status_after
        ) VALUES (
            v_winner.company_id,
            v_uid,
            p_winner_id,
            now(),
            'connected',
            'info_sent',
            'Ficha duplicada fusionada por ' || v_caller_label || ': "' || COALESCE(v_dup.name, 'Sin nombre') || '" (' || COALESCE(v_dup.phone, v_dup.email, p_duplicate_id::text) || '). Registros trasladados: ' || v_moved_total::text || '.',
            v_winner.status::text,
            v_winner.status::text
        );
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    BEGIN
        INSERT INTO public.audit_logs (
            user_id, user_email, user_name, user_role, company_id,
            action, entity_type, entity_id, entity_name, description, old_values, new_values, metadata
        ) VALUES (
            v_uid,
            v_caller.email,
            v_caller_label,
            v_caller.role,
            v_winner.company_id,
            'lead.merged',
            'lead',
            p_winner_id,
            v_winner.name,
            'Fusión de prospecto duplicado "' || COALESCE(v_dup.name, '') || '" hacia "' || COALESCE(v_winner.name, '') || '" (' || v_moved_total::text || ' registros vinculados trasladados).',
            jsonb_build_object('duplicate_id', p_duplicate_id, 'duplicate_name', v_dup.name, 'duplicate_phone', v_dup.phone, 'duplicate_email', v_dup.email, 'duplicate_assigned_to', v_dup.assigned_to),
            jsonb_build_object('winner_id', p_winner_id, 'winner_name', v_winner.name),
            jsonb_build_object('moved_records_count', v_moved_total, 'tables_updated', v_tables_updated)
        );
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    -- 4. Delete duplicate lead cleanly
    DELETE FROM public.leads WHERE id = p_duplicate_id;

    RETURN jsonb_build_object(
        'success', true,
        'winner_id', p_winner_id,
        'deleted_id', p_duplicate_id,
        'winner_name', v_winner.name,
        'duplicate_name', v_dup.name,
        'moved_records_count', v_moved_total,
        'tables_updated', v_tables_updated
    );
END;
$$;

-- 7. SaaS Policy Update RPC (Admin-only per company)
CREATE OR REPLACE FUNCTION public.update_company_duplicate_policy(
    p_company_id uuid,
    p_policy text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_caller record;
    v_target_company_id uuid;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF p_policy NOT IN ('block_exact', 'warn_only') THEN
        RAISE EXCEPTION 'Invalid duplicate_policy: must be block_exact or warn_only';
    END IF;

    SELECT p.id, p.company_id, p.role::text AS role, p.custom_role_id, COALESCE(p.is_platform_owner, false) AS is_owner
    INTO v_caller
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF v_caller.role = 'super_admin' OR v_caller.is_owner THEN
        v_target_company_id := COALESCE(p_company_id, v_caller.company_id);
    ELSIF v_caller.role = 'company_admin' AND v_caller.custom_role_id IS NULL THEN
        v_target_company_id := v_caller.company_id;
    ELSE
        RAISE EXCEPTION 'Only company administrators can update duplicate policy';
    END IF;

    UPDATE public.companies
    SET duplicate_policy = p_policy
    WHERE id = v_target_company_id;

    RETURN jsonb_build_object(
        'success', true,
        'company_id', v_target_company_id,
        'duplicate_policy', p_policy
    );
END;
$$;

-- 8. Explicit LEAST-PRIVILEGE Grants (authenticated ONLY; never PUBLIC or anon)
REVOKE ALL ON FUNCTION public.check_lead_duplicates_global(uuid, text, text, text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.search_leads_blind_global(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_lead_transfer(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.merge_duplicate_leads(uuid, uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_company_duplicate_policy(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.check_lead_duplicates_global(uuid, text, text, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_leads_blind_global(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_lead_transfer(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_leads(uuid, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_company_duplicate_policy(uuid, text) TO authenticated;
