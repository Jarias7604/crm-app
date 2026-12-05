-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: Client Requests Portal Excellence Pack (100% Additive, Zero Breaking)
-- Adds:
--   1. client_request_upvotes (+1 "También me afecta") + cached upvote_count.
--   2. Queue reorder attribution (last_reordered_by_name, last_reordered_at).
--   3. Delivery Micro-CSAT (1-5 stars, quick tags, comment) on client_requests.
--   4. Executive 5-Question Survey table (client_portal_surveys: 4x 1-5 + NPS 0-10)
--      + optional on-demand survey invite timestamp (survey_requested_at).
--   5. Atomic duplicate merge RPC (merge_duplicate_client_request) + merged_into_request_id.
-- Isolation: strictly scoped to client_portal_* / client_requests* tables.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Additive columns on client_portal_accounts ────────────────────────────
ALTER TABLE public.client_portal_accounts
    ADD COLUMN IF NOT EXISTS last_reordered_by_name text,
    ADD COLUMN IF NOT EXISTS last_reordered_at timestamptz,
    ADD COLUMN IF NOT EXISTS survey_requested_at timestamptz;

-- ─── 2. Additive columns on client_requests (upvotes, Micro-CSAT, merge link) ─
ALTER TABLE public.client_requests
    ADD COLUMN IF NOT EXISTS upvote_count integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS csat_rating smallint CHECK (csat_rating IS NULL OR (csat_rating BETWEEN 1 AND 5)),
    ADD COLUMN IF NOT EXISTS csat_tags text[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS csat_comment text,
    ADD COLUMN IF NOT EXISTS csat_rated_by text,
    ADD COLUMN IF NOT EXISTS csat_rated_at timestamptz,
    ADD COLUMN IF NOT EXISTS merged_into_request_id uuid REFERENCES public.client_requests(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_client_requests_merged_into
    ON public.client_requests (merged_into_request_id)
    WHERE merged_into_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_client_requests_account_csat
    ON public.client_requests (portal_account_id, csat_rated_at DESC)
    WHERE csat_rating IS NOT NULL;

-- ─── 3. Teammate Upvotes Table (+1 También me afecta — prevents duplicates) ───
CREATE TABLE IF NOT EXISTS public.client_request_upvotes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    portal_account_id uuid NOT NULL REFERENCES public.client_portal_accounts(id) ON DELETE CASCADE,
    request_id uuid NOT NULL REFERENCES public.client_requests(id) ON DELETE CASCADE,
    portal_user_id uuid NOT NULL REFERENCES public.client_portal_users(id) ON DELETE CASCADE,
    voter_name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT client_request_upvotes_unique UNIQUE (request_id, portal_user_id),
    CONSTRAINT client_request_upvotes_company_req_fkey
        FOREIGN KEY (company_id, request_id)
        REFERENCES public.client_requests (company_id, id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_client_request_upvotes_account_user
    ON public.client_request_upvotes (portal_account_id, portal_user_id);

ALTER TABLE public.client_request_upvotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_request_upvotes_staff_read" ON public.client_request_upvotes;
CREATE POLICY "client_request_upvotes_staff_read"
    ON public.client_request_upvotes
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND COALESCE(p.is_active, true) = true
              AND (
                  p.company_id = client_request_upvotes.company_id
                  OR p.role = 'super_admin'
                  OR COALESCE(p.is_platform_owner, false) = true
              )
        )
    );

-- ─── 4. Executive 5-Question Satisfaction Surveys (CSAT 4 Pillars + NPS 0-10) ─
CREATE TABLE IF NOT EXISTS public.client_portal_surveys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    portal_account_id uuid NOT NULL REFERENCES public.client_portal_accounts(id) ON DELETE CASCADE,
    portal_user_id uuid REFERENCES public.client_portal_users(id) ON DELETE SET NULL,
    respondent_name text NOT NULL,
    respondent_email text,
    score_speed smallint NOT NULL CHECK (score_speed BETWEEN 1 AND 5),
    score_quality smallint NOT NULL CHECK (score_quality BETWEEN 1 AND 5),
    score_communication smallint NOT NULL CHECK (score_communication BETWEEN 1 AND 5),
    score_portal_ux smallint NOT NULL CHECK (score_portal_ux BETWEEN 1 AND 5),
    nps_score smallint NOT NULL CHECK (nps_score BETWEEN 0 AND 10),
    comment text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT client_portal_surveys_company_acc_fkey
        FOREIGN KEY (company_id, portal_account_id)
        REFERENCES public.client_portal_accounts (company_id, id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_client_portal_surveys_company_created
    ON public.client_portal_surveys (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_client_portal_surveys_account_created
    ON public.client_portal_surveys (portal_account_id, created_at DESC);

ALTER TABLE public.client_portal_surveys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_portal_surveys_staff_read" ON public.client_portal_surveys;
CREATE POLICY "client_portal_surveys_staff_read"
    ON public.client_portal_surveys
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND COALESCE(p.is_active, true) = true
              AND (
                  p.company_id = client_portal_surveys.company_id
                  OR p.role = 'super_admin'
                  OR COALESCE(p.is_platform_owner, false) = true
              )
        )
    );

-- ─── 5. Atomic Duplicate Merge RPC for Staff (Consolidates 2 Client Requests) ─
CREATE OR REPLACE FUNCTION public.merge_duplicate_client_request(
    p_duplicate_id uuid,
    p_primary_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_profile record;
    v_dup public.client_requests%ROWTYPE;
    v_pri public.client_requests%ROWTYPE;
    v_merged_atts jsonb;
    v_moved_comments integer := 0;
    v_moved_upvotes integer := 0;
    v_new_upvotes integer := 0;
    v_actor_name text;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Sesión requerida';
    END IF;

    IF p_duplicate_id IS NULL OR p_primary_id IS NULL OR p_duplicate_id = p_primary_id THEN
        RAISE EXCEPTION 'INVALID_MERGE: Selecciona dos solicitudes distintas';
    END IF;

    SELECT id, company_id, role, is_active, is_platform_owner, full_name
    INTO v_profile
    FROM public.profiles
    WHERE id = v_uid
    LIMIT 1;

    IF NOT FOUND OR COALESCE(v_profile.is_active, true) = false THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Perfil inactivo';
    END IF;

    SELECT * INTO v_dup FROM public.client_requests WHERE id = p_duplicate_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Solicitud duplicada no encontrada';
    END IF;

    SELECT * INTO v_pri FROM public.client_requests WHERE id = p_primary_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Solicitud principal no encontrada';
    END IF;

    IF v_dup.company_id <> v_pri.company_id OR v_dup.portal_account_id <> v_pri.portal_account_id THEN
        RAISE EXCEPTION 'TENANT_MISMATCH: Ambas solicitudes deben pertenecer a la misma empresa cliente';
    END IF;

    IF NOT (
        v_profile.company_id = v_pri.company_id
        OR v_profile.role = 'super_admin'
        OR COALESCE(v_profile.is_platform_owner, false) = true
    ) THEN
        RAISE EXCEPTION 'FORBIDDEN: Sin permisos sobre esta empresa';
    END IF;

    IF v_dup.merged_into_request_id IS NOT NULL THEN
        RAISE EXCEPTION 'ALREADY_MERGED: Esta solicitud ya fue fusionada anteriormente';
    END IF;

    v_actor_name := COALESCE(NULLIF(trim(v_profile.full_name), ''), 'Equipo Soporte');

    -- 1. Merge unique attachments (preserve primary first, append new unique paths from duplicate)
    SELECT COALESCE(jsonb_agg(att), '[]'::jsonb)
    INTO v_merged_atts
    FROM (
        SELECT DISTINCT ON (elem->>'path') elem AS att
        FROM (
            SELECT elem, 1 AS ord FROM jsonb_array_elements(COALESCE(v_pri.attachments, '[]'::jsonb)) elem
            UNION ALL
            SELECT elem, 2 AS ord FROM jsonb_array_elements(COALESCE(v_dup.attachments, '[]'::jsonb)) elem
        ) combined
        WHERE elem ? 'path'
        ORDER BY elem->>'path', ord ASC
    ) deduped;

    -- 2. Transfer unique upvotes from duplicate -> primary
    INSERT INTO public.client_request_upvotes (
        company_id, portal_account_id, request_id, portal_user_id, voter_name, created_at
    )
    SELECT
        company_id, portal_account_id, v_pri.id, portal_user_id, voter_name, created_at
    FROM public.client_request_upvotes
    WHERE request_id = v_dup.id
    ON CONFLICT (request_id, portal_user_id) DO NOTHING;
    GET DIAGNOSTICS v_moved_upvotes = ROW_COUNT;

    -- Also count the duplicate's original requester as an upvote on primary if distinct
    IF v_dup.requester_user_id IS NOT NULL AND v_dup.requester_user_id IS DISTINCT FROM v_pri.requester_user_id THEN
        INSERT INTO public.client_request_upvotes (
            company_id, portal_account_id, request_id, portal_user_id, voter_name
        ) VALUES (
            v_pri.company_id, v_pri.portal_account_id, v_pri.id, v_dup.requester_user_id, v_dup.requester_name
        )
        ON CONFLICT (request_id, portal_user_id) DO NOTHING;
    END IF;

    SELECT COUNT(*)::integer INTO v_new_upvotes
    FROM public.client_request_upvotes
    WHERE request_id = v_pri.id;

    -- 3. Append duplicate context cleanly to primary description + update attachments & upvote_count
    UPDATE public.client_requests
    SET attachments = v_merged_atts,
        upvote_count = v_new_upvotes,
        description = CASE
            WHEN length(trim(COALESCE(v_dup.description, ''))) > 0 THEN
                trim(COALESCE(v_pri.description, ''))
                || E'\n\n─── Contexto consolidado desde ' || v_dup.request_code || ' (' || v_dup.title || E') ───\n'
                || trim(v_dup.description)
            ELSE v_pri.description
        END,
        updated_at = now()
    WHERE id = v_pri.id;

    -- 4. Copy non-system comments from duplicate into primary for complete context
    INSERT INTO public.client_request_comments (
        company_id, request_id, author_type, author_name, author_email,
        staff_user_id, is_internal, body, attachments, created_at
    )
    SELECT
        company_id,
        v_pri.id,
        author_type,
        author_name,
        author_email,
        staff_user_id,
        is_internal,
        '[Desde ' || v_dup.request_code || '] ' || body,
        attachments,
        created_at
    FROM public.client_request_comments
    WHERE request_id = v_dup.id
      AND author_type IN ('client', 'staff');
    GET DIAGNOSTICS v_moved_comments = ROW_COUNT;

    -- 5. Close duplicate cleanly pointing to primary + close its mirror ticket
    UPDATE public.client_requests
    SET status = 'completed',
        merged_into_request_id = v_pri.id,
        approved_by_name = 'Consolidada en ' || v_pri.request_code,
        approved_at = COALESCE(approved_at, now()),
        completed_at = COALESCE(completed_at, now()),
        updated_at = now()
    WHERE id = v_dup.id;

    IF v_dup.linked_ticket_id IS NOT NULL THEN
        UPDATE public.tickets
        SET status = 'closed',
            resolved_at = COALESCE(resolved_at, now()),
            updated_at = now(),
            metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
                'merged_into_request_id', v_pri.id,
                'merged_into_request_code', v_pri.request_code
            )
        WHERE id = v_dup.linked_ticket_id
          AND company_id = v_dup.company_id;
    END IF;

    -- 6. Audit notes on both requests
    INSERT INTO public.client_request_comments (
        company_id, request_id, author_type, author_name, staff_user_id, is_internal, body
    ) VALUES
    (
        v_pri.company_id,
        v_pri.id,
        'system',
        v_actor_name,
        v_uid,
        false,
        '🔗 Consolidada con ' || v_dup.request_code || ' ("' || left(v_dup.title, 80) || '") para atender todo en un solo seguimiento.'
    ),
    (
        v_dup.company_id,
        v_dup.id,
        'system',
        v_actor_name,
        v_uid,
        false,
        '🔗 Esta solicitud fue consolidada dentro de ' || v_pri.request_code || ' para evitar duplicados y dar seguimiento unificado.'
    );

    RETURN jsonb_build_object(
        'primary_id', v_pri.id,
        'primary_code', v_pri.request_code,
        'duplicate_id', v_dup.id,
        'duplicate_code', v_dup.request_code,
        'moved_comments', v_moved_comments,
        'moved_upvotes', v_moved_upvotes,
        'primary_upvote_count', v_new_upvotes
    );
END;
$$;

REVOKE ALL ON FUNCTION public.merge_duplicate_client_request(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_client_request(uuid, uuid) TO authenticated, service_role;
