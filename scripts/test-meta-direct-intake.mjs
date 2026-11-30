import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-meta-direct-tests-'));

let mod;
test.before(async () => {
  const outFile = path.join(tmpDir, 'metaDirectLeadIntake.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('supabase/functions/_shared/metaDirectLeadIntake.ts')],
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

test('1. normalizeMetaPhone normalizes Salvadoran 8-digit, +503, international, and invalid numbers', () => {
  assert.deepEqual(mod.normalizeMetaPhone('7890-1234'), { display: '+50378901234', matchKey: '78901234' });
  assert.deepEqual(mod.normalizeMetaPhone('+503 7890 1234'), { display: '+50378901234', matchKey: '78901234' });
  assert.deepEqual(mod.normalizeMetaPhone('+1 (305) 555-8899'), { display: '+13055558899', matchKey: '55558899' });
  assert.deepEqual(mod.normalizeMetaPhone('12345'), { display: null, matchKey: null });
});

test('2. normalizeMetaDirectLead maps complete fields, custom questions, and infers priority', () => {
  const norm = mod.normalizeMetaDirectLead(
    {
      id: '987654321001',
      campaign_name: 'ARIAS_GROUP_LEADS_ALWAYS_ON_SV',
      ad_name: 'Video DTE Hacienda',
      field_data: [
        { name: 'full_name', values: ['Carlos Méndez'] },
        { name: 'phone_number', values: ['7712-9900'] },
        { name: 'email', values: ['CARLOS@EMPRESA.COM'] },
        { name: 'company_name', values: ['Distribuidora Méndez S.A.'] },
        { name: 'job_title', values: ['Gerente General'] },
        { name: 'punto_de_mejora', values: ['Control de inventarios y DTE'] },
        { name: 'urgencia_de_proyecto', values: ['Lo antes posible'] },
        { name: 'facturas_anuales', values: ['5,000 - 15,000'] },
      ],
    },
    { campaignName: 'ARIAS_GROUP_LEADS_ALWAYS_ON_SV', adName: 'Video DTE Hacienda' },
  );

  assert.equal(norm.leadgenId, '987654321001');
  assert.equal(norm.name, 'Carlos Méndez');
  assert.equal(norm.phoneDisplay, '+50377129900');
  assert.equal(norm.phoneMatchKey, '77129900');
  assert.equal(norm.email, 'carlos@empresa.com');
  assert.equal(norm.companyName, 'Distribuidora Méndez S.A.');
  assert.equal(norm.role, 'Gerente General');
  assert.equal(norm.improvementArea, 'Control de inventarios y DTE');
  assert.equal(norm.volume, '5,000 - 15,000');
  assert.equal(norm.priority, 'very_high');
  assert.equal(norm.rawFields['PUNTO DE MEJORA'], 'Control de inventarios y DTE');
  assert.equal(norm.rawFields['CARGO'], 'Gerente General');
  assert.equal(norm.rawFields['ANUNCIO DE CONVERSION'], 'Video DTE Hacienda');
});

test('3. matchesCrmDirectCampaign strictly accepts CRM campaigns and REJECTS external agency campaigns even sharing the same form_id', () => {
  const crmCampaigns = [
    {
      id: 'row-1',
      campaign_id: '120200001111',
      ad_id: '120200002222',
      form_id: '991100223344',
      intake_mode: 'crm_direct',
    },
    {
      id: 'row-ext',
      campaign_id: '120299990000',
      ad_id: '120299991111',
      form_id: '991100223344',
      intake_mode: 'external_sheet',
    },
  ];

  // Matches campaign created from CRM
  const crmMatch = mod.matchesCrmDirectCampaign(crmCampaigns, {
    campaign_id: '120200001111',
    ad_id: '120200002222',
    form_id: '991100223344',
  });
  assert.equal(crmMatch?.id, 'row-1');

  // External agency campaign reusing the SAME form_id is STRICTLY REJECTED
  const agencyRejected = mod.matchesCrmDirectCampaign(crmCampaigns, {
    campaign_id: '120288887777',
    ad_id: '120288886666',
    form_id: '991100223344',
  });
  assert.equal(agencyRejected, null);

  // Explicit external_sheet row rejected even if queried directly
  const explicitExtRejected = mod.matchesCrmDirectCampaign(crmCampaigns, {
    campaign_id: '120299990000',
    ad_id: '120299991111',
    form_id: '991100223344',
  });
  assert.equal(explicitExtRejected, null);

  // Fallback by form_id only happens when neither campaign_id nor ad_id was supplied
  const missingIdsFallback = mod.matchesCrmDirectCampaign(crmCampaigns, {
    campaign_id: null,
    ad_id: null,
    form_id: '991100223344',
  });
  assert.equal(missingIdsFallback?.id, 'row-1');
});

test('4. buildDirectMetaLeadNotes & buildDirectMetaAiMemoryFacts format complete CRM notes and memory payload', () => {
  const norm = mod.normalizeMetaDirectLead({
    id: '555666777',
    field_data: [
      { name: 'full_name', values: ['Ana López'] },
      { name: 'phone_number', values: ['70001122'] },
      { name: 'punto_de_mejora', values: ['Facturación DTE'] },
    ],
  });
  const notes = mod.buildDirectMetaLeadNotes(norm, {
    campaignName: 'ARIAS_GROUP_LEADS_ALWAYS_ON_SV',
    formName: 'Arias Group — Directo CRM',
  });
  assert.match(notes, /Entrada directa Meta Ads → Arias CRM/);
  assert.match(notes, /ARIAS_GROUP_LEADS_ALWAYS_ON_SV/);
  assert.match(notes, /Punto de Mejora: Facturación DTE/);

  const mem = mod.buildDirectMetaAiMemoryFacts(norm, {
    campaignName: 'ARIAS_GROUP_LEADS_ALWAYS_ON_SV',
    syncedAt: '2026-11-29T19:45:00Z',
  });
  assert.equal(mem.source, 'meta_direct');
  assert.equal(mem.leadgen_id, '555666777');
  assert.equal(mem.improvement_area, 'Facturación DTE');
});

test('5. Both meta-webhook/index.ts and meta-ads-insights/index.ts bundle cleanly with shared _shared/metaDirectLeadIntake.ts', async () => {
  const webhookOut = path.join(tmpDir, 'meta-webhook.bundle.mjs');
  const insightsOut = path.join(tmpDir, 'meta-ads-insights.bundle.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/meta-webhook/index.ts')],
      bundle: true,
      platform: 'neutral',
      format: 'esm',
      outfile: webhookOut,
      external: ['https://esm.sh/*', 'https://deno.land/*'],
      logLevel: 'silent',
    }),
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/meta-ads-insights/index.ts')],
      bundle: true,
      platform: 'neutral',
      format: 'esm',
      outfile: insightsOut,
      external: ['https://esm.sh/*', 'https://deno.land/*'],
      logLevel: 'silent',
    }),
  ]);
  assert.ok(fs.existsSync(webhookOut));
  assert.ok(fs.existsSync(insightsOut));
});
