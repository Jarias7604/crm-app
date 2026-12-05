import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-social-agency-tests-'));

let intakeMod;
let helpersMod;
let agencyFrontendMod;

test.before(async () => {
  const intakeOut = path.join(tmpDir, 'metaDirectLeadIntake.mjs');
  const helpersOut = path.join(tmpDir, 'metaAdsHelpers.mjs');
  const agencyOut = path.join(tmpDir, 'socialAgencyService.mjs');

  // Create a lightweight stub for ../supabase so pure frontend helpers import without Vite env vars
  const supabaseStubPlugin = {
    name: 'stub-supabase',
    setup(build) {
      build.onResolve({ filter: /^\.\.\/supabase$/ }, () => ({
        path: 'supabase-stub',
        namespace: 'stub',
      }));
      build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: 'export const supabase = {};',
        loader: 'js',
      }));
    },
  };

  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/_shared/metaDirectLeadIntake.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: intakeOut,
    }),
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/meta-ads-insights/helpers.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: helpersOut,
    }),
    esbuild.build({
      entryPoints: [path.resolve('src/services/social/socialAgencyService.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: agencyOut,
      plugins: [supabaseStubPlugin],
    }),
  ]);

  intakeMod = await import(pathToFileURL(intakeOut).href);
  helpersMod = await import(pathToFileURL(helpersOut).href);
  agencyFrontendMod = await import(pathToFileURL(agencyOut).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('1. Hybrid Direct+Sheet intake recognizes exclusive Directo CRM forms even on external agency campaigns', () => {
  assert.equal(
    intakeMod.isExclusiveCrmDirectForm({
      intake_mode: 'crm_direct',
      form_id: '29781490044870280',
      form_name: 'Arias Group — Directo CRM',
    }),
    true,
  );
  assert.equal(
    intakeMod.isExclusiveCrmDirectForm({
      intake_mode: 'crm_direct',
      form_id: '99887766',
      form_name: 'Mi Empresa - directo crm (v2)',
    }),
    true,
  );
  assert.equal(
    intakeMod.isExclusiveCrmDirectForm({
      intake_mode: 'crm_direct',
      form_id: '1100456339568992',
      form_name: 'Formulario SIPLE Diciembre 2026',
    }),
    false,
  );
  assert.equal(intakeMod.isExclusiveCrmDirectForm(null), false);

  const crmRows = [
    {
      id: 'row-always-on',
      campaign_id: '519000111222',
      ad_id: '519000111333',
      form_id: '29781490044870280',
      form_name: 'Arias Group — Directo CRM',
      intake_mode: 'crm_direct',
    },
    {
      id: 'row-sheet-only',
      campaign_id: '525999000111',
      ad_id: '525999000222',
      form_id: '29781490044870280',
      form_name: 'Arias Group — Directo CRM',
      intake_mode: 'external_sheet',
    },
  ];

  // External December campaign using exclusive Directo CRM form -> ACCEPTED (rescues ERP leads!)
  const rescued = intakeMod.matchesCrmDirectCampaign(crmRows, {
    campaign_id: '52590277678231',
    ad_id: '52590277679431',
    form_id: '29781490044870280',
  });
  assert.equal(rescued?.id, 'row-always-on');

  // External campaign using agency's old Sheet form -> REJECTED (zero duplicate with Google Sheet)
  const agencySheetForm = intakeMod.matchesCrmDirectCampaign(crmRows, {
    campaign_id: '52590277678231',
    ad_id: '52590277679111',
    form_id: '1100456339568992',
  });
  assert.equal(agencySheetForm, null);

  // Explicitly marked external_sheet campaign -> STILL REJECTED even with Directo CRM form
  const excluded = intakeMod.matchesCrmDirectCampaign(crmRows, {
    campaign_id: '525999000111',
    ad_id: '525999000222',
    form_id: '29781490044870280',
  });
  assert.equal(excluded, null);
});

test('2. buildCampaignEntityBreakdown attributes exact ad_id first and distributes duplicate ad names by Meta capacity', () => {
  const adsets = [
    { id: 'as-open', name: 'SIPLE | audiencia abierta', status: 'ACTIVE', daily_budget: '1000' },
    { id: 'as-b2b', name: 'SIPLE | audiencia intereses B2B', status: 'ACTIVE', daily_budget: '1000' },
    { id: 'as-erp', name: 'ERP | audiencia intereses B2B', status: 'ACTIVE', daily_budget: '500' },
  ];

  const ads = [
    { id: 'ad-siple-open', name: 'Estatico - Donde consultas los pagos de cada lote', adset_id: 'as-open', status: 'ACTIVE' },
    { id: 'ad-siple-b2b', name: 'Estatico - Donde consultas los pagos de cada lote', adset_id: 'as-b2b', status: 'ACTIVE' },
    { id: 'ad-erp', name: 'Estatico ERP - Comisiones claras', adset_id: 'as-erp', status: 'ACTIVE' },
  ];

  const adsetInsights = [
    { adset_id: 'as-open', spend: '7.09', impressions: '1200', reach: '1000', clicks: '32', actions: [{ action_type: 'lead', value: '2' }] },
    { adset_id: 'as-b2b', spend: '3.91', impressions: '800', reach: '700', clicks: '28', actions: [{ action_type: 'lead', value: '1' }] },
    { adset_id: 'as-erp', spend: '5.76', impressions: '900', reach: '850', clicks: '55', actions: [{ action_type: 'lead', value: '2' }] },
  ];

  const adInsights = [
    { ad_id: 'ad-siple-open', spend: '7.09', impressions: '1200', reach: '1000', clicks: '32', actions: [{ action_type: 'lead', value: '2' }] },
    { ad_id: 'ad-siple-b2b', spend: '3.91', impressions: '800', reach: '700', clicks: '28', actions: [{ action_type: 'lead', value: '1' }] },
    { ad_id: 'ad-erp', spend: '5.76', impressions: '900', reach: '850', clicks: '55', actions: [{ action_type: 'lead', value: '2' }] },
  ];

  const matchedLeads = [
    // 3 SIPLE leads from Google Sheet (only have ad_name, no ad_id)
    { id: 'l1', status: 'Seguimiento', amount: 0, is_won: false, ad_name: 'Estatico - Donde consultas los pagos de cada lote' },
    { id: 'l2', status: 'Seguimiento', amount: 0, is_won: false, ad_name: 'Estatico - Donde consultas los pagos de cada lote' },
    { id: 'l3', status: 'Prospecto', amount: 0, is_won: false, ad_name: 'Estatico - Donde consultas los pagos de cada lote' },
    // 2 ERP leads from Directo CRM (exact ad_id!)
    { id: 'l4', status: 'Prospecto', amount: 0, is_won: false, ad_id: 'ad-erp', ad_name: 'Estatico ERP - Comisiones claras' },
    { id: 'l5', status: 'Prospecto', amount: 0, is_won: false, ad_id: 'ad-erp', ad_name: 'Estatico ERP - Comisiones claras' },
  ];

  const breakdown = helpersMod.buildCampaignEntityBreakdown({
    adsetsMeta: adsets,
    adsetsInsights: adsetInsights,
    adsMeta: ads,
    adsInsights: adInsights,
    crmLeads: matchedLeads,
    objective: 'OUTCOME_LEADS',
  });

  const byId = Object.fromEntries(breakdown.ads.map((a) => [a.id, a]));
  assert.equal(byId['ad-siple-open'].crm_leads, 2, 'AdSet Open should receive 2 leads up to its Meta capacity');
  assert.equal(byId['ad-siple-b2b'].crm_leads, 1, 'AdSet B2B should receive remaining 1 lead (not 0!)');
  assert.equal(byId['ad-erp'].crm_leads, 2, 'Exact ad_id ERP leads should match ad-erp 2/2');
});

test('3. buildMetaAdSetTargeting builds clean Open and B2B flexible_spec targeting with Advantage+ toggle', () => {
  const open = helpersMod.buildMetaAdSetTargeting({
    countries: ['sv', 'INVALID', 'gt'],
    age_min: 16,
    age_max: 90,
    advantage_audience: true,
  });
  assert.deepEqual(open.geo_locations.countries, ['SV', 'GT']);
  assert.equal(open.age_min, 18);
  assert.equal(open.age_max, 65);
  assert.equal(open.flexible_spec, undefined);
  assert.equal(open.targeting_automation.advantage_audience, 1);

  const b2b = helpersMod.buildMetaAdSetTargeting({
    countries: ['SV'],
    age_min: 25,
    age_max: 58,
    interests: [
      { id: '6003139266461', name: 'ERP' },
      { id: '6003139266461', name: 'ERP Duplicate' },
      { id: 'bad-id', name: 'Ignored' },
    ],
    work_positions: [{ id: '108415232512255', name: 'Gerente General' }],
    advantage_audience: false,
  });
  assert.equal(b2b.targeting_automation.advantage_audience, 0);
  assert.equal(Array.isArray(b2b.flexible_spec), true);
  assert.equal(b2b.flexible_spec[0].interests.length, 1);
  assert.equal(b2b.flexible_spec[0].interests[0].id, '6003139266461');
  assert.equal(b2b.flexible_spec[0].work_positions.length, 1);
  assert.equal(b2b.flexible_spec[0].work_positions[0].id, '108415232512255');
});

test('4. Agency backend helpers enforce daily budget cap, campaign isolation, and PII/sales privacy shield', () => {
  const scope = {
    enabled: true,
    user_id: 'agency-user-1',
    company_id: 'comp-1',
    can_planning: true,
    can_publish: true,
    can_meta_ads: true,
    publish_requires_approval: true,
    allowed_account_ids: ['acc-1'],
    allowed_page_ids: ['1419411104579894'],
    campaign_scope: 'own_and_assigned',
    assigned_campaign_ids: ['camp-assigned'],
    owned_campaign_ids: ['camp-own'],
    max_daily_budget_usd: 25,
  };

  // Budget cap validation
  assert.equal(helpersMod.validateAgencyDailyBudgetCap(20, scope.max_daily_budget_usd).ok, true);
  assert.equal(helpersMod.validateAgencyDailyBudgetCap(25, scope.max_daily_budget_usd).ok, true);
  const overCap = helpersMod.validateAgencyDailyBudgetCap(30, scope.max_daily_budget_usd);
  assert.equal(overCap.ok, false);
  assert.match(overCap.error, /límite de presupuesto diario/i);

  // Campaign visibility
  assert.equal(helpersMod.isCampaignVisibleToAgency('camp-own', scope), true);
  assert.equal(helpersMod.isCampaignVisibleToAgency('camp-assigned', scope), true);
  assert.equal(helpersMod.isCampaignVisibleToAgency('camp-other', scope), false);

  // Insights response sanitization (strips other campaigns, PII, sales, ROI, CAPI, guardrails)
  const rawInsights = {
    connected: true,
    campaigns: [
      {
        campaign_id: 'camp-assigned',
        campaign_name: 'Campaña Diciembre',
        spend: 26.43,
        impressions: 5900,
        reach: 4200,
        clicks: 172,
        link_clicks: 100,
        meta_leads: 5,
        crm_leads: 5,
        crm_erroneous_leads: 1,
        crm_won_deals: 2,
        crm_won_amount: 4500,
        crm_open_leads: 3,
        crm_open_amount: 9000,
        roas: 170.26,
      },
      {
        campaign_id: 'camp-other',
        campaign_name: 'Campaña Privada Admin',
        spend: 100,
        impressions: 20000,
        reach: 15000,
        clicks: 400,
        link_clicks: 250,
        meta_leads: 12,
        crm_leads: 12,
        crm_won_deals: 4,
        crm_won_amount: 12000,
        roas: 120,
      },
    ],
    summary: { spend: 126.43, meta_leads: 17 },
    crm: {
      total_leads: 80,
      won_deals: 6,
      won_amount: 16500,
      won_items: [{ id: 'lead-1', name: 'Secreto SA', amount: 4500 }],
      meta_lead_quality: {
        total_leads: 17,
        valid_leads: 16,
        erroneous_leads: 1,
        won_leads: 6,
        won_amount: 16500,
        erroneous_items: [{ id: 'lead-bad', name: 'Juan Secreto', phone: '+50377778888' }],
        uncontacted_items: [{ id: 'lead-u', name: 'María Secreta', phone: '+50371112222' }],
        bucket_lead_ids: { won: ['lead-1'], erroneous: ['lead-bad'] },
      },
    },
    unattributed_crm: { leads: 3, won_deals: 1, won_amount: 2000 },
    capi_status: { enabled: true, dataset_id: 'secret-pixel' },
    guardrail_rule: { max_cpl_usd: 18 },
    guardrail_events: [{ id: 'ev-1' }],
  };

  const sanitized = helpersMod.sanitizeAgencyInsightsResponse(rawInsights, scope);
  assert.equal(sanitized.agency_scoped, true);
  assert.equal(sanitized.campaigns.length, 1);
  assert.equal(sanitized.campaigns[0].campaign_id, 'camp-assigned');
  assert.equal(sanitized.campaigns[0].crm_leads, 5);
  assert.equal(sanitized.campaigns[0].crm_erroneous_leads, 1);
  assert.equal(sanitized.campaigns[0].crm_won_deals, 0);
  assert.equal(sanitized.campaigns[0].crm_won_amount, 0);
  assert.equal(sanitized.campaigns[0].roas, null);
  assert.equal(sanitized.summary.spend, 26.43);
  assert.equal(sanitized.summary.meta_leads, 5);
  assert.deepEqual(sanitized.crm.won_items, []);
  assert.equal(sanitized.crm.won_amount, 0);
  assert.deepEqual(sanitized.crm.meta_lead_quality.erroneous_items, []);
  assert.deepEqual(sanitized.crm.meta_lead_quality.uncontacted_items, []);
  assert.equal(sanitized.capi_status, null);
  assert.equal(sanitized.guardrail_rule, null);
  assert.deepEqual(sanitized.guardrail_events, []);

  // Detail PII sanitization
  const detail = helpersMod.sanitizeCampaignDetailForAgency({
    funnel: { leads_meta: 5, leads_crm: 5, open_pipeline_count: 3, open_pipeline_amount: 9000, won_deals: 2, won_amount: 4500 },
    leads: [{ id: 'l1', name: 'Villalta Nohemy', phone: '+50360322324' }],
    ads: [{ id: 'ad-1', crm_leads: 2, crm_won_deals: 1, crm_won_amount: 2500 }],
    adsets: [{ id: 'as-1', crm_leads: 2, crm_won_deals: 1, crm_won_amount: 2500 }],
  });
  assert.equal(detail.agency_scoped, true);
  assert.deepEqual(detail.leads, []);
  assert.equal(detail.funnel.leads_crm, 5);
  assert.equal(detail.funnel.won_amount, 0);
  assert.equal(detail.ads[0].crm_leads, 2);
  assert.equal(detail.ads[0].crm_won_amount, 0);
});

test('5. Frontend Agency policy strictly blocks Flyer Studio, Cuentas Conectadas, and private CRM routes', () => {
  const fullAgency = {
    id: 'row-1',
    company_id: 'comp-1',
    user_id: 'user-1',
    enabled: true,
    can_planning: true,
    can_publish: true,
    can_meta_ads: true,
    publish_requires_approval: true,
    allowed_account_ids: ['acc-fb-arias'],
    allowed_page_ids: ['1419411104579894'],
    campaign_scope: 'own_and_assigned',
    assigned_campaign_ids: [],
    max_daily_budget_usd: 30,
    notes: null,
    updated_by: null,
    created_at: '',
    updated_at: '',
  };

  const policy = agencyFrontendMod.resolveAgencyNavigationPolicy(fullAgency);
  assert.equal(policy.isAgencyScoped, true);
  assert.equal(policy.defaultPath, '/marketing/planning');
  assert.equal(policy.publishRequiresApproval, true);
  assert.equal(policy.maxDailyBudgetUsd, 30);

  // Allowed modules ONLY
  assert.equal(agencyFrontendMod.isPathAllowedForAgency('/marketing/planning', fullAgency), true);
  assert.equal(agencyFrontendMod.isPathAllowedForAgency('/marketing/social', fullAgency), true);

  // Strictly blocked modules (NO Flyer Studio, NO Cuentas Conectadas, NO CRM)
  for (const blockedPath of [
    '/dashboard',
    '/leads',
    '/clientes',
    '/cotizaciones',
    '/facturas',
    '/support/chat',
    '/marketing',
    '/marketing/flyers',
    '/company/social-accounts',
    '/company/team',
    '/company/permissions',
    '/reports',
  ]) {
    assert.equal(
      agencyFrontendMod.isPathAllowedForAgency(blockedPath, fullAgency),
      false,
      `Expected ${blockedPath} to be BLOCKED in Agency Mode`,
    );
  }

  // Ads-only agency cannot open Panel de Publicación either
  const adsOnlyAgency = { ...fullAgency, can_planning: false, can_publish: false, can_meta_ads: true };
  assert.equal(agencyFrontendMod.resolveAgencyNavigationPolicy(adsOnlyAgency).defaultPath, '/marketing/planning?tab=analytics');
  assert.equal(agencyFrontendMod.isPathAllowedForAgency('/marketing/social', adsOnlyAgency), false);
  assert.equal(agencyFrontendMod.isPathAllowedForAgency('/marketing/planning', adsOnlyAgency), true);

  // Account filtering strictly isolates assigned brand/pages
  const accounts = [
    { id: 'acc-fb-arias', platform: 'facebook', account_id: '1419411104579894', metadata: { page_id: '1419411104579894' } },
    { id: 'acc-ig-arias', platform: 'instagram', account_id: '17841400', metadata: { page_id: '1419411104579894' } },
    { id: 'acc-fb-other', platform: 'facebook', account_id: '999888777', metadata: { page_id: '999888777' } },
    { id: 'acc-ads', platform: 'meta_ads', account_id: 'act_123' },
  ];
  const filtered = agencyFrontendMod.filterAccountsForAgency(accounts, fullAgency);
  assert.deepEqual(
    filtered.map((a) => a.id),
    ['acc-fb-arias', 'acc-ig-arias', 'acc-ads'],
  );

  // Without Meta Ads module, meta_ads account is hidden too
  const noAdsFiltered = agencyFrontendMod.filterAccountsForAgency(accounts, { ...fullAgency, can_meta_ads: false });
  assert.deepEqual(
    noAdsFiltered.map((a) => a.id),
    ['acc-fb-arias', 'acc-ig-arias'],
  );
});

test('6. All modified Edge Functions bundle cleanly and SQL migration enforces RLS without Flyer Studio grants', async () => {
  const fns = ['meta-ads-insights', 'meta-webhook', 'publish-facebook', 'publish-instagram'];
  await Promise.all(
    fns.map((fn) =>
      esbuild.build({
        entryPoints: [path.resolve(`supabase/functions/${fn}/index.ts`)],
        bundle: true,
        platform: 'neutral',
        format: 'esm',
        outfile: path.join(tmpDir, `${fn}.bundle.mjs`),
        external: ['https://esm.sh/*', 'https://deno.land/*'],
        logLevel: 'silent',
      }),
    ),
  );
  for (const fn of fns) {
    assert.ok(fs.existsSync(path.join(tmpDir, `${fn}.bundle.mjs`)), `${fn} failed to bundle`);
  }

  const sql = fs.readFileSync(
    path.resolve('supabase/migrations/20261205120000_social_agency_access_saas.sql'),
    'utf8',
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.social_agency_access/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /publish_requires_approval/i);
  assert.match(sql, /max_daily_budget_usd/i);
  assert.doesNotMatch(sql, /can_flyer/i, 'Agency Mode must NOT grant Flyer Studio access');
});

test('7. Executive UX & Security Polish invariants: zero native selects in Social Hub, AI proposal PII guard, and organic account isolation', () => {
  assert.ok(
    fs.existsSync(path.resolve('src/components/ui/ModernSelect.tsx')),
    'ModernSelect custom dropdown component must exist',
  );

  // Zero native <select> tags across the entire Social Media Hub & Meta Ads UI
  const socialUiFiles = [
    'src/components/social/MetaCampaignsView.tsx',
    'src/components/social/CampaignDetailSheet.tsx',
    'src/components/social/MetaCampaignLauncherModal.tsx',
    'src/components/social/PlanningAnalyticsTab.tsx',
    'src/components/social/MetaCapiModal.tsx',
    'src/components/social/SocialAgencyAccessModal.tsx',
    'src/pages/marketing/SocialPlanning.tsx',
    'src/pages/marketing/SocialHub.tsx',
  ];
  for (const rel of socialUiFiles) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.doesNotMatch(
      content,
      /<select[\s>]/,
      `${rel} must use ModernSelect instead of native browser <select>`,
    );
  }

  // SocialHub must exclude meta_ads from publishable organic accounts
  const socialHubSrc = fs.readFileSync(path.resolve('src/pages/marketing/SocialHub.tsx'), 'utf8');
  assert.match(socialHubSrc, /a\.platform\s*!==\s*'meta_ads'/, 'SocialHub must filter out meta_ads from organic destinations');

  // meta-ads-insights AI proposal must NEVER query company leads when agencyScope is active
  const metaAdsSrc = fs.readFileSync(path.resolve('supabase/functions/meta-ads-insights/index.ts'), 'utf8');
  assert.match(
    metaAdsSrc,
    /agencyScope[\s\S]{0,40}Promise\.resolve\(\{\s*data:\s*\[\]/,
    'generate_ai_campaign_proposal must skip leads query for agencyScope callers',
  );

  // SocialPlanning must preserve ?tab=analytics URL sync (switchTab) for accurate Sidebar highlighting
  const planningSrc = fs.readFileSync(path.resolve('src/pages/marketing/SocialPlanning.tsx'), 'utf8');
  assert.match(planningSrc, /const switchTab = useCallback/, 'SocialPlanning must use switchTab to sync URL ?tab= state');

  // React Rules of Hooks guard: zero hooks after early `if (!open) return null;` in Social modals
  for (const rel of [
    'src/components/social/SocialAgencyAccessModal.tsx',
    'src/components/social/MetaCampaignLauncherModal.tsx',
    'src/components/social/MetaCapiModal.tsx',
    'src/components/social/CampaignDetailSheet.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    const earlyReturnIdx = src.search(/if\s*\(\s*!(?:open|campaign)\s*\)\s*return\s+null/);
    if (earlyReturnIdx !== -1) {
      const afterEarlyReturn = src.slice(earlyReturnIdx);
      assert.doesNotMatch(
        afterEarlyReturn,
        /\buse(?:Memo|Effect|State|Callback|Ref)\s*\(/,
        `${rel} must not invoke React hooks after early return (prevents React #310)`,
      );
    }
  }
});

test('8. Native Reels publishing guards (IG REELS + status polling, FB video_reels) & Meta native Spanish/dedupe polish', () => {
  // Instagram Edge Function must publish all videos as REELS with status_code polling
  const igSrc = fs.readFileSync(path.resolve('supabase/functions/publish-instagram/index.ts'), 'utf8');
  assert.match(igSrc, /containerBody\.media_type\s*=\s*'REELS'/, 'publish-instagram must use REELS media_type');
  assert.match(igSrc, /share_to_feed\s*=\s*true/, 'publish-instagram must share Reels to feed');
  assert.match(igSrc, /fields=status_code,status/, 'publish-instagram must poll container status_code before media_publish');

  // Facebook Edge Function must support native /video_reels 3-step upload with /videos fallback
  const fbSrc = fs.readFileSync(path.resolve('supabase/functions/publish-facebook/index.ts'), 'utf8');
  assert.match(fbSrc, /post\.content_type\s*===\s*'reel'/, 'publish-facebook must explicitly handle reel content_type');
  assert.match(fbSrc, /\/video_reels/, 'publish-facebook must use official Meta /video_reels endpoint');
  assert.match(fbSrc, /upload_phase:\s*'finish'/, 'publish-facebook must complete 3-step video_reels upload');

  // Humanize Meta native enum titles + strip dead anchor text + dedupe repeated campaign items
  assert.equal(
    helpersMod.humanizeMetaRecommendationType('REELS_PC_RECOMMENDATION'),
    'Agregar video vertical 9:16 con audio para Reels',
  );
  assert.equal(
    helpersMod.humanizeMetaRecommendationType('GEN_AI_MVP'),
    'Agregar variaciones creativas con IA de Meta',
  );
  assert.equal(
    helpersMod.humanizeMetaRecommendationType('MUSIC'),
    'Agregar música automática a tus anuncios',
  );
  assert.equal(
    helpersMod.cleanMetaNativeSummary('Texto útil. Información sobre las relaciones de aspecto'),
    'Texto útil.',
  );

  // Dedupe 3 identical GEN_AI_MVP items on same campaign into 1 item with +3 pts & "Aplica a 3 anuncios/conjuntos"
  const dupOut = helpersMod.buildMetaAdsRecommendations({
    campaigns: [
      { campaign_id: 'c1', campaign_name: 'DICIEMBRE 2026', status: 'ACTIVE', spend: 25, meta_leads: 5, crm_leads: 5 },
    ],
    bundles: [{ campaign: { campaign_id: 'c1', campaign_name: 'DICIEMBRE 2026', status: 'ACTIVE' }, adsets: [], ads: [] }],
    metaNativeRecommendations: [
      { type: 'GEN_AI_MVP', title: 'Gen ai mvp', message: 'Agrega variedad. Ver Condiciones', object_ids: ['ad-1', 'c1'], opportunity_score_lift: 1 },
      { type: 'GEN_AI_MVP', title: 'Gen ai mvp', message: 'Agrega variedad. Ver Condiciones', object_ids: ['ad-2', 'c1'], opportunity_score_lift: 1 },
      { type: 'GEN_AI_MVP', title: 'Gen ai mvp', message: 'Agrega variedad. Ver Condiciones', object_ids: ['ad-3', 'c1'], opportunity_score_lift: 1 },
    ],
  });
  const genAiItems = dupOut.recommendations.filter((r) => r.title.includes('variaciones creativas'));
  assert.equal(genAiItems.length, 1, '3 identical GEN_AI_MVP recs on same campaign must collapse to 1');
  assert.equal(genAiItems[0].opportunity_score_lift, 3);
  assert.ok(genAiItems[0].why_numbers.some((w) => w.includes('Aplica a 3')));
  assert.ok(!genAiItems[0].summary.includes('Ver Condiciones'));
});
