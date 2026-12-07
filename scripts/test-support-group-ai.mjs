import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

// Node 20 (CI) no carga .ts directamente: se empaqueta el helper con esbuild, como en test-social-planning.mjs.
const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');
const helpersOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-support-group-ai-tests-'));
const helpersOutFile = path.join(helpersOutDir, 'helpers.mjs');
await esbuild.build({
  entryPoints: [path.resolve('supabase/functions/support-group-ai/helpers.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: helpersOutFile,
  logLevel: 'silent',
});
const {
  SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP,
  buildDefaultSupportAiConfig,
  clampSupportAiConfigPatch,
  detectFrustrationOrCriticalSignal,
  evaluateSupportConfidenceGate,
  isGroupAllowedByConfig,
  isNonActionableGroupMessage,
  resolveSupportSlaRecipients,
  shouldTriggerSupportGroupAi,
} = await import(pathToFileURL(helpersOutFile).href);
process.on('exit', () => fs.rmSync(helpersOutDir, { recursive: true, force: true }));

const APPROVED_SOL = {
  id: 'sol-1',
  title: 'Reimprimir factura DTE',
  category: 'Facturación / DTE',
  symptom_summary: 'Cliente pide reimprimir PDF/JSON de una factura',
  symptom_keywords: ['reimprimir', 'factura', 'dte', 'pdf'],
  answer_text: 'Entra a Ventas -> Historial -> clic en el ícono de impresora.',
  media_items: [{ url: 'https://example.com/guia.png', file_name: 'guia.png', mime: 'image/png', mediatype: 'image' }],
  auto_approved: true,
  is_active: true,
};

const DRAFT_SOL = { ...APPROVED_SOL, id: 'sol-2', auto_approved: false };

test('1. Default SaaS config is OFF by default with safe threshold 0.85 and anti-ban cap', () => {
  const cfg = buildDefaultSupportAiConfig('comp-1');
  assert.equal(cfg.mode, 'off');
  assert.equal(cfg.confidence_threshold, 0.85);
  assert.equal(cfg.alarm_sound_enabled, true);
  assert.ok(cfg.max_auto_replies_per_hour <= SUPPORT_AI_MAX_AUTO_PER_HOUR_CAP);
});

test('2. clampSupportAiConfigPatch enforces anti-ban hourly ceiling (<= 12) and @g.us group JIDs', () => {
  const patch = clampSupportAiConfigPatch({
    mode: 'auto',
    max_auto_replies_per_hour: 99,
    confidence_threshold: 0.2,
    selected_group_jids: ['120363000111@g.us', '50379028970@s.whatsapp.net', '120363000111@g.us'],
    sla_minutes: 0,
  });
  assert.equal(patch.max_auto_replies_per_hour, 12);
  assert.equal(patch.confidence_threshold, 0.5);
  assert.deepEqual(patch.selected_group_jids, ['120363000111@g.us']);
  assert.equal(patch.sla_minutes, 1);
});

test('3. isNonActionableGroupMessage ignores courtesy/ok messages but NEVER ignores screenshots or real issues', () => {
  assert.equal(isNonActionableGroupMessage('ok', false), true);
  assert.equal(isNonActionableGroupMessage('Muchas gracias!!', false), true);
  assert.equal(isNonActionableGroupMessage('Listo, ya quedó gracias', false), true);
  assert.equal(isNonActionableGroupMessage('👍👍', false), true);
  assert.equal(isNonActionableGroupMessage('Buenos días', false), true);
  // Real issues or client screenshots MUST NOT be ignored
  assert.equal(isNonActionableGroupMessage('Hola, no me deja imprimir la factura', false), false);
  assert.equal(isNonActionableGroupMessage('Error 500 al subir DTE', false), false);
  assert.equal(isNonActionableGroupMessage('', true), false);
  assert.equal(isNonActionableGroupMessage('ok', true), false);
});

test('4. detectFrustrationOrCriticalSignal catches outages and frustrated clients immediately', () => {
  const outage = detectFrustrationOrCriticalSignal('Urgente! El sistema caído, no podemos facturar y hay cola');
  assert.equal(outage.detected, true);
  assert.equal(outage.kind, 'critical_outage');

  const angry = detectFrustrationOrCriticalSignal('Qué pésimo servicio, nadie responde hace horas esperando');
  assert.equal(angry.detected, true);
  assert.equal(angry.kind, 'frustrated');

  const normal = detectFrustrationOrCriticalSignal('Hola, ¿cómo puedo reimprimir la factura de ayer?');
  assert.equal(normal.detected, false);
});

test('5. Semáforo de Confianza IA: frustration/outage ALWAYS forces silent needs_tech alarm', () => {
  const res = evaluateSupportConfidenceGate({
    mode: 'auto',
    confidence: 0.99,
    threshold: 0.85,
    matchedSolution: APPROVED_SOL,
    aiSaysNeedsHuman: false,
    aiReason: 'Match exacto',
    hasFrustrationSignal: true,
    frustrationKind: 'frustrated',
    frustrationReason: 'Cliente molesto',
    humanRepliedRecently: false,
    waConnected: true,
    autoSentLastHour: 0,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(res.status, 'needs_tech');
  assert.equal(res.escalationKind, 'frustrated');
  assert.equal(res.shouldAutoSend, false);
});

test('6. Semáforo de Confianza IA: confidence < 85% or new issue ALWAYS silences AI and fires needs_tech', () => {
  const lowConf = evaluateSupportConfidenceGate({
    mode: 'auto',
    confidence: 0.72,
    threshold: 0.85,
    matchedSolution: APPROVED_SOL,
    aiSaysNeedsHuman: false,
    aiReason: 'Dudoso',
    hasFrustrationSignal: false,
    frustrationKind: null,
    frustrationReason: '',
    humanRepliedRecently: false,
    waConnected: true,
    autoSentLastHour: 0,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(lowConf.status, 'needs_tech');
  assert.equal(lowConf.escalationKind, 'low_confidence');

  const newIssue = evaluateSupportConfidenceGate({
    mode: 'copilot',
    confidence: 0.2,
    threshold: 0.85,
    matchedSolution: null,
    aiSaysNeedsHuman: true,
    aiReason: 'Problema nuevo',
    hasFrustrationSignal: false,
    frustrationKind: null,
    frustrationReason: '',
    humanRepliedRecently: false,
    waConnected: true,
    autoSentLastHour: 0,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(newIssue.status, 'needs_tech');
  assert.equal(newIssue.escalationKind, 'new_issue');
});

test('7. Semáforo de Confianza IA: Copilot suggests (draft_ready); Auto sends ONLY approved solutions with anti-ban & human-pause guards', () => {
  // Copilot mode >= 85% -> draft_ready
  const copilotRes = evaluateSupportConfidenceGate({
    mode: 'copilot',
    confidence: 0.92,
    threshold: 0.85,
    matchedSolution: DRAFT_SOL,
    aiSaysNeedsHuman: false,
    aiReason: 'Coincide',
    hasFrustrationSignal: false,
    frustrationKind: null,
    frustrationReason: '',
    humanRepliedRecently: false,
    waConnected: true,
    autoSentLastHour: 0,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(copilotRes.status, 'draft_ready');

  // Auto mode + unapproved solution -> needs_tech (never auto-sends unapproved guide)
  const unapprovedRes = evaluateSupportConfidenceGate({
    mode: 'auto',
    confidence: 0.94,
    threshold: 0.85,
    matchedSolution: DRAFT_SOL,
    aiSaysNeedsHuman: false,
    aiReason: 'Coincide',
    hasFrustrationSignal: false,
    frustrationKind: null,
    frustrationReason: '',
    humanRepliedRecently: false,
    waConnected: true,
    autoSentLastHour: 0,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(unapprovedRes.status, 'needs_tech');
  assert.equal(unapprovedRes.escalationKind, 'unapproved_solution');

  // Auto mode + approved + tech replied recently -> pauses safely into draft_ready
  const humanPauseRes = evaluateSupportConfidenceGate({
    mode: 'auto',
    confidence: 0.95,
    threshold: 0.85,
    matchedSolution: APPROVED_SOL,
    aiSaysNeedsHuman: false,
    aiReason: 'Coincide',
    hasFrustrationSignal: false,
    frustrationKind: null,
    frustrationReason: '',
    humanRepliedRecently: true,
    waConnected: true,
    autoSentLastHour: 0,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(humanPauseRes.status, 'draft_ready');

  // Auto mode + approved + anti-ban cap reached -> pauses safely into draft_ready
  const capRes = evaluateSupportConfidenceGate({
    mode: 'auto',
    confidence: 0.95,
    threshold: 0.85,
    matchedSolution: APPROVED_SOL,
    aiSaysNeedsHuman: false,
    aiReason: 'Coincide',
    hasFrustrationSignal: false,
    frustrationKind: null,
    frustrationReason: '',
    humanRepliedRecently: false,
    waConnected: true,
    autoSentLastHour: 8,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(capRes.status, 'draft_ready');

  // Auto mode + approved + healthy -> auto_queued
  const autoOk = evaluateSupportConfidenceGate({
    mode: 'auto',
    confidence: 0.95,
    threshold: 0.85,
    matchedSolution: APPROVED_SOL,
    aiSaysNeedsHuman: false,
    aiReason: 'Coincide',
    hasFrustrationSignal: false,
    frustrationKind: null,
    frustrationReason: '',
    humanRepliedRecently: false,
    waConnected: true,
    autoSentLastHour: 2,
    maxAutoPerHour: 8,
    groupInCooldown: false,
  });
  assert.equal(autoOk.status, 'auto_queued');
  assert.equal(autoOk.shouldAutoSend, true);
});

test('8. Group scope filter & inbound trigger strictly isolate live client support groups', () => {
  const cfg = {
    ...buildDefaultSupportAiConfig('c1'),
    mode: 'copilot',
    group_scope: 'selected',
    selected_group_jids: ['120363001@g.us'],
  };
  assert.equal(isGroupAllowedByConfig(cfg, '120363001@g.us'), true);
  assert.equal(isGroupAllowedByConfig(cfg, '120363999@g.us'), false);
  assert.equal(isGroupAllowedByConfig(cfg, '50379028970@s.whatsapp.net'), false);

  assert.equal(
    shouldTriggerSupportGroupAi({
      isCatchup: false,
      msgAgeMs: 5000,
      isStaff: false,
      fromMe: false,
      isGroup: true,
      scope: 'soporte',
      hasTextOrImage: true,
    }),
    true,
  );
  assert.equal(
    shouldTriggerSupportGroupAi({
      isCatchup: true,
      msgAgeMs: 5000,
      isStaff: false,
      fromMe: false,
      isGroup: true,
      scope: 'soporte',
      hasTextOrImage: true,
    }),
    false,
  );
  assert.equal(
    shouldTriggerSupportGroupAi({
      isCatchup: false,
      msgAgeMs: 5000,
      isStaff: true,
      fromMe: false,
      isGroup: true,
      scope: 'soporte',
      hasTextOrImage: true,
    }),
    false,
  );
});

test('9. Dynamic per-company SLA recipient resolution (zero hardcoded users, deduplicated by phone)', () => {
  const members = [
    { id: 'u-tech1', role: 'agent', is_active: true, phone: '7777-1111', full_name: 'Carlos Tech' },
    { id: 'u-tech2', role: 'agent', is_active: true, phone: '+503 77771111', full_name: 'Duplicado' },
    { id: 'u-admin', role: 'company_admin', is_active: true, phone: '+1 571 370 9774', full_name: 'Admin Empresa' },
    { id: 'u-inactive', role: 'company_admin', is_active: false, phone: '7000-0000', full_name: 'Inactivo' },
  ];
  const explicit = resolveSupportSlaRecipients({
    configuredUserIds: ['u-tech1', 'u-tech2'],
    companyMembers: members,
  });
  assert.equal(explicit.length, 1);
  assert.equal(explicit[0].phone, '50377771111');

  const fallback = resolveSupportSlaRecipients({
    configuredUserIds: [],
    companyMembers: members,
  });
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].id, 'u-admin');
});

test('10. Structural checks: Edge Function, UI components, and migration keep multi-tenant SaaS guards intact', () => {
  const fnIdx = fs.readFileSync(path.resolve('supabase/functions/support-group-ai/index.ts'), 'utf8');
  const modal = fs.readFileSync(path.resolve('src/pages/support/whatsapp/supportAi/SupportAiConfigModal.tsx'), 'utf8');
  const audio = fs.readFileSync(path.resolve('src/pages/support/whatsapp/supportAi/supportAiAudio.ts'), 'utf8');
  assert.ok(fnIdx.includes('verify_support_group_ai_cron_secret'), 'cron_sweep must verify x-cron-secret RPC');
  assert.ok(fnIdx.includes('adminOnlyActions.has(action) && !caller.isAdmin'), 'Admin-only actions must enforce RBAC');
  assert.ok(modal.includes('Probar sonido'), 'Alarm tab must include Probar sonido button');
  assert.ok(modal.includes('Extraer del historial'), 'Solutions tab must include Extraer del historial button');
  assert.ok(audio.includes('playSupportDispatchAlarm'), 'Web Audio dispatch alarm helper must exist');
});

test('11. Dynamic specialist persona name in Support Group AI defaults to Ari and allows custom per-company name', () => {
  const defCfg = buildDefaultSupportAiConfig('comp-saas');
  assert.equal(defCfg.assistant_name, 'Ari');
  const patch = clampSupportAiConfigPatch({ assistant_name: '  Mateo  ' });
  assert.equal(patch.assistant_name, 'Mateo');
});
