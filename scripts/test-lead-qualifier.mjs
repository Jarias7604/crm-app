import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-lead-qualifier-tests-'));

let mod;
test.before(async () => {
  const outFile = path.join(tmpDir, 'helpers.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('supabase/functions/lead-qualifier-engine/helpers.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
  });
  mod = await import(pathToFileURL(outFile).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('1. Matches pain playbook by pain field, SIPLE product, and falls back safely', () => {
  const pb1 = mod.matchPainPlaybook(mod.DEFAULT_PAIN_PLAYBOOKS, {
    painText: 'Inventarios y productos',
    productLabel: 'ERP',
  });
  assert.equal(pb1.id, 'inventarios_productos');

  const pb2 = mod.matchPainPlaybook(mod.DEFAULT_PAIN_PLAYBOOKS, {
    painText: '',
    productLabel: 'SIPLE',
    adName: 'Carrusel - Todo en un sistema SIPLE',
  });
  assert.equal(pb2.id, 'siple_lotes');

  const pb3 = mod.matchPainPlaybook(mod.DEFAULT_PAIN_PLAYBOOKS, {
    painText: 'Otro no especificado',
    productLabel: 'ERP',
  });
  assert.equal(pb3.id, 'control_integral');
});

test('2. Renders first touch personalized message cleanly without titles or company-as-name bugs', () => {
  const pb = mod.matchPainPlaybook(mod.DEFAULT_PAIN_PLAYBOOKS, { painText: 'Facturación electrónica' });
  const msg1 = mod.renderFirstTouchMessage(mod.DEFAULT_FIRST_TOUCH_TEMPLATE, pb, {
    name: 'Lic. Evany Susana Ortiz',
    companyName: 'Susana Calvo Salón',
    painText: 'Facturación electrónica',
  });
  assert.ok(msg1.startsWith('Hola Evany,'));
  assert.ok(msg1.includes('Susana Calvo Salón'));
  assert.ok(msg1.includes('*Facturación electrónica*'));

  const msgCorp = mod.renderFirstTouchMessage(mod.DEFAULT_FIRST_TOUCH_TEMPLATE, pb, {
    name: 'Farmacia Salud Total S.A. de C.V.',
    companyName: 'Farmacia Salud Total',
    painText: 'Inventarios y productos',
  });
  assert.ok(msgCorp.startsWith('Hola,'), `Esperaba "Hola," para empresa pero fue: ${msgCorp}`);
});

test('3. Detects explicit handoff to human intents accurately across accents and phrasings', () => {
  assert.equal(mod.detectExplicitHandoffIntent('Quiero hablar con alguien por favor').isHandoff, true);
  assert.equal(mod.detectExplicitHandoffIntent('Llámame ahorita').isHandoff, true);
  assert.equal(mod.detectExplicitHandoffIntent('¿Eres un bot? Pásame con un asesor').isHandoff, true);
  assert.equal(mod.detectExplicitHandoffIntent('Ya quiero contratar el plan anual').isHandoff, true);
  assert.equal(mod.detectExplicitHandoffIntent('Manejamos 3 sucursales y 800 facturas').isHandoff, false);
});

test('4. Evaluates El Salvador business hours accurately (workday, 10pm, Saturday morning/afternoon, Sunday)', () => {
  // Monday 2026-11-23 10:00 AM SV (UTC-6 => 16:00Z)
  assert.equal(
    mod.isWithinBusinessHours(new Date('2026-11-23T16:00:00Z'), mod.DEFAULT_BUSINESS_HOURS, 'America/El_Salvador'),
    true,
  );
  // Monday 2026-11-23 10:00 PM SV (next day 04:00Z)
  assert.equal(
    mod.isWithinBusinessHours(new Date('2026-11-24T04:00:00Z'), mod.DEFAULT_BUSINESS_HOURS, 'America/El_Salvador'),
    false,
  );
  // Saturday 2026-11-28 09:30 AM SV (15:30Z) -> open
  assert.equal(
    mod.isWithinBusinessHours(new Date('2026-11-28T15:30:00Z'), mod.DEFAULT_BUSINESS_HOURS, 'America/El_Salvador'),
    true,
  );
  // Saturday 2026-11-28 02:00 PM SV (20:00Z) -> closed
  assert.equal(
    mod.isWithinBusinessHours(new Date('2026-11-28T20:00:00Z'), mod.DEFAULT_BUSINESS_HOURS, 'America/El_Salvador'),
    false,
  );
  // Sunday 2026-11-29 10:00 AM SV (16:00Z) -> closed
  assert.equal(
    mod.isWithinBusinessHours(new Date('2026-11-29T16:00:00Z'), mod.DEFAULT_BUSINESS_HOURS, 'America/El_Salvador'),
    false,
  );
});

test('5. Generates 3 conflict-free demo slots avoiding booked intervals + buffer inside working hours', () => {
  // Sunday 2026-11-22 10:00 PM SV => Monday 2026-11-23T04:00:00Z
  const now = new Date('2026-11-23T04:00:00Z');
  // Busy Monday 8:00 AM - 8:30 AM SV (14:00Z - 14:30Z) -> with 15 min buffer blocks 08:00 AM slot
  const busyIntervals = [
    { start: '2026-11-23T14:00:00Z', end: '2026-11-23T14:30:00Z' },
  ];
  const slots = mod.generateAvailableDemoSlots({
    now,
    businessHours: mod.DEFAULT_BUSINESS_HOURS,
    timezone: 'America/El_Salvador',
    durationMinutes: 30,
    bufferMinutes: 15,
    busyIntervals,
    count: 3,
  });

  assert.equal(slots.length, 3);
  assert.equal(slots[0].index, 1);
  // First slot must NOT overlap the 14:00Z busy window (8:00 AM SV)
  assert.notEqual(slots[0].startIso, '2026-11-23T14:00:00.000Z');
  assert.ok(new Date(slots[0].startIso).getTime() > new Date('2026-11-23T14:45:00Z').getTime());
});

test('6. Routes leads dynamically across fixed and round-robin rules by product', () => {
  const rules = [
    {
      id: 'r-global',
      name: 'Rotación General ERP',
      product_id: null,
      strategy: 'round_robin',
      assignee_user_ids: ['patricia-id', 'diana-id'],
      last_assigned_index: 0,
      notify_extra_user_ids: ['jimmy-id'],
      priority: 20,
      is_active: true,
    },
    {
      id: 'r-siple',
      name: 'Especialista SIPLE',
      product_id: 'siple-uuid',
      strategy: 'fixed',
      assignee_user_ids: ['jimmy-id'],
      last_assigned_index: -1,
      notify_extra_user_ids: ['patricia-id'],
      priority: 10,
      is_active: true,
    },
  ];

  // For ERP (no specific rule), uses r-global round-robin: index 0 -> next 1 (diana-id)
  const erpPick = mod.selectNextAdvisorFromRules(rules, 'erp-uuid');
  assert.equal(erpPick.rule.id, 'r-global');
  assert.equal(erpPick.advisorId, 'diana-id');
  assert.equal(erpPick.nextIndex, 1);
  assert.deepEqual(erpPick.notifyExtraUserIds, ['jimmy-id']);

  // For SIPLE, matches r-siple fixed rule -> jimmy-id
  const siplePick = mod.selectNextAdvisorFromRules(rules, 'siple-uuid');
  assert.equal(siplePick.rule.id, 'r-siple');
  assert.equal(siplePick.advisorId, 'jimmy-id');
  assert.deepEqual(siplePick.notifyExtraUserIds, ['patricia-id']);
});

test('7. Formats WhatsApp executive advisor alerts with CRM deep-link & parses AI JSON safely', () => {
  const msg = mod.buildAdvisorWhatsAppAlert({
    eventType: 'demo_booked',
    lead: {
      id: '11111111-2222-3333-4444-555555555555',
      name: 'Evany Susana Ortiz',
      company_name: 'Susana Calvo Salón',
      phone: '+50378889900',
      productLabel: 'ERP',
    },
    painText: 'Inventarios y productos',
    urgencyText: 'Lo antes posible',
    roleTitle: 'Propietaria',
    demoSlotLabel: 'Lunes 23 nov · 10:00 a. m.',
    meetLink: 'https://meet.google.com/abc-defg-hij',
    summary: '3 bodegas, urge controlar existencias e iniciar esta semana',
    crmBaseUrl: 'https://ariascrm.com/',
  });

  assert.ok(msg.includes('DEMO AGENDADA'));
  assert.ok(msg.includes('Inventarios y productos'));
  assert.ok(msg.includes('https://meet.google.com/abc-defg-hij'));
  assert.ok(msg.includes('https://ariascrm.com/leads?lead=11111111-2222-3333-4444-555555555555'));

  const parsed = mod.parseQualifierAiJson(
    '```json\n{"reply":"¡Perfecto! Te aparté el lunes a las 10 AM.","action":"book_demo","selected_slot_index":1,"detected_pain":"Inventarios","detected_volume":"500-2000","summary_for_advisor":"Quiere demo ERP"}\n```',
  );
  assert.equal(parsed.action, 'book_demo');
  assert.equal(parsed.selected_slot_index, 1);
  assert.equal(parsed.summary_for_advisor, 'Quiere demo ERP');
});

test('8. Edge Function lead-qualifier-engine/index.ts bundles cleanly without syntax/import errors', async () => {
  const indexOutFile = path.join(tmpDir, 'index.bundle.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('supabase/functions/lead-qualifier-engine/index.ts')],
    bundle: true,
    platform: 'neutral',
    format: 'esm',
    outfile: indexOutFile,
    external: ['https://esm.sh/*'],
    logLevel: 'silent',
  });
  assert.ok(fs.existsSync(indexOutFile));
  assert.ok(fs.statSync(indexOutFile).size > 2000);
});

test('9. Detects Google Sheets leads accurately via source, raw_meta_payload.source, or sheet_name', () => {
  assert.equal(mod.isGoogleSheetsLead({ source: 'google_sheets' }), true);
  assert.equal(
    mod.isGoogleSheetsLead({
      source: 'facebook_ads',
      raw_meta_payload: { source: 'google_sheets', sheet_name: 'NOVIEMBRE 2026' },
    }),
    true,
  );
  assert.equal(
    mod.isGoogleSheetsLead({
      source: 'facebook_ads',
      raw_meta_payload: { sheet_name: 'DICIEMBRE 2026' },
    }),
    true,
  );
  assert.equal(mod.isGoogleSheetsLead({ source: 'manual', raw_meta_payload: null }), false);
  assert.equal(mod.isGoogleSheetsLead({ source: 'facebook_ads', raw_meta_payload: { source: 'meta' } }), false);
  assert.equal(mod.isGoogleSheetsLead(null), false);
});

test('10. Filters Google Calendar events to ignore unaccepted/optional/shared "en la lupa" and transparent items', () => {
  const events = [
    // Own busy meeting -> MUST block
    {
      status: 'confirmed',
      transparency: 'opaque',
      organizer: { email: 'jimmy@ariasdefense.com', self: true },
      start: { dateTime: '2026-11-30T15:00:00Z' },
      end: { dateTime: '2026-11-30T15:30:00Z' },
    },
    // Patricia invite "en la lupa" (needsAction) -> MUST NOT block by default
    {
      status: 'confirmed',
      transparency: 'opaque',
      organizer: { email: 'patricia@ariasdefense.com' },
      attendees: [
        { email: 'patricia@ariasdefense.com', organizer: true, responseStatus: 'accepted' },
        { email: 'jimmy@ariasdefense.com', self: true, responseStatus: 'needsAction' },
      ],
      start: { dateTime: '2026-11-30T16:00:00Z' },
      end: { dateTime: '2026-11-30T16:30:00Z' },
    },
    // Patricia invite accepted BUT optional ("en la lupa") -> MUST NOT block
    {
      status: 'confirmed',
      transparency: 'opaque',
      organizer: { email: 'patricia@ariasdefense.com' },
      attendees: [
        { email: 'jimmy@ariasdefense.com', self: true, optional: true, responseStatus: 'accepted' },
      ],
      start: { dateTime: '2026-11-30T17:00:00Z' },
      end: { dateTime: '2026-11-30T17:30:00Z' },
    },
    // Team meeting explicitly accepted & required -> MUST block
    {
      status: 'confirmed',
      transparency: 'opaque',
      organizer: { email: 'patricia@ariasdefense.com' },
      attendees: [
        { email: 'jimmy@ariasdefense.com', self: true, optional: false, responseStatus: 'accepted' },
      ],
      start: { dateTime: '2026-11-30T18:00:00Z' },
      end: { dateTime: '2026-11-30T18:30:00Z' },
    },
    // Event marked "Disponible" (transparent) -> MUST NOT block
    {
      status: 'confirmed',
      transparency: 'transparent',
      organizer: { email: 'jimmy@ariasdefense.com', self: true },
      start: { dateTime: '2026-11-30T19:00:00Z' },
      end: { dateTime: '2026-11-30T19:30:00Z' },
    },
    // Cancelled event -> MUST NOT block
    {
      status: 'cancelled',
      organizer: { email: 'jimmy@ariasdefense.com', self: true },
      start: { dateTime: '2026-11-30T20:00:00Z' },
      end: { dateTime: '2026-11-30T20:30:00Z' },
    },
    // All-day birthday/reminder -> MUST NOT block
    {
      status: 'confirmed',
      organizer: { email: 'jimmy@ariasdefense.com', self: true },
      start: { date: '2026-11-30' },
      end: { date: '2026-12-01' },
    },
  ];

  const busy = mod.filterPersonalBusyGoogleEvents(events, {
    advisorEmail: 'jimmy@ariasdefense.com',
    ignoreUnacceptedInvites: true,
    ignoreAllDayEvents: true,
  });
  assert.equal(busy.length, 2);
  assert.equal(busy[0].start, '2026-11-30T15:00:00Z');
  assert.equal(busy[1].start, '2026-11-30T18:00:00Z');
});

test('11. Calculates OpenAI gpt-4o-mini and Whisper audio USD costs accurately', () => {
  // gpt-4o-mini: 1000 prompt ($0.15/1M) + 200 completion ($0.60/1M) = 0.00015 + 0.00012 = 0.00027
  const miniCost = mod.calculateOpenAiCostUsd({
    model: 'gpt-4o-mini',
    promptTokens: 1000,
    completionTokens: 200,
  });
  assert.equal(miniCost, 0.00027);

  // whisper-1: 30s = 0.5 min * $0.006 = $0.003
  const whisperCost = mod.calculateOpenAiCostUsd({
    model: 'whisper-1',
    audioSeconds: 30,
  });
  assert.equal(whisperCost, 0.003);

  assert.equal(mod.estimateAudioDurationSeconds(45000), 15);
  assert.equal(mod.estimateAudioDurationSeconds(100), 1);
});

test('12. Edge Function google-calendar-sync/index.ts bundles cleanly without syntax/import errors', async () => {
  const calOutFile = path.join(tmpDir, 'google-calendar-sync.bundle.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('supabase/functions/google-calendar-sync/index.ts')],
    bundle: true,
    platform: 'neutral',
    format: 'esm',
    outfile: calOutFile,
    external: ['https://esm.sh/*', 'https://deno.land/*'],
    logLevel: 'silent',
  });
  assert.ok(fs.existsSync(calOutFile));
  assert.ok(fs.statSync(calOutFile).size > 2000);
});

