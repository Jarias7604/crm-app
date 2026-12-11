-- =============================================================================
-- MIGRATION: Creative Agent Brand Kit Pronunciation Rules & Tenant Data Hygiene
-- DATE: 2026-12-10
-- PURPOSE (Bloque A - Multiempresa limpio):
--   1) Add `pronunciation_rules` JSONB column (array of { term, spoken } pairs)
--      to `public.creative_agent_brand_kits` so EVERY tenant configures its own
--      brand/domain/acronym phonetics inside its Brand Kit (zero hardcoded
--      brand dictionaries in engine code).
--   2) Move brand-specific pronunciation & metadata of existing client kits
--      into normal `creative_agent_brand_kits` records (additive & idempotent:
--      updates only rows that already exist in this database).
-- =============================================================================

ALTER TABLE public.creative_agent_brand_kits
  ADD COLUMN IF NOT EXISTS pronunciation_rules jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.creative_agent_brand_kits.pronunciation_rules IS
  'Reglas de pronunciación propias de cada marca (arreglo JSON de { "term": "palabra", "spoken": "cómo se dice" }) usadas por TTS y subtítulos karaoke.';

-- Populate normal Brand Kit records for existing client brands ONLY if present
-- (never seeds arbitrary rows into unrelated SaaS tenant workspaces).
DO $$
BEGIN
  IF to_regclass('public.creative_agent_brand_kits') IS NOT NULL THEN
    -- 1) ARIAS ERP
    UPDATE public.creative_agent_brand_kits
    SET
      primary_color = '#BE0429',
      secondary_color = '#24070B',
      accent_color = '#FDF2F3',
      tagline = COALESCE(NULLIF(trim(tagline), ''), 'Control total de ventas, inventario y facturación DTE en tiempo real.'),
      default_cta = COALESCE(NULLIF(trim(default_cta), ''), 'Solicite su demostración'),
      value_props = CASE
        WHEN jsonb_typeof(value_props) = 'array' AND jsonb_array_length(value_props) > 0 THEN value_props
        ELSE '["Facturación DTE al día","Inventario y ventas en tiempo real","Soporte local en El Salvador"]'::jsonb
      END,
      pronunciation_rules = CASE
        WHEN jsonb_typeof(pronunciation_rules) = 'array' AND jsonb_array_length(pronunciation_rules) > 0 THEN pronunciation_rules
        ELSE '[
          {"term":"ARIAS ERP","spoken":"Arias e erre pe"},
          {"term":"DTE","spoken":"de te e"},
          {"term":"POS","spoken":"punto de venta"}
        ]'::jsonb
      END,
      updated_at = now()
    WHERE lower(slug) = 'arias-erp' OR lower(trim(name)) = 'arias erp';

    -- 2) Arias CRM
    UPDATE public.creative_agent_brand_kits
    SET
      pronunciation_rules = CASE
        WHEN jsonb_typeof(pronunciation_rules) = 'array' AND jsonb_array_length(pronunciation_rules) > 0 THEN pronunciation_rules
        ELSE '[
          {"term":"ARIAS CRM","spoken":"Arias ce erre eme"},
          {"term":"Arias CRM","spoken":"Arias ce erre eme"},
          {"term":"ariascrm.com","spoken":"arias ce erre eme punto com"},
          {"term":"CAPI","spoken":"capi"}
        ]'::jsonb
      END,
      updated_at = now()
    WHERE lower(slug) = 'arias-crm' OR lower(trim(name)) = 'arias crm';

    -- 3) SIPLE
    UPDATE public.creative_agent_brand_kits
    SET
      primary_color = '#BE0429',
      secondary_color = '#8A031E',
      accent_color = '#BE0429',
      tagline = COALESCE(NULLIF(trim(tagline), ''), 'Control de lotes, ventas, cobranza y administración para lotificadoras.'),
      default_cta = COALESCE(NULLIF(trim(default_cta), ''), 'Escríbenos LOTES'),
      value_props = CASE
        WHEN jsonb_typeof(value_props) = 'array' AND jsonb_array_length(value_props) > 0 THEN value_props
        ELSE '["Mapa de lotes en vivo","Ventas y administración conectadas","Cobranza y cierre en tiempo real"]'::jsonb
      END,
      pronunciation_rules = CASE
        WHEN jsonb_typeof(pronunciation_rules) = 'array' AND jsonb_array_length(pronunciation_rules) > 0 THEN pronunciation_rules
        ELSE '[
          {"term":"SIPLE","spoken":"Siple"}
        ]'::jsonb
      END,
      updated_at = now()
    WHERE lower(slug) = 'siple' OR lower(trim(name)) = 'siple';

    -- 4) Iclesia / iClesia AI
    UPDATE public.creative_agent_brand_kits
    SET
      primary_color = '#2563EB',
      secondary_color = '#071640',
      accent_color = '#06C7D9',
      tagline = COALESCE(NULLIF(trim(tagline), ''), 'Organice equipos, voluntarios y turnos del domingo en minutos con Iclesia.'),
      value_props = CASE
        WHEN jsonb_typeof(value_props) = 'array' AND jsonb_array_length(value_props) > 0 THEN value_props
        ELSE '["Turnos de voluntarios claros","Confirmaciones automáticas","Domingo sin improvisaciones"]'::jsonb
      END,
      pronunciation_rules = CASE
        WHEN jsonb_typeof(pronunciation_rules) = 'array' AND jsonb_array_length(pronunciation_rules) > 0 THEN pronunciation_rules
        ELSE '[
          {"term":"iclesia.ai","spoken":"Íklesia punto a i"},
          {"term":"iClesia AI","spoken":"Íklesia"},
          {"term":"Iclesia","spoken":"Íklesia"}
        ]'::jsonb
      END,
      updated_at = now()
    WHERE lower(slug) IN ('iclesia', 'iclesia-ai') OR lower(trim(name)) IN ('iclesia', 'iclesia ai');
  END IF;
END $$;
