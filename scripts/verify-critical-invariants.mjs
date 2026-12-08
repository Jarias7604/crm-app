import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.resolve(rel), 'utf8');

test('Invariant 1: supabase/config.toml keeps verify_jwt = false for all webhook/cron/portal Edge Functions', () => {
  const cfg = read('supabase/config.toml');
  const requiredNoJwt = [
    'google-calendar-sync',
    'evolution-whatsapp-webhook',
    'google-sheets-lead-intake',
    'lead-qualifier-engine',
    'arias-social-bridge',
    'meta-ads-insights',
    'client-requests-portal',
    'meta-webhook',
    'mfa-management',
    'support-group-ai',
    'whatsapp-embedded-signup',
    'admin-reset-password',
    'whatsapp-tenant-qr',
  ];
  for (const fn of requiredNoJwt) {
    // Strictly single-section regex ([^[]*) so it can NEVER cross into the next [functions.*] block
    const rx = new RegExp(`\\[functions\\.${fn}\\][^\\[]*?verify_jwt\\s*=\\s*false`, 'm');
    assert.match(cfg, rx, `Missing [functions.${fn}] verify_jwt = false in supabase/config.toml`);
  }
});

test('Invariant 2: WhatsApp Evolution bridge enforces anti-ban pacing (<=5 batch, >=5s sleep) and NEVER forces ?number= on silent auto-heals', () => {
  const bridge = read('supabase/functions/evolution-whatsapp-webhook/bridge.ts');
  const bridgeSafety = read('supabase/functions/evolution-whatsapp-webhook/bridgeSafety.ts');
  const webhookIdx = read('supabase/functions/evolution-whatsapp-webhook/index.ts');

  const batchMatch = bridgeSafety.match(/OUTBOX_MAX_BATCH_PER_POLL\s*=\s*(\d+)/);
  const sleepMatch = bridgeSafety.match(/OUTBOX_PACE_SLEEP_SECONDS\s*=\s*(\d+)/);
  assert.ok(batchMatch && Number(batchMatch[1]) <= 5, 'OUTBOX_MAX_BATCH_PER_POLL must be <= 5');
  assert.ok(sleepMatch && Number(sleepMatch[1]) >= 5, 'OUTBOX_PACE_SLEEP_SECONDS must be >= 5');

  assert.ok(bridge.includes('shouldDrainOutboxNow('), 'bridge.ts must guard outbox draining with shouldDrainOutboxNow');
  assert.ok(bridge.includes('OUTBOX_MAX_BATCH_PER_POLL'), 'bridge.ts must cap outbox batch with OUTBOX_MAX_BATCH_PER_POLL');
  assert.ok(bridge.includes('sleep ${OUTBOX_PACE_SLEEP_SECONDS}'), 'bridge.ts must pace outbox sends with sleep');
  assert.ok(bridge.includes('buildEvoConnectUrl('), 'bridge.ts must construct connect URL via buildEvoConnectUrl');
  assert.equal(
    bridge.includes("const connectQs = pairingPhone ? `?number=${pairingPhone}` : '';"),
    false,
    'bridge.ts must NEVER unconditionally append ?number= to /instance/connect',
  );

  assert.ok(
    webhookIdx.includes('evaluateWatchdogHealDecision('),
    'evolution-whatsapp-webhook/index.ts must delegate watchdog decisions to evaluateWatchdogHealDecision',
  );
  const wdStart = webhookIdx.indexOf('async function handleWatchdogCheck(');
  const wdEnd = webhookIdx.indexOf('function capExternalReadBy(');
  assert.ok(wdStart > 0 && wdEnd > wdStart);
  const wdBody = webhookIdx.slice(wdStart, wdEnd);
  assert.equal(
    wdBody.includes("'restart_and_catchup'"),
    false,
    'handleWatchdogCheck must NEVER trigger restart_and_catchup directly',
  );
});

test('Invariant 3: Lead Qualifier silent follow-ups require authenticated cron secret, check WhatsApp health, and respect Anti-Ban caps', () => {
  const qualIdx = read('supabase/functions/lead-qualifier-engine/index.ts');
  const qualHelpers = read('supabase/functions/lead-qualifier-engine/helpers.ts');

  const runCapMatch = qualHelpers.match(/SILENT_FOLLOWUP_MAX_PER_RUN\s*=\s*(\d+)/);
  const hrCapMatch = qualHelpers.match(/SILENT_FOLLOWUP_MAX_OUTBOX_PER_HOUR\s*=\s*(\d+)/);
  const dayCapMatch = qualHelpers.match(/SILENT_FOLLOWUP_MAX_OUTBOX_PER_DAY\s*=\s*(\d+)/);
  assert.ok(runCapMatch && Number(runCapMatch[1]) <= 4, 'SILENT_FOLLOWUP_MAX_PER_RUN must be <= 4');
  assert.ok(hrCapMatch && Number(hrCapMatch[1]) <= 18, 'SILENT_FOLLOWUP_MAX_OUTBOX_PER_HOUR must be <= 18');
  assert.ok(dayCapMatch && Number(dayCapMatch[1]) <= 55, 'SILENT_FOLLOWUP_MAX_OUTBOX_PER_DAY must be <= 55');

  assert.ok(qualIdx.includes('isValidQualifierCronRequest('), 'lead-qualifier-engine must authenticate cron via x-cron-secret');
  assert.equal(
    qualIdx.includes('const isCronSweep = !rawAuth'),
    false,
    'lead-qualifier-engine must NOT allow unauthenticated run_silent_followups triggers',
  );
  assert.equal(
    qualIdx.includes('if (anonKey && bearer === anonKey)'),
    false,
    'lead-qualifier-engine must NOT accept public SUPABASE_ANON_KEY as cron auth',
  );
  assert.ok(qualIdx.includes('evaluateFollowupAntiBanGate('), 'run_silent_followups must check evaluateFollowupAntiBanGate');
  assert.ok(qualIdx.includes('resolveWaSessionStateFromBridge('), 'run_silent_followups must read WhatsApp bridge state');
  assert.equal(
    qualIdx.includes('if (sentCount >= 25) break;'),
    false,
    'run_silent_followups must NOT allow 25-message cold bursts',
  );
});

