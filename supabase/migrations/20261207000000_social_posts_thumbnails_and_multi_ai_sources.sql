-- =============================================================================
-- ARIAS CRM — Social Planning Video/Reel Thumbnails & Multi-AI SaaS Support
-- Project: crm-app (mtxqqamitglhehaktgxm)
-- Additive & 100% backwards-compatible (zero regressions on existing posts)
-- =============================================================================

ALTER TABLE public.social_posts
    ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;

COMMENT ON COLUMN public.social_posts.thumbnail_url IS
    'Public HTTPS URL of the video/reel cover thumbnail (uploaded in CRM, sent by AI/MCP agents such as Claude/ChatGPT, or auto-captured by Planning on first view).';
