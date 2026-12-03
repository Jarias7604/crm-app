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
let helpersMod;
test.before(async () => {
  const outFile = path.join(tmpDir, 'metaDirectLeadIntake.mjs');
  const helpersOut = path.join(tmpDir, 'metaAdsHelpers.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/_shared/metaDirectLeadIntake.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: outFile,
    }),
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/meta-ads-insights/helpers.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: helpersOut,
    }),
  ]);
  mod = await import(pathToFileURL(outFile).href);
  helpersMod = await import(pathToFileURL(helpersOut).href);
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

test('6. filterLibraryMediaByPage isolates creatives strictly to the selected Facebook Page & its sister brand accounts', () => {
  const socialAccounts = [
    { id: 'acc-fb-arias', platform: 'facebook', account_id: 'pg-arias', account_name: 'Arias Group', metadata: { page_id: 'pg-arias' } },
    { id: 'acc-ig-arias', platform: 'instagram', account_id: 'ig-arias', account_name: 'Arias Group', metadata: { page_id: 'pg-arias' } },
    { id: 'acc-fb-iclesia', platform: 'facebook', account_id: 'pg-iclesia', account_name: 'Iclesia', metadata: { page_id: 'pg-iclesia' } },
    { id: 'acc-fb-jimmy', platform: 'facebook', account_id: 'pg-jimmy', account_name: 'Jimmy Arias', metadata: { page_id: 'pg-jimmy' } },
    { id: 'acc-yt-lean', platform: 'youtube', account_id: 'yt-lean', account_name: 'AI + LEAN' },
    { id: 'acc-fb-ensivar', platform: 'facebook', account_id: 'pg-ensivar', account_name: 'EnSivar', metadata: { page_id: 'pg-ensivar' } },
    { id: 'acc-ads', platform: 'meta_ads', account_id: 'act_123', account_name: 'Arias Group' },
  ];

  // Put 25 newer other-brand posts first to also verify older Arias Group posts are NOT squeezed out
  const fillerIclesiaPosts = Array.from({ length: 25 }, (_, i) => ({
    id: `ic-${i}`,
    topic: `Sobrecarga pastoral ${i}`,
    content_url: `https://cdn.test/iclesia-${i}.png`,
    content_type: 'image',
    source: 'chatgpt',
    editorial_line: 'General',
    target_account_ids: [{ platform: 'facebook', account_id: 'pg-iclesia', account_name: 'Iclesia' }],
    captions: { default: 'Try Iclesia free for 30 days' },
    created_at: '2026-11-29T12:00:00Z',
  }));

  const socialPosts = [
    ...fillerIclesiaPosts,
    {
      id: 'lean-1',
      topic: 'Programa Oficial de Ideas: cuatro preguntas',
      content_url: 'https://cdn.test/lean-1.png',
      content_type: 'image',
      source: 'chatgpt',
      editorial_line: 'AI + LEAN™',
      target_account_ids: [{ platform: 'facebook', account_id: 'pg-jimmy', account_name: 'Jimmy Arias' }],
      captions: { default: 'Episodio 23 de AI + LEAN con Jimmy Arias' },
      created_at: '2026-11-29T11:00:00Z',
    },
    {
      id: 'cross-lean',
      topic: 'Episodio 22 de AI + LEAN',
      content_url: 'https://cdn.test/cross-lean.png',
      content_type: 'image',
      source: 'chatgpt',
      editorial_line: 'AI + LEAN™',
      target_account_ids: [{ platform: 'facebook', account_id: 'pg-arias', account_name: 'Arias Group' }],
      captions: { default: 'AI + LEAN Episodio 22 para tu planta' },
      created_at: '2026-11-29T10:30:00Z',
    },
    {
      id: 'arias-1',
      topic: 'Punto de venta ágil para vender mejor',
      content_url: 'https://cdn.test/arias-pos.png',
      content_type: 'image',
      source: 'chatgpt',
      editorial_line: 'AI + LEAN™',
      target_account_ids: [
        { platform: 'facebook', account_id: 'pg-arias', account_name: 'Arias Group' },
        { platform: 'instagram', account_id: 'ig-arias', account_name: 'Arias Group' },
      ],
      captions: { default: 'Controla tus ventas, sucursales y facturas DTE con Arias ERP.' },
      created_at: '2026-11-29T10:00:00Z',
    },
    {
      id: 'arias-ig',
      topic: 'Comisiones claras, equipo motivado',
      content_url: 'https://cdn.test/arias-comm.png',
      content_type: 'image',
      source: 'chatgpt',
      editorial_line: 'General',
      target_account_ids: [{ platform: 'instagram', account_id: 'ig-arias', account_name: 'Arias Group' }],
      captions: { default: 'Liquidación automática de comisiones.' },
      created_at: '2026-11-29T09:00:00Z',
    },
  ];

  const aiFlyers = [
    { id: 'ai-ensivar', prompt_used: 'Tu paraíso EnSivar cerca del mar', selected_url: 'https://cdn.test/ai-ensivar.png', created_at: '2026-11-29T08:00:00Z' },
    { id: 'ai-arias', prompt_used: 'Flyer Arias Group ERP inventario DTE', selected_url: 'https://cdn.test/ai-arias.png', created_at: '2026-11-29T08:00:00Z' },
  ];
  const studioFlyers = [
    { id: 'st-generic', name: 'Plantilla sin marca EnSivar club', thumbnail_url: 'https://cdn.test/st-ensivar.png', created_at: '2026-11-29T08:00:00Z' },
    { id: 'st-arias', name: 'Arias Group Demo ERP', thumbnail_url: 'https://cdn.test/st-arias.png', created_at: '2026-11-29T08:00:00Z' },
  ];

  // 1) Selecting Arias Group returns ONLY Arias Group + its IG sister account + Arias-named flyers
  const ariasRes = helpersMod.filterLibraryMediaByPage({
    selectedPageId: 'pg-arias',
    selectedPageName: 'Arias Group',
    socialAccounts,
    socialPosts,
    aiFlyers,
    studioFlyers,
  });
  assert.deepEqual(
    ariasRes.map((i) => i.id),
    ['sp_arias-1', 'sp_arias-ig', 'ai_ai-arias', 'st_st-arias'],
  );

  // 2) Selecting Iclesia returns ONLY Iclesia posts
  const iclesiaRes = helpersMod.filterLibraryMediaByPage({
    selectedPageId: 'pg-iclesia',
    selectedPageName: 'Iclesia',
    socialAccounts,
    socialPosts,
    aiFlyers,
    studioFlyers,
  });
  assert.ok(iclesiaRes.length > 0 && iclesiaRes.every((i) => i.id.startsWith('sp_ic-')));

  // 3) Selecting Jimmy Arias returns AI + LEAN post on Jimmy Arias, never Arias Group or Iclesia
  const jimmyRes = helpersMod.filterLibraryMediaByPage({
    selectedPageId: 'pg-jimmy',
    selectedPageName: 'Jimmy Arias',
    socialAccounts,
    socialPosts,
    aiFlyers,
    studioFlyers,
  });
  assert.deepEqual(jimmyRes.map((i) => i.id), ['sp_lean-1']);

  // 4) Single-brand tenant retains untagged ai_generated_flyers & marketing_flyers
  const singleTenantRes = helpersMod.filterLibraryMediaByPage({
    selectedPageId: 'pg-only',
    selectedPageName: 'Mi Empresa Única',
    socialAccounts: [
      { id: 'acc-only', platform: 'facebook', account_id: 'pg-only', account_name: 'Mi Empresa Única' },
    ],
    socialPosts: [],
    aiFlyers: [{ id: 'f1', prompt_used: 'Promo sin nombre de marca', selected_url: 'https://cdn.test/f1.png' }],
    studioFlyers: [{ id: 's1', name: 'Diseño genérico', thumbnail_url: 'https://cdn.test/s1.png' }],
  });
  assert.deepEqual(singleTenantRes.map((i) => i.id), ['ai_f1', 'st_s1']);
});

