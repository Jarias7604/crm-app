import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.resolve(rel), 'utf8');

test('Invariant 1: supabase/config.toml keeps verify_jwt = false for all 5 webhook/cron Edge Functions', () => {
  const cfg = read('supabase/config.toml');
  const requiredNoJwt = [
    'evolution-whatsapp-webhook',
    'google-sheets-lead-intake',
    'lead-qualifier-engine',
    'arias-social-bridge',
    'meta-ads-insights',
  ];
  for (const fn of requiredNoJwt) {
    const rx = new RegExp(`\\[functions\\.${fn}\\][\\s\\S]*?verify_jwt\\s*=\\s*false`, 'm');
    assert.match(cfg, rx, `Missing [functions.${fn}] verify_jwt = false in supabase/config.toml`);
  }
});

test('Invariant 2: WhatsApp Evolution bridge enforces anti-ban pacing and NEVER forces ?number= on silent auto-heals', () => {
  const bridge = read('supabase/functions/evolution-whatsapp-webhook/bridge.ts');
  const webhookIdx = read('supabase/functions/evolution-whatsapp-webhook/index.ts');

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
  // Ensure watchdog handler never requests restart_and_catchup directly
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

test('Invariant 3: Lead Qualifier silent follow-ups check WhatsApp session health and respect Anti-Ban caps', () => {
  const qualIdx = read('supabase/functions/lead-qualifier-engine/index.ts');
  assert.ok(qualIdx.includes('evaluateFollowupAntiBanGate('), 'run_silent_followups must check evaluateFollowupAntiBanGate');
  assert.ok(qualIdx.includes('resolveWaSessionStateFromBridge('), 'run_silent_followups must read WhatsApp bridge state');
  assert.equal(
    qualIdx.includes('if (sentCount >= 25) break;'),
    false,
    'run_silent_followups must NOT allow 25-message cold bursts',
  );
});

test('Invariant 4: Meta Ads Edge Function enforces cron secret and Admin RBAC on all write mutations', () => {
  const metaIdx = read('supabase/functions/meta-ads-insights/index.ts');
  assert.ok(metaIdx.includes('isValidCronRequest('), 'meta-ads-insights must verify x-cron-secret on cron actions');
  for (const writeAction of [
    "action === 'toggle_campaign_status'",
    "action === 'toggle_entity_status'",
    "action === 'update_entity_budget'",
    "action === 'save_guardrail_rule'",
    "action === 'apply_recommendation'",
    "action === 'restore_recommendation'",
  ]) {
    const pos = metaIdx.indexOf(writeAction);
    assert.ok(pos > 0, `Missing handler for ${writeAction}`);
    const slice = metaIdx.slice(pos, pos + 350);
    assert.ok(
      slice.includes('if (!auth.canManageMetaAds) return forbiddenNonAdmin();'),
      `${writeAction} must enforce Admin RBAC`,
    );
  }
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
