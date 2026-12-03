import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-lead-lifecycle-tests-'));

let mod;
test.before(async () => {
  const outFile = path.join(tmpDir, 'leadLifecycle.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('src/utils/leadLifecycle.ts')],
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

test('1. Classifies active vs terminal (won, lost, discarded) lead statuses accurately', () => {
  for (const activeStatus of ['Prospecto', 'Llamada fría', 'Lead calificado', 'En seguimiento', 'En Nutrición', 'Sin respuesta', 'Negociación']) {
    assert.equal(mod.getLeadStatusCategory(activeStatus), 'active');
    assert.equal(mod.isTerminalLeadStatus(activeStatus), false);
    assert.equal(mod.requiresNextFollowUp(activeStatus), true);
    assert.equal(mod.shouldAutoCancelPendingFollowUps(activeStatus), false);
  }

  for (const wonStatus of ['Cerrado', 'Cliente']) {
    assert.equal(mod.getLeadStatusCategory(wonStatus), 'won');
    assert.equal(mod.isTerminalLeadStatus(wonStatus), true);
    assert.equal(mod.requiresNextFollowUp(wonStatus), false);
    assert.equal(mod.allowsOptionalFollowUp(wonStatus), true);
    assert.equal(mod.shouldAutoCancelPendingFollowUps(wonStatus), true);
  }

  assert.equal(mod.getLeadStatusCategory('Perdido'), 'lost');
  assert.equal(mod.isTerminalLeadStatus('Perdido'), true);
  assert.equal(mod.requiresNextFollowUp('Perdido'), false);
  assert.equal(mod.allowsOptionalFollowUp('Perdido'), false);
  assert.equal(mod.shouldAutoCancelPendingFollowUps('Perdido'), true);

  assert.equal(mod.getLeadStatusCategory('Erróneo'), 'discarded');
  assert.equal(mod.isTerminalLeadStatus('Erróneo'), true);
  assert.equal(mod.requiresNextFollowUp('Erróneo'), false);
  assert.equal(mod.allowsOptionalFollowUp('Erróneo'), false);
  assert.equal(mod.shouldAutoCancelPendingFollowUps('Erróneo'), true);
});

test('2. validateCycleClosure enforces clear intuitive guidance before closing Perdido, Erróneo, and Cerrado/Cliente', () => {
  // Perdido: missing both reason and notes
  const lostBoth = mod.validateCycleClosure({ targetStatus: 'Perdido', lostReasonId: '', notes: '' });
  assert.equal(lostBoth.valid, false);
  assert.deepEqual(lostBoth.missingFields, ['lost_reason', 'notes']);
  assert.match(lostBoth.guidance, /motivo de pérdida/i);
  assert.match(lostBoth.guidance, /nota breve/i);

  // Perdido: reason selected, notes too short
  const lostShortNote = mod.validateCycleClosure({ targetStatus: 'Perdido', lostReasonId: 'reason-1', notes: 'No' });
  assert.equal(lostShortNote.valid, false);
  assert.deepEqual(lostShortNote.missingFields, ['notes']);

  // Perdido: valid with reason + meaningful note
  const lostOk = mod.validateCycleClosure({
    targetStatus: 'Perdido',
    lostReasonId: 'reason-1',
    notes: 'Decidió continuar con su sistema actual este año',
  });
  assert.equal(lostOk.valid, true);

  // Erróneo: missing cause
  const errMissing = mod.validateCycleClosure({ targetStatus: 'Erróneo', discardReason: '', notes: '' });
  assert.equal(errMissing.valid, false);
  assert.ok(errMissing.missingFields.includes('discard_reason'));

  // Erróneo: standard quick chip passes even without extra long note
  const errChipOk = mod.validateCycleClosure({
    targetStatus: 'Erróneo',
    discardReason: 'Número equivocado / no existe',
    notes: '',
  });
  assert.equal(errChipOk.valid, true);

  // Erróneo: "Otro motivo" requires explanatory note
  const errOtherNoNote = mod.validateCycleClosure({
    targetStatus: 'Erróneo',
    discardReason: 'Otro motivo',
    notes: 'x',
  });
  assert.equal(errOtherNoNote.valid, false);
  assert.deepEqual(errOtherNoNote.missingFields, ['notes']);

  const errOtherOk = mod.validateCycleClosure({
    targetStatus: 'Erróneo',
    discardReason: 'Otro motivo',
    notes: 'Contacto de prueba interno de agencia',
  });
  assert.equal(errOtherOk.valid, true);

  // Cerrado / Cliente: requires date + closure note
  const wonNoNote = mod.validateCycleClosure({
    targetStatus: 'Cerrado',
    wonDate: '2026-12-02',
    notes: '',
  });
  assert.equal(wonNoNote.valid, false);
  assert.deepEqual(wonNoNote.missingFields, ['notes']);

  const wonOk = mod.validateCycleClosure({
    targetStatus: 'Cliente',
    wonDate: '2026-12-02',
    notes: 'Aprobó plan anual ERP y pagó anticipo',
  });
  assert.equal(wonOk.valid, true);

  // Active status has zero closure friction
  assert.equal(mod.validateCycleClosure({ targetStatus: 'En seguimiento', notes: '' }).valid, true);
});

test('3. filterActiveCalendarFollowUps removes cancelled & terminal-pending clutter while preserving audit history and active leads', () => {
  const items = [
    // Active lead pending follow-up -> KEEP
    { id: 'f1', completed: false, cancelled_at: null, cancelled_reason: null, lead: { status: 'En seguimiento' } },
    // Administratively cancelled follow-up -> EXCLUDE (never overdue, never inflates KPI)
    { id: 'f2', completed: false, cancelled_at: '2026-12-02T20:00:00Z', cancelled_reason: 'status_Perdido', lead: { status: 'Perdido' } },
    // Uncompleted follow-up on Perdido lead -> EXCLUDE from active calendar
    { id: 'f3', completed: false, cancelled_at: null, cancelled_reason: null, lead: { status: 'Perdido' } },
    // Uncompleted follow-up on Cliente lead -> EXCLUDE from active calendar
    { id: 'f4', completed: false, cancelled_at: null, cancelled_reason: null, lead: { status: 'Cliente' } },
    // Historical COMPLETED follow-up on Cliente lead -> KEEP for audit history
    { id: 'f5', completed: true, cancelled_at: null, cancelled_reason: null, lead: { status: 'Cliente' } },
    // Historical COMPLETED follow-up on Perdido lead -> KEEP for audit history
    { id: 'f6', completed: true, cancelled_at: null, cancelled_reason: null, lead: { status: 'Perdido' } },
  ];

  const visible = mod.filterActiveCalendarFollowUps(items);
  assert.deepEqual(visible.map((x) => x.id), ['f1', 'f5', 'f6']);
  assert.equal(mod.isCancelledFollowUp(items[1]), true);
  assert.equal(mod.isCancelledFollowUp(items[0]), false);
});

test('4. Static regression guards: terminal closure cancels pending follow-ups cleanly without distorting KPIs or bypassing modals', () => {
  const leadsSvc = fs.readFileSync(path.resolve('src/services/leads.ts'), 'utf8');
  const callSvc = fs.readFileSync(path.resolve('src/services/callActivity.ts'), 'utf8');
  const loggerUi = fs.readFileSync(path.resolve('src/components/QuickCallLogger.tsx'), 'utf8');
  const reportUi = fs.readFileSync(path.resolve('src/components/CalendarPerformanceReportModal.tsx'), 'utf8');
  const detailUi = fs.readFileSync(path.resolve('src/components/leads/LeadDetailPanel.tsx'), 'utf8');

  assert.match(leadsSvc, /cancelPendingFollowUpsForTerminalStatus/);
  assert.match(leadsSvc, /filterActiveCalendarFollowUps/);
  assert.match(leadsSvc, /\.is\('cancelled_at',\s*null\)/);
  assert.match(callSvc, /\.is\('cancelled_at',\s*null\)/);
  assert.match(loggerUi, /validateCycleClosure/);
  assert.match(loggerUi, /hideFollowUpScheduler/);
  assert.match(reportUi, /isCancelledFollowUp/);
  assert.match(detailUi, /closed_won/);
  assert.match(detailUi, /closed_lost/);
  assert.match(detailUi, /closed_discarded/);
});