test('13. Normalizes dynamic follow-up cadence delays & terminal lead statuses cleanly', () => {
  assert.deepEqual(mod.normalizeFollowupDelays(null, 3), [3, 24, 48]);
  assert.deepEqual(mod.normalizeFollowupDelays([2, 12], 4), [2, 12, 24, 48]);
  assert.equal(mod.getRequiredFollowupDelayHours([3, 24, 48], 1), 3);
  assert.equal(mod.getRequiredFollowupDelayHours([3, 24, 48], 2), 24);
  assert.equal(mod.getRequiredFollowupDelayHours([3, 24, 48], 3), 48);

  assert.equal(mod.isTerminalLeadStatus('Cerrado'), true);
  assert.equal(mod.isTerminalLeadStatus('Cliente'), true);
  assert.equal(mod.isTerminalLeadStatus('Perdido'), true);
  assert.equal(mod.isTerminalLeadStatus('Erróneo'), true);
  assert.equal(mod.isTerminalLeadStatus('Prospecto'), false);
  assert.equal(mod.isTerminalLeadStatus('En seguimiento'), false);

  assert.equal(mod.detectExplicitHandoffIntent('Ya estoy listo para iniciar').isHandoff, true);
});

test('14. Evaluates silent follow-up eligibility respecting hours, human takeover, budget, & escalation', () => {
  const baseCfg = {
    is_enabled: true,
    mode: 'auto',
    followup_enabled: true,
    followup_only_business_hours: true,
    followup_max_attempts: 3,
    followup_delays_hours: [3, 24, 48],
    followup_escalate_on_exhausted: true,
    followup_enforce_budget: true,
    ai_monthly_budget_usd: 20,
    business_hours: mod.DEFAULT_BUSINESS_HOURS,
    timezone: 'America/El_Salvador',
  };
  // Monday 16:00 SV -> 22:00Z (business hours)
  const monAfternoon = new Date('2026-11-30T22:00:00Z');
  const fourHoursEarlier = '2026-11-30T18:00:00Z';

  // Happy path -> Attempt 1 due
  const dueRes = mod.evaluateSilentFollowupEligibility({
    now: monAfternoon,
    session: { status: 'active', followup_count: 0, last_ai_sent_at: fourHoursEarlier },
    config: baseCfg,
    leadStatus: 'Prospecto',
    ticketMeta: { ai_qualifier_active: true, last_message_from: 'staff', last_staff_reply_by: 'Calificador IA' },
    monthSpentUsd: 1.5,
  });
  assert.equal(dueRes.eligible, true);
  assert.equal(dueRes.action, 'send_followup');
  assert.equal(dueRes.nextAttempt, 1);

  // Blocked outside business hours (Monday 10:00 PM SV => Tue 04:00Z)
  const nightRes = mod.evaluateSilentFollowupEligibility({
    now: new Date('2026-12-01T04:00:00Z'),
    session: { status: 'active', followup_count: 0, last_ai_sent_at: fourHoursEarlier },
    config: baseCfg,
    leadStatus: 'Prospecto',
    ticketMeta: { ai_qualifier_active: true, last_message_from: 'staff', last_staff_reply_by: 'Calificador IA' },
    monthSpentUsd: 1.5,
  });
  assert.equal(nightRes.eligible, false);
  assert.equal(nightRes.reason, 'outside_business_hours');

  // Blocked when human advisor replied
  const humanRes = mod.evaluateSilentFollowupEligibility({
    now: monAfternoon,
    session: { status: 'active', followup_count: 0, last_ai_sent_at: fourHoursEarlier },
    config: baseCfg,
    leadStatus: 'Prospecto',
    ticketMeta: { ai_qualifier_active: true, last_message_from: 'staff', last_staff_reply_by: 'Patricia' },
    monthSpentUsd: 1.5,
  });
  assert.equal(humanRes.eligible, false);
  assert.equal(humanRes.reason, 'human_staff_replied');

  // Blocked on terminal status
  const errRes = mod.evaluateSilentFollowupEligibility({
    now: monAfternoon,
    session: { status: 'active', followup_count: 0, last_ai_sent_at: fourHoursEarlier },
    config: baseCfg,
    leadStatus: 'Erróneo',
    ticketMeta: { ai_qualifier_active: true, last_message_from: 'staff', last_staff_reply_by: 'Calificador IA' },
    monthSpentUsd: 1.5,
  });
  assert.equal(errRes.eligible, false);
  assert.equal(errRes.reason, 'terminal_lead_status');

  // Blocked on monthly OpenAI budget limit
  const budgetRes = mod.evaluateSilentFollowupEligibility({
    now: monAfternoon,
    session: { status: 'active', followup_count: 0, last_ai_sent_at: fourHoursEarlier },
    config: baseCfg,
    leadStatus: 'Prospecto',
    ticketMeta: { ai_qualifier_active: true, last_message_from: 'staff', last_staff_reply_by: 'Calificador IA' },
    monthSpentUsd: 20.05,
  });
  assert.equal(budgetRes.eligible, false);
  assert.equal(budgetRes.reason, 'monthly_budget_reached');

  // Escalates when max attempts reached + final wait window elapsed
  const exhaustedRes = mod.evaluateSilentFollowupEligibility({
    now: monAfternoon,
    session: {
      status: 'active',
      followup_count: 3,
      last_followup_at: '2026-11-28T16:00:00Z',
    },
    config: baseCfg,
    leadStatus: 'En seguimiento',
    ticketMeta: { ai_qualifier_active: true, last_message_from: 'staff', last_staff_reply_by: 'Calificador IA' },
    monthSpentUsd: 1.5,
  });
  assert.equal(exhaustedRes.eligible, true);
  assert.equal(exhaustedRes.action, 'escalate_exhausted');
});

