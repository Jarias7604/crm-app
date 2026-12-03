-- Deterministic backfill for any remaining leads, AI memories, or notes
-- that still contain raw Meta Instant Form internal option keys (*_opt_N).
-- Leads already repaired via live Meta Graph API form lookup are skipped automatically.
DO $$
DECLARE
  v_map jsonb := '{
    "rubro_industria_opt_1": "Comercio y tiendas",
    "rubro_industria_opt_2": "Distribución y ventas al por mayor",
    "rubro_industria_opt_3": "Restaurantes y alimentos",
    "rubro_industria_opt_4": "Servicios profesionales",
    "rubro_industria_opt_5": "Manufactura e industria",
    "rubro_industria_opt_6": "Otro",
    "rubro_industria_opt_7": "Prefiero no responder",
    "facturas_anuales_opt_1": "Menos de 500",
    "facturas_anuales_opt_2": "De 500 a 2,000",
    "facturas_anuales_opt_3": "De 2,001 a 5,000",
    "facturas_anuales_opt_4": "De 5,001 a 10,000",
    "facturas_anuales_opt_5": "Más de 10,000",
    "facturas_anuales_opt_6": "No conozco el dato exacto",
    "facturas_anuales_opt_7": "Prefiero no responder",
    "metodo_actual_opt_1": "Manualmente (Excel, papel, etc.)",
    "metodo_actual_opt_2": "Con un sistema propio",
    "metodo_actual_opt_3": "Con un sistema contratado o arrendado",
    "metodo_actual_opt_4": "Combinamos procesos manuales y digitales",
    "metodo_actual_opt_5": "Prefiero no responder",
    "punto_de_mejora_opt_1": "Facturación electrónica",
    "punto_de_mejora_opt_2": "Inventarios y productos",
    "punto_de_mejora_opt_3": "Ventas y compras",
    "punto_de_mejora_opt_4": "Contabilidad y finanzas",
    "punto_de_mejora_opt_5": "Control integral del negocio",
    "punto_de_mejora_opt_6": "Prefiero no responder",
    "urgencia_de_proyecto_opt_1": "Lo antes posible",
    "urgencia_de_proyecto_opt_2": "En los próximos 1 a 3 meses",
    "urgencia_de_proyecto_opt_3": "En los próximos 3 a 6 meses",
    "urgencia_de_proyecto_opt_4": "Por ahora solo estoy buscando información",
    "urgencia_de_proyecto_opt_5": "Prefiero no responder",
    "proyectos_disponibles_opt_1": "1 a 3 proyectos",
    "proyectos_disponibles_opt_2": "4 a 6 proyectos",
    "proyectos_disponibles_opt_3": "7 a 9 proyectos",
    "proyectos_disponibles_opt_4": "10 a 15 proyectos",
    "proyectos_disponibles_opt_5": "Más de 15 proyectos",
    "proyectos_disponibles_opt_6": "Prefiero no responder"
  }'::jsonb;
  v_kv RECORD;
  v_row RECORD;
  v_notes text;
  v_payload_txt text;
  v_payload jsonb;
  v_urgency text;
  v_priority text;
  v_raw_industry text;
  v_industry text;
  v_facts_txt text;
  v_facts jsonb;
  v_draft_first text;
  v_draft_last text;
  v_handoff_sum text;
  v_leads_fixed int := 0;
  v_mem_fixed int := 0;
  v_sessions_fixed int := 0;
  v_remaining_leads int := 0;
  v_remaining_mem int := 0;
  v_remaining_sessions int := 0;