test('7. isMetaLeadgenTosError & formatMetaGraphError detect LeadGen TOS across Spanish, English, and Meta subcodes', () => {
  const spanishErr = {
    error_subcode: 1487390,
    error_user_msg:
      'No puedes publicar anuncios para clientes potenciales hasta que tu página de Facebook acepte las Condiciones del servicio de generación de clientes potenciales de Facebook.',
  };
  assert.equal(helpersMod.isMetaLeadgenTosError(spanishErr), true);
  assert.match(helpersMod.formatMetaGraphError(spanishErr, 'fallback'), /leadgen\/tos/);

  const englishSubcodeErr = { error_subcode: 1815195, message: 'Permission error' };
  assert.equal(helpersMod.isMetaLeadgenTosError(englishSubcodeErr), true);
  assert.match(helpersMod.formatMetaGraphError(englishSubcodeErr, 'fallback'), /leadgen\/tos/);

  const englishMsgErr = { error_subcode: 999, message: 'Lead generation TOS not accepted' };
  assert.equal(helpersMod.isMetaLeadgenTosError(englishMsgErr), true);

  // App in Development Mode subcode 1885183 must NOT trigger false LeadGen TOS banner
  const devModeErr = {
    error_subcode: 1885183,
    error_user_msg: 'La publicación con contenido publicitario se creó con una app que se encuentra en modo de desarrollo.',
  };
  assert.equal(helpersMod.isMetaLeadgenTosError(devModeErr), false);

  const spanishNoSubcode = {
    message: 'Falta aceptar las Condiciones del servicio de generación de clientes potenciales',
  };
  assert.equal(helpersMod.isMetaLeadgenTosError(spanishNoSubcode), true);

  const unrelatedErr = { error_subcode: 999999, message: 'Invalid budget amount' };
  assert.equal(helpersMod.isMetaLeadgenTosError(unrelatedErr), false);
});

