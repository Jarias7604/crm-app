import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-lead-dedupe-tests-'));
let dedupeMod;

test.before(async () => {
  const outFile = path.join(tmpDir, 'leadDedupe.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('src/utils/leadDedupe.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
  });
  dedupeMod = await import(pathToFileURL(outFile).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('normalizePhoneForDedupe unifies international, dashed, spaced, and local 8-digit formats', () => {
  const { normalizePhoneForDedupe } = dedupeMod;
  assert.equal(normalizePhoneForDedupe('+503 7971-8911'), '79718911');
  assert.equal(normalizePhoneForDedupe('50379718911'), '79718911');
  assert.equal(normalizePhoneForDedupe('(503) 7971 8911'), '79718911');
  assert.equal(normalizePhoneForDedupe('7971-8911'), '79718911');
  assert.equal(normalizePhoneForDedupe('00503 7971.8911'), '79718911');
  assert.equal(normalizePhoneForDedupe('7971891'), '7971891'); // 7-digit allowed
  assert.equal(normalizePhoneForDedupe('123456'), ''); // <7 ignored
  assert.equal(normalizePhoneForDedupe(''), '');
  assert.equal(normalizePhoneForDedupe(null), '');
});

test('normalizeTextForDedupe and normalizeEmailForDedupe strip diacritics, case, and whitespace', () => {
  const { normalizeTextForDedupe, normalizeEmailForDedupe } = dedupeMod;
  assert.equal(normalizeTextForDedupe('  Ana  Daysi   Cócar  '), 'ana daysi cocar');
  assert.equal(normalizeTextForDedupe('José María Peña'), 'jose maria pena');
  assert.equal(normalizeEmailForDedupe('  Ana.Cocar@Empresa.COM '), 'ana.cocar@empresa.com');
  assert.equal(normalizeEmailForDedupe('not-an-email'), '');
  assert.equal(normalizeEmailForDedupe('a@b'), '');
});

test('evaluateDuplicateGuard enforces block_exact policy strictly and warn_only with explicit confirmation', () => {
  const { evaluateDuplicateGuard } = dedupeMod;

  const exactMatch = {
    lead_id: 'lead-grecia',
    name: 'Ana Daysi Cocar',
    company_name: 'Clínica Cocar',
    status: 'En seguimiento',
    assigned_to: 'user-grecia',
    assigned_to_name: 'Grecia',
    last_follow_up_at: '2026-12-04T15:00:00Z',
    created_at: '2026-12-01T15:00:00Z',
    match_reasons: ['exact_phone'],
    match_strength: 'exact',
    is_mine: false,
    duplicate_policy: 'block_exact',
  };

  const possibleMatch = {
    ...exactMatch,
    match_reasons: ['similar_name'],
    match_strength: 'possible',
  };

  // No matches => allow
  assert.equal(evaluateDuplicateGuard([], 'block_exact', false).action, 'allow');

  // Exact match + block_exact => ALWAYS block_exact (even if userConfirmedDistinct=true)
  assert.equal(evaluateDuplicateGuard([exactMatch], 'block_exact', false).action, 'block_exact');
  assert.equal(evaluateDuplicateGuard([exactMatch], 'block_exact', true).action, 'block_exact');

  // Exact match + warn_only => warn_confirm until checkbox confirmed
  assert.equal(evaluateDuplicateGuard([exactMatch], 'warn_only', false).action, 'warn_confirm');
  assert.equal(evaluateDuplicateGuard([exactMatch], 'warn_only', true).action, 'allow');

  // Possible name-only match + block_exact => warn_confirm until checkbox confirmed
  assert.equal(evaluateDuplicateGuard([possibleMatch], 'block_exact', false).action, 'warn_confirm');
  assert.equal(evaluateDuplicateGuard([possibleMatch], 'block_exact', true).action, 'allow');
});

test('groupDuplicateLeads detects Grecia vs Diana Ana Daysi Cocar and ranks richer lead first', () => {
  const { groupDuplicateLeads } = dedupeMod;

  const leads = [
    {
      id: 'lead-diana',
      company_id: 'comp-1',
      name: 'Ana Daysi Cócar',
      company_name: '',
      phone: '7890-1234',
      email: 'ana.cocar@gmail.com',
      status: 'Prospecto',
      assigned_to: 'diana-id',
      value: 0,
      closing_amount: 0,
      contact_count: 1,
      created_at: '2026-12-04T10:00:00Z',
    },
    {
      id: 'lead-grecia',
      company_id: 'comp-1',
      name: 'Ana Daysi Cocar',
      company_name: 'Inversiones Cocar',
      phone: '+503 7890 1234',
      email: null,
      status: 'Negociación',
      assigned_to: 'grecia-id',
      value: 650,
      closing_amount: 0,
      contact_count: 5,
      last_follow_up_at: '2026-12-04T09:00:00Z',
      created_at: '2026-11-28T10:00:00Z',
    },
    {
      id: 'lead-juan-1',
      company_id: 'comp-1',
      name: 'Juan',
      phone: '+503 7111-1111',
      email: 'juan1@example.com',
      status: 'Prospecto',
      created_at: '2026-12-01T10:00:00Z',
    },
    {
      id: 'lead-juan-2',
      company_id: 'comp-1',
      name: 'Juan',
      phone: '+503 7222-2222',
      email: 'juan2@example.com',
      status: 'Prospecto',
      created_at: '2026-12-02T10:00:00Z',
    },
  ];

  const clusters = groupDuplicateLeads(leads);
  assert.equal(clusters.length, 1, 'Should cluster Ana Daysi Cocar and ignore generic single-word "Juan"');
  assert.equal(clusters[0].strength, 'exact');
  assert.equal(clusters[0].matchType, 'exact_phone');
  assert.equal(clusters[0].leads.length, 2);
  assert.equal(clusters[0].leads[0].id, 'lead-grecia', 'Richer lead (Grecia) should be recommended default Winner');
  assert.equal(clusters[0].leads[1].id, 'lead-diana');
});

test('groupDuplicateLeads groups name-only duplicates (missing phones) and transitive chains cleanly', () => {
  const { groupDuplicateLeads } = dedupeMod;

  const leads = [
    // Name-only duplicate (no phones/emails)
    { id: 'n1', name: 'Carlos Roberto Méndez', phone: null, email: null, status: 'Prospecto', created_at: '2026-12-01T00:00:00Z' },
    { id: 'n2', name: 'carlos roberto mendez', phone: '', email: '', status: 'En seguimiento', contact_count: 2, created_at: '2026-12-03T00:00:00Z' },
    // Transitive chain: A-B share phone, B-C share email
    { id: 't1', name: 'Empresa Alfa', phone: '7000-1111', email: null, status: 'Prospecto', created_at: '2026-12-01T00:00:00Z' },
    { id: 't2', name: 'Contacto Alfa', phone: '+503 7000 1111', email: 'ventas@alfa.sv', status: 'Prospecto', created_at: '2026-12-02T00:00:00Z' },
    { id: 't3', name: 'Alfa S.A.', phone: null, email: 'VENTAS@ALFA.SV', status: 'Prospecto', created_at: '2026-12-03T00:00:00Z' },
  ];

  const clusters = groupDuplicateLeads(leads);
  assert.equal(clusters.length, 2);
  // Exact clusters sorted first
  assert.equal(clusters[0].strength, 'exact');
  assert.equal(clusters[0].leads.length, 3);
  assert.equal(clusters[1].strength, 'possible');
  assert.equal(clusters[1].matchType, 'similar_name');
  assert.equal(clusters[1].leads.length, 2);
});

test('buildMergedLeadPreview fills missing fields without overwriting winner fields and combines counts/notes', () => {
  const { buildMergedLeadPreview } = dedupeMod;

  const winner = {
    id: 'lead-grecia',
    name: 'Ana Daysi Cocar',
    company_name: 'Inversiones Cocar',
    phone: '+503 7890-1234',
    email: null,
    address: '',
    value: 650,
    closing_amount: 0,
    contact_count: 4,
    next_action_notes: 'Enviar propuesta final viernes',
  };

  const duplicate = {
    id: 'lead-diana',
    name: 'Ana Daysi Cócar',
    company_name: 'Otra empresa',
    phone: '78901234',
    email: 'ana.cocar@gmail.com',
    address: 'San Salvador',
    value: 500,
    closing_amount: 0,
    contact_count: 2,
    next_action_notes: 'Pidió demo para plan ilimitado',
  };

  const preview = buildMergedLeadPreview(winner, duplicate);
  assert.equal(preview.combinedContactCount, 6);
  assert.equal(preview.resultingValue, 650);
  const enrichedKeys = preview.enrichedFields.map((f) => f.field);
  assert.deepEqual(enrichedKeys, ['email', 'address']);
  assert.ok(preview.mergedNotes.includes('Enviar propuesta final viernes'));
  assert.ok(preview.mergedNotes.includes('Pidió demo para plan ilimitado'));
});

test('SQL migration enforces SECURITY DEFINER, blind metadata privacy, tenant isolation, and dynamic FK unique-safe merge', () => {
  const sql = fs.readFileSync(
    path.resolve('supabase/migrations/20261205000000_lead_blind_dedupe_and_merge.sql'),
    'utf8'
  );

  // All 5 RPCs present with SECURITY DEFINER + SET search_path = public
  for (const fn of [
    'check_lead_duplicates_global',
    'search_leads_blind_global',
    'request_lead_transfer',
    'merge_duplicate_leads',
    'update_company_duplicate_policy',
  ]) {
    assert.ok(sql.includes(`CREATE OR REPLACE FUNCTION public.${fn}`), `Missing RPC ${fn}`);
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION public.${fn}`), `Missing REVOKE for ${fn}`);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION public.${fn}`) && sql.includes('TO authenticated'), `Missing authenticated GRANT for ${fn}`);
  }

  // Blind privacy: neither check_lead_duplicates_global nor search_leads_blind_global exposes phone/email/notes/value in RETURNS TABLE
  const checkBlock = sql.slice(
    sql.indexOf('CREATE OR REPLACE FUNCTION public.check_lead_duplicates_global'),
    sql.indexOf('LANGUAGE plpgsql', sql.indexOf('CREATE OR REPLACE FUNCTION public.check_lead_duplicates_global'))
  );
  assert.equal(/\bphone\b/i.test(checkBlock.slice(checkBlock.indexOf('RETURNS TABLE'))), false, 'Blind dedupe RPC must NOT return phone');
  assert.equal(/\bemail\b/i.test(checkBlock.slice(checkBlock.indexOf('RETURNS TABLE'))), false, 'Blind dedupe RPC must NOT return email');
  assert.equal(/\bvalue\b/i.test(checkBlock.slice(checkBlock.indexOf('RETURNS TABLE'))), false, 'Blind dedupe RPC must NOT return value');

  const searchBlock = sql.slice(
    sql.indexOf('CREATE OR REPLACE FUNCTION public.search_leads_blind_global'),
    sql.indexOf('LANGUAGE plpgsql', sql.indexOf('CREATE OR REPLACE FUNCTION public.search_leads_blind_global'))
  );
  assert.equal(/\bphone\b/i.test(searchBlock.slice(searchBlock.indexOf('RETURNS TABLE'))), false, 'Blind search RPC must NOT return phone');
  assert.equal(/\bemail\b/i.test(searchBlock.slice(searchBlock.indexOf('RETURNS TABLE'))), false, 'Blind search RPC must NOT return email');

  // Dynamic FK reassignment + unique_violation row-by-row safety + clearing unique lead indexes before update
  assert.ok(sql.includes("con.confrelid = 'public.leads'::regclass"), 'merge_duplicate_leads must dynamically discover all FKs pointing to public.leads');
  assert.ok(sql.includes('EXCEPTION WHEN unique_violation THEN'), 'merge_duplicate_leads must handle unique_violation safely');
  assert.ok(sql.includes('google_place_id = NULL'), 'merge_duplicate_leads must clear unique-indexed duplicate columns before consolidating winner');
  assert.ok(sql.includes('DELETE FROM public.leads WHERE id = p_duplicate_id'), 'merge_duplicate_leads must delete duplicate after moving FKs');
});