test('15. Formats military HH:mm times and business hours ranges into 12-hour AM/PM labels', () => {
  assert.equal(mod.formatTime12h('08:00'), '8:00 AM');
  assert.equal(mod.formatTime12h('17:30'), '5:30 PM');
  assert.equal(mod.formatTime12h('12:00'), '12:00 PM');
  assert.equal(mod.formatTime12h('00:00'), '12:00 AM');
  assert.equal(mod.formatTime12h('13:05'), '1:05 PM');
  assert.equal(mod.formatTime12h('invalid'), 'invalid');

  assert.equal(mod.formatBusinessHoursRange(mod.DEFAULT_BUSINESS_HOURS), '8:00 AM–5:30 PM');
  assert.equal(
    mod.formatBusinessHoursRange(mod.DEFAULT_BUSINESS_HOURS, true),
    '8:00 AM–5:30 PM · Sáb 8:00 AM–12:00 PM',
  );
  assert.equal(
    mod.formatBusinessHoursRange({ ...mod.DEFAULT_BUSINESS_HOURS, sat_enabled: false }, true),
    '8:00 AM–5:30 PM',
  );
});

test('16. evaluateFollowupAntiBanGate blocks disconnected WhatsApp and enforces reserved AI (4/h · 20/d) and global (12/h · 40/d) caps', () => {
  assert.ok(mod.SILENT_FOLLOWUP_MAX_PER_RUN <= 4);
  assert.equal(mod.SILENT_FOLLOWUP_MAX_AI_PER_HOUR, 4);
  assert.equal(mod.SILENT_FOLLOWUP_MAX_AI_PER_DAY, 20);
  assert.equal(mod.SILENT_FOLLOWUP_MAX_OUTBOX_PER_HOUR, 12);
  assert.equal(mod.SILENT_FOLLOWUP_MAX_OUTBOX_PER_DAY, 40);

  const disconn = mod.evaluateFollowupAntiBanGate({
    connectionState: 'close',
    sentInRun: 0,
    outboxLastHour: 0,
    outboxLast24h: 0,
  });
  assert.equal(disconn.allowed, false);
  assert.equal(disconn.reason, 'whatsapp_disconnected');

  const batchCap = mod.evaluateFollowupAntiBanGate({
    connectionState: 'open',
    sentInRun: 4,
    outboxLastHour: 4,
    outboxLast24h: 10,
  });
  assert.equal(batchCap.allowed, false);
  assert.equal(batchCap.reason, 'per_run_batch_cap');

  const aiHourCap = mod.evaluateFollowupAntiBanGate({
    connectionState: 'open',
    sentInRun: 0,
    outboxLastHour: 4,
    outboxLast24h: 10,
    aiLastHour: 4,
    aiLast24h: 10,
  });
  assert.equal(aiHourCap.allowed, false);
  assert.equal(aiHourCap.reason, 'ai_hourly_reserved_cap');

  const aiDayCap = mod.evaluateFollowupAntiBanGate({
    connectionState: 'open',
    sentInRun: 0,
    outboxLastHour: 0,
    outboxLast24h: 20,
    aiLastHour: 0,
    aiLast24h: 20,
  });
  assert.equal(aiDayCap.allowed, false);
  assert.equal(aiDayCap.reason, 'ai_daily_reserved_cap');

  const hourCap = mod.evaluateFollowupAntiBanGate({
    connectionState: 'open',
    sentInRun: 0,
    outboxLastHour: 12,
    outboxLast24h: 20,
  });
  assert.equal(hourCap.allowed, false);
  assert.equal(hourCap.reason, 'hourly_anti_ban_cap');

  const dayCap = mod.evaluateFollowupAntiBanGate({
    connectionState: 'open',
    sentInRun: 0,
    outboxLastHour: 2,
    outboxLast24h: 40,
  });
  assert.equal(dayCap.allowed, false);
  assert.equal(dayCap.reason, 'daily_anti_ban_cap');

  // Even if team used 8/h, AI still has its 4/h reserved slots available (global 8 < 12)!
  const okWithTeam = mod.evaluateFollowupAntiBanGate({
    connectionState: 'open',
    sentInRun: 1,
    outboxLastHour: 9,
    outboxLast24h: 21,
    aiLastHour: 1,
    aiLast24h: 1,
  });
  assert.equal(okWithTeam.allowed, true);
  assert.equal(okWithTeam.remainingInRun, 3);
});