test('8. matchesCrmDirectCampaign with match_scope=ad_only isolates CRM ads inside shared agency campaigns', () => {
  const mixedRecords = [
    {
      id: 'shared-crm-1',
      campaign_id: '52579508984031',
      ad_id: '999000111222',
      form_id: 'form-crm-direct',
      intake_mode: 'crm_direct',
      match_scope: 'ad_only',
    },
    {
      id: 'shared-crm-2',
      campaign_id: '52579508984031',
      ad_id: '999000111333',
      form_id: 'form-crm-direct-2',
      intake_mode: 'crm_direct',
      match_scope: 'ad_only',
    },
    {
      id: 'standalone-crm',
      campaign_id: '777888999000',
      ad_id: '777888999111',
      form_id: 'form-standalone',
      intake_mode: 'crm_direct',
      match_scope: 'campaign',
    },
  ];

  // CRM ad #1 and #2 inside the SAME shared campaign match their exact rows
  assert.equal(
    mod.matchesCrmDirectCampaign(mixedRecords, {
      campaign_id: '52579508984031',
      ad_id: '999000111222',
      form_id: 'form-crm-direct',
    })?.id,
    'shared-crm-1',
  );
  assert.equal(
    mod.matchesCrmDirectCampaign(mixedRecords, {
      campaign_id: '52579508984031',
      ad_id: '999000111333',
      form_id: 'form-crm-direct-2',
    })?.id,
    'shared-crm-2',
  );

  // External agency's ad inside the EXACT SAME shared campaign MUST be rejected
  assert.equal(
    mod.matchesCrmDirectCampaign(mixedRecords, {
      campaign_id: '52579508984031',
      ad_id: '52579554093999',
      form_id: 'form-agency-sheet',
    }),
    null,
  );

  // Even without ad_id, campaign_id match alone MUST NOT hijack external ads in an ad_only shared campaign
  assert.equal(
    mod.matchesCrmDirectCampaign(mixedRecords, {
      campaign_id: '52579508984031',
      ad_id: null,
      form_id: 'form-crm-direct',
    }),
    null,
  );

  // Standalone CRM campaign still matches by campaign_id
  assert.equal(
    mod.matchesCrmDirectCampaign(mixedRecords, {
      campaign_id: '777888999000',
      ad_id: '777888999222',
      form_id: 'form-standalone',
    })?.id,
    'standalone-crm',
  );
});

