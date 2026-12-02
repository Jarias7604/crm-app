-- ═══════════════════════════════════════════════════════════════════════════════
-- HOTFIX: Remove Redundant Single-Column FKs Causing PostgREST PGRST201 Embed Error
-- Background:
--   Migration 20261202100000 added composite multi-tenant FKs:
--     - client_portal_users_company_account_fkey (company_id, portal_account_id)
--     - client_requests_company_account_fkey     (company_id, portal_account_id)
--     - client_request_comments_company_request_fkey (company_id, request_id)
--   Keeping the legacy single-column FKs alongside them caused PostgREST to report
--   "Could not embed because more than one relationship was found".
-- Fix:
--   Drop the 3 redundant single-column FKs (the composite FKs strictly supersede
--   them with identical ON DELETE CASCADE + multi-tenant company_id enforcement)
--   and reload PostgREST's schema cache immediately.
-- ═══════════════════════════════════════════════════════════════════════════════

ALTER TABLE public.client_portal_users
    DROP CONSTRAINT IF EXISTS client_portal_users_portal_account_id_fkey;

ALTER TABLE public.client_requests
    DROP CONSTRAINT IF EXISTS client_requests_portal_account_id_fkey;

ALTER TABLE public.client_request_comments
    DROP CONSTRAINT IF EXISTS client_request_comments_request_id_fkey;

NOTIFY pgrst, 'reload schema';