BEGIN
  -- 1. Repair public.leads
  FOR v_row IN
    SELECT id, priority, industry, next_action_notes, raw_meta_payload
    FROM public.leads
    WHERE COALESCE(next_action_notes, '') ~* '_opt_[0-9]+'
       OR COALESCE(raw_meta_payload::text, '') ~* '_opt_[0-9]+'
       OR COALESCE(industry, '') ~* '_opt_[0-9]+'
  LOOP
    v_notes := v_row.next_action_notes;
    v_payload_txt := COALESCE(v_row.raw_meta_payload::text, '');

    FOR v_kv IN SELECT key, value FROM jsonb_each_text(v_map) LOOP
      IF v_notes IS NOT NULL AND v_notes ~* ('\m' || v_kv.key || '\M') THEN
        v_notes := regexp_replace(v_notes, '\m' || v_kv.key || '\M', v_kv.value, 'gi');
      END IF;
      IF v_payload_txt <> '' AND v_payload_txt ~* ('\m' || v_kv.key || '\M') THEN
        v_payload_txt := regexp_replace(v_payload_txt, '\m' || v_kv.key || '\M', v_kv.value, 'gi');
      END IF;
    END LOOP;

    v_payload := CASE WHEN v_payload_txt <> '' THEN v_payload_txt::jsonb ELSE v_row.raw_meta_payload END;

    v_urgency := COALESCE(
      v_payload->'fields'->>'URGENCIA DE PROYECTO',
      v_payload->'meta_raw_fields'->>'urgencia_de_proyecto',
      ''
    );
    v_priority := COALESCE(v_row.priority, 'medium');
    IF v_urgency ~* 'inmediat|urgente|hoy|lo\s+antes\s+posible|esta\s+semana' THEN
      v_priority := 'very_high';
    ELSIF v_urgency ~* 'solo\s+(estoy\s+)?buscando|solo\s+informaci|evaluando|sin\s+prisa' AND v_priority = 'medium' THEN
      v_priority := 'low';
    END IF;

    v_industry := CASE
      WHEN v_row.industry IS NOT NULL AND v_row.industry !~* '_opt_[0-9]+' THEN v_row.industry
      ELSE NULL
    END;
    IF v_industry IS NULL THEN
      v_raw_industry := COALESCE(
        v_payload->'fields'->>'INDUSTRIA',
        v_payload->'meta_raw_fields'->>'rubro_industria',
        ''
      );
      v_industry := CASE
        WHEN v_raw_industry ILIKE '%comercio%' OR v_raw_industry ILIKE '%tienda%' THEN 'Tienda/ Abarroteria/Supermercados'
        WHEN v_raw_industry ILIKE '%distribuci%' OR v_raw_industry ILIKE '%mayor%' THEN 'Distribuidora'
        WHEN v_raw_industry ILIKE '%restaurante%' OR v_raw_industry ILIKE '%alimento%' THEN 'Restaurante'
        WHEN v_raw_industry ILIKE '%servicio%' THEN 'Servicios'
        WHEN v_raw_industry ILIKE '%manufactura%' OR v_raw_industry ILIKE '%industria%' THEN 'Manufactura'
        WHEN v_raw_industry ILIKE 'otro' THEN 'Otros'
        ELSE NULL
      END;
    END IF;

    IF v_notes IS DISTINCT FROM v_row.next_action_notes
       OR v_payload IS DISTINCT FROM v_row.raw_meta_payload
       OR v_priority IS DISTINCT FROM v_row.priority
       OR v_industry IS DISTINCT FROM v_row.industry THEN
      UPDATE public.leads
      SET next_action_notes = v_notes,
          raw_meta_payload = v_payload,
          priority = v_priority,
          industry = COALESCE(v_industry, industry),
          updated_at = NOW()
      WHERE id = v_row.id;
      v_leads_fixed := v_leads_fixed + 1;
    END IF;
  END LOOP;

  -- 2. Repair public.lead_ai_memory
  FOR v_row IN
    SELECT lead_id, known_facts
    FROM public.lead_ai_memory
    WHERE COALESCE(known_facts::text, '') ~* '_opt_[0-9]+'
  LOOP
    v_facts_txt := v_row.known_facts::text;
    FOR v_kv IN SELECT key, value FROM jsonb_each_text(v_map) LOOP
      IF v_facts_txt ~* ('\m' || v_kv.key || '\M') THEN
        v_facts_txt := regexp_replace(v_facts_txt, '\m' || v_kv.key || '\M', v_kv.value, 'gi');
      END IF;
    END LOOP;
    v_facts := v_facts_txt::jsonb;
    IF COALESCE(v_facts->>'urgency', v_facts->>'urgencia', '') ~* 'inmediat|urgente|hoy|lo\s+antes\s+posible|esta\s+semana' THEN
      v_facts := jsonb_set(v_facts, '{prioridad_urgencia}', '"very_high"'::jsonb, true);
    END IF;
    IF v_facts IS DISTINCT FROM v_row.known_facts THEN
      UPDATE public.lead_ai_memory
      SET known_facts = v_facts,
          updated_at = NOW()
      WHERE lead_id = v_row.lead_id;
      v_mem_fixed := v_mem_fixed + 1;
    END IF;
  END LOOP;

  -- 3. Repair public.lead_qualifier_sessions drafts/summaries if any quoted raw *_opt_N keys
  IF to_regclass('public.lead_qualifier_sessions') IS NOT NULL THEN
    FOR v_row IN
      SELECT id, first_message_draft, last_ai_draft, handoff_summary
      FROM public.lead_qualifier_sessions
      WHERE COALESCE(first_message_draft, '') ~* '_opt_[0-9]+'
         OR COALESCE(last_ai_draft, '') ~* '_opt_[0-9]+'
         OR COALESCE(handoff_summary, '') ~* '_opt_[0-9]+'
    LOOP
      v_draft_first := v_row.first_message_draft;
      v_draft_last := v_row.last_ai_draft;
      v_handoff_sum := v_row.handoff_summary;
      FOR v_kv IN SELECT key, value FROM jsonb_each_text(v_map) LOOP
        IF v_draft_first IS NOT NULL AND v_draft_first ~* ('\m' || v_kv.key || '\M') THEN
          v_draft_first := regexp_replace(v_draft_first, '\m' || v_kv.key || '\M', v_kv.value, 'gi');
        END IF;
        IF v_draft_last IS NOT NULL AND v_draft_last ~* ('\m' || v_kv.key || '\M') THEN
          v_draft_last := regexp_replace(v_draft_last, '\m' || v_kv.key || '\M', v_kv.value, 'gi');
        END IF;
        IF v_handoff_sum IS NOT NULL AND v_handoff_sum ~* ('\m' || v_kv.key || '\M') THEN
          v_handoff_sum := regexp_replace(v_handoff_sum, '\m' || v_kv.key || '\M', v_kv.value, 'gi');
        END IF;
      END LOOP;
      IF v_draft_first IS DISTINCT FROM v_row.first_message_draft
         OR v_draft_last IS DISTINCT FROM v_row.last_ai_draft
         OR v_handoff_sum IS DISTINCT FROM v_row.handoff_summary THEN
        UPDATE public.lead_qualifier_sessions
        SET first_message_draft = v_draft_first,
            last_ai_draft = v_draft_last,
            handoff_summary = v_handoff_sum,
            updated_at = NOW()
        WHERE id = v_row.id;
        v_sessions_fixed := v_sessions_fixed + 1;
      END IF;
    END LOOP;

    SELECT count(*) INTO v_remaining_sessions
    FROM public.lead_qualifier_sessions
    WHERE COALESCE(first_message_draft, '') ~* '_opt_[0-9]+'
       OR COALESCE(last_ai_draft, '') ~* '_opt_[0-9]+'
       OR COALESCE(handoff_summary, '') ~* '_opt_[0-9]+';
  END IF;

  SELECT count(*) INTO v_remaining_leads
  FROM public.leads
  WHERE COALESCE(next_action_notes, '') ~* '_opt_[0-9]+'
     OR COALESCE(raw_meta_payload::text, '') ~* '_opt_[0-9]+'
     OR COALESCE(industry, '') ~* '_opt_[0-9]+';

  SELECT count(*) INTO v_remaining_mem
  FROM public.lead_ai_memory
  WHERE COALESCE(known_facts::text, '') ~* '_opt_[0-9]+';

  RAISE NOTICE 'Backfill complete: fixed(leads=%, mem=%, sessions=%) remaining(leads=%, mem=%, sessions=%)',
    v_leads_fixed, v_mem_fixed, v_sessions_fixed, v_remaining_leads, v_remaining_mem, v_remaining_sessions;
END $$;
