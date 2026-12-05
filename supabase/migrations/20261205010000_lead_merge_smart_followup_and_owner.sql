-- ============================================================================
-- Migration: Smart Follow-Up Resolution, Explicit Quote Transfer & Owner Reassignment on Merge
-- Date: 2026-12-05
-- Description:
--   Upgrades `public.merge_duplicate_leads` so consolidating two duplicate leads:
--     1. Explicitly moves `cotizaciones`, `follow_ups`, `call_activities`, `tickets`,
--        `contracts`, `clients`, and `notifications` in addition to dynamic FK discovery
--        (protects legacy tables even if they have an index without a formal FK constraint).
--     2. Preserves the `cotizacion:` document_path whenever either lead is quoted.
--     3. Reassigns pending follow-ups to the chosen final `assigned_to` owner when
--        `p_field_overrides->>'reassign_pending_followups'` is true (default true),
--        preventing double-contact by the previous rep.
--     4. Automatically recalculates `next_followup_date` & `next_followup_assignee` to the
--        SOONEST upcoming active follow-up across BOTH leads (e.g. tomorrow's demo 05 DIC
--        beats a later 08 DIC reminder instead of being hidden by COALESCE).
--     5. Notifies any displaced advisor in-app that the duplicate was unified and reassigned
--        so they do not call the client by mistake.
-- ============================================================================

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
    v_final_assigned_to uuid;
    v_final_name text;
    v_final_owner_label text;
    v_final_doc_path text;
    v_reassign_pending boolean := COALESCE((p_field_overrides->>'reassign_pending_followups')::boolean, true);
    v_notify_previous boolean := COALESCE((p_field_overrides->>'notify_previous_owner')::boolean, true);
    v_next_fu_date timestamptz;
    v_next_fu_assignee uuid;
    v_reassigned_fu_count integer := 0;
    v_displaced_owner_id uuid;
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

    v_final_assigned_to := COALESCE(
        NULLIF(trim(p_field_overrides->>'assigned_to'), '')::uuid,
        v_winner.assigned_to,
        v_dup.assigned_to
    );

    v_final_name := COALESCE(
        NULLIF(trim(p_field_overrides->>'name'), ''),
        NULLIF(trim(v_winner.name), ''),
        v_dup.name
    );

    SELECT COALESCE(NULLIF(trim(full_name), ''), email, 'Asesor asignado')
    INTO v_final_owner_label
    FROM public.profiles
    WHERE id = v_final_assigned_to;

    -- Prefer cotizacion: document_path whenever either lead has a quote attached
    IF coalesce(v_winner.document_path, '') LIKE 'cotizacion:%' THEN
        v_final_doc_path := v_winner.document_path;
    ELSIF coalesce(v_dup.document_path, '') LIKE 'cotizacion:%' THEN
        v_final_doc_path := v_dup.document_path;
    ELSE
        v_final_doc_path := COALESCE(v_winner.document_path, v_dup.document_path);
    END IF;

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
    UPDATE public.leads
    SET
        google_place_id = NULL,
        raw_meta_payload = NULL
    WHERE id = p_duplicate_id;

    -- 1. Consolidate winner lead fields (fill blanks from duplicate, respect explicit overrides)
    UPDATE public.leads
    SET
        name = v_final_name,
        company_name = COALESCE(NULLIF(trim(p_field_overrides->>'company_name'), ''), NULLIF(trim(v_winner.company_name), ''), v_dup.company_name),
        email = COALESCE(NULLIF(trim(p_field_overrides->>'email'), ''), NULLIF(trim(v_winner.email), ''), v_dup.email),
        phone = COALESCE(NULLIF(trim(p_field_overrides->>'phone'), ''), NULLIF(trim(v_winner.phone), ''), v_dup.phone),
        address = COALESCE(NULLIF(trim(p_field_overrides->>'address'), ''), NULLIF(trim(v_winner.address), ''), v_dup.address),
        industry = COALESCE(NULLIF(trim(p_field_overrides->>'industry'), ''), NULLIF(trim(v_winner.industry), ''), v_dup.industry),
        source = COALESCE(NULLIF(trim(p_field_overrides->>'source'), ''), NULLIF(trim(v_winner.source), ''), v_dup.source),
        assigned_to = v_final_assigned_to,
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
        next_action_notes = v_merged_notes,
        meta_campaign_name = COALESCE(NULLIF(trim(v_winner.meta_campaign_name), ''), v_dup.meta_campaign_name),
        raw_meta_payload = COALESCE(v_winner.raw_meta_payload, v_dup.raw_meta_payload),
        google_place_id = COALESCE(v_winner.google_place_id, v_dup.google_place_id),
        document_path = v_final_doc_path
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

    -- 2b. Explicit fallback sweep for core CRM tables in case any legacy table uses an un-constrained lead_id column
    FOREACH v_caller_label IN ARRAY ARRAY['cotizaciones', 'follow_ups', 'call_activities', 'tickets', 'contracts', 'clients', 'notifications']
    LOOP
        BEGIN
            EXECUTE format(
                'UPDATE public.%I SET lead_id = $1 WHERE lead_id = $2',
                v_caller_label
            ) USING p_winner_id, p_duplicate_id;
            GET DIAGNOSTICS v_row_count = ROW_COUNT;
            IF v_row_count > 0 THEN
                v_moved_total := v_moved_total + v_row_count;
                v_tables_updated := array_append(v_tables_updated, v_caller_label || ':' || v_row_count::text);
            END IF;
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END LOOP;

    -- Restore caller label after FOREACH reuse
    v_caller_label := COALESCE(NULLIF(trim(v_caller.full_name), ''), v_caller.email, 'Administrador');

    -- 3. Optionally reassign all pending follow-ups to the chosen final owner (prevents double-calling!)
    IF v_reassign_pending AND v_final_assigned_to IS NOT NULL THEN
        BEGIN
            UPDATE public.follow_ups
            SET assigned_to = v_final_assigned_to
            WHERE lead_id = p_winner_id
              AND COALESCE(completed, false) = false
              AND cancelled_at IS NULL
              AND (assigned_to IS NULL OR assigned_to <> v_final_assigned_to);
            GET DIAGNOSTICS v_reassigned_fu_count = ROW_COUNT;
        EXCEPTION WHEN OTHERS THEN
            v_reassigned_fu_count := 0;
        END;
    END IF;

    -- 4. Smart Next Follow-Up Resolution: pick the SOONEST upcoming active follow-up across BOTH leads!
    IF NULLIF(trim(p_field_overrides->>'next_followup_date'), '') IS NOT NULL THEN
        v_next_fu_date := (p_field_overrides->>'next_followup_date')::timestamptz;
        v_next_fu_assignee := COALESCE(
            NULLIF(trim(p_field_overrides->>'next_followup_assignee'), '')::uuid,
            v_final_assigned_to
        );
    ELSE
        -- 4a. Earliest active upcoming follow-up in follow_ups (within 1h grace so today's meeting isn't skipped)
        BEGIN
            SELECT f.date::timestamptz, COALESCE(f.assigned_to, v_final_assigned_to)
            INTO v_next_fu_date, v_next_fu_assignee
            FROM public.follow_ups f
            WHERE f.lead_id = p_winner_id
              AND COALESCE(f.completed, false) = false
              AND f.cancelled_at IS NULL
              AND f.date::timestamptz >= now() - interval '1 hour'
            ORDER BY f.date::timestamptz ASC
            LIMIT 1;

            -- 4b. If all pending follow_ups are in the past, pick the most recent pending one
            IF v_next_fu_date IS NULL THEN
                SELECT f.date::timestamptz, COALESCE(f.assigned_to, v_final_assigned_to)
                INTO v_next_fu_date, v_next_fu_assignee
                FROM public.follow_ups f
                WHERE f.lead_id = p_winner_id
                  AND COALESCE(f.completed, false) = false
                  AND f.cancelled_at IS NULL
                ORDER BY f.date::timestamptz DESC
                LIMIT 1;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_next_fu_date := NULL;
        END;

        -- 4c. Fallback to lead-level next_followup_date columns (prefer soonest upcoming >= now()-1h!)
        IF v_next_fu_date IS NULL THEN
            IF v_winner.next_followup_date IS NOT NULL AND v_dup.next_followup_date IS NOT NULL THEN
                IF v_winner.next_followup_date::timestamptz >= now() - interval '1 hour'
                   AND v_dup.next_followup_date::timestamptz >= now() - interval '1 hour' THEN
                    IF v_dup.next_followup_date::timestamptz < v_winner.next_followup_date::timestamptz THEN
                        v_next_fu_date := v_dup.next_followup_date::timestamptz;
                        v_next_fu_assignee := COALESCE(CASE WHEN v_reassign_pending THEN v_final_assigned_to ELSE v_dup.next_followup_assignee END, v_final_assigned_to);
                    ELSE
                        v_next_fu_date := v_winner.next_followup_date::timestamptz;
                        v_next_fu_assignee := COALESCE(CASE WHEN v_reassign_pending THEN v_final_assigned_to ELSE v_winner.next_followup_assignee END, v_final_assigned_to);
                    END IF;
                ELSIF v_dup.next_followup_date::timestamptz >= now() - interval '1 hour' THEN
                    v_next_fu_date := v_dup.next_followup_date::timestamptz;
                    v_next_fu_assignee := COALESCE(CASE WHEN v_reassign_pending THEN v_final_assigned_to ELSE v_dup.next_followup_assignee END, v_final_assigned_to);
                ELSIF v_winner.next_followup_date::timestamptz >= now() - interval '1 hour' THEN
                    v_next_fu_date := v_winner.next_followup_date::timestamptz;
                    v_next_fu_assignee := COALESCE(CASE WHEN v_reassign_pending THEN v_final_assigned_to ELSE v_winner.next_followup_assignee END, v_final_assigned_to);
                ELSE
                    v_next_fu_date := GREATEST(v_winner.next_followup_date::timestamptz, v_dup.next_followup_date::timestamptz);
                    v_next_fu_assignee := v_final_assigned_to;
                END IF;
            ELSE
                v_next_fu_date := COALESCE(v_winner.next_followup_date::timestamptz, v_dup.next_followup_date::timestamptz);
                v_next_fu_assignee := COALESCE(CASE WHEN v_reassign_pending THEN v_final_assigned_to ELSE COALESCE(v_winner.next_followup_assignee, v_dup.next_followup_assignee) END, v_final_assigned_to);
            END IF;
        END IF;
    END IF;

    UPDATE public.leads
    SET
        next_followup_date = v_next_fu_date,
        next_followup_assignee = CASE WHEN v_next_fu_date IS NOT NULL THEN v_next_fu_assignee ELSE NULL END
    WHERE id = p_winner_id;

    -- 5. Notify any displaced owner so they do not call the client by mistake
    IF v_notify_previous AND v_final_assigned_to IS NOT NULL THEN
        FOR v_displaced_owner_id IN
            SELECT DISTINCT u_id
            FROM (
                SELECT v_winner.assigned_to AS u_id
                UNION
                SELECT v_dup.assigned_to AS u_id
            ) owners
            WHERE u_id IS NOT NULL
              AND u_id <> v_final_assigned_to
              AND u_id <> v_uid
        LOOP
            BEGIN
                INSERT INTO public.notifications (user_id, lead_id, type, title, body, read, scheduled_for)
                VALUES (
                    v_displaced_owner_id,
                    p_winner_id,
                    'alert',
                    'Prospecto duplicado unificado: ' || COALESCE(v_final_name, 'Prospecto'),
                    v_caller_label || ' consolidó la ficha duplicada de "' || COALESCE(v_final_name, 'Prospecto') || '" bajo la cartera de ' || COALESCE(v_final_owner_label, 'otro asesor') || '. Todo tu historial y cotizaciones se conservaron en la ficha única para evitar doble contacto.',
                    false,
                    now()
                );
            EXCEPTION WHEN OTHERS THEN
                NULL;
            END;
        END LOOP;
    END IF;

    -- 6. Record audit trail (best-effort)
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
            'Ficha duplicada fusionada por ' || v_caller_label || ': "' || COALESCE(v_dup.name, 'Sin nombre') || '" (' || COALESCE(v_dup.phone, v_dup.email, p_duplicate_id::text) || '). Registros trasladados: ' || v_moved_total::text || '. Responsable final: ' || COALESCE(v_final_owner_label, 'Sin asignar') || '.',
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
            v_final_name,
            'Fusión inteligente de duplicado "' || COALESCE(v_dup.name, '') || '" hacia "' || COALESCE(v_final_name, '') || '" (' || v_moved_total::text || ' registros trasladados; responsable final: ' || COALESCE(v_final_owner_label, 'Sin asignar') || ').',
            jsonb_build_object('duplicate_id', p_duplicate_id, 'duplicate_name', v_dup.name, 'duplicate_phone', v_dup.phone, 'duplicate_email', v_dup.email, 'duplicate_assigned_to', v_dup.assigned_to),
            jsonb_build_object('winner_id', p_winner_id, 'winner_name', v_final_name, 'final_assigned_to', v_final_assigned_to, 'next_followup_date', v_next_fu_date),
            jsonb_build_object('moved_records_count', v_moved_total, 'reassigned_followups_count', v_reassigned_fu_count, 'tables_updated', v_tables_updated)
        );
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    -- 7. Delete duplicate lead permanently (guarantees 1 single unified record!)
    DELETE FROM public.leads WHERE id = p_duplicate_id;

    RETURN jsonb_build_object(
        'success', true,
        'winner_id', p_winner_id,
        'deleted_id', p_duplicate_id,
        'winner_name', v_final_name,
        'duplicate_name', v_dup.name,
        'final_assigned_to', v_final_assigned_to,
        'next_followup_date', v_next_fu_date,
        'moved_records_count', v_moved_total,
        'reassigned_followups_count', v_reassigned_fu_count,
        'tables_updated', v_tables_updated
    );
END;
$$;

REVOKE ALL ON FUNCTION public.merge_duplicate_leads(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_leads(uuid, uuid, jsonb) TO authenticated;