test('Invariant 4: Meta Ads Edge Function enforces cron secret, centralized Admin RBAC, SSRF guard, and fail-closed IDOR checks', () => {
  const metaIdx = read('supabase/functions/meta-ads-insights/index.ts');
  assert.ok(metaIdx.includes('isValidCronRequest('), 'meta-ads-insights must verify x-cron-secret on cron actions');
  assert.ok(metaIdx.includes('ADMIN_ONLY_META_ACTIONS'), 'meta-ads-insights must enforce centralized ADMIN_ONLY_META_ACTIONS');
  assert.ok(metaIdx.includes('isSafeImageFetchUrl('), 'meta-ads-insights must block SSRF in uploadImageToMetaHash');
  assert.equal(
    metaIdx.includes('if (ownerAccId && ownerAccId !== activeAcc.account_id)'),
    false,
    'meta-ads-insights anti-IDOR checks must fail CLOSED (!ownerAccId || ...), never fail open',
  );
  for (const writeAction of [
    "action === 'toggle_campaign_status'",
    "action === 'toggle_entity_status'",
    "action === 'update_entity_budget'",
    "action === 'save_guardrail_rule'",
    "action === 'apply_recommendation'",
    "action === 'restore_recommendation'",
    "action === 'list_capi_datasets'",
    "action === 'create_capi_dataset'",
    "action === 'save_capi_config'",
    "action === 'send_capi_test_event'",
    "action === 'backfill_capi_events'",
    "action === 'dispatch_capi_queue_now'",
  ]) {
    const pos = metaIdx.indexOf(writeAction);
    assert.ok(pos > 0, `Missing handler for ${writeAction}`);
    const slice = metaIdx.slice(pos, pos + 350);
    assert.ok(
      slice.includes('if (!auth.canManageMetaAds) return forbiddenNonAdmin();'),
      `${writeAction} must enforce Admin RBAC`,
    );
  }

  // Multi-tenant Meta CAPI cron secret & token isolation invariants
  assert.ok(
    metaIdx.includes("action === 'cron_dispatch_meta_capi'"),
    'meta-ads-insights must expose cron_dispatch_meta_capi gated by x-cron-secret',
  );
  const capiMigration = read('supabase/migrations/20261204010000_meta_capi_crm_saas.sql');
  assert.ok(
    capiMigration.includes('REVOKE ALL ON public.meta_capi_configs FROM PUBLIC, anon, authenticated'),
    'meta_capi_configs must revoke all browser/PostgREST access so optional CAPI tokens never leak',
  );
  assert.ok(
    capiMigration.includes('EXCEPTION WHEN OTHERS THEN'),
    'enqueue_meta_capi_lead_event trigger must catch exceptions so CAPI can NEVER block lead saves',
  );

  // PostgrestBuilder is a PromiseLike with .then() only — calling .catch() directly throws TypeError at runtime
  assert.equal(
    /\.from\('meta_ads_insights_cache'\)[\s\S]{0,400}?\.catch\(/.test(metaIdx),
    false,
    'meta-ads-insights must use try/catch (not .catch()) around PostgrestBuilder calls',
  );
});

test('Invariant 5: Critical security protocols and AGENTS.md remain intact', () => {
  for (const p of [
    '.agent/PROTECTION_PROTOCOL.md',
    '.agent/workflows/BLOQUEO_DE_SEGURIDAD.md',
    'AGENTS.md',
  ]) {
    assert.ok(fs.existsSync(path.resolve(p)), `Critical protection file missing: ${p}`);
    assert.ok(read(p).trim().length > 100, `Critical protection file unexpectedly truncated: ${p}`);
  }
});

test('Invariant 6: Unified WhatsApp Anti-Ban Semáforo is enforced on server & UI (8/h team · 4/h AI · 45s+ pacing)', () => {
  const webhookIdx = read('supabase/functions/evolution-whatsapp-webhook/index.ts');
  const modal = read('src/components/leads/WhatsAppReactivationModal.tsx');
  const qualUi = read('src/pages/marketing/LeadQualifierConfig.tsx');

  assert.ok(webhookIdx.includes("'reactivation_quota_status'"), 'evolution-whatsapp-webhook must expose reactivation_quota_status');
  assert.ok(webhookIdx.includes('evaluateReactivationQuota('), 'send_reactivation must enforce evaluateReactivationQuota');
  assert.ok(modal.includes('WhatsAppAntiBanQuotaBanner'), 'WhatsAppReactivationModal must render WhatsAppAntiBanQuotaBanner');
  assert.ok(modal.includes('resolveCompanySignatureName('), 'WhatsAppReactivationModal must sanitize generic company names like General');
  assert.ok(modal.includes('buildVariedReactivationMessage('), 'WhatsAppReactivationModal must apply anti-spam message variation');
  assert.equal(modal.includes('setBatchLimit(0)'), false, 'WhatsAppReactivationModal must NOT allow unlimited "Ver todos" batch bypass');
  assert.ok(qualUi.includes('WhatsAppAntiBanQuotaBanner'), 'LeadQualifierConfig must display the shared Anti-Ban Semáforo monitor');
});

test('Invariant 7: External Client Portal NEVER flashes OAuth HTML text, CRM sidebar skeleton, or OTP login on F5 reload', () => {
  const indexHtml = read('index.html');
  const appSrc = read('src/App.tsx');
  const portalSrc = read('src/pages/portal/ClientRequestsPortal.tsx');
  const skeletonSrc = read('src/components/portal/PortalBoardSkeleton.tsx');
  const serviceSrc = read('src/services/clientRequests.ts');

  // 1. Pre-React <head> guard in index.html must hide #oauth-static-fallback BEFORE <body> parses
  const headEnd = indexHtml.indexOf('</head>');
  assert.ok(headEnd > 0, 'index.html missing </head>');
  const headSection = indexHtml.slice(0, headEnd);
  assert.match(
    headSection,
    /html\.js-enabled\s+#oauth-static-fallback\s*\{\s*display:\s*none\s*!important;/,
    'index.html <head> must synchronously hide #oauth-static-fallback when js-enabled is set',
  );
  assert.ok(
    headSection.includes("classList.add('js-enabled')"),
    'index.html <head> must synchronously add js-enabled before <body> renders',
  );
  assert.ok(
    headSection.includes('/portal/solicitudes/') && headSection.includes("classList.add('portal-boot')"),
    'index.html <head> must apply portal-boot canvas immediately for /portal/solicitudes/*',
  );
  // Preserve semantic crawler fallback for non-JS Google/Meta OAuth verification bots
  const bodySection = indexHtml.slice(headEnd);
  assert.ok(bodySection.includes('id="oauth-static-fallback"'), 'index.html must keep #oauth-static-fallback on <main>');
  assert.ok(bodySection.includes('href="/privacy"') && bodySection.includes('href="/terms"'), 'index.html must keep OAuth Privacy/Terms links');

  // 2. App.tsx Suspense must be route-aware (NEVER flash CRM PageSkeleton sidebar on /portal/solicitudes/*)
  assert.equal(
    appSrc.includes('<Suspense fallback={<PageSkeleton />}>'),
    false,
    'App.tsx must NOT use unconditional <PageSkeleton /> fallback (flashes CRM sidebar on external client portals)',
  );
  assert.ok(appSrc.includes('<Suspense fallback={<RouteSuspenseFallback />}>'), 'App.tsx must use <RouteSuspenseFallback />');
  assert.ok(appSrc.includes("pathname.startsWith('/portal/solicitudes/')"), 'RouteSuspenseFallback must handle /portal/solicitudes/*');
  assert.ok(appSrc.includes('<PortalBoardSkeleton />'), 'RouteSuspenseFallback must render <PortalBoardSkeleton /> for active sessions');

  // Session key prefix must stay in sync between App.tsx and externalPortalService
  assert.ok(
    serviceSrc.includes('arias_client_req_session_') && appSrc.includes('arias_client_req_session_'),
    'Session storage key prefix (arias_client_req_session_) must match between App.tsx and services/clientRequests.ts',
  );

  // 3. Shared PortalBoardSkeleton must not flash transient loading text or internal CRM branding
  assert.equal(/Cargando tus solicitudes/i.test(skeletonSrc), false, 'PortalBoardSkeleton must not flash loading text');
  assert.equal(/Arias CRM/i.test(skeletonSrc), false, 'PortalBoardSkeleton must not flash internal CRM branding');

  // 4. ClientRequestsPortal must resolve viewState and render restoring_session/session_error BEFORE login
  assert.ok(portalSrc.includes('resolvePortalViewState('), 'ClientRequestsPortal must use resolvePortalViewState');
  assert.ok(portalSrc.includes('boardReqSeqRef'), 'ClientRequestsPortal must guard loadBoard against stale out-of-order responses');
  const restoringPos = portalSrc.indexOf("viewState === 'restoring_session'");
  const sessionErrPos = portalSrc.indexOf("viewState === 'session_error'");
  const loginPos = portalSrc.indexOf("viewState === 'login'");
  assert.ok(restoringPos > 0 && sessionErrPos > 0 && loginPos > 0, 'ClientRequestsPortal missing explicit viewState branches');
  assert.ok(restoringPos < loginPos, 'restoring_session branch MUST precede OTP login screen to prevent F5 login flash');
  assert.ok(sessionErrPos < loginPos, 'session_error branch MUST precede OTP login screen so transient errors do not flash login');
});

test('Invariant 8: Enterprise 2FA/MFA SaaS module enforces zero-exposure recovery hashes, tenant-isolated Admin RBAC, anti-bypass ProtectedRoute, and zero-regression defaults', () => {
  const migration = read('supabase/migrations/20261204120000_enterprise_mfa_2fa_system.sql');
  const fnIdx = read('supabase/functions/mfa-management/index.ts');
  const protectedRoute = read('src/components/ProtectedRoute.tsx');
  const loginSrc = read('src/pages/Login.tsx');

  // 1. Zero-regression defaults & zero-exposure locks in SQL
  assert.ok(
    migration.includes("mfa_addon_enabled boolean NOT NULL DEFAULT false"),
    'companies.mfa_addon_enabled must default to false (zero regression for existing tenants)',
  );
  assert.ok(
    migration.includes("mfa_policy text NOT NULL DEFAULT 'off'"),
    "companies.mfa_policy must default to 'off' (zero lockout for existing tenants)",
  );
  assert.ok(
    migration.includes('REVOKE ALL ON public.user_mfa_recovery_codes FROM PUBLIC, anon, authenticated'),
    'user_mfa_recovery_codes must revoke all browser/PostgREST access so salted hashes never leak',
  );
  assert.ok(
    migration.includes('REVOKE ALL ON public.user_mfa_recovery_attempts FROM PUBLIC, anon, authenticated'),
    'user_mfa_recovery_attempts must revoke all browser/PostgREST access',
  );
  assert.ok(
    migration.includes('EXCEPTION WHEN OTHERS THEN'),
    'is_mfa_satisfied_for_company() must fail safely without breaking unrelated queries',
  );

  // 2. Edge Function JWT validation, rate-limit, constant-time compare, and strict RBAC
  assert.ok(fnIdx.includes('callerClient.auth.getUser()'), 'mfa-management must validate Supabase JWT via getUser()');
  assert.ok(fnIdx.includes('canAdminResetTargetMfa('), 'admin_reset_user_mfa must enforce tenant-isolated RBAC');
  assert.ok(fnIdx.includes('validateCompanyPolicyUpdate('), 'update_company_mfa_policy must validate RBAC & add-on');
  assert.ok(fnIdx.includes('evaluateRecoveryRateLimit('), 'consume_recovery_code must enforce anti-bruteforce rate limit');
  assert.ok(fnIdx.includes('constantTimeEqual('), 'consume_recovery_code must compare hashes in constant time');
  const togglePos = fnIdx.indexOf('action === "toggle_company_mfa_addon"');
  assert.ok(togglePos > 0, 'mfa-management must implement toggle_company_mfa_addon');
  assert.ok(
    fnIdx.slice(togglePos, togglePos + 300).includes('if (!callerIsSuper)'),
    'toggle_company_mfa_addon must be restricted strictly to Super Admin',
  );

  // 3. Anti-bypass guard in ProtectedRoute & 2-step flow in Login
  const verifyPos = protectedRoute.indexOf('mfaState.mustVerifyMfa');
  const enrollPos = protectedRoute.indexOf('mfaState.mustEnrollMfa');
  const outletPos = protectedRoute.indexOf('<Outlet />');
  assert.ok(verifyPos > 0 && enrollPos > 0 && outletPos > 0, 'ProtectedRoute must guard both mustVerifyMfa and mustEnrollMfa');
  assert.ok(verifyPos < outletPos && enrollPos < outletPos, 'MFA gates MUST execute before rendering <Outlet />');
  assert.ok(loginSrc.includes('<MfaChallengePanel'), 'Login.tsx must render MfaChallengePanel for step-2 AAL2 verification');
});

test('Invariant 9: Google Calendar team editing targets owner integration, enforces tenant RBAC, uses PATCH (never PUT), and avoids local-timezone hour drift', () => {
  const edgeSrc = read('supabase/functions/google-calendar-sync/index.ts');
  const modalSrc = read('src/components/GoogleMeetScheduler.tsx');
  const calSrc = read('src/pages/Calendar.tsx');

  assert.ok(edgeSrc.includes('_integrationId: integration.id'), 'google-calendar-sync must tag _integrationId on fetched events');
  assert.ok(edgeSrc.includes('canCallerManageCalendarIntegration('), 'update_event must enforce multi-tenant RBAC');
  assert.ok(edgeSrc.includes("method: 'PATCH'"), 'update_event must use PATCH so Google Meet conferenceData is preserved');
  assert.equal(edgeSrc.includes("method: 'PUT'"), false, 'update_event must NEVER use PUT');
  assert.ok(calSrc.includes('pickPreferredGoogleEventCopy('), 'Calendar.tsx must prefer organizer copy when deduplicating team events');
  assert.ok(modalSrc.includes('resolveEventEditTarget('), 'GoogleMeetScheduler must resolve owner integration on edit');
  assert.ok(modalSrc.includes('getDateAndTimeInZone('), 'GoogleMeetScheduler must project edit time in selected timezone');
  assert.equal(
    modalSrc.includes("format(new Date(initialEvent.date), 'HH:mm')"),
    false,
    'GoogleMeetScheduler must NEVER initialize edit startTime using browser local timezone',
  );
});

test('Invariant 10: Hidden financing breakdown consolidates penny-exact across all 5 quote surfaces + PDF, and Leads table displays sortable Próximo Seguimiento', () => {
  for (const rel of [
    'src/pages/CotizadorPro.tsx',
    'src/pages/CotizacionDetalle.tsx',
    'src/pages/PublicQuoteView.tsx',
    'src/pages/CotizacionesMobileView.tsx',
    'src/services/pdfService.ts',
  ]) {
    const src = read(rel);
    assert.ok(src.includes('buildPlanBreakdownDisplay('), `${rel} must delegate financing visibility/consolidation to buildPlanBreakdownDisplay`);
  }
  const pdfSrc = read('src/services/pdfService.ts');
  assert.ok(pdfSrc.includes('show_financing_breakdown'), 'pdfService.ts must load payment_settings.show_financing_breakdown');
  assert.ok(pdfSrc.includes('show_breakdown'), 'pdfService.ts must load financing_plans.show_breakdown');
  const finRulesSrc = read('src/pages/admin/FinancialRules.tsx');
  assert.ok(finRulesSrc.includes('shouldShowFinancingBreakdown('), 'FinancialRules.tsx must reflect consolidated financing visibility on plan cards');

  const leadsSrc = read('src/pages/Leads.tsx');
  const tableSrc = read('src/components/leads/LeadTable.tsx');
  assert.ok(leadsSrc.includes("id: 'next_followup_date'"), 'Leads.tsx must include next_followup_date column');
  assert.ok(leadsSrc.includes('compareLeadFollowUpDates('), 'Leads.tsx must sort next_followup_date pushing empty/terminal rows to the bottom');
  assert.ok(tableSrc.includes('formatNextFollowUpDisplay('), 'LeadTable.tsx must render Próximo Seguimiento with timezone + terminal guards');
});

test('Invariant 11: Blind Anti-Duplicates Radar, Global Portfolio Search, and Atomic Admin Lead Merge remain enforced', () => {
  const sql = read('supabase/migrations/20261205000000_lead_blind_dedupe_and_merge.sql');
  const createModalSrc = read('src/components/CreateLeadFullscreen.tsx');
  const leadsSrc = read('src/pages/Leads.tsx');
  const toolbarSrc = read('src/components/leads/LeadToolbar.tsx');
  const managerSrc = read('src/components/leads/DuplicateLeadsManagerModal.tsx');

  // SQL RPCs + tenant isolation + dynamic FK merge
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.check_lead_duplicates_global'), 'Missing check_lead_duplicates_global RPC');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.search_leads_blind_global'), 'Missing search_leads_blind_global RPC');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.request_lead_transfer'), 'Missing request_lead_transfer RPC');
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.merge_duplicate_leads'), 'Missing merge_duplicate_leads RPC');
  assert.ok(sql.includes('EXCEPTION WHEN unique_violation THEN'), 'merge_duplicate_leads must preserve unique-violation row-by-row fallback');
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.merge_duplicate_leads(uuid, uuid, jsonb) FROM PUBLIC, anon'), 'merge_duplicate_leads must revoke PUBLIC/anon');

  // Pilar 1: Create modal live radar + defense-in-depth submit guard
  assert.ok(createModalSrc.includes('leadDedupeService.checkDuplicatesGlobal('), 'CreateLeadFullscreen must run real-time global dedupe radar');
  assert.ok(createModalSrc.includes('evaluateDuplicateGuard('), 'CreateLeadFullscreen must evaluate duplicate guard policy');
  assert.ok(createModalSrc.includes('leadDedupeService.requestLeadTransfer('), 'CreateLeadFullscreen must allow 1-click transfer request');
  assert.ok(leadsSrc.includes('leadDedupeService.checkDuplicatesGlobal('), 'Leads.tsx handleSubmit must run defense-in-depth duplicate check');

  // Pilar 2: Blind global search for restricted reps
  assert.ok(leadsSrc.includes('leadDedupeService.searchBlindGlobal('), 'Leads.tsx must run blind global search when !canViewAllLeads');
  assert.ok(leadsSrc.includes('blind-global-search-banner'), 'Leads.tsx must render "Existe en otra cartera" banner');

  // Pilar 3: Admin Duplicate Detector & Atomic Merge modal
  const sql2 = read('supabase/migrations/20261205010000_lead_merge_smart_followup_and_owner.sql');
  const dedupeUtilSrc = read('src/utils/leadDedupe.ts');
  assert.ok(toolbarSrc.includes('onOpenDuplicates'), 'LeadToolbar must surface Admin Duplicados button');
  assert.ok(managerSrc.includes('leadDedupeService.mergeDuplicateLeads('), 'DuplicateLeadsManagerModal must invoke atomic merge RPC');
  assert.ok(managerSrc.includes('leadDedupeService.updateCompanyDuplicatePolicy('), 'DuplicateLeadsManagerModal must allow toggling SaaS duplicate_policy');
  assert.ok(managerSrc.includes('duplicate-search-input'), 'DuplicateLeadsManagerModal must include instant search across duplicate groups');
  assert.ok(managerSrc.includes('merge-final-owner-select'), 'DuplicateLeadsManagerModal must allow selecting final owner in 1 click before merge');
  assert.ok(dedupeUtilSrc.includes('leadsByCompany'), 'groupDuplicateLeads must strictly partition clusters by company_id');
  assert.ok(sql2.includes('reassign_pending_followups'), 'merge_duplicate_leads v2 must support reassigning pending follow-ups to final owner');
  assert.ok(sql2.includes('ORDER BY f.date::timestamptz ASC'), 'merge_duplicate_leads v2 must recalculate next_followup_date to soonest upcoming follow-up');
});