test('17. evaluateSilentFollowupEligibility skips when last_message_from is client (lead already replied)', () => {
  const replied = mod.evaluateSilentFollowupEligibility({
    now: new Date('2026-12-01T16:00:00Z'),
    session: {
      status: 'active',
      followup_attempts: 0,
      last_ai_sent_at: '2026-12-01T11:00:00Z',
    },
    config: {
      is_enabled: true,
      mode: 'auto',
      followup_enabled: true,
      followup_only_business_hours: false,
      followup_max_attempts: 2,
      followup_delays_hours: [4, 24],
      ai_monthly_budget_usd: 50,
    },
    leadStatus: 'Nuevo',
    ticketMeta: { ai_qualifier_active: true, last_message_from: 'client' },
    monthSpentUsd: 1,
  });
  assert.equal(replied.eligible, false);
  assert.equal(replied.reason, 'awaiting_inbound_reply_handling');
});

test('18. Detects David Mendez async video/partner requests & friction with zero false positives', () => {
  // Exact real David Mendez transcript messages (including typos!)
  const m1 = mod.detectAsyncMaterialOrFrictionIntent(
    'Lo pueden enviar para que lo vea y luego los reunimos virtualmente para hablar sobre el sistema, asi me dan tiempo de asimilar el sistema y ver si es lo que necesito',
  );
  assert.equal(m1.kind, 'async_material_request');

  const m2 = mod.detectAsyncMaterialOrFrictionIntent(
    'Le comprendo pero como vera paso super ocupado para fijar una hora y querer en es ahora definir, yo manejo un lar de socios y habría que yo entenderlo primero para poder presentar a ellos y tomar una decisión',
  );
  assert.equal(m2.kind, 'async_material_request');
  assert.equal(m2.mentionsPartners, true);

  const m3 = mod.detectAsyncMaterialOrFrictionIntent(
    'Me gustaria me.enviara el demo, si no esta en sus políticas hacerlo de esa manera, no hay pena, pero para invertir en un sistema necesito saber buen en que se invertir, le agradezco su tiempo',
  );
  assert.equal(m3.kind, 'async_material_request');

  // Friction / refusal -> highest priority
  const m4 = mod.detectAsyncMaterialOrFrictionIntent(
    'Muy amable, asi no creo tomar sus servicio, gracias',
  );
  assert.equal(m4.kind, 'friction_or_decline');

  // Normal discovery / initial interest -> MUST NOT falsely trigger handoff
  assert.equal(mod.detectAsyncMaterialOrFrictionIntent('5').kind, 'none');
  assert.equal(
    mod.detectAsyncMaterialOrFrictionIntent('Quiero ver un demonio oara ver que ofrecen').kind,
    'none',
  );
  assert.equal(
    mod.detectAsyncMaterialOrFrictionIntent('Lunes a las 9am me queda perfecto').kind,
    'none',
  );
});

