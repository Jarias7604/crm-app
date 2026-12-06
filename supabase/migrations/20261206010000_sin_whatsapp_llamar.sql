-- =============================================================================
-- "Sin WhatsApp – Llamar" (2026-12-06)
-- 1) CRITICAL FIX (additive): allow 'closed_discarded' in lead_qualifier_sessions.status.
--    Since 2026-11-24 the SSOT trigger sync_lead_status_to_whatsapp_tickets() writes
--    'closed_discarded', but the CHECK rejected it, so ANY lead with an active Calificador
--    session could not be saved as Perdido / Erróneo / Cerrado / Cliente.
-- 2) New durable label leads.whatsapp_unreachable_at ("Sin WhatsApp – Llamar").
--    A number without WhatsApp is NOT an erroneous lead: it keeps its stage.
-- 3) Repair chats auto-marked Erróneo by the old exists:false rule while the lead stayed
--    in an early stage (desync Chat ≠ Lead). No history is deleted.
-- =============================================================================

-- 1) Additive CHECK fix (keeps every existing value)
ALTER TABLE public.lead_qualifier_sessions
  DROP CONSTRAINT IF EXISTS lead_qualifier_sessions_status_check;
ALTER TABLE public.lead_qualifier_sessions
  ADD CONSTRAINT lead_qualifier_sessions_status_check
  CHECK (status = ANY (ARRAY[
    'draft_pending'::text, 'active'::text, 'paused'::text, 'handed_off'::text,
    'demo_booked'::text, 'human_takeover'::text, 'closed'::text, 'max_turns'::text,
    'closed_discarded'::text
  ]));

-- 2) Durable "Sin WhatsApp – Llamar" label on the lead
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS whatsapp_unreachable_at timestamptz;

COMMENT ON COLUMN public.leads.whatsapp_unreachable_at IS
  'Set when WhatsApp confirmed (exists:false) the lead phone has no WhatsApp account. UI label: Sin WhatsApp – Llamar. Cleared automatically on a successful WhatsApp delivery.';

-- 3) Repair existing data
CREATE TEMP TABLE _sin_wa ON COMMIT DROP AS
SELECT
  t.id AS ticket_id,
  t.company_id,
  t.lead_id,
  l.status AS lead_status,
  COALESCE(t.metadata->>'whatsapp_jid', t.metadata->>'whatsapp_phone', l.phone, '') AS raw_phone,
  COALESCE(
    (SELECT min(o.created_at) FROM public.whatsapp_outbox o
      WHERE o.ticket_id = t.id AND o.status = 'error' AND o.error ILIKE '%"exists":false%'),
    t.updated_at
  ) AS first_error_at,
  (COALESCE(t.metadata->>'wa_lead_status', '') = 'Erróneo'
    AND (l.id IS NULL OR COALESCE(l.status, '') IN ('', 'Prospecto', 'Llamada fría', 'En Nutrición'))) AS is_desynced
FROM public.tickets t
LEFT JOIN public.leads l ON l.id = t.lead_id
WHERE COALESCE(t.metadata->>'source', '') = 'whatsapp_evolution'
  AND (
    COALESCE(t.metadata->>'wa_delivery_error', '') <> ''
    OR EXISTS (
      SELECT 1 FROM public.whatsapp_outbox o
      WHERE o.ticket_id = t.id AND o.status = 'error' AND o.error ILIKE '%"exists":false%'
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.whatsapp_outbox o2
    WHERE o2.ticket_id = t.id AND o2.status = 'sent' AND o2.wa_message_id IS NOT NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.whatsapp_messages m
    WHERE m.ticket_id = t.id AND m.from_me = false
  );

-- 3a) Visible internal note on the desynced chats (once, never duplicated)
INSERT INTO public.ticket_comments (ticket_id, company_id, author_id, body, is_internal)
SELECT
  s.ticket_id,
  s.company_id,
  NULL,
  'Sistema: WhatsApp confirmó que ' ||
    CASE
      WHEN length(d.digits) = 11 AND left(d.digits, 3) = '503'
        THEN '+503 ' || substr(d.digits, 4, 4) || '-' || substr(d.digits, 8)
      WHEN length(d.digits) = 8 THEN substr(d.digits, 1, 4) || '-' || substr(d.digits, 5)
      WHEN d.digits <> '' THEN '+' || d.digits
      ELSE 'este número'
    END ||
    ' no tiene cuenta. IA pausada. Llamar por teléfono.',
  true
FROM _sin_wa s
CROSS JOIN LATERAL (
  SELECT regexp_replace(split_part(s.raw_phone, '@', 1), '\D', '', 'g') AS digits
) d
WHERE s.is_desynced
  AND NOT EXISTS (
    SELECT 1 FROM public.ticket_comments c
    WHERE c.ticket_id = s.ticket_id AND c.body LIKE 'Sistema: WhatsApp confirmó que %'
  );

-- 3b) Chat metadata: durable flag + Chat = Lead stage (only for auto-Erróneo desyncs)
UPDATE public.tickets t
SET
  metadata = (
    CASE
      WHEN s.is_desynced AND s.lead_status IS NOT NULL AND s.lead_status <> '' THEN
        COALESCE(t.metadata, '{}'::jsonb) || jsonb_build_object('wa_lead_status', s.lead_status)
      WHEN s.is_desynced THEN
        COALESCE(t.metadata, '{}'::jsonb) - 'wa_lead_status'
      ELSE COALESCE(t.metadata, '{}'::jsonb)
    END
  ) || jsonb_build_object(
    'wa_delivery_error', 'Sin cuenta de WhatsApp',
    'wa_no_account', true,
    'wa_no_account_at', COALESCE(t.metadata->>'wa_no_account_at', to_char(s.first_error_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    'ai_qualifier_active', false
  ),
  updated_at = NOW()
FROM _sin_wa s
WHERE t.id = s.ticket_id;

-- 3c) Lead label (stage untouched)
UPDATE public.leads l
SET whatsapp_unreachable_at = s.first_error_at
FROM (
  SELECT lead_id, min(first_error_at) AS first_error_at
  FROM _sin_wa WHERE lead_id IS NOT NULL GROUP BY lead_id
) s
WHERE l.id = s.lead_id
  AND l.whatsapp_unreachable_at IS NULL;

-- 3d) Ari paused for good on those leads (session closed, history kept)
UPDATE public.lead_qualifier_sessions q
SET
  status = 'closed_discarded',
  handoff_reason = COALESCE(q.handoff_reason, 'Número sin cuenta de WhatsApp (exists:false)'),
  handoff_at = COALESCE(q.handoff_at, NOW())
WHERE q.lead_id IN (SELECT lead_id FROM _sin_wa WHERE lead_id IS NOT NULL)
  AND q.status IN ('active', 'draft_pending', 'paused');