test('Invariant 12: Lead Discovery toolbar preserves Lean single-line hierarchy (Tools popover + Más filtros popover + zero feature loss)', () => {
  const toolbarSrc = read('src/components/leads/LeadToolbar.tsx');
  assert.ok(toolbarSrc.includes('data-testid="leads-lean-header"'), 'LeadToolbar must render Lean header container');
  assert.ok(toolbarSrc.includes('data-testid="leads-tools-menu-btn"'), 'LeadToolbar must consolidate infrequent tools inside Herramientas popover');
  assert.ok(toolbarSrc.includes('data-testid="leads-more-filters-btn"'), 'LeadToolbar must consolidate occasional filters inside Más filtros popover');
  assert.ok(toolbarSrc.includes('exportLeadsExcel('), 'Lean Tools menu must keep Excel export intact');
  assert.ok(toolbarSrc.includes('handleImportCSV'), 'Lean Tools menu must keep CSV/Excel import intact');
  assert.ok(toolbarSrc.includes('/leads/calificador-ia'), 'Lean Tools menu must keep Calificador IA link intact');
  assert.ok(toolbarSrc.includes('onOpenIntakeSettings'), 'Lean Tools menu must keep Campos Excel settings intact');
});

test('Invariant 13: Toolbar popovers strictly outrank table/KPI layers (zero Columnas/card overlap) and Leads view switching stays windowed & memoized', () => {
  const toolbarSrc = read('src/components/leads/LeadToolbar.tsx');
  const leadsSrc = read('src/pages/Leads.tsx');
  const kanbanSrc = read('src/components/LeadKanban.tsx');
  const tableSrc = read('src/components/leads/LeadTable.tsx');
  const gridSrc = read('src/components/leads/LeadGrid.tsx');
  const barSrc = read('src/components/leads/PipelineIntelligenceBar.tsx');
  const cotizSrc = read('src/pages/Cotizaciones.tsx');

  // Z-index hierarchy guards
  assert.ok(toolbarSrc.includes('data-testid="leads-date-range-popover"') && toolbarSrc.includes('z-[80]'), 'LeadToolbar date-range and menu popovers must render at z-[80]');
  assert.ok(leadsSrc.includes('data-testid="leads-columns-pill" className="absolute top-2.5 right-3 z-20"'), 'Leads Columnas pill must stay at z-20 strictly below toolbar popovers');
  assert.equal(cotizSrc.includes('z-[101]'), false, 'Cotizaciones KPI cards must NEVER sit at z-[101] above the Período date-range popover');
  assert.ok(cotizSrc.includes('data-testid="cotizaciones-date-range-popover"'), 'Cotizaciones date-range popover must render at z-[80]');

  // View-switch performance guards (no 1s freeze on 2,300+ leads)
  assert.ok(kanbanSrc.includes('KANBAN_INITIAL_LIMIT') && kanbanSrc.includes('React.memo('), 'LeadKanban must window cards per column and memoize');
  assert.ok(tableSrc.includes('React.memo(') && tableSrc.includes('teamMemberById'), 'LeadTable must memoize and use O(1) lookup maps');
  assert.ok(gridSrc.includes('React.memo(') && !gridSrc.includes('duration-500'), 'LeadGrid must memoize and avoid 500ms artificial view-switch fade');
  assert.ok(barSrc.includes('React.memo('), 'PipelineIntelligenceBar must memoize across view switches');
  assert.ok(leadsSrc.includes('pipelineViewCounts') && leadsSrc.includes('visibleColumnOrder') && leadsSrc.includes('isDesktop'), 'Leads.tsx must memoize counts/columns and avoid mounting hidden mobile/desktop duplicates');
});