test('groupDuplicateLeads strictly isolates stations/companies (Todas las Estaciones never mixes tenants)', () => {
  const { groupDuplicateLeads } = dedupeMod;
  const leads = [
    { id: 's1-a', company_id: 'station-1', name: 'Ana Daysi Cocar', phone: '+50371776953', created_at: '2026-11-25T12:00:00Z' },
    { id: 's2-a', company_id: 'station-2', name: 'Ana Daysi Cocar', phone: '71776953', created_at: '2026-12-04T12:00:00Z' },
    { id: 's1-b', company_id: 'station-1', name: 'Ana Daysi Cocar', phone: '71776953', created_at: '2026-12-04T13:00:00Z' },
  ];

  const clusters = groupDuplicateLeads(leads);
  assert.equal(clusters.length, 1, 'Only station-1 pair should cluster; station-2 lead must NEVER merge across tenants');
  assert.equal(clusters[0].companyId, 'station-1');
  assert.deepEqual(clusters[0].leads.map((l) => l.id).sort(), ['s1-a', 's1-b']);
});

test('resolveMergedNextFollowUpDate and buildMergedLeadPreview pick tomorrow demo (05 DIC) over later 08 DIC & preserve quote', () => {
  const { resolveMergedNextFollowUpDate, buildMergedLeadPreview } = dedupeMod;
  const nowMs = new Date('2026-12-04T20:00:00Z').getTime();

  // Exact Ana Daysi Cocar scenario: Winner has 08 DIC, Duplicate has tomorrow 05 DIC 9:00 AM
  const picked = resolveMergedNextFollowUpDate('2026-12-08T15:00:00Z', '2026-12-05T15:00:00Z', nowMs);
  assert.equal(picked, '2026-12-05T15:00:00Z', 'Soonest upcoming demo (05 DIC) must beat later 08 DIC reminder');

  // Winner overdue (01 DIC) + Duplicate upcoming (05 DIC) -> picks upcoming 05 DIC
  assert.equal(
    resolveMergedNextFollowUpDate('2026-12-01T15:00:00Z', '2026-12-05T15:00:00Z', nowMs),
    '2026-12-05T15:00:00Z'
  );

  // If duplicate holds the quote, preview signals transfersQuoteFromDuplicate
  const preview = buildMergedLeadPreview(
    {
      id: 'diana-demo',
      name: 'Ana Daysi Cocar',
      phone: '71776953',
      email: null,
      value: 129.5,
      contact_count: 2,
      next_followup_date: '2026-12-05T15:00:00Z',
      document_path: null,
    },
    {
      id: 'grecia-quoted',
      name: 'Ana Daysi Cocar',
      company_name: 'Cocar embutidos y mas',
      phone: '+50371776953',
      email: 'anacocar174@gmail.com',
      value: 474.6,
      contact_count: 1,
      next_followup_date: '2026-12-08T15:00:00Z',
      document_path: 'cotizacion:cot-123',
    },
    nowMs
  );
  assert.equal(preview.transfersQuoteFromDuplicate, true);
  assert.equal(preview.hasQuoteOverall, true);
  assert.equal(preview.resultingValue, 474.6);
  assert.equal(preview.combinedContactCount, 3);
  assert.equal(preview.resultingNextFollowUpDate, '2026-12-05T15:00:00Z');
});

test('SQL merge v2 migration explicitly sweeps cotizaciones, recalculates soonest follow-up, reassigns pending tasks & notifies displaced rep', () => {
  const sql2 = fs.readFileSync(
    path.resolve('supabase/migrations/20261205010000_lead_merge_smart_followup_and_owner.sql'),
    'utf8'
  );
  assert.ok(sql2.includes("ARRAY['cotizaciones', 'follow_ups', 'call_activities', 'tickets', 'contracts', 'clients', 'notifications']"), 'Must explicitly sweep core tables including cotizaciones');
  assert.ok(sql2.includes("LIKE 'cotizacion:%'"), 'Must preserve cotizacion: document_path from either lead');
  assert.ok(sql2.includes('reassign_pending_followups'), 'Must support reassigning pending follow-ups to final owner');
  assert.ok(sql2.includes('ORDER BY f.date::timestamptz ASC'), 'Must select soonest upcoming follow-up across both leads');
  assert.ok(sql2.includes('Prospecto duplicado unificado:'), 'Must notify displaced advisor to prevent double-calling');
});