test('9. buildMetaLeadFormQuestions builds valid Meta Instant Form questions from switch toggles & fallback', () => {
  // Always enforces FULL_NAME and PHONE first without duplicates, plus selected standard & custom choice questions
  const built = helpersMod.buildMetaLeadFormQuestions([
    { kind: 'standard', meta_type: 'EMAIL' },
    { kind: 'standard', meta_type: 'PHONE' },
    { kind: 'standard', meta_type: 'COMPANY_NAME' },
    {
      kind: 'custom',
      key: 'punto_de_mejora',
      label: '¿Cuál es tu principal punto de mejora hoy?',
      options: ['Facturación DTE', 'Inventarios', 'CRM'],
    },
    {
      kind: 'custom',
      key: 'comentarios',
      label: '¿Algo más para tu demo?',
    },
  ]);

  assert.equal(built[0].type, 'FULL_NAME');
  assert.equal(built[1].type, 'PHONE');
  assert.equal(built[2].type, 'EMAIL');
  assert.equal(built[3].type, 'COMPANY_NAME');
  assert.equal(built[4].type, 'CUSTOM');
  assert.equal(built[4].key, 'punto_de_mejora');
  assert.deepEqual(built[4].options, [
    { value: 'Facturación DTE', key: 'punto_de_mejora_opt_1' },
    { value: 'Inventarios', key: 'punto_de_mejora_opt_2' },
    { value: 'CRM', key: 'punto_de_mejora_opt_3' },
  ]);
  assert.deepEqual(built[5], {
    type: 'CUSTOM',
    key: 'comentarios',
    label: '¿Algo más para tu demo?',
  });

  // Fallback when fields are omitted
  const fallback = helpersMod.buildMetaLeadFormQuestions(undefined, '¿Qué área deseas optimizar?');
  assert.deepEqual(fallback.map((q) => q.type), ['FULL_NAME', 'PHONE', 'EMAIL', 'COMPANY_NAME', 'JOB_TITLE', 'CUSTOM']);
  assert.equal(fallback[5].key, 'punto_de_mejora');
});

test('10. normalizeMetaDirectLead maps real 10-field ERP Meta form (Google Sheet parity) cleanly without extra duplicate keys', () => {
  const norm = mod.normalizeMetaDirectLead(
    {
      id: '1999000111222',
      created_time: '2026-11-30T03:00:00+0000',
      campaign_name: 'CAMPAÑA CLIENTES POTENCIALES - OCTUBRE 2026',
      ad_name: 'ERP_LEADS_ALWAYS_ON_SV',
      field_data: [
        { name: '¿a_qué_rubro_o_industria_pertenece_tu_negocio?', values: ['Comercio y tiendas'] },
        { name: '¿cuántas_facturas_o_documentos_emite_tu_empresa_aproximadamente_al_año?', values: ['De 500 a 2,000'] },
        { name: '¿cómo_gestionas_actualmente_las_operaciones_de_tu_negocio?', values: ['Manualmente (Excel, papel, etc.)'] },
        { name: '¿qué_área_de_tu_negocio_te_interesa_mejorar_principalmente?', values: ['Inventarios y productos'] },
        { name: '¿cuándo_te_gustaría_implementar_un_sistema_erp?', values: ['Lo antes posible'] },
        { name: 'email', values: ['gerencia@tiendacentral.sv'] },
        { name: 'full_name', values: ['Roberto Alvarez'] },
        { name: 'phone_number', values: ['+503 7788-9900'] },
        { name: 'company_name', values: ['Comercial Central SV'] },
        { name: 'job_title', values: ['Propietario'] },
      ],
    },
    { campaignName: 'CAMPAÑA CLIENTES POTENCIALES - OCTUBRE 2026', adName: 'ERP_LEADS_ALWAYS_ON_SV', formName: 'Cliente Potenciales form - 1026' },
  );

  assert.equal(norm.name, 'Roberto Alvarez');
  assert.equal(norm.phoneDisplay, '+50377889900');
  assert.equal(norm.email, 'gerencia@tiendacentral.sv');
  assert.equal(norm.companyName, 'Comercial Central SV');
  assert.equal(norm.role, 'Propietario');
  assert.equal(norm.rawIndustry, 'Comercio y tiendas');
  assert.equal(norm.mappedIndustry, 'Tienda/ Abarroteria/Supermercados');
  assert.equal(norm.volume, 'De 500 a 2,000');
  assert.equal(norm.currentMethod, 'Manualmente (Excel, papel, etc.)');
  assert.equal(norm.improvementArea, 'Inventarios y productos');
  assert.equal(norm.urgency, 'Lo antes posible');
  assert.equal(norm.productHint, 'ERP');
  assert.equal(norm.priority, 'very_high');
  assert.equal(norm.rawFields['INDUSTRIA'], 'Comercio y tiendas');
  assert.equal(norm.rawFields['FACTURAS ANUAL'], 'De 500 a 2,000');
  assert.equal(norm.rawFields['METODO DE GESTION ACTUAL'], 'Manualmente (Excel, papel, etc.)');
  assert.equal(norm.rawFields['PUNTO DE MEJORA'], 'Inventarios y productos');
  assert.equal(norm.rawFields['URGENCIA DE PROYECTO'], 'Lo antes posible');
  // Matched raw Spanish keys MUST NOT leak as duplicate keys inside canonical rawFields
  assert.equal(norm.rawFields['¿a_qué_rubro_o_industria_pertenece_tu_negocio?'], undefined);
  assert.equal(norm.metaRawFields['¿a_qué_rubro_o_industria_pertenece_tu_negocio?'], 'Comercio y tiendas');

  const mem = mod.buildDirectMetaAiMemoryFacts(norm, { campaignName: 'CAMPAÑA CLIENTES POTENCIALES', adName: 'ERP_LEADS_ALWAYS_ON_SV' });
  assert.equal(mem.industria, 'Tienda/ Abarroteria/Supermercados');
  assert.equal(mem.facturas_anual, 'De 500 a 2,000');
  assert.equal(mem.punto_de_mejora, 'Inventarios y productos');
  assert.equal(mem.producto_interes, 'ERP');
});