test('Invariant 14: Support Group AI SaaS keeps strict multi-tenant RLS, OFF default, cron secret, Admin RBAC, and Web Audio dispatch alarm', () => {
  const sql = read('supabase/migrations/20261205220000_support_group_ai_saas.sql');
  const fnIdx = read('supabase/functions/support-group-ai/index.ts');
  const circles = read('src/pages/support/SupportChatCircles.tsx');

  assert.ok(sql.includes("mode text NOT NULL DEFAULT 'off'"), 'support_ai_configs must default to mode OFF for new tenants');
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'), 'Support Group AI tables must enable RLS');
  assert.ok(sql.includes('verify_support_group_ai_cron_secret'), 'Migration must create service_role-only cron verifier RPC');
  assert.ok(fnIdx.includes('isValidSupportAiCronRequest('), 'support-group-ai cron_sweep must verify x-cron-secret');
  assert.ok(fnIdx.includes('evaluateSupportConfidenceGate('), 'support-group-ai must enforce deterministic confidence gate');
  assert.ok(circles.includes('Asistente IA Soporte'), 'SupportChatCircles must render Admin Asistente IA Soporte button');
  assert.ok(circles.includes('SupportAiCopilotBanner'), 'SupportChatCircles must render inline Copilot/Escalation banner');
  assert.ok(circles.includes('SaveSolutionModal'), 'SupportChatCircles must render 1-click SaveSolutionModal');
  // Stacking-context regression guard:
  //   - Top header sits at lg:relative lg:z-[40] (above chat list z-[30] & chat pane z-[20],
  //     strictly BELOW desktop Sidebar z-50 so the collapse '<' button & tooltips are NEVER clipped).
  //   - Alertas popover renders via createPortal(..., document.body) at z-[210] so it is never trapped
  //     inside the header stacking context and floats cleanly above Sidebar, header, and chat panes.
  assert.ok(
    circles.includes('data-testid="support-chat-header"') && circles.includes('lg:relative lg:z-[40]'),
    'SupportChatCircles top header must sit at lg:relative lg:z-[40] (above chat panes, below Sidebar z-50)',
  );
  assert.ok(
    circles.includes('data-testid="alerts-center-popover"') &&
      circles.includes('z-[210]') &&
      circles.includes('createPortal('),
    'SupportChatCircles Alertas popover must render via createPortal at z-[210] above Sidebar and all chat headers',
  );
  assert.equal(
    circles.includes("bg-white/45 backdrop-blur-[6px] backdrop-saturate-[155%]"),
    false,
    'SupportChatCircles header must scope backdrop-saturate to max-lg: so desktop never traps popovers in a z-0 stacking context',
  );
});

