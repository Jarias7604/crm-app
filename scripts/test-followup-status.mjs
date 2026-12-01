import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';

const bundleResult = await esbuild.build({
    entryPoints: [path.resolve('src/utils/followUpStatus.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
});

const code = bundleResult.outputFiles[0].text;
const mod = await import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`);

const TZ = 'America/El_Salvador'; // UTC-6 (no DST)

test('same-day follow-up scheduled at 9:00 AM is NOT overdue at 4:00 PM or 11:59 PM', () => {
    // Scheduled: 2026-12-01 09:00 AM El Salvador = 2026-12-01T15:00:00Z
    const fu = { date: '2026-12-01T15:00:00.000Z', completed: false, completed_at: null };

    // Now: 2026-12-01 04:00 PM El Salvador = 2026-12-01T22:00:00Z
    const at4pm = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-01T22:00:00.000Z'));
    assert.equal(at4pm.status, 'pending');
    assert.equal(at4pm.isOverdue, false);
    assert.equal(at4pm.isPendingToday, true);
    assert.equal(at4pm.canCompleteOnTime, true);

    // Now: 2026-12-01 11:59:59 PM El Salvador = 2026-12-02T05:59:59.999Z
    const at1159pm = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-02T05:59:59.999Z'));
    assert.equal(at1159pm.status, 'pending');
    assert.equal(at1159pm.isOverdue, false);
    assert.equal(at1159pm.isPendingToday, true);
    assert.equal(at1159pm.canCompleteOnTime, true);
});

test('follow-up flips to overdue right at 00:00:00 of the next day in company timezone', () => {
    const fu = { date: '2026-12-01T15:00:00.000Z', completed: false, completed_at: null };

    // Now: 2026-12-02 00:00:00 AM El Salvador = 2026-12-02T06:00:00.000Z
    const atMidnightNextDay = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-02T06:00:00.000Z'));
    assert.equal(atMidnightNextDay.status, 'overdue');
    assert.equal(atMidnightNextDay.isOverdue, true);
    assert.equal(atMidnightNextDay.isMissed, true);
    assert.equal(atMidnightNextDay.isCompletedOnTime, false);
    assert.equal(atMidnightNextDay.canCompleteOnTime, false);
});

test('completing a follow-up earlier or later on the SAME day counts as completed on time', () => {
    // Scheduled 4:00 PM El Salvador (22:00Z), completed at 9:00 AM same day (15:00Z)
    const earlySameDay = mod.evaluateFollowUpStatus(
        {
            date: '2026-12-01T22:00:00.000Z',
            completed: true,
            completed_at: '2026-12-01T15:00:00.000Z',
        },
        TZ,
        new Date('2026-12-03T16:00:00.000Z')
    );
    assert.equal(earlySameDay.status, 'completed');
    assert.equal(earlySameDay.isCompletedOnTime, true);
    assert.equal(earlySameDay.isOverdue, false);

    // Scheduled 9:00 AM El Salvador (15:00Z), completed at 11:58 PM same day (next day 05:58Z)
    const lateSameDay = mod.evaluateFollowUpStatus(
        {
            date: '2026-12-01T15:00:00.000Z',
            completed: true,
            completed_at: '2026-12-02T05:58:00.000Z',
        },
        TZ,
        new Date('2026-12-03T16:00:00.000Z')
    );
    assert.equal(lateSameDay.status, 'completed');
    assert.equal(lateSameDay.isCompletedOnTime, true);
    assert.equal(lateSameDay.isOverdue, false);
});

test('completing a follow-up on the NEXT day does NOT count as completed on time', () => {
    // Scheduled 2026-12-01 09:00 AM El Salvador, completed 2026-12-02 00:01 AM El Salvador (06:01Z)
    const nextDay = mod.evaluateFollowUpStatus(
        {
            date: '2026-12-01T15:00:00.000Z',
            completed: true,
            completed_at: '2026-12-02T06:01:00.000Z',
        },
        TZ,
        new Date('2026-12-02T16:00:00.000Z')
    );
    assert.equal(nextDay.status, 'completed_late');
    assert.equal(nextDay.isCompletedOnTime, false);
    assert.equal(nextDay.isOverdue, true);
    assert.equal(nextDay.isMissed, true);
});

test('legacy completed records without completed_at remain completed on time', () => {
    const legacy = mod.evaluateFollowUpStatus(
        {
            date: '2026-11-15T15:00:00.000Z',
            completed: true,
            completed_at: null,
        },
        TZ,
        new Date('2026-12-01T16:00:00.000Z')
    );
    assert.equal(legacy.status, 'completed');
    assert.equal(legacy.isCompletedOnTime, true);
    assert.equal(legacy.isOverdue, false);
});

test('getTodayBoundsUtc covers full 00:00:00.000 -> 23:59:59.999 window in company timezone', () => {
    // 2026-12-01 10:30 AM El Salvador = 2026-12-01T16:30:00Z
    const bounds = mod.getTodayBoundsUtc(TZ, new Date('2026-12-01T16:30:00.000Z'));
    assert.equal(bounds.dayKey, '2026-12-01');
    assert.equal(bounds.startIso, '2026-12-01T06:00:00.000Z');
    assert.equal(bounds.endIso, '2026-12-02T05:59:59.999Z');

    // Today's 4:00 PM follow-up is INSIDE today bounds (so doing it at 9:00 AM auto-completes it)
    const today4pm = '2026-12-01T22:00:00.000Z';
    assert.equal(today4pm >= bounds.startIso && today4pm <= bounds.endIso, true);

    // Yesterday's 11:00 PM follow-up (2026-12-01T05:00:00Z) is OUTSIDE today bounds (NOT retroactively completed)
    const yesterday11pm = '2026-12-01T05:00:00.000Z';
    assert.equal(yesterday11pm >= bounds.startIso && yesterday11pm <= bounds.endIso, false);

    // Tomorrow's 9:00 AM follow-up (2026-12-02T15:00:00Z) is OUTSIDE today bounds (NOT prematurely completed)
    const tomorrow9am = '2026-12-02T15:00:00.000Z';
    assert.equal(tomorrow9am >= bounds.startIso && tomorrow9am <= bounds.endIso, false);
});

test('isSameLocalDay handles bare date strings and cross-offset UTC timestamps accurately', () => {
    // Bare date-only string "2026-12-01" vs 11:30 PM El Salvador (2026-12-02T05:30:00Z)
    assert.equal(mod.isSameLocalDay('2026-12-01', new Date('2026-12-02T05:30:00.000Z'), TZ), true);
    // Bare date-only string "2026-12-01" vs 00:05 AM next day El Salvador (2026-12-02T06:05:00Z)
    assert.equal(mod.isSameLocalDay('2026-12-01', new Date('2026-12-02T06:05:00.000Z'), TZ), false);
});

test('isCalendarDayPast / isCalendarDayToday never shift calendar cell dates across browser offsets', () => {
    // Cell created in browser local time for Dec 1, 2026
    const cellDec1 = new Date(2026, 11, 1, 0, 0, 0);
    const cellNov30 = new Date(2026, 10, 30, 0, 0, 0);
    const cellDec2 = new Date(2026, 11, 2, 0, 0, 0);

    // Real instant: Dec 1, 2026 22:30 El Salvador (= Dec 2 04:30Z)
    const now = new Date('2026-12-02T04:30:00.000Z');
    assert.equal(mod.isCalendarDayToday(cellDec1, TZ, now), true);
    assert.equal(mod.isCalendarDayPast(cellDec1, TZ, now), false);
    assert.equal(mod.isCalendarDayPast(cellNov30, TZ, now), true);
    assert.equal(mod.isCalendarDayPast(cellDec2, TZ, now), false);
});