test('19. Builds warm consultative SIPLE escalation replies without slot spam or pushy phrases', () => {
  const siplePb = mod.matchPainPlaybook(mod.DEFAULT_PAIN_PLAYBOOKS, {
    productLabel: 'SIPLE',
    painText: 'Lotificadoras y Cobros de Lotes',
  });

  const videoReply = mod.buildConsultativeEscalationReply({
    kind: 'async_material_request',
    leadName: 'David Roberto Méndez Sierra',
    advisorName: 'Patricia Martínez',
    playbook: siplePb,
    mentionsPartners: true,
  });
  assert.ok(videoReply.includes('David'));
  assert.ok(videoReply.includes('socios'));
  assert.ok(videoReply.includes('video'));
  assert.ok(videoReply.includes('lotes') || videoReply.includes('morosos'));
  assert.ok(!/1\)|2\)|3\)|Sin embargo|demo en vivo/i.test(videoReply));

  const frictionReply = mod.buildConsultativeEscalationReply({
    kind: 'friction_or_decline',
    leadName: 'David Méndez',
    advisorName: 'Patricia Martínez',
    playbook: siplePb,
  });
  assert.ok(frictionReply.includes('Disculpa'));
  assert.ok(!/1\)|2\)|3\)|horario|agendar/i.test(frictionReply));

  // Verify default handoff templates no longer push demo schedules
  assert.ok(!/horario de mañana|agendar/i.test(mod.DEFAULT_HANDOFF_AFTER_HOURS_REPLY));
  assert.ok(!/horario|agendar/i.test(mod.DEFAULT_HANDOFF_BUSINESS_REPLY));
});

