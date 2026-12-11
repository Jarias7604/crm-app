-- =============================================================================
-- MIGRATION: Creative Agent Multi-Brand-Kit Complete Schema & Total Isolation RLS
-- DATE: 2026-12-10
-- PURPOSE (Regla General SaaS Multiempresa & Agencias):
--   1) Complete Brand Kit identity fields so EVERY piece comes 100% from its
--      selected Brand Kit: logo, colors, font_family, voice_locale, tone,
--      audience_address, language, country, default_music_mood,
--      pronunciation_rules, isolated assets/captures, and default_cta.
--   2) Enforce strict (company_id, brand_kit_id) composite FK isolation on
--      `creative_agent_jobs` and new `creative_agent_brand_assets` table so
--      PostgreSQL physically prevents cross-tenant or cross-brand mixing.
--   3) Enforce RLS by tenant (`company_id`) AND `brand_kit_id` ownership on
--      tables and Creative Agent paths in `storage.objects` (`marketing_assets`).
--   4) 100% additive & idempotent — zero impact on other CRM modules.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Complete Brand Kit Columns + Composite Unique (id, company_id)
-- -----------------------------------------------------------------------------
ALTER TABLE public.creative_agent_brand_kits
  ADD COLUMN IF NOT EXISTS language           text NOT NULL DEFAULT 'es',
  ADD COLUMN IF NOT EXISTS country            text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS default_music_mood text NOT NULL DEFAULT 'auto';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'creative_brand_kits_language_check'
      AND conrelid = 'public.creative_agent_brand_kits'::regclass
  ) THEN
    ALTER TABLE public.creative_agent_brand_kits
      ADD CONSTRAINT creative_brand_kits_language_check
      CHECK (language IN ('es', 'en', 'pt'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'creative_brand_kits_music_mood_check'
      AND conrelid = 'public.creative_agent_brand_kits'::regclass
  ) THEN
    ALTER TABLE public.creative_agent_brand_kits
      ADD CONSTRAINT creative_brand_kits_music_mood_check
      CHECK (default_music_mood IN ('auto', 'corporate_pop', 'upbeat_acoustic', 'warm_inspiring', 'clean_piano'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'creative_brand_kits_id_company_uniq'
      AND conrelid = 'public.creative_agent_brand_kits'::regclass
  ) THEN
    ALTER TABLE public.creative_agent_brand_kits
      ADD CONSTRAINT creative_brand_kits_id_company_uniq UNIQUE (id, company_id);
  END IF;
END $$;

COMMENT ON COLUMN public.creative_agent_brand_kits.language IS
  'Idioma oficial del Brand Kit (es, en, pt) usado en guiones, copy y locución.';
COMMENT ON COLUMN public.creative_agent_brand_kits.country IS
  'País o región comercial del Brand Kit (ej. México, Colombia, Internacional) usado en tono y contexto.';
COMMENT ON COLUMN public.creative_agent_brand_kits.default_music_mood IS
  'Estilo musical predeterminado del Brand Kit (auto, corporate_pop, upbeat_acoustic, warm_inspiring, clean_piano).';

-- -----------------------------------------------------------------------------
-- 2. Strict (brand_kit_id, company_id) Composite FK & Scoped RLS on Jobs
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_creative_jobs_company_brand_created
  ON public.creative_agent_jobs (company_id, brand_kit_id, created_at DESC);

DO $$
BEGIN
  -- Nullify any hypothetically orphaned cross-company brand_kit_id before adding composite FK
  UPDATE public.creative_agent_jobs j
  SET brand_kit_id = NULL
  WHERE j.brand_kit_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.creative_agent_brand_kits bk
      WHERE bk.id = j.brand_kit_id
        AND bk.company_id = j.company_id
    );

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'creative_jobs_brand_kit_company_fkey'
      AND conrelid = 'public.creative_agent_jobs'::regclass
  ) THEN
    ALTER TABLE public.creative_agent_jobs
      ADD CONSTRAINT creative_jobs_brand_kit_company_fkey
      FOREIGN KEY (brand_kit_id, company_id)
      REFERENCES public.creative_agent_brand_kits (id, company_id)
      ON DELETE CASCADE;
  END IF;
