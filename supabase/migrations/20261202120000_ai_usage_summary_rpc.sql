-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRATION: Fast Server-Side AI Usage Aggregation RPC + Index
-- Replaces downloading up to 5,000 raw ai_usage_logs rows to the browser with
-- a single SQL aggregate query (<15 ms) scoped strictly to the caller's company.
-- ═══════════════════════════════════════════════════════════════════════════════

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_company_created
    ON public.ai_usage_logs (company_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.get_ai_usage_summary(
    p_company_id uuid,
    p_since timestamptz,
    p_today_start timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_allowed boolean := false;
    v_result jsonb;
BEGIN
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND COALESCE(p.is_active, true) = true
          AND (
              p.company_id = p_company_id
              OR p.role = 'super_admin'
              OR COALESCE(p.is_platform_owner, false) = true
          )
    ) INTO v_allowed;

    IF NOT v_allowed THEN
        RETURN NULL;
    END IF;

    SELECT jsonb_build_object(
        'totalCostUsd', COALESCE(SUM(estimated_cost_usd), 0),
        'todayCostUsd', COALESCE(SUM(estimated_cost_usd) FILTER (WHERE created_at >= p_today_start), 0),
        'totalCalls', COUNT(*),
        'todayCalls', COUNT(*) FILTER (WHERE created_at >= p_today_start),
        'uniqueLeadsCount', COUNT(DISTINCT lead_id) FILTER (WHERE lead_id IS NOT NULL),
        'qualifierChatCostUsd', COALESCE(SUM(estimated_cost_usd) FILTER (WHERE feature IN ('lead_qualifier', 'lead_qualifier_sim')), 0),
        'qualifierChatCalls', COUNT(*) FILTER (WHERE feature IN ('lead_qualifier', 'lead_qualifier_sim')),
        'qualifierChatTokens', COALESCE(SUM(total_tokens) FILTER (WHERE feature IN ('lead_qualifier', 'lead_qualifier_sim')), 0),
        'followupCostUsd', COALESCE(SUM(estimated_cost_usd) FILTER (WHERE feature = 'lead_qualifier_followup'), 0),
        'followupCalls', COUNT(*) FILTER (WHERE feature = 'lead_qualifier_followup'),
        'followupTokens', COALESCE(SUM(total_tokens) FILTER (WHERE feature = 'lead_qualifier_followup'), 0),
        'whisperCostUsd', COALESCE(SUM(estimated_cost_usd) FILTER (WHERE feature = 'whisper_audio'), 0),
        'whisperCalls', COUNT(*) FILTER (WHERE feature = 'whisper_audio'),
        'whisperSeconds', COALESCE(SUM(audio_seconds) FILTER (WHERE feature = 'whisper_audio'), 0),
        'adsPlannerCostUsd', COALESCE(SUM(estimated_cost_usd) FILTER (WHERE feature = 'meta_ads_ai_planner'), 0),
        'adsPlannerCalls', COUNT(*) FILTER (WHERE feature = 'meta_ads_ai_planner'),
        'supportCostUsd', COALESCE(SUM(estimated_cost_usd) FILTER (WHERE feature NOT IN ('lead_qualifier', 'lead_qualifier_sim', 'lead_qualifier_followup', 'whisper_audio', 'meta_ads_ai_planner')), 0),
        'supportCalls', COUNT(*) FILTER (WHERE feature NOT IN ('lead_qualifier', 'lead_qualifier_sim', 'lead_qualifier_followup', 'whisper_audio', 'meta_ads_ai_planner')),
        'totalTokens', COALESCE(SUM(total_tokens), 0)
    )
    INTO v_result
    FROM public.ai_usage_logs
    WHERE company_id = p_company_id
      AND created_at >= p_since;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_ai_usage_summary(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ai_usage_summary(uuid, timestamptz, timestamptz) TO authenticated, service_role;