test('11. normalizeMetaDirectLead maps real 8-field SIPLE Meta form to SIPLE product & Inmobiliaria industry', () => {
  const norm = mod.normalizeMetaDirectLead({
    id: '2999000111222',
    field_data: [
      { name: '¿cómo_gestionas_actualmente_las_operaciones_de_tu_negocio?', values: ['Manualmente (Excel, papel, etc.)'] },
      { name: '¿cuándo_te_gustaría_implementar_un_sistema_siple?', values: ['En los próximos 1 a 3 meses'] },
      { name: '¿cuantos_proyectos_de_lotificación_tienes_disponibles?', values: ['4 a 6 proyectos'] },
      { name: 'email', values: ['lotes@grupoinmobiliario.sv'] },
      { name: 'full_name', values: ['María Fernanda Ramos'] },
      { name: 'phone_number', values: ['71234567'] },
      { name: 'company_name', values: ['Inmobiliaria El Bosque'] },
      { name: 'job_title', values: ['Directora Comercial'] },
    ],
  });

  assert.equal(norm.productHint, 'SIPLE');
  assert.equal(norm.projectsCount, '4 a 6 proyectos');
  assert.equal(norm.mappedIndustry, 'Inmobiliarias/Lotificadoras/Administradoras');
  assert.equal(norm.rawFields['CANTIDAD DE PROYECTOS DISPONIBLES'], '4 a 6 proyectos');
  assert.equal(norm.priority, 'high');
});

test('12. normalizeMetaFormQuestions formats Meta questions & buildMetaLeadFormQuestions preserves commas inside options', () => {
  const normalized = helpersMod.normalizeMetaFormQuestions([
    { type: 'FULL_NAME', key: 'full_name', label: 'Full name' },
    { type: 'PHONE', key: 'phone_number', label: 'Phone number' },
    {
      type: 'CUSTOM',
      key: '¿a_qué_rubro_o_industria_pertenece_tu_negocio?',
      label: '¿A qué rubro o industria pertenece tu negocio?',
      options: [{ value: 'Comercio y tiendas' }, { value: 'Distribución y ventas al por mayor' }],
    },
    {
      type: 'CUSTOM',
      key: '¿cuántas_facturas_o_documentos_emite_tu_empresa_aproximadamente_al_año?',
      label: '¿Cuántas facturas o documentos emite tu empresa aproximadamente al año?',
      options: [{ value: 'Menos de 500' }, { value: 'De 500 a 2,000' }],
    },
  ]);

  assert.equal(normalized.length, 4);
  assert.equal(normalized[0].crm_target, 'Nombre');
  assert.equal(normalized[1].crm_target, 'WhatsApp');
  assert.equal(normalized[2].crm_target, 'Industria');
  assert.deepEqual(normalized[2].options, ['Comercio y tiendas', 'Distribución y ventas al por mayor']);
  assert.equal(normalized[3].crm_target, 'Facturas Anuales');

  const built = helpersMod.buildMetaLeadFormQuestions([
    { kind: 'standard', meta_type: 'COMPANY_NAME' },
    {
      kind: 'custom',
      key: 'metodo_actual',
      label: '¿Cómo gestionas actualmente las operaciones de tu negocio?',
      options: ['Manualmente (Excel, papel, etc.)', 'Con un sistema propio'],
    },
    {
      kind: 'custom',
      key: 'facturas_anuales',
      label: '¿Cuántas facturas o documentos emite tu empresa aproximadamente al año?',
      options: ['Menos de 500', 'De 500 a 2,000'],
    },
  ]);
  const metodo = built.find((q) => q.key === 'metodo_actual');
  const facturas = built.find((q) => q.key === 'facturas_anuales');
  assert.equal(metodo.options[0].value, 'Manualmente (Excel, papel, etc.)');
  assert.equal(facturas.options[1].value, 'De 500 a 2,000');
});

