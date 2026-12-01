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
    const fu = { date: '2026-12-01T15:00:00.000Z', completed: false, completed_at: null };

    const at4pm = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-01T22:00:00.000Z'));
    assert.equal(at4pm.status, 'pending');
    assert.equal(at4pm.isOverdue, false);
    assert.equal(at4pm.isPendingToday, true);
    assert.equal(at4pm.canCompleteOnTime, true);

    const at1159pm = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-02T05:59:59.999Z'));
    assert.equal(at1159pm.status, 'pending');
    assert.equal(at1159pm.isOverdue, false);
    assert.equal(at1159pm.isPendingToday, true);
    assert.equal(at1159pm.canCompleteOnTime, true);
});

test('follow-up flips to overdue right at 00:00:00 of the next day in company timezone', () => {
    const fu = { date: '2026-12-01T15:00:00.000Z', completed: false, completed_at: null };

    const atMidnightNextDay = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-02T06:00:00.000Z'));
    assert.equal(atMidnightNextDay.status, 'overdue');
    assert.equal(atMidnightNextDay.isOverdue, true);
    assert.equal(atMidnightNextDay.isMissed, true);
    assert.equal(atMidnightNextDay.isCompletedOnTime, false);
    assert.equal(atMidnightNextDay.canCompleteOnTime, false);
});

test('completing a follow-up earlier or later on the SAME day counts as completed on time', () => {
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
    const bounds = mod.getTodayBoundsUtc(TZ, new Date('2026-12-01T16:30:00.000Z'));
    assert.equal(bounds.dayKey, '2026-12-01');
    assert.equal(bounds.startIso, '2026-12-01T06:00:00.000Z');
    assert.equal(bounds.endIso, '2026-12-02T05:59:59.999Z');

    const today4pm = '2026-12-01T22:00:00.000Z';
    assert.equal(today4pm >= bounds.startIso && today4pm <= bounds.endIso, true);

    const yesterday11pm = '2026-12-01T05:00:00.000Z';
    assert.equal(yesterday11pm >= bounds.startIso && yesterday11pm <= bounds.endIso, false);

    const tomorrow9am = '2026-12-02T15:00:00.000Z';
    assert.equal(tomorrow9am >= bounds.startIso && tomorrow9am <= bounds.endIso, false);
});

test('isSameLocalDay handles bare date strings and cross-offset UTC timestamps accurately', () => {
    assert.equal(mod.isSameLocalDay('2026-12-01', new Date('2026-12-02T05:30:00.000Z'), TZ), true);
    assert.equal(mod.isSameLocalDay('2026-12-01', new Date('2026-12-02T06:05:00.000Z'), TZ), false);
});

test('isCalendarDayPast / isCalendarDayToday never shift calendar cell dates across browser offsets', () => {
    const cellDec1 = new Date(2026, 11, 1, 0, 0, 0);
    const cellNov30 = new Date(2026, 10, 30, 0, 0, 0);
    const cellDec2 = new Date(2026, 11, 2, 0, 0, 0);

    const now = new Date('2026-12-02T04:30:00.000Z');
    assert.equal(mod.isCalendarDayToday(cellDec1, TZ, now), true);
    assert.equal(mod.isCalendarDayPast(cellDec1, TZ, now), false);
    assert.equal(mod.isCalendarDayPast(cellNov30, TZ, now), true);
    assert.equal(mod.isCalendarDayPast(cellDec2, TZ, now), false);
});

// ─── Retroactive Same-Day Credit Tests ────────────────────────────────────────

test('retroactive credit: past uncompleted follow-up turns GREEN if lead had a real call_activity on that SAME day (even earlier or later than scheduled hour)', () => {
    const fu = {
        id: 'fu-nov24',
        lead_id: 'lead-1',
        action_type: 'call',
        date: '2026-11-24T22:00:00.000Z', // Nov 24 4:00 PM El Salvador
        created_at: '2026-11-20T16:00:00.000Z',
        completed: false,
        completed_at: null,
    };
    const creditIndex = mod.buildSameDayCreditIndex(
        [
            // Called earlier on Nov 24 at 10:30 AM El Salvador (16:30Z)
            { lead_id: 'lead-1', call_date: '2026-11-24T16:30:00.000Z', action_type: 'call' },
        ],
        [fu],
        TZ
    );
    const res = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-01T16:00:00.000Z'), creditIndex);
    assert.equal(res.status, 'completed');
    assert.equal(res.isCompletedOnTime, true);
    assert.equal(res.isOverdue, false);
    assert.equal(res.creditedRetroactively, true);
});

test('retroactive credit: past follow-up wrongly stamped next-day by legacy code turns GREEN when advisor actually contacted the lead on the scheduled day', () => {
    const fu = {
        id: 'fu-nov24-legacy',
        lead_id: 'lead-2',
        action_type: 'call',
        date: '2026-11-24T15:00:00.000Z', // Nov 24 9:00 AM
        created_at: '2026-11-21T15:00:00.000Z',
        completed: true,
        completed_at: '2026-11-27T17:00:00.000Z', // legacy bug stamped Nov 27 when next follow-up created
    };
    const creditIndex = mod.buildSameDayCreditIndex(
        [
            // Actually sent WhatsApp on Nov 24 at 5:15 PM El Salvador (23:15Z)
            { lead_id: 'lead-2', call_date: '2026-11-24T23:15:00.000Z', action_type: 'whatsapp' },
        ],
        [fu],
        TZ
    );
    const res = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-01T16:00:00.000Z'), creditIndex);
    assert.equal(res.status, 'completed');
    assert.equal(res.isCompletedOnTime, true);
    assert.equal(res.creditedRetroactively, true);
});