test('20. Merges notify_extra_user_ids across duplicate same-scope routing rules (anti-shadowing)', () => {
  const duplicateRules = [
    {
      id: 'dup-empty-rule',
      name: 'Regla comercial principal',
      product_id: null,
      strategy: 'fixed',
      assignee_user_ids: ['patricia-id'],
      last_assigned_index: -1,
      notify_extra_user_ids: [],
      priority: 10,
      is_active: true,
    },
    {
      id: 'rich-rule',
      name: 'Regla comercial principal',
      product_id: null,
      strategy: 'fixed',
      assignee_user_ids: ['patricia-id'],
      last_assigned_index: -1,
      notify_extra_user_ids: ['jimmy-admin-id', 'jimmy-wa-id', 'grecia-id'],
      priority: 10,
      is_active: true,
    },
  ];
  const pick = mod.selectNextAdvisorFromRules(duplicateRules, 'siple-uuid');
  assert.equal(pick.advisorId, 'patricia-id');
  assert.equal(pick.rule.id, 'rich-rule');
  assert.ok(pick.notifyExtraUserIds.includes('jimmy-admin-id'));
  assert.ok(pick.notifyExtraUserIds.includes('jimmy-wa-id'));
  assert.ok(pick.notifyExtraUserIds.includes('grecia-id'));
});