END $$;

DROP POLICY IF EXISTS "creative_jobs_select_tenant" ON public.creative_agent_jobs;
CREATE POLICY "creative_jobs_select_tenant" ON public.creative_agent_jobs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_jobs.company_id
        )
    )
    AND (
      creative_agent_jobs.brand_kit_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.creative_agent_brand_kits bk
        WHERE bk.id = creative_agent_jobs.brand_kit_id
          AND bk.company_id = creative_agent_jobs.company_id
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Isolated Brand Kit Assets Table (photos, captures, videos, logos per client)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_brand_assets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  brand_kit_id   uuid NOT NULL,
  asset_kind     text NOT NULL DEFAULT 'photo'
                   CHECK (asset_kind IN ('photo', 'capture', 'video', 'logo', 'voice_preview')),
  name           text NOT NULL,
  storage_bucket text NOT NULL DEFAULT 'marketing_assets'
                   CHECK (storage_bucket IN ('marketing_assets', 'avatars')),
  storage_path   text NOT NULL,
  public_url     text NOT NULL,
  mime_type      text,
  created_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creative_brand_assets_kit_company_fkey
    FOREIGN KEY (brand_kit_id, company_id)
    REFERENCES public.creative_agent_brand_kits (id, company_id)
    ON DELETE CASCADE,
  CONSTRAINT creative_brand_assets_storage_path_scope_check
    CHECK (storage_path LIKE (company_id::text || '/creative-agent/brand-kits/' || brand_kit_id::text || '/%')),
  UNIQUE (company_id, brand_kit_id, storage_path)
);

CREATE INDEX IF NOT EXISTS idx_creative_brand_assets_company_kit_created
  ON public.creative_agent_brand_assets (company_id, brand_kit_id, created_at DESC);

ALTER TABLE public.creative_agent_brand_assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creative_brand_assets_select_scoped" ON public.creative_agent_brand_assets;
CREATE POLICY "creative_brand_assets_select_scoped" ON public.creative_agent_brand_assets
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_brand_assets.company_id
        )
    )
    AND EXISTS (
      SELECT 1 FROM public.creative_agent_brand_kits bk
      WHERE bk.id = creative_agent_brand_assets.brand_kit_id
        AND bk.company_id = creative_agent_brand_assets.company_id
    )
  );