test('retroactive credit: stays RED when advisor only acted on the NEXT day (zero activity on scheduled day)', () => {
    const fu = {
        id: 'fu-missed',
        lead_id: 'lead-3',
        action_type: 'call',
        date: '2026-11-24T15:00:00.000Z', // Nov 24 9:00 AM
        created_at: '2026-11-20T15:00:00.000Z',
        completed: true,
        completed_at: '2026-11-25T16:00:00.000Z', // acted NEXT day (Nov 25)
    };
    const creditIndex = mod.buildSameDayCreditIndex(
        [
            // Only called on Nov 25 00:05 AM El Salvador (06:05Z) — past Nov 24 11:59 PM!
            { lead_id: 'lead-3', call_date: '2026-11-25T06:05:00.000Z', action_type: 'call' },
        ],
        [fu],
        TZ
    );
    const res = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-01T16:00:00.000Z'), creditIndex);
    assert.equal(res.status, 'completed_late');
    assert.equal(res.isCompletedOnTime, false);
    assert.equal(res.isOverdue, true);
    assert.equal(res.creditedRetroactively, false);
});

test('retroactive credit: scheduling a later follow-up on the SAME day credits earlier-scheduled follow-up', () => {
    const fu = {
        id: 'fu-orig',
        lead_id: 'lead-4',
        action_type: 'call',
        date: '2026-11-24T22:00:00.000Z', // Nov 24 4:00 PM
        created_at: '2026-11-20T15:00:00.000Z',
        completed: false,
        completed_at: null,
    };
    const fuNext = {
        id: 'fu-next',
        lead_id: 'lead-4',
        date: '2026-11-28T15:00:00.000Z', // Nov 28
        created_at: '2026-11-24T17:00:00.000Z', // Created on Nov 24 at 11:00 AM
    };
    const creditIndex = mod.buildSameDayCreditIndex([], [fu, fuNext], TZ);
    const res = mod.evaluateFollowUpStatus(fu, TZ, new Date('2026-12-01T16:00:00.000Z'), creditIndex);
    assert.equal(res.status, 'completed');
    assert.equal(res.isCompletedOnTime, true);
    assert.equal(res.creditedRetroactively, true);
});

test('retroactive credit: a morning call that creates a same-day afternoon callback does NOT prematurely complete the new callback', () => {
    const newCallback = {
        id: 'fu-cb',
        lead_id: 'lead-5',
        action_type: 'call',
        date: '2026-12-01T22:00:00.000Z', // Today 4:00 PM
        created_at: '2026-12-01T16:00:01.000Z', // Created at 10:00:01 AM during the 10:00:00 AM call
        completed: false,
        completed_at: null,
    };
    const creditIndex = mod.buildSameDayCreditIndex(
        [
            { lead_id: 'lead-5', call_date: '2026-12-01T16:00:00.000Z', action_type: 'call' },
        ],
        [newCallback],
        TZ
    );
    const res = mod.evaluateFollowUpStatus(newCallback, TZ, new Date('2026-12-01T17:00:00.000Z'), creditIndex);
    assert.equal(res.status, 'pending');
    assert.equal(res.isCompletedOnTime, false);
    assert.equal(res.creditedRetroactively, false);
});

test('retroactive credit: pure status_change events and morning confirmation calls before an afternoon Demo do NOT grant false credit', () => {
    const fuCall = {
        id: 'fu-sc',
        lead_id: 'lead-6',
        action_type: 'call',
        date: '2026-11-24T15:00:00.000Z',
        created_at: '2026-11-20T15:00:00.000Z',
        completed: false,
        completed_at: null,
    };
    const fuDemo = {
        id: 'fu-demo',
        lead_id: 'lead-7',
        action_type: 'meeting',
        date: '2026-12-01T22:00:00.000Z', // Today 4:00 PM Demo
        created_at: '2026-11-29T15:00:00.000Z',
        completed: false,
        completed_at: null,
    };
    const creditIndex = mod.buildSameDayCreditIndex(
        [
            { lead_id: 'lead-6', call_date: '2026-11-24T18:00:00.000Z', action_type: 'status_change' },
            { lead_id: 'lead-7', call_date: '2026-12-01T15:00:00.000Z', action_type: 'whatsapp' }, // 9 AM reminder before 4 PM demo
        ],
        [fuCall, fuDemo],
        TZ
    );
    assert.equal(mod.evaluateFollowUpStatus(fuCall, TZ, new Date('2026-12-01T16:00:00.000Z'), creditIndex).status, 'overdue');
    assert.equal(mod.evaluateFollowUpStatus(fuDemo, TZ, new Date('2026-12-01T17:00:00.000Z'), creditIndex).status, 'pending');
});
