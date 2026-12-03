-- Trigger immediate Meta Ads direct leads sync after deploying option-key translation
-- so active campaigns repair today's & recent leads using live Meta Graph API form labels.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'trigger_meta_crm_direct_leads_sync'
  ) THEN
    PERFORM public.trigger_meta_crm_direct_leads_sync();
    RAISE NOTICE 'Triggered public.trigger_meta_crm_direct_leads_sync() for live Meta form option repair.';
  END IF;
END $$;