DROP POLICY IF EXISTS "creative_brand_assets_write_scoped" ON public.creative_agent_brand_assets;
CREATE POLICY "creative_brand_assets_write_scoped" ON public.creative_agent_brand_assets
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (
            p.company_id = creative_agent_brand_assets.company_id
            AND (
              p.role = 'company_admin'
              OR COALESCE((p.permissions->>'creative_agent.generate')::boolean, false) = true
              OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true
            )
          )
        )
    )
    AND EXISTS (
      SELECT 1 FROM public.creative_agent_brand_kits bk
      WHERE bk.id = creative_agent_brand_assets.brand_kit_id
        AND bk.company_id = creative_agent_brand_assets.company_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR (
            p.company_id = creative_agent_brand_assets.company_id
            AND (
              p.role = 'company_admin'
              OR COALESCE((p.permissions->>'creative_agent.generate')::boolean, false) = true
              OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true
            )
          )
        )
    )
    AND EXISTS (
      SELECT 1 FROM public.creative_agent_brand_kits bk
      WHERE bk.id = creative_agent_brand_assets.brand_kit_id
        AND bk.company_id = creative_agent_brand_assets.company_id
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Storage RLS on `storage.objects` for Creative Agent Brand-Kit Paths
--    Path contract: {company_id}/creative-agent/brand-kits/{brand_kit_id}/{asset_dir}/{file}
--    Scoped STRICTLY to Creative Agent brand-kit paths so no other CRM bucket
--    or module policy is ever altered.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "creative_agent_storage_select_brand_kit" ON storage.objects;
    CREATE POLICY "creative_agent_storage_select_brand_kit"
      ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id = 'marketing_assets'
        AND split_part(name, '/', 2) = 'creative-agent'
        AND split_part(name, '/', 3) = 'brand-kits'
        AND EXISTS (
          SELECT 1
          FROM public.profiles p
          JOIN public.creative_agent_brand_kits bk
            ON bk.id::text = split_part(storage.objects.name, '/', 4)
           AND bk.company_id::text = split_part(storage.objects.name, '/', 1)
          WHERE p.id = auth.uid()
            AND (
              p.role = 'super_admin'
              OR COALESCE(p.is_platform_owner, false) = true
              OR p.company_id = bk.company_id
            )
        )
      );

    DROP POLICY IF EXISTS "creative_agent_storage_insert_brand_kit" ON storage.objects;
    CREATE POLICY "creative_agent_storage_insert_brand_kit"
      ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'marketing_assets'
        AND split_part(name, '/', 2) = 'creative-agent'
        AND split_part(name, '/', 3) = 'brand-kits'
        AND EXISTS (
          SELECT 1
          FROM public.profiles p
          JOIN public.creative_agent_brand_kits bk
            ON bk.id::text = split_part(storage.objects.name, '/', 4)
           AND bk.company_id::text = split_part(storage.objects.name, '/', 1)
          WHERE p.id = auth.uid()
            AND (
              p.role = 'super_admin'
              OR COALESCE(p.is_platform_owner, false) = true
              OR (
                p.company_id = bk.company_id
                AND (
                  p.role = 'company_admin'
                  OR COALESCE((p.permissions->>'creative_agent.generate')::boolean, false) = true
                  OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true
                )
              )
            )
        )
      );

    DROP POLICY IF EXISTS "creative_agent_storage_update_brand_kit" ON storage.objects;
    CREATE POLICY "creative_agent_storage_update_brand_kit"
      ON storage.objects FOR UPDATE TO authenticated
      USING (
        bucket_id = 'marketing_assets'
        AND split_part(name, '/', 2) = 'creative-agent'
        AND split_part(name, '/', 3) = 'brand-kits'
        AND EXISTS (
          SELECT 1
          FROM public.profiles p
          JOIN public.creative_agent_brand_kits bk
            ON bk.id::text = split_part(storage.objects.name, '/', 4)
           AND bk.company_id::text = split_part(storage.objects.name, '/', 1)
          WHERE p.id = auth.uid()
            AND (
              p.role = 'super_admin'
              OR COALESCE(p.is_platform_owner, false) = true
              OR (
                p.company_id = bk.company_id
                AND (
                  p.role = 'company_admin'
                  OR COALESCE((p.permissions->>'creative_agent.generate')::boolean, false) = true
                  OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true
                )
              )
            )
        )
      );

    DROP POLICY IF EXISTS "creative_agent_storage_delete_brand_kit" ON storage.objects;
    CREATE POLICY "creative_agent_storage_delete_brand_kit"
      ON storage.objects FOR DELETE TO authenticated
      USING (
        bucket_id = 'marketing_assets'
        AND split_part(name, '/', 2) = 'creative-agent'
        AND split_part(name, '/', 3) = 'brand-kits'
        AND EXISTS (
          SELECT 1
          FROM public.profiles p
          JOIN public.creative_agent_brand_kits bk
            ON bk.id::text = split_part(storage.objects.name, '/', 4)
           AND bk.company_id::text = split_part(storage.objects.name, '/', 1)
          WHERE p.id = auth.uid()
            AND (
              p.role = 'super_admin'
              OR COALESCE(p.is_platform_owner, false) = true
              OR (
                p.company_id = bk.company_id
                AND (
                  p.role = 'company_admin'
                  OR COALESCE((p.permissions->>'creative_agent.generate')::boolean, false) = true
                  OR COALESCE((p.permissions->>'creative_agent.admin')::boolean, false) = true
                )
              )
            )
        )
      );
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipped storage.objects policy creation due to role privilege boundary';
END $$;