test('Invariant 15: "Sin WhatsApp – Llamar" never auto-marks Erróneo, keeps Chat = Lead, and closed_discarded stays allowed', () => {
  const bridge = read('supabase/functions/evolution-whatsapp-webhook/bridge.ts');
  const ackStart = bridge.indexOf('export async function handleBridgeAck');
  const ackEnd = bridge.indexOf('export async function handleBridgeStatus');
  assert.ok(ackStart > 0 && ackEnd > ackStart, 'handleBridgeAck must exist');
  const ack = bridge.slice(ackStart, ackEnd);
  assert.doesNotMatch(ack, /status:\s*'Err[oó]neo'/, 'bridge ack must NEVER set leads.status = Erróneo on exists:false');
  assert.doesNotMatch(ack, /wa_lead_status:\s*'Err[oó]neo'/, 'bridge ack must NEVER force the chat stage to Erróneo');
  assert.match(ack, /buildNoWhatsAppTicketMeta/);
  assert.match(ack, /buildNoWhatsAppSystemNote/);
  assert.match(ack, /notify_no_whatsapp/);
  assert.match(ack, /clearNoWhatsAppTicketMeta/);

  const mig = read('supabase/migrations/20261206010000_sin_whatsapp_llamar.sql');
  assert.match(mig, /lead_qualifier_sessions_status_check[\s\S]*'closed_discarded'::text/);
  for (const v of ['draft_pending', 'active', 'paused', 'handed_off', 'demo_booked', 'human_takeover', 'closed', 'max_turns']) {
    assert.match(mig, new RegExp(`'${v}'::text`), `CHECK must keep existing value ${v}`);
  }
  assert.match(mig, /ADD COLUMN IF NOT EXISTS whatsapp_unreachable_at timestamptz/);

  const sync = read('src/lib/leadStatusSync.ts');
  assert.doesNotMatch(sync, /if \(input\.isNonWaError\)\s*\{\s*return 'Err[oó]neo'/, 'UI must not convert Sin WhatsApp into Erróneo');

  const engine = read('supabase/functions/lead-qualifier-engine/index.ts');
  assert.match(engine, /action === 'notify_no_whatsapp'/);
  assert.match(engine, /if \(!auth\.isInternal \|\| auth\.isCronAnon\) return json\(\{ ok: false, error: 'Forbidden' \}, 403\)/);
  assert.match(engine, /wa_no_account_notified_at/);
  assert.match(engine, /reason: 'sin_whatsapp_llamar'/);

  const chat = read('src/pages/support/SupportChatCircles.tsx');
  assert.match(chat, /activeCircle\.noWhatsApp && !noWaComposerUnlocked/);
  assert.match(chat, /SIN_WHATSAPP_TOOLTIP/);
  assert.doesNotMatch(chat, /title=\{b\.deliveryError \|\| 'No se pudo enviar'\}/, 'never show raw Evolution JSON as tooltip');
});

test('Invariant 16: Social Planning renders Reels/Videos via SocialMediaThumbnail (never raw <img> on MP4), supports YouTube-Studio thumbnail picker + live player, and multi-AI SaaS MCP', () => {
  const planningSrc = read('src/pages/marketing/SocialPlanning.tsx');
  const thumbComp = read('src/components/social/SocialMediaThumbnail.tsx');
  const previewSrc = read('src/components/social/PostLivePreview.tsx');
  const serviceSrc = read('src/services/social/socialPlanningService.ts');
  const bridgeIdx = read('supabase/functions/arias-social-bridge/index.ts');
  const bridgeHelpers = read('supabase/functions/arias-social-bridge/helpers.ts');
  const igPublish = read('supabase/functions/publish-instagram/index.ts');
  const mig = read('supabase/migrations/20261207000000_social_posts_thumbnails_and_multi_ai_sources.sql');

  // 1. Additive DB migration for thumbnail_url
  assert.match(mig, /ADD COLUMN IF NOT EXISTS thumbnail_url TEXT/i);

  // 2. SocialPlanning must route all thumbnails through SocialMediaThumbnail (never raw <img src={p.content_url}>)
  assert.equal(
    planningSrc.includes('src={p.content_url}'),
    false,
    'SocialPlanning.tsx must NEVER render raw <img src={p.content_url}> (breaks MP4/Reel thumbnails)',
  );
  assert.ok(planningSrc.includes('<SocialMediaThumbnail'), 'SocialPlanning must render SocialMediaThumbnail');
  assert.ok(planningSrc.includes('data-testid="video-thumbnail-picker"'), 'SocialPlanning must include YouTube-Studio-style thumbnail picker');
  assert.ok(planningSrc.includes('ensurePostVideoThumbnail('), 'SocialPlanning must auto-generate & persist missing thumbnails for AI-uploaded Reels');
  assert.ok(planningSrc.includes('getSocialSourceMeta('), 'SocialPlanning must render multi-AI source badges (Claude/ChatGPT/MCP/API/CRM)');

  // 3. SocialMediaThumbnail & PostLivePreview must handle both video & reel cleanly
  assert.ok(thumbComp.includes('isSocialVideoMedia('), 'SocialMediaThumbnail must classify both reel and video as video');
  assert.ok(thumbComp.includes('buildVideoPreviewSrc('), 'SocialMediaThumbnail must seek video preview frame cleanly');
  assert.ok(previewSrc.includes('data-testid="live-preview-video-player"'), 'PostLivePreview must render a real playable <video> player');
  assert.ok(previewSrc.includes('data-testid="capture-video-frame-btn"'), 'PostLivePreview must allow 1-click capture of current video frame as thumbnail');
  assert.ok(serviceSrc.includes('extractSuggestedVideoFrames'), 'socialPlanningService must extract YouTube-Studio-style suggested video frames');

  // 4. Multi-AI SaaS Bridge + Instagram cover_url fallback
  assert.ok(bridgeIdx.includes('persistIncomingThumbnailToStorage('), 'arias-social-bridge must persist optional thumbnails');
  assert.ok(bridgeIdx.includes('detectAiSource('), 'arias-social-bridge must detect Claude/ChatGPT/MCP/API sources');
  assert.ok(bridgeIdx.includes('resolvePlanningContentType('), 'arias-social-bridge must preserve MP4/Reel content_type inspection');
  assert.ok(bridgeHelpers.includes('extractThumbnailCandidate'), 'arias-social-bridge helpers must expose extractThumbnailCandidate');
  assert.ok(bridgeHelpers.includes('inspectMp4'), 'arias-social-bridge helpers must preserve inspectMp4');
  assert.ok(igPublish.includes('containerBody.cover_url') && igPublish.includes('delete containerBody.cover_url'), 'publish-instagram must support cover_url with safe fallback');
});

test('Invariant 17: Anti-Google-Translate DOM safety guard, notranslate HTML directives, and native ES/EN i18n bridge remain active', () => {
  const indexHtml = read('index.html');
  const mainTsx = read('src/main.tsx');
  const appTsx = read('src/App.tsx');
  const layoutTsx = read('src/layouts/DashboardLayout.tsx');

  assert.match(indexHtml, /<html[^>]+translate="no"[^>]*>/i, 'index.html must keep translate="no" on <html>');
  assert.match(indexHtml, /<meta\s+name="google"\s+content="notranslate"\s*\/?>/i, 'index.html must keep <meta name="google" content="notranslate" />');
  assert.ok(mainTsx.includes('installDomMutationSafety('), 'src/main.tsx must install DOM mutation safety before React mounts');
  assert.ok(mainTsx.includes('isExternalDomMutationError('), 'ErrorBoundary must classify external DOM mutation errors');
  assert.ok(appTsx.includes('syncI18nAutoBridge('), 'src/App.tsx must sync React-safe ES/EN i18n bridge');
  assert.ok(layoutTsx.includes('<LanguageSwitcher'), 'DashboardLayout must render native LanguageSwitcher in header');
  assert.equal(layoutTsx.includes(": 'Jimmy'"), false, 'DashboardLayout must NOT hardcode Jimmy as fallback greeting for SaaS tenants');
});

test('Invariant 18: SaaS multi-tenant security hardening, independent Chat/Social Planning switches, and unified WhatsApp-to-Leads connector', () => {
  const mig = read('supabase/migrations/20261207120000_saas_multitenant_hardening_and_whatsapp_qr.sql');
  const integrationsTsx = read('src/pages/company/Integrations.tsx');
  const companiesTsx = read('src/pages/admin/Companies.tsx');
  const appTsx = read('src/App.tsx');

  assert.ok(mig.includes('trg_guard_profile_privileged_columns'), 'SQL migration must guard profiles privileged columns');
  assert.ok(mig.includes('trg_guard_company_license_columns'), 'SQL migration must guard companies license columns');
  assert.ok(mig.includes('uq_marketing_conversations_company_channel_ext'), 'SQL migration must scope marketing_conversations unique key by company_id');
  assert.ok(mig.includes('CREATE TABLE IF NOT EXISTS public.whatsapp_tenant_instances'), 'SQL migration must create isolated whatsapp_tenant_instances');
  assert.ok(integrationsTsx.includes('<WhatsAppLeadsConnector'), 'Integrations.tsx must render unified WhatsAppLeadsConnector tab');
  assert.ok(companiesTsx.includes("key: 'social_planning'"), 'Companies.tsx must expose independent social_planning switch');
  assert.ok(appTsx.includes('<ChatAccessRoute'), 'App.tsx must gate /support/chat behind ChatAccessRoute');
});

test('Invariant 19: CRM Creative Agent SaaS enforces fail-closed 3-layer RBAC, atomic credit quotas, standalone routing, and Super-Admin-only pricing console', () => {
  const cfg = read('supabase/config.toml');
  const mig = read('supabase/migrations/20261208120000_crm_creative_agent_saas.sql');
  const fnIdx = read('supabase/functions/creative-agent-engine/index.ts');
  const appTsx = read('src/App.tsx');
  const sidebarTsx = read('src/components/Sidebar.tsx');
  const companiesTsx = read('src/pages/admin/Companies.tsx');
  const normTs = read('src/utils/permissionNormalizer.ts');
  const accessTab = read('src/components/creative-agent/QuotaAndAccessTab.tsx');

  // 1. Edge Function config & JWT + RBAC + atomic quota enforcement
  assert.match(cfg, /\[functions\.creative-agent-engine\][^\[]*?verify_jwt\s*=\s*false/m, 'creative-agent-engine must set verify_jwt = false in supabase/config.toml');
  assert.ok(fnIdx.includes('callerClient.auth.getUser()'), 'creative-agent-engine must validate JWT via getUser()');
  assert.ok(fnIdx.includes('evaluateCreativeAgentAccess('), 'creative-agent-engine must enforce 3-layer fail-closed RBAC');
  assert.ok(fnIdx.includes("rpc('consume_creative_agent_credits'"), 'creative-agent-engine must reserve credits atomically via SQL RPC');
  assert.ok(fnIdx.includes("rpc('refund_creative_agent_credits'"), 'creative-agent-engine must refund credits on generation failure');
  assert.ok(fnIdx.includes('isValidWorkerSecret('), 'creative-agent-engine must authenticate Phase-2 worker callbacks');

  // 2. SQL zero-regression defaults & write-locked quota/ledger tables
  assert.ok(mig.includes("mode                       text NOT NULL DEFAULT 'off'"), 'creative_agent_rules must default to mode OFF');
  assert.ok(mig.includes('FOR UPDATE'), 'consume_creative_agent_credits must row-lock quota row FOR UPDATE');
  assert.ok(mig.includes('REVOKE ALL ON FUNCTION public.consume_creative_agent_credits'), 'consume_creative_agent_credits must revoke PUBLIC/anon/authenticated');
  assert.ok(mig.includes('creative_quotas_super_admin_only_write'), 'creative_agent_quotas must restrict writes strictly to Super Admin');

  // 3. Standalone routing, fail-closed licensing, and Super-Admin-only pricing guide
  assert.ok(appTsx.includes('<CreativeAgentAccessRoute') && appTsx.includes('path="/creative-agent"'), 'App.tsx must mount standalone /creative-agent behind CreativeAgentAccessRoute');
  assert.ok(sidebarTsx.includes("href: '/creative-agent'"), 'Sidebar.tsx must expose standalone Creative Agent item gated by license + user perm');
  assert.ok(companiesTsx.includes("key: 'creative_agent'"), 'Companies.tsx must expose independent creative_agent switch');
  assert.equal(companiesTsx.includes("active:      ['leads', 'quotes', 'calendar', 'marketing', 'social_planning', 'creative_agent'"), false, 'creative_agent must remain OFF by default in PLAN_DEFAULT_MODULES');
  assert.ok(normTs.includes("if (permissionKey.toLowerCase().startsWith('creative_agent'))"), 'permissionNormalizer must fail closed for creative_agent.*');
  assert.ok(accessTab.includes('viewer.is_super_admin && super_admin_overview'), 'Super Admin SaaS pricing & multi-tenant quota console must be strictly gated to viewer.is_super_admin');
});