test('21. Counts prior numbered slot offers and formats async/friction WhatsApp advisor alerts', () => {
  const history = [
    '🤖 IA: Hola David, ¿cuántos proyectos manejan?',
    '👤 Lead: 5',
    '🤖 IA: ¿Te gustaría agendar? 1) Lunes 9am 2) Lunes 11am 3) Martes 8am',
    '👤 Lead: Prefiero un video',
  ];
  assert.equal(mod.countPreviousSlotOffers(history), 1);
  assert.equal(mod.isExplicitScheduleRequest('Prefiero un video'), false);
  assert.equal(mod.isExplicitScheduleRequest('Sí, agendemos el lunes'), true);

  const asyncAlert = mod.buildAdvisorWhatsAppAlert({
    eventType: 'async_material_request',
    lead: { id: 'lead-1', name: 'David Méndez', company_name: 'Sierra & Ortega', phone: '+50370001111' },
    summary: 'Pide video de SIPLE antes de reunirse con socios',
  });
  assert.ok(asyncAlert.includes('VIDEO / INFO'));

  const frictionAlert = mod.buildAdvisorWhatsAppAlert({
    eventType: 'friction_alert',
    lead: { id: 'lead-1', name: 'David Méndez', company_name: 'Sierra & Ortega', phone: '+50370001111' },
    summary: 'Se molestó por insistencia; requiere atención humana',
  });
  assert.ok(frictionAlert.includes('ALERTA FRICCIÓN'));
});

test('22. Static invariants: index.ts copies company_admins, deduplicates WA phones, checks max_turns SLA, and blocks slot spam', () => {
  const idxSrc = fs.readFileSync(
    path.resolve('supabase/functions/lead-qualifier-engine/index.ts'),
    'utf8',
  );
  assert.ok(
    idxSrc.includes("eq('role', 'company_admin')"),
    'executeHandoff must fetch active company_admin users so admins always receive escalation alerts',
  );
  assert.ok(
    idxSrc.includes('sentWaPhones'),
    'notifyAdvisors must deduplicate WhatsApp sends by normalized phone number',
  );
  assert.ok(
    idxSrc.includes(".in('status', ['handed_off', 'max_turns'])"),
    'check_sla_escalations must monitor both handed_off and max_turns sessions',
  );
  assert.ok(
    idxSrc.includes('countPreviousSlotOffers'),
    'inbound processor must enforce anti-slot-spam circuit breaker',
  );
});

test('23. resolveEscalationRecipientIds enforces 100% dynamic Tier 1 -> Tier 2 escalation cleanly', () => {
  // Normal handoff / async video request with notifyAdminsOnAllHandoffs=false -> ONLY Tier 1 (advisor + rule extras)
  const tier1Only = mod.resolveEscalationRecipientIds({
    eventType: 'async_material_request',
    advisorId: 'advisor-1',
    ruleExtraUserIds: ['extra-1'],
    slaBackupUserId: 'backup-1',
    companyAdminIds: ['admin-1', 'admin-2'],
    notifyAdminsOnAllHandoffs: false,
  });
  assert.deepEqual(tier1Only, ['advisor-1', 'extra-1']);

  // Friction alert -> ALWAYS Tier 1 + Tier 2 immediately (even when notifyAdminsOnAllHandoffs=false!)
  const frictionTargets = mod.resolveEscalationRecipientIds({
    eventType: 'friction_alert',
    advisorId: 'advisor-1',
    ruleExtraUserIds: ['extra-1'],
    slaBackupUserId: 'backup-1',
    companyAdminIds: ['admin-1'],
    notifyAdminsOnAllHandoffs: false,
  });
  assert.deepEqual(frictionTargets, ['advisor-1', 'extra-1', 'backup-1', 'admin-1']);

  // Optional toggle ON -> copies admins at minute 0 too
  const copyAll = mod.resolveEscalationRecipientIds({
    eventType: 'handoff_human',
    advisorId: 'advisor-1',
    ruleExtraUserIds: [],
    slaBackupUserId: 'backup-1',
    companyAdminIds: ['admin-1'],
    notifyAdminsOnAllHandoffs: true,
  });
  assert.deepEqual(copyAll, ['advisor-1', 'backup-1', 'admin-1']);

  // SLA breach -> escalates to Tier 2 (SLA backup + active company_admins)
  const slaBreach = mod.resolveEscalationRecipientIds({
    eventType: 'sla_escalation',
    advisorId: 'advisor-1',
    ruleExtraUserIds: ['extra-1'],
    slaBackupUserId: 'backup-1',
    companyAdminIds: ['admin-1'],
  });
  assert.deepEqual(slaBreach, ['backup-1', 'admin-1']);

  // Safety net: empty Tier 1 rule falls back to Tier 2 so zero leads are silently dropped
  const fallbackTier2 = mod.resolveEscalationRecipientIds({
    eventType: 'handoff_human',
    advisorId: null,
    ruleExtraUserIds: [],
    slaBackupUserId: 'backup-1',
    companyAdminIds: ['admin-1'],
    notifyAdminsOnAllHandoffs: false,
  });
  assert.deepEqual(fallbackTier2, ['backup-1', 'admin-1']);
});

