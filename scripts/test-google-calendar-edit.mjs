import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-gcal-edit-tests-'));

let uiMod;
let tzMod;
let fnMod;

test.before(async () => {
  const uiOut = path.join(tmpDir, 'googleCalendarEvent.mjs');
  const tzOut = path.join(tmpDir, 'timezone.mjs');
  const fnOut = path.join(tmpDir, 'gcalHelpers.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve('src/utils/googleCalendarEvent.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: uiOut,
    }),
    esbuild.build({
      entryPoints: [path.resolve('src/utils/timezone.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tzOut,
    }),
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/google-calendar-sync/helpers.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: fnOut,
    }),
  ]);
  uiMod = await import(pathToFileURL(uiOut).href);
  tzMod = await import(pathToFileURL(tzOut).href);
  fnMod = await import(pathToFileURL(fnOut).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── 1. EXACT JIMMY / PATTY DEMO BUG: OWNER CALENDAR TARGETING ──────────────

test('resolveEventEditTarget targets the advisor integration that owns the event instead of the logged-in Admin integration', () => {
  const pattyDemoEvent = {
    id: 'google-evt_patty_8am',
    date: '2026-12-05T08:00:00-06:00',
    _rawEvent: {
      id: 'evt_patty_8am',
      _integrationId: 'int-patty-123',
      _integrationEmail: 'gvasquez@ariasdefense.com',
      _calendarId: 'primary',
      organizer: { email: 'gvasquez@ariasdefense.com', self: true },
    },
  };
  const jimmyIntegration = { id: 'int-jimmy-999', google_email: 'jimmy@ariasdefense.com' };

  const target = uiMod.resolveEventEditTarget(pattyDemoEvent, jimmyIntegration);
  assert.equal(target.integrationId, 'int-patty-123');
  assert.equal(target.calendarId, 'primary');
  assert.equal(target.ownerEmail, 'gvasquez@ariasdefense.com');
  assert.equal(target.organizerEmail, 'gvasquez@ariasdefense.com');
  assert.equal(target.isOtherUserCalendar, true);

  // Even when Admin has NO personal Google integration connected, editing Patty's event still resolves cleanly
  const targetNoPersonalCal = uiMod.resolveEventEditTarget(pattyDemoEvent, null);
  assert.equal(targetNoPersonalCal.integrationId, 'int-patty-123');
  assert.equal(targetNoPersonalCal.isOtherUserCalendar, true);
});

test('pickPreferredGoogleEventCopy always prefers the organizer copy over a guest/attendee copy during deduplication', () => {
  const guestCopyInJimmyCalendar = {
    id: 'evt_shared_demo',
    _integrationId: 'int-jimmy-999',
    _integrationEmail: 'jimmy@ariasdefense.com',
    _isPrimary: true,
    organizer: { email: 'gvasquez@ariasdefense.com', self: false },
  };
  const organizerCopyInPattyCalendar = {
    id: 'evt_shared_demo',
    _integrationId: 'int-patty-123',
    _integrationEmail: 'gvasquez@ariasdefense.com',
    _isPrimary: true,
    organizer: { email: 'gvasquez@ariasdefense.com', self: true },
  };

  // Order 1: Jimmy first, Patty second -> must switch to Patty
  const pickedA = uiMod.pickPreferredGoogleEventCopy(guestCopyInJimmyCalendar, organizerCopyInPattyCalendar);
  assert.equal(pickedA._integrationId, 'int-patty-123');

  // Order 2: Patty first, Jimmy second -> must keep Patty
  const pickedB = uiMod.pickPreferredGoogleEventCopy(organizerCopyInPattyCalendar, guestCopyInJimmyCalendar);
  assert.equal(pickedB._integrationId, 'int-patty-123');
});

test('extractGoogleEventId preserves IDs containing hyphens and recurrence suffixes', () => {
  assert.equal(
    uiMod.extractGoogleEventId({
      id: 'google-abc-def-123_20261205T140000Z',
      _rawEvent: { id: 'abc-def-123_20261205T140000Z' },
    }),
    'abc-def-123_20261205T140000Z',
  );
  assert.equal(
    uiMod.extractGoogleEventId({
      id: 'google-abc-def-123_20261205T140000Z',
    }),
    'abc-def-123_20261205T140000Z',
  );
});

// ─── 2. EXACT NY (UTC-5) VS EL SALVADOR (UTC-6) TIMEZONE BUG ─────────────────

test('getDateAndTimeInZone projects 8:00 AM El Salvador (14:00Z) to 08:00 in El Salvador and 09:00 in NY regardless of OS timezone', () => {
  const demoIso = '2026-12-05T08:00:00-06:00'; // 14:00:00Z

  const inSv = uiMod.getDateAndTimeInZone(demoIso, 'America/El_Salvador');
  assert.deepEqual(inSv, { date: '2026-12-05', time: '08:00' });

  const inNy = uiMod.getDateAndTimeInZone(demoIso, 'America/New_York');
  assert.deepEqual(inNy, { date: '2026-12-05', time: '09:00' });

  // Saving back from El Salvador form state MUST produce exact 14:00:00.000Z (zero +1h drift!)
  const roundTripUtc = tzMod.localToUtcISO(`${inSv.date}T${inSv.time}`, 'America/El_Salvador');
  assert.equal(roundTripUtc, '2026-12-05T14:00:00.000Z');
});

test('convertFormTimeBetweenZones preserves exact UTC instant when switching timezone selector in Edit Mode (including midnight rollover)', () => {
  // 08:00 El Salvador -> 09:00 New York (same instant 14:00Z)
  const ny = uiMod.convertFormTimeBetweenZones('2026-12-05', '08:00', 'America/El_Salvador', 'America/New_York');
  assert.deepEqual(ny, { date: '2026-12-05', time: '09:00' });
  assert.equal(
    tzMod.localToUtcISO(`${ny.date}T${ny.time}`, 'America/New_York'),
    tzMod.localToUtcISO('2026-12-05T08:00', 'America/El_Salvador'),
  );

  // Midnight rollover: 23:30 El Salvador on Dec 5 -> 00:30 New York on Dec 6
  const rollover = uiMod.convertFormTimeBetweenZones('2026-12-05', '23:30', 'America/El_Salvador', 'America/New_York');
  assert.deepEqual(rollover, { date: '2026-12-06', time: '00:30' });
});

// ─── 3. SERVER-SIDE MULTI-TENANT RBAC & ANTI-IDOR ────────────────────────────

test('canCallerManageCalendarIntegration enforces strict multi-tenant RBAC (owner, team admin, super admin vs collaborator & cross-tenant)', () => {
  const pattyInt = { id: 'int-patty', user_id: 'u-patty', company_id: 'comp-A', google_email: 'gvasquez@ariasdefense.com' };

  // 1. Owner editing own integration -> allowed
  const ownerRes = fnMod.canCallerManageCalendarIntegration({
    isServiceRole: false,
    callerProfile: { id: 'u-patty', role: 'user', company_id: 'comp-A' },
    targetIntegration: pattyInt,
  });
  assert.equal(ownerRes.allowed, true);

  // 2. Company admin in SAME company -> allowed + teamAdmin
  const adminRes = fnMod.canCallerManageCalendarIntegration({
    isServiceRole: false,
    callerProfile: { id: 'u-admin', role: 'company_admin', company_id: 'comp-A' },
    targetIntegration: pattyInt,
  });
  assert.equal(adminRes.allowed, true);
  assert.equal(adminRes.isTeamAdmin, true);

  // 3. Custom-role user with calendar_view_team in SAME company -> allowed
  const teamPermRes = fnMod.canCallerManageCalendarIntegration({
    isServiceRole: false,
    callerProfile: {
      id: 'u-lead',
      role: 'user',
      company_id: 'comp-A',
      custom_role_id: 'role-1',
      permissions: { calendar_view_team: true },
    },
    targetIntegration: pattyInt,
  });
  assert.equal(teamPermRes.allowed, true);
  assert.equal(teamPermRes.isTeamAdmin, true);

  // 4. Regular collaborator WITHOUT team permission editing colleague's calendar -> DENIED
  const collabRes = fnMod.canCallerManageCalendarIntegration({
    isServiceRole: false,
    callerProfile: { id: 'u-other', role: 'user', company_id: 'comp-A' },
    targetIntegration: pattyInt,
  });
  assert.equal(collabRes.allowed, false);

  // 5. Cross-tenant company_admin (Company B trying to edit Company A) -> DENIED (fail-closed!)
  const crossTenantRes = fnMod.canCallerManageCalendarIntegration({
    isServiceRole: false,
    callerProfile: { id: 'u-evil-admin', role: 'company_admin', company_id: 'comp-B' },
    targetIntegration: pattyInt,
  });
  assert.equal(crossTenantRes.allowed, false);

  // 6. Super admin / platform owner (including while simulating another company) -> ALLOWED
  const superRes = fnMod.canCallerManageCalendarIntegration({
    isServiceRole: false,
    callerProfile: { id: 'u-jimmy', role: 'super_admin', company_id: 'comp-home', is_platform_owner: true },
    targetIntegration: pattyInt,
  });
  assert.equal(superRes.allowed, true);
  assert.equal(superRes.isTeamAdmin, true);
});

// ─── 4. PATCH PAYLOAD PRESERVES MEET LINK & EXISTING ATTENDEE RSVPS ──────────

test('buildGooglePatchPayload preserves existing Google Meet link & attendee RSVPs while adding Jimmy cleanly', () => {
  const existingGoogleEvent = {
    id: 'evt_patty_8am',
    summary: 'Demo ERP — negocio familiar · Patricia Martinez',
    hangoutLink: 'https://meet.google.com/abc-defg-hij',
    conferenceData: {
      entryPoints: [{ entryPointType: 'video', uri: 'https://meet.google.com/abc-defg-hij' }],
    },
    attendees: [
      { email: 'gvasquez@ariasdefense.com', displayName: 'Patricia', responseStatus: 'accepted', organizer: true },
      { email: 'sarahrivas2005@yahoo.es', displayName: 'Sara Rivas', responseStatus: 'accepted' },
    ],
  };

  const { payload, conferenceDataVersion } = fnMod.buildGooglePatchPayload(
    {
      title: 'Demo ERP — negocio familiar · Patricia Martinez',
      description: 'Agenda actualizada',
      start: '2026-12-05T14:00:00.000Z',
      end: '2026-12-05T14:30:00.000Z',
      attendees: ['gvasquez@ariasdefense.com', 'sarahrivas2005@yahoo.es', 'JIMMY@ARIASDEFENSE.COM', 'jimmy@ariasdefense.com'],
      timezone: 'America/El_Salvador',
      add_meet_link: true,
    },
    existingGoogleEvent,
  );

  // Existing Meet link MUST NOT be recreated or wiped
  assert.equal(conferenceDataVersion, 0);
  assert.equal(payload.conferenceData, undefined);

  // Existing attendees preserve displayName & responseStatus; Jimmy added once cleanly
  assert.equal(payload.attendees.length, 3);
  assert.equal(payload.attendees[0].responseStatus, 'accepted');
  assert.equal(payload.attendees[0].displayName, 'Patricia');
  assert.equal(payload.attendees[1].responseStatus, 'accepted');
  assert.deepEqual(payload.attendees[2], { email: 'jimmy@ariasdefense.com' });
});

test('buildCandidateIntegrationsForEdit prioritizes organizer match and strictly isolates to allowed company', () => {
  const reqInt = { id: 'int-jimmy', user_id: 'u-j', company_id: 'comp-A', google_email: 'jimmy@ariasdefense.com' };
  const pattyInt = { id: 'int-patty', user_id: 'u-p', company_id: 'comp-A', google_email: 'gvasquez@ariasdefense.com' };
  const dianaInt = { id: 'int-diana', user_id: 'u-d', company_id: 'comp-A', google_email: 'diana@ariasdefense.com' };
  const foreignInt = { id: 'int-other-tenant', user_id: 'u-x', company_id: 'comp-B', google_email: 'gvasquez@ariasdefense.com' };

  const candidates = fnMod.buildCandidateIntegrationsForEdit({
    requestedIntegration: reqInt,
    companyIntegrations: [reqInt, dianaInt, pattyInt, foreignInt],
    allowCompanyFallback: true,
    organizerEmail: 'gvasquez@ariasdefense.com',
    allowedCompanyId: 'comp-A',
  });

  // Patty (organizer in comp-A) comes FIRST, foreign tenant NEVER appears
  assert.deepEqual(
    candidates.map((c) => c.id),
    ['int-patty', 'int-jimmy', 'int-diana'],
  );

  // Non-admin fallback disabled -> ONLY requested integration
  const restricted = fnMod.buildCandidateIntegrationsForEdit({
    requestedIntegration: reqInt,
    companyIntegrations: [reqInt, pattyInt],
    allowCompanyFallback: false,
    organizerEmail: 'gvasquez@ariasdefense.com',
  });
  assert.deepEqual(restricted.map((c) => c.id), ['int-jimmy']);
});

// ─── 5. STATIC REGRESSION GUARDS ─────────────────────────────────────────────

test('Static guards: google-calendar-sync uses PATCH (never PUT), tags _integrationId, and UI projects event times in selected timezone', () => {
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/google-calendar-sync/index.ts'), 'utf8');
  const modalSrc = fs.readFileSync(path.resolve('src/components/GoogleMeetScheduler.tsx'), 'utf8');
  const calSrc = fs.readFileSync(path.resolve('src/pages/Calendar.tsx'), 'utf8');

  assert.ok(edgeSrc.includes('_integrationId: integration.id'), 'fetchGoogleEvents must tag _integrationId');
  assert.ok(edgeSrc.includes('_integrationEmail: integration.google_email'), 'fetchGoogleEvents must tag _integrationEmail');
  assert.ok(edgeSrc.includes('canCallerManageCalendarIntegration('), 'update_event must enforce multi-tenant RBAC');
  assert.ok(edgeSrc.includes("method: 'PATCH'"), 'update_event must use PATCH to preserve Google Meet links');
  assert.equal(edgeSrc.includes("method: 'PUT'"), false, 'update_event must NEVER use PUT (wipes conferenceData)');

  assert.ok(calSrc.includes('pickPreferredGoogleEventCopy('), 'Calendar.tsx must prefer organizer copy on deduplication');
  assert.ok(modalSrc.includes('resolveEventEditTarget('), 'GoogleMeetScheduler must target owner integration on edit');
  assert.ok(modalSrc.includes('getDateAndTimeInZone('), 'GoogleMeetScheduler must project edit date/time in event timezone');
  assert.equal(
    modalSrc.includes("format(new Date(initialEvent.date), 'HH:mm')"),
    false,
    'GoogleMeetScheduler must NOT use browser-local format(new Date(initialEvent.date), HH:mm)',
  );
});
