import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-fu-tz-resched-'));
const TZ_SV = 'America/El_Salvador'; // UTC-6

let colMod;

test.before(async () => {
  const outPath = path.join(tmpDir, 'leadFollowUpColumn.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('src/utils/leadFollowUpColumn.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outPath,
  });
  colMod = await import(pathToFileURL(outPath).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── 1. EXACT PRODUCTION BUG SCENARIO (Dec 9, 2026 8:35 PM SV / 9:35 PM EST) ─

test('Dec 9 8:35 PM SV (2026-12-10T02:35:40Z UTC) NEVER renders last_follow_up_at or created_at as 10 DIC 2026', () => {
  const nowEveningSv = new Date('2026-12-10T02:35:40.000Z'); // Dec 9, 8:35 PM SV / 9:35 PM EST
  const logged5MinAgo = '2026-12-10T02:30:00.000Z';         // Dec 9, 8:30 PM SV

  const lastAct = colMod.formatLastActivityDisplay(logged5MinAgo, TZ_SV, nowEveningSv);
  assert.equal(lastAct.hasDate, true);
  assert.equal(lastAct.localDay, '2026-12-09');
  assert.equal(lastAct.dateLabel, '09 DIC 2026');
  assert.equal(lastAct.relLabel, 'Hace menos de 1h');
  assert.equal(lastAct.tone, 'fresh');

  assert.equal(colMod.formatDateInCompanyZone(logged5MinAgo, TZ_SV, 'short_upper'), '09 DIC 2026');
  assert.equal(colMod.formatDateInCompanyZone(logged5MinAgo, TZ_SV, 'day_month'), '09 dic');
  assert.equal(colMod.formatDateInCompanyZone(logged5MinAgo, TZ_SV, 'ymd'), '2026-12-09');

  // Next follow-up scheduled for tomorrow Dec 10 9:00 AM SV (15:00Z)
  const nextFu = colMod.formatNextFollowUpDisplay(
    { next_followup_date: '2026-12-10T15:00:00+00:00', status: 'Prospecto' },
    TZ_SV,
    nowEveningSv,
  );
  assert.equal(nextFu.hasDate, true);
  assert.equal(nextFu.scheduledDay, '2026-12-10');
  assert.equal(nextFu.dateLabel, '10 DIC 2026');
  assert.equal(nextFu.tone, 'tomorrow');
  assert.equal(nextFu.diffDays, 1);
  assert.match(nextFu.badgeLabel, /^Mañana · 9:00/);
});

// ─── 2. NEXT TRIGGER ALIGNMENT (NO 1-HOUR DRIFT, NO +00:00 DROP, NO MATH.ROUND BUG) ─

test('computeNextTriggerDisplay aligns 100% with companyTimezone (9:00 AM SV, NOT 10:00 AM EST) and handles tomorrow afternoon as Mañana (NOT En 2 días)', () => {
  const nowEveningSv = new Date('2026-12-10T02:35:40.000Z'); // Dec 9, 8:35 PM SV

  // Case A: Tomorrow 9:00 AM SV stored as PostgreSQL +00:00
  const trigMorning = colMod.computeNextTriggerDisplay({
    lead: { status: 'Prospecto', next_followup_date: '2026-12-10T15:00:00+00:00' },
    followUps: [
      { id: 'fu-dec10-am', date: '2026-12-10T15:00:00+00:00', action_type: 'call', notes: 'Llamar', completed: false },
    ],
    ianaTimezone: TZ_SV,
    now: nowEveningSv,
  });
  assert.equal(trigMorning.hasTrigger, true);
  assert.equal(trigMorning.statusType, 'upcoming');
  assert.equal(trigMorning.scheduledDay, '2026-12-10');
  assert.equal(trigMorning.formattedDate, 'Jue 10 de dic, 2026');
  assert.equal(trigMorning.relativeLabel, 'Mañana');
  assert.match(trigMorning.formattedTime, /^9:00/);
  assert.equal(trigMorning.activeFollowUpId, 'fu-dec10-am');

  // Case B: Tomorrow 4:00 PM SV — previously Math.round((38h)/24h) wrongly displayed "En 2 días"!
  const trigAfternoon = colMod.computeNextTriggerDisplay({
    lead: { status: 'En seguimiento', next_followup_date: '2026-12-10T22:00:00.000Z' },
    followUps: [
      { id: 'fu-dec10-pm', date: '2026-12-10T22:00:00.000Z', action_type: 'call', notes: 'Confirmar', completed: false },
    ],
    ianaTimezone: TZ_SV,
    now: nowEveningSv,
  });
  assert.equal(trigAfternoon.scheduledDay, '2026-12-10');
  assert.equal(trigAfternoon.relativeLabel, 'Mañana');
  assert.match(trigAfternoon.formattedTime, /^4:00/);
});

test('isValidScheduledNextFollowUpRaw accepts PostgreSQL +00:00 and Z timestamps while filtering sub-second campaign noise', () => {
  assert.equal(colMod.isValidScheduledNextFollowUpRaw('2026-12-10T15:00:00+00:00'), true);
  assert.equal(colMod.isValidScheduledNextFollowUpRaw('2026-12-10T15:00:00+00'), true);
  assert.equal(colMod.isValidScheduledNextFollowUpRaw('2026-12-10T15:00:00.000Z'), true);
  assert.equal(colMod.isValidScheduledNextFollowUpRaw('2026-12-10'), true);
  assert.equal(colMod.isValidScheduledNextFollowUpRaw('2026-12-10T15:23:47.182Z'), false);

  // When followUps array is empty, lead.next_followup_date with +00:00 MUST NOT be dropped to null
  const nowEveningSv = new Date('2026-12-10T02:35:40.000Z');
  const trigFromLeadOnly = colMod.computeNextTriggerDisplay({
    lead: { status: 'Prospecto', next_followup_date: '2026-12-10T15:00:00+00:00' },
    followUps: [],
    ianaTimezone: TZ_SV,
    now: nowEveningSv,
  });
  assert.equal(trigFromLeadOnly.hasTrigger, true);
  assert.equal(trigFromLeadOnly.scheduledDay, '2026-12-10');
  assert.equal(trigFromLeadOnly.relativeLabel, 'Mañana');
});

test('Rescheduling supersedes cancelled old future follow-up so NEXT TRIGGER displays the NEW date immediately', () => {
  const nowEveningSv = new Date('2026-12-10T02:35:40.000Z');
  const trig = colMod.computeNextTriggerDisplay({
    lead: { status: 'En seguimiento', next_followup_date: '2026-12-11T20:00:00.000Z' },
    followUps: [
      {
        id: 'fu-old-dec10',
        date: '2026-12-10T15:00:00+00:00',
        action_type: 'call',
        notes: 'Cita vieja',
        completed: false,
        cancelled_at: '2026-12-10T02:35:00.000Z',
        cancelled_reason: 'rescheduled',
      },
      {
        id: 'fu-new-dec11',
        date: '2026-12-11T20:00:00.000Z',
        action_type: 'call',
        notes: 'Nueva cita reprogramada',
        completed: false,
      },
    ],
    ianaTimezone: TZ_SV,
    now: nowEveningSv,
  });
  assert.equal(trig.hasTrigger, true);
  assert.equal(trig.scheduledDay, '2026-12-11');
  assert.equal(trig.formattedDate, 'Vie 11 de dic, 2026');
  assert.equal(trig.relativeLabel, 'En 2 días');
  assert.equal(trig.activeFollowUpId, 'fu-new-dec11');
  assert.match(trig.formattedTime, /^2:00/);
});

test('addDaysToDayKey performs pure calendar math across month and year boundaries without TZ drift', () => {
  assert.equal(colMod.addDaysToDayKey('2026-12-09', 1), '2026-12-10');
  assert.equal(colMod.addDaysToDayKey('2026-12-09', 2), '2026-12-11');
  assert.equal(colMod.addDaysToDayKey('2026-12-09', 7), '2026-12-16');
  assert.equal(colMod.addDaysToDayKey('2026-12-31', 1), '2027-01-01');
  assert.equal(colMod.addDaysToDayKey('2026-12-09', -14), '2026-11-25');
});

// ─── 3. FULL-CYCLE STATIC REGRESSION GUARDS ─────────────────────────────────

test('All follow-up and date rendering surfaces wire timezone-safe helpers and immediate refresh', () => {
  const leadTableSrc = fs.readFileSync(path.resolve('src/components/leads/LeadTable.tsx'), 'utf8');
  assert.ok(leadTableSrc.includes('formatLastActivityDisplay('), 'LeadTable must use formatLastActivityDisplay');
  assert.ok(leadTableSrc.includes('formatDateInCompanyZone(lead.created_at'), 'LeadTable created_at must use formatDateInCompanyZone');
  assert.ok(!leadTableSrc.includes('d.substring(0,10)'), 'LeadTable must NEVER slice UTC substring on last_follow_up_at');
  assert.ok(!leadTableSrc.includes('lead.created_at.substring(0, 10)'), 'LeadTable must NEVER slice UTC substring on created_at');

  const detailSrc = fs.readFileSync(path.resolve('src/components/leads/LeadDetailPanel.tsx'), 'utf8');
  assert.ok(detailSrc.includes('computeNextTriggerDisplay('), 'LeadDetailPanel must use computeNextTriggerDisplay');
  assert.ok(detailSrc.includes('initialScheduleFollowUp={callLoggerMode === \'reschedule\'}'), 'LeadDetailPanel must auto-open scheduler on Reprogramar');
  assert.ok(detailSrc.includes('await onLeadMutated?.()'), 'LeadDetailPanel must ALWAYS call onLeadMutated when follow-up is logged even without status change');

  const loggerSrc = fs.readFileSync(path.resolve('src/components/QuickCallLogger.tsx'), 'utf8');
  assert.ok(loggerSrc.includes('replaceFollowUpId'), 'QuickCallLogger must pass replaceFollowUpId when rescheduling');
  assert.ok(loggerSrc.includes('supersedePendingFuture: true'), 'QuickCallLogger must supersede duplicate future pending follow-ups');
  assert.ok(loggerSrc.includes('timezone={companyTimezone}'), 'QuickCallLogger must pass companyTimezone to CustomDatePicker');

  const leadsSvcSrc = fs.readFileSync(path.resolve('src/services/leads.ts'), 'utf8');
  assert.ok(leadsSvcSrc.includes('syncLeadNextFollowUp('), 'leadsService must expose syncLeadNextFollowUp for Calendar complete/delete');
  assert.ok(leadsSvcSrc.includes("cancelled_reason: 'rescheduled'"), 'leadsService must mark superseded future follow-ups as rescheduled');

  const callActSrc = fs.readFileSync(path.resolve('src/services/callActivity.ts'), 'utf8');
  assert.ok(callActSrc.includes('last_follow_up_at: nowIso'), 'callActivityService.logCall must stamp last_follow_up_at even without scheduling a future appointment');
  assert.ok(callActSrc.includes('getLocalDayKey(call.call_date, companyTimezone)'), 'callActivityService.getDailyBreakdown must group in companyTimezone');

  const velocitySrc = fs.readFileSync(path.resolve('src/components/ui/ResponseVelocityBadge.tsx'), 'utf8');
  assert.ok(velocitySrc.includes('getLocalDayKey('), 'ResponseVelocityBadge must use getLocalDayKey instead of split(T)[0]');

  const dashSrc = fs.readFileSync(path.resolve('src/pages/Dashboard.tsx'), 'utf8');
  assert.ok(dashSrc.includes('formatNextFollowUpDisplay(uf, companyTimezone)'), 'Dashboard focus widget must use formatNextFollowUpDisplay');
  assert.ok(dashSrc.includes('addDaysToDayKey(todayKey, 1)'), 'Dashboard Snooze 24h must compute tomorrow via addDaysToDayKey in companyTimezone');

  const chatSrc = fs.readFileSync(path.resolve('src/pages/support/SupportChatCircles.tsx'), 'utf8');
  assert.ok(!chatSrc.includes("targetDate.toISOString().split('T')[0]"), 'SupportChatCircles post-quote follow-up must NEVER slice UTC date with toISOString().split');
  assert.ok(chatSrc.includes('localToUtcISO(`${targetDayKey}T10:00`, companyTimezone)'), 'SupportChatCircles post-quote follow-up must schedule 10:00 in companyTimezone');
  assert.ok(chatSrc.includes('leadsService.createFollowUp('), 'SupportChatCircles post-quote follow-up must delegate to leadsService.createFollowUp without duplicates');
});