test('13. buildMetaLeadFormQuestions strictSelection supports toggleable Obligatorio/Opcional fields without leaking invalid keys to Meta', () => {
  // User disables FULL_NAME and marks custom question optional while keeping PHONE + EMAIL required
  const strictBuilt = helpersMod.buildMetaLeadFormQuestions(
    [
      { kind: 'standard', meta_type: 'PHONE', required: true },
      { kind: 'standard', meta_type: 'EMAIL', required: true },
      { kind: 'standard', meta_type: 'COMPANY_NAME', required: false },
      {
        kind: 'custom',
        key: 'punto_de_mejora',
        label: '¿Qué área de tu negocio te interesa mejorar principalmente?',
        required: true,
        options: ['Facturación electrónica', 'Inventarios y productos'],
      },
      {
        kind: 'custom',
        key: 'facturas_anuales',
        label: '¿Cuántas facturas emites al año?',
        required: false,
        options: ['Menos de 500', 'Más de 500'],
      },
    ],
    undefined,
    { strictSelection: true },
  );

  assert.deepEqual(
    strictBuilt.filter((q) => q.type !== 'CUSTOM').map((q) => q.type),
    ['PHONE', 'EMAIL', 'COMPANY_NAME'],
  );

  const reqCustom = strictBuilt.find((q) => q.key === 'punto_de_mejora');
  assert.equal(reqCustom.label, '¿Qué área de tu negocio te interesa mejorar principalmente?');
  assert.equal(reqCustom.options.length, 2);

  const optCustom = strictBuilt.find((q) => q.key === 'facturas_anuales');
  assert.equal(optCustom.label, '¿Cuántas facturas emites al año? (Opcional)');
  assert.equal(optCustom.options[2].value, 'Prefiero no responder');

  // Guardrail: never leak unsupported `required` property into Meta Graph API objects
  assert.equal(strictBuilt.some((q) => 'required' in q), false);

  // Guardrail: if user disables both PHONE and EMAIL in strict mode, PHONE is restored automatically
  const contactGuard = helpersMod.buildMetaLeadFormQuestions(
    [{ kind: 'standard', meta_type: 'FULL_NAME', required: true }],
    undefined,
    { strictSelection: true },
  );
  assert.deepEqual(contactGuard.map((q) => q.type), ['PHONE', 'FULL_NAME']);
});

test('14. isMetaScheduleExpired rejects past end_time (Oct 31, 2026) and COMPLETED/ARCHIVED while keeping active always-on', () => {
  const nowMs = Date.parse('2026-11-30T05:55:00Z');
  assert.equal(helpersMod.isMetaScheduleExpired('2026-10-31T23:59:59-06:00', 'ACTIVE', nowMs), true);
  assert.equal(helpersMod.isMetaScheduleExpired(null, 'COMPLETED', nowMs), true);
  assert.equal(helpersMod.isMetaScheduleExpired(null, 'ARCHIVED', nowMs), true);
  assert.equal(helpersMod.isMetaScheduleExpired('2026-12-31T23:59:59-06:00', 'ACTIVE', nowMs), false);
  assert.equal(helpersMod.isMetaScheduleExpired(null, 'ACTIVE', nowMs), false);
});