test('24. Dynamic multi-tenant specialist persona (Ari / custom brand name) never exposes "Calificador IA" or "bot" in WhatsApp greeting', () => {
  const pb = mod.matchPainPlaybook(mod.DEFAULT_PAIN_PLAYBOOKS, { painText: 'Facturación electrónica' });

  // Default Arias Defense greeting introduces Ari naturally with zero AI/bot words
  const ariasMsg = mod.renderFirstTouchMessage(mod.DEFAULT_FIRST_TOUCH_TEMPLATE, pb, {
    name: 'Carlos Mendoza',
    companyName: 'Distribuidora Centro',
    painText: 'Facturación electrónica',
    senderSignature: 'General', // generic workspace name gets sanitized cleanly
    assistantName: 'Ari',
    assistantRoleTitle: 'especialista de atención',
  });
  assert.ok(ariasMsg.includes('Le escribe Ari, especialista de atención en Arias Defense'));
  assert.equal(/\b(calificador ia|inteligencia artificial|bot|asistente virtual)\b/i.test(ariasMsg), false);

  // Another SaaS tenant uses its own custom name & brand seamlessly (100% dynamic, zero hardcoded Ari)
  const tenantMsg = mod.renderFirstTouchMessage(mod.DEFAULT_FIRST_TOUCH_TEMPLATE, pb, {
    name: 'Laura Gómez',
    companyName: 'Clínica Norte',
    painText: 'Agenda de citas',
    senderSignature: 'MedCloud SaaS',
    assistantName: 'Sofía',
    assistantRoleTitle: 'asesora de soluciones',
  });
  assert.ok(tenantMsg.includes('Le escribe Sofía, asesora de soluciones en MedCloud SaaS'));
  assert.equal(tenantMsg.includes('Ari'), false);

  // Prompt identity block forbids mentioning IA/bot unless asked directly
  const idPrompt = mod.buildAssistantIdentityInstruction({
    assistantName: 'Ari',
    roleTitle: 'especialista de atención',
    companyBrandName: 'Arias Defense',
  });
  assert.ok(idPrompt.includes('Tu nombre es "Ari"'));
  assert.ok(idPrompt.includes('NUNCA menciones "IA"'));
  assert.ok(idPrompt.includes('ÚNICAMENTE si el prospecto te pregunta'));
});

test('25. Sin WhatsApp – Llamar: alert header + dynamic recipients (owner first, else SLA backup + admins)', () => {
  const msg = mod.buildAdvisorWhatsAppAlert({
    eventType: 'no_whatsapp',
    lead: { id: 'lead-1', name: 'Miguel Perez', phone: '+50376606262' },
    summary: 'WhatsApp confirmó que este número no tiene cuenta.',
    crmBaseUrl: 'https://ariascrm.com',
  });
  assert.ok(msg.startsWith('📵 *LEAD SIN WHATSAPP — Llamar por teléfono*'));
  assert.ok(msg.includes('+50376606262'));
  assert.ok(msg.includes('https://ariascrm.com/leads?lead=lead-1'));

  assert.deepEqual(
    mod.resolveNoWhatsAppRecipientIds({ leadAssignedTo: 'owner', sessionAdvisorId: 'adv', slaBackupUserId: 'bk', companyAdminIds: ['a1'] }),
    ['owner'],
  );
  assert.deepEqual(
    mod.resolveNoWhatsAppRecipientIds({ leadAssignedTo: null, sessionAdvisorId: 'adv', slaBackupUserId: 'bk', companyAdminIds: ['a1'] }),
    ['adv'],
  );
  assert.deepEqual(
    mod.resolveNoWhatsAppRecipientIds({ leadAssignedTo: null, sessionAdvisorId: null, slaBackupUserId: 'bk', companyAdminIds: ['a1', 'bk', 'a2'] }),
    ['bk', 'a1', 'a2'],
  );
  assert.deepEqual(mod.resolveNoWhatsAppRecipientIds({}), []);
});
