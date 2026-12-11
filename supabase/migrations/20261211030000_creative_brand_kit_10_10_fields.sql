-- =============================================================================
-- MIGRATION: Creative Agent Brand Kit 10/10 Fields + Vision Cache + Clip Cooldown
-- DATE: 2026-12-11
-- PURPOSE:
--   1) Add generic, 100% multi-tenant Brand Kit fields so NO brand data is ever
--      hardcoded in engine logic:
--        - industry           : primary industry/vertical of this Brand Kit
--        - website_domain     : optional clean domain shown on cover/closing
--        - gradient_end_color : optional 3rd stop for luminous brand gradients
--        - signature_url      : optional graphic signature PNG (ONLY shown if set)
--        - visual_keywords    : optional positive stock search keywords
--        - default_avoid_terms: optional standing visual/copy exclusions
--   2) Create `creative_agent_clip_vision_cache` to cache OpenAI Vision
--      clip/photo verification (max 3 candidates/scene, $0 re-check on cache hit).
--   3) Create `creative_agent_brand_recent_clips` to prevent repeating the same
--      clips across consecutive reels of the same Brand Kit.
--   4) 100% additive & idempotent — zero impact on other CRM modules.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Brand Kit 10/10 Generic Identity Fields
-- -----------------------------------------------------------------------------
ALTER TABLE public.creative_agent_brand_kits
  ADD COLUMN IF NOT EXISTS industry            text  NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS website_domain      text  NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS gradient_end_color  text  NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS signature_url       text,
  ADD COLUMN IF NOT EXISTS visual_keywords     jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS default_avoid_terms jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Allow 'signature' asset kind in `creative_agent_brand_assets`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'creative_agent_brand_assets_asset_kind_check'
      AND conrelid = 'public.creative_agent_brand_assets'::regclass
  ) THEN
    ALTER TABLE public.creative_agent_brand_assets
      DROP CONSTRAINT creative_agent_brand_assets_asset_kind_check;
  END IF;

  ALTER TABLE public.creative_agent_brand_assets
    ADD CONSTRAINT creative_agent_brand_assets_asset_kind_check
    CHECK (asset_kind IN ('photo', 'capture', 'video', 'logo', 'signature', 'voice_preview'));
END $$;

-- -----------------------------------------------------------------------------
-- 2. Vision Verification Cache (reduces Vision API cost to $0 on approved clips)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_clip_vision_cache (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider               text NOT NULL DEFAULT 'pixabay',
  clip_id                text NOT NULL,
  media_type             text NOT NULL CHECK (media_type IN ('video', 'photo')),
  profile_key            text NOT NULL DEFAULT 'default',
  approved               boolean NOT NULL,
  is_real_human          boolean NOT NULL DEFAULT false,
  matches_talent         boolean NOT NULL DEFAULT false,
  matches_action         boolean NOT NULL DEFAULT false,
  has_illustration_hands boolean NOT NULL DEFAULT false,
  reason                 text NOT NULL DEFAULT '',
  thumbnail_url          text,
  model                  text NOT NULL DEFAULT 'gpt-4o-mini',
  estimated_cost_usd     numeric(10, 6) NOT NULL DEFAULT 0,
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, clip_id, media_type, profile_key)
);

CREATE INDEX IF NOT EXISTS idx_creative_clip_vision_cache_lookup
  ON public.creative_agent_clip_vision_cache (provider, clip_id, media_type, profile_key);

ALTER TABLE public.creative_agent_clip_vision_cache ENABLE ROW LEVEL SECURITY;

-- Service-role only (Edge Function & Worker) — zero cross-tenant private data inside clip cache
DROP POLICY IF EXISTS "creative_clip_vision_cache_service_only" ON public.creative_agent_clip_vision_cache;
CREATE POLICY "creative_clip_vision_cache_service_only" ON public.creative_agent_clip_vision_cache
  FOR SELECT TO authenticated
  USING (false);

-- -----------------------------------------------------------------------------
-- 3. Per-Brand-Kit Recent Clip Cooldown (prevents repeating clips across reels)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.creative_agent_brand_recent_clips (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  brand_kit_id  uuid NOT NULL,
  job_id        uuid REFERENCES public.creative_agent_jobs(id) ON DELETE SET NULL,
  provider      text NOT NULL DEFAULT 'pixabay',
  clip_key      text NOT NULL,
  media_type    text NOT NULL DEFAULT 'video' CHECK (media_type IN ('video', 'photo')),
  used_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creative_recent_clips_kit_company_fkey
    FOREIGN KEY (brand_kit_id, company_id)
    REFERENCES public.creative_agent_brand_kits (id, company_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_creative_recent_clips_kit_used
  ON public.creative_agent_brand_recent_clips (company_id, brand_kit_id, used_at DESC);

ALTER TABLE public.creative_agent_brand_recent_clips ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "creative_recent_clips_select_scoped" ON public.creative_agent_brand_recent_clips;
CREATE POLICY "creative_recent_clips_select_scoped" ON public.creative_agent_brand_recent_clips
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR COALESCE(p.is_platform_owner, false) = true
          OR p.company_id = creative_agent_brand_recent_clips.company_id
        )
    )
    AND EXISTS (
      SELECT 1 FROM public.creative_agent_brand_kits bk
      WHERE bk.id = creative_agent_brand_recent_clips.brand_kit_id
        AND bk.company_id = creative_agent_brand_recent_clips.company_id
    )
  );