test('15. normalizeMetaDirectLead translates Meta internal *_opt_N keys (live Meta map & default fallback) and restores very_high priority', () => {
  // Real Beatriz Cuenca payload with internal Meta option keys
  const normFallback = mod.normalizeMetaDirectLead(
    {
      id: 'lead-beatriz-01',
      created_time: '2026-12-02T22:35:02+0000',
      campaign_name: 'CLIENTES_POTENCIAL_LEADS_ALWAYS_ON_SV',
      ad_name: 'Anuncio 1',
      field_data: [
        { name: 'full_name', values: ['Beatriz Cuenca'] },
        { name: 'phone_number', values: ['76001234'] },
        { name: 'company_name', values: ['Grupo Tora'] },
        { name: 'job_title', values: ['Socia'] },
        { name: 'urgencia_de_proyecto', values: ['urgencia_de_proyecto_opt_1'] },
        { name: 'punto_de_mejora', values: ['punto_de_mejora_opt_2'] },
        { name: 'facturas_anuales', values: ['facturas_anuales_opt_4'] },
        { name: 'metodo_actual', values: ['metodo_actual_opt_1'] },
        { name: 'rubro_industria', values: ['rubro_industria_opt_1'] },
      ],
    },
    { campaignName: 'CLIENTES_POTENCIAL_LEADS_ALWAYS_ON_SV', adName: 'Anuncio 1' },
  );

  assert.equal(normFallback.urgency, 'Lo antes posible');
  assert.equal(normFallback.improvementArea, 'Inventarios y productos');
  assert.equal(normFallback.volume, 'De 5,001 a 10,000');
  assert.equal(normFallback.currentMethod, 'Manualmente (Excel, papel, etc.)');
  assert.equal(normFallback.rawIndustry, 'Comercio y tiendas');
  assert.equal(normFallback.priority, 'very_high');
  assert.equal(normFallback.rawFields['URGENCIA DE PROYECTO'], 'Lo antes posible');
  assert.equal(normFallback.rawFields['PUNTO DE MEJORA'], 'Inventarios y productos');
  assert.equal(normFallback.rawFields['FACTURAS ANUAL'], 'De 5,001 a 10,000');
  assert.equal(normFallback.rawFields['METODO DE GESTION ACTUAL'], 'Manualmente (Excel, papel, etc.)');

  // Live Meta Graph API form questions map overrides defaults for customized forms
  const liveMap = mod.buildMetaFormOptionLabelMap([
    {
      key: 'punto_de_mejora',
      type: 'CUSTOM',
      options: [
        { key: 'punto_de_mejora_opt_1', value: 'Nómina y planilla' },
        { key: 'punto_de_mejora_opt_2', value: 'Control de sucursales' },
      ],
    },
  ]);
  assert.equal(liveMap.punto_de_mejora_opt_2, 'Control de sucursales');

  const normLive = mod.normalizeMetaDirectLead(
    {
      id: 'lead-custom-02',
      field_data: [
        { name: 'full_name', values: ['Luis Custom'] },
        { name: 'phone_number', values: ['79001122'] },
        { name: 'punto_de_mejora', values: ['punto_de_mejora_opt_2'] },
      ],
    },
    { optionLabelMap: liveMap },
  );
  assert.equal(normLive.improvementArea, 'Control de sucursales');

  // Deep payload & notes repair helper cleans nested fields + reentries without breaking commas in numbers
  const repairedDeep = mod.replaceMetaOptionCodesDeep(
    {
      fields: {
        'URGENCIA DE PROYECTO': 'urgencia_de_proyecto_opt_1',
        'FACTURAS ANUAL': 'facturas_anuales_opt_4',
      },
      reentries: [{ urgency: 'urgencia_de_proyecto_opt_2', improvement_area: 'punto_de_mejora_opt_2' }],
    },
    liveMap,
  );
  assert.equal(repairedDeep.fields['URGENCIA DE PROYECTO'], 'Lo antes posible');
  assert.equal(repairedDeep.fields['FACTURAS ANUAL'], 'De 5,001 a 10,000');
  assert.equal(repairedDeep.reentries[0].urgency, 'En los próximos 1 a 3 meses');
  assert.equal(repairedDeep.reentries[0].improvement_area, 'Control de sucursales');
  assert.equal(mod.hasMetaOptionKeyCode(repairedDeep), false);
});
