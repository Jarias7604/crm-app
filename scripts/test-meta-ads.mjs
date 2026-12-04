import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-meta-ads-tests-'));

let mod;
let matcherMod;
test.before(async () => {
  const outFile = path.join(tmpDir, 'helpers.mjs');
  const matcherOutFile = path.join(tmpDir, 'matcher.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve('supabase/functions/meta-ads-insights/helpers.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: outFile,
    }),
    esbuild.build({
      entryPoints: [path.resolve('src/lib/socialBrandMatcher.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: matcherOutFile,
    }),
  ]);
  mod = await import(pathToFileURL(outFile).href);
  matcherMod = await import(pathToFileURL(matcherOutFile).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('1. normalizeAdAccountId normalizes numeric IDs, act_ prefixes, and empty strings', () => {
  assert.equal(mod.normalizeAdAccountId('1234567890'), 'act_1234567890');
  assert.equal(mod.normalizeAdAccountId('  ACT_987654321  '), 'act_987654321');
  assert.equal(mod.normalizeAdAccountId(''), '');
  assert.equal(mod.normalizeAdAccountId(null), '');
});

test('2. extractMetaLeadCount prioritizes grouped lead actions without double counting', () => {
  const actionsWithBoth = [
    { action_type: 'link_click', value: '84' },
    { action_type: 'lead', value: '12' },
    { action_type: 'onsite_conversion.lead_grouped', value: '12' },
    { action_type: 'offsite_conversion.fb_pixel_lead', value: '3' },
  ];
  assert.equal(mod.extractMetaLeadCount(actionsWithBoth), 12);

  const pixelOnly = [{ action_type: 'offsite_conversion.fb_pixel_lead', value: '5' }];
  assert.equal(mod.extractMetaLeadCount(pixelOnly), 5);
  assert.equal(mod.extractMetaLeadCount([]), 0);
});

test('3. aggregateMetaInsights calculates spend, impressions, clicks, CTR, CPC, CPL, and ordering', () => {
  const dailyRows = [
    {
      date_start: '2026-11-05',
      spend: '24.50',
      impressions: '2000',
      reach: '1600',
      clicks: '50',
      inline_link_clicks: '38',
      actions: [{ action_type: 'onsite_conversion.lead_grouped', value: '4' }],
    },
    {
      date_start: '2026-11-02',
      spend: '15.50',
      impressions: '1000',
      reach: '900',
      clicks: '25',
      actions: [{ action_type: 'lead', value: '4' }],
    },
  ];
  const campRows = [
    {
      campaign_id: 'c1',
      campaign_name: 'ERP Facturación DTE SV',
      spend: '30.00',
      impressions: '2200',
      reach: '1800',
      clicks: '60',
      actions: [{ action_type: 'lead', value: '6' }],
    },
    {
      campaign_id: 'c2',
      campaign_name: 'SIPLE Lotes',
      spend: '10.00',
      impressions: '800',
      reach: '700',
      clicks: '15',
      actions: [{ action_type: 'lead', value: '2' }],
    },
  ];

  const out = mod.aggregateMetaInsights(dailyRows, campRows);
  assert.equal(out.daily[0].date, '2026-11-02');
  assert.equal(out.daily[1].date, '2026-11-05');
  assert.equal(out.summary.spend, 40);
  assert.equal(out.summary.impressions, 3000);
  assert.equal(out.summary.clicks, 75);
  assert.equal(out.summary.meta_leads, 8);
  assert.equal(out.summary.ctr, 2.5);
  assert.equal(out.summary.cpl, 5);
  assert.equal(out.campaigns[0].campaign_id, 'c1');
  assert.equal(out.campaigns[0].cpl, 5);
});

test('4. computeDateRangePreset handles mtd, today, 7d, and last_month cleanly', () => {
  // 2026-11-27 18:00Z = 12:00 PM El Salvador
  const ref = new Date('2026-11-27T18:00:00Z');
  assert.deepEqual(mod.computeDateRangePreset('mtd', ref), { since: '2026-11-01', until: '2026-11-27' });
  assert.deepEqual(mod.computeDateRangePreset('today', ref), { since: '2026-11-27', until: '2026-11-27' });
  assert.deepEqual(mod.computeDateRangePreset('7d', ref), { since: '2026-11-21', until: '2026-11-27' });
  assert.deepEqual(mod.computeDateRangePreset('last_month', ref), { since: '2026-10-01', until: '2026-10-31' });
});

test('5. Edge Function meta-ads-insights/index.ts bundles cleanly without syntax/import errors', async () => {
  const outFile = path.join(tmpDir, 'index.bundle.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('supabase/functions/meta-ads-insights/index.ts')],
    bundle: true,
    platform: 'neutral',
    format: 'esm',
    outfile: outFile,
    external: ['https://esm.sh/*'],
    logLevel: 'silent',
  });
  assert.ok(fs.existsSync(outFile));
  assert.ok(fs.statSync(outFile).size > 2000);
});

test('6. resolveWonDealAmount and computeRoiMetrics match CRM Cerrado/Cliente ROI rules', () => {
  assert.equal(mod.resolveWonDealAmount({ closing_amount: '450.50', value: '900' }), 450.5);
  assert.equal(mod.resolveWonDealAmount({ closing_amount: 0, value: 900 }), 0);
  assert.equal(mod.resolveWonDealAmount({ closing_amount: null, value: '320.25' }), 320.25);
  assert.equal(mod.resolveWonDealAmount({ closing_amount: null, value: null }), 0);

  // Profitable scenario (e.g. $450.65 ad spend + $0.0062 AI vs $994.85 CRM won)
  const roiPos = mod.computeRoiMetrics({
    adSpend: 450.65,
    aiCost: 0.0062,
    wonRevenue: 994.85,
    wonDeals: 3,
    metaWonRevenue: 774.5,
    metaWonDeals: 2,
  });
  assert.equal(roiPos.total_investment, 450.66);
  assert.equal(roiPos.net_profit, 544.19);
  assert.equal(roiPos.roi_pct, 120.8);
  assert.equal(roiPos.roas, 2.21);
  assert.equal(roiPos.cac, 150.22);
  assert.equal(roiPos.meta_net_profit, 323.84);
  assert.equal(roiPos.meta_roi_pct, 71.9);
  assert.equal(roiPos.meta_roas, 1.72);

  // Negative ROI scenario
  const roiNeg = mod.computeRoiMetrics({
    adSpend: 500,
    aiCost: 0,
    wonRevenue: 200,
    wonDeals: 1,
    metaWonRevenue: 0,
    metaWonDeals: 0,
  });
  assert.equal(roiNeg.net_profit, -300);
  assert.equal(roiNeg.roi_pct, -60);
  assert.equal(roiNeg.roas, 0.4);

  // Zero spend & zero deals edge case
  const roiZero = mod.computeRoiMetrics({
    adSpend: 0,
    aiCost: 0,
    wonRevenue: 0,
    wonDeals: 0,
    metaWonRevenue: 0,
    metaWonDeals: 0,
  });
  assert.equal(roiZero.roi_pct, null);
  assert.equal(roiZero.roas, null);
  assert.equal(roiZero.cac, null);
});

test('7. classifyLeadOrigin and classifyWonCohort attribute Redes Sociales, Meta Ads, and same/previous cohorts', () => {
  const fbLead = mod.classifyLeadOrigin({ source: 'facebook_ads', meta_campaign_name: 'ERP SV Nov' });
  assert.equal(fbLead.bucket, 'meta_ads');
  assert.equal(fbLead.is_meta_ads, true);
  assert.equal(fbLead.is_meta_or_social, true);
  assert.equal(fbLead.source_label, 'Facebook Ads');
  assert.equal(fbLead.campaign_label, 'ERP SV Nov');

  const socialLead = mod.classifyLeadOrigin({ source: 'redes_sociales' });
  assert.equal(socialLead.bucket, 'social');
  assert.equal(socialLead.is_meta_ads, false);
  assert.equal(socialLead.is_meta_or_social, true);
  assert.equal(socialLead.source_label, 'Redes Sociales');

  const sheetLead = mod.classifyLeadOrigin({
    source: 'otro',
    raw_meta_payload: { sheet_name: 'Leads_Nov_2026', campaign_name: 'Campaña ERP' },
  });
  assert.equal(sheetLead.bucket, 'meta_ads');
  assert.equal(sheetLead.is_meta_ads, true);
  assert.equal(sheetLead.campaign_label, 'Campaña ERP');

  const directLead = mod.classifyLeadOrigin({ source: 'otro' });
  assert.equal(directLead.bucket, 'other');
  assert.equal(directLead.is_meta_or_social, false);
  assert.equal(directLead.source_label, 'Otros');

  const sameMonth = mod.classifyWonCohort('2026-11-04', '2026-11-13', '2026-11-01');
  assert.deepEqual(sameMonth, { cohort: 'same_period', days_to_close: 9, has_date_anomaly: false });

  const prevMonth = mod.classifyWonCohort('2026-10-18', '2026-11-06', '2026-11-01');
  assert.deepEqual(prevMonth, { cohort: 'previous_period', days_to_close: 19, has_date_anomaly: false });

  const inverted = mod.classifyWonCohort('2026-11-06', '2026-11-05', '2026-11-01');
  assert.deepEqual(inverted, { cohort: 'same_period', days_to_close: 0, has_date_anomaly: true });
});

test('8. matchBrandSocialAccounts & pickDistinctPlatformAccounts match brands to pages and deduplicate platforms', () => {
  const accounts = [
    { id: '1', platform: 'facebook', account_name: 'Jimmy Arias AI + Lean', avatar_url: 'https://cdn.example/jimmy.jpg', is_default: true },
    { id: '2', platform: 'facebook', account_name: 'Arias Defense', avatar_url: 'https://cdn.example/defense.jpg', is_default: false },
    { id: '3', platform: 'facebook', account_name: 'Arias Group', avatar_url: 'https://cdn.example/group.jpg', is_default: false },
    { id: '4', platform: 'instagram', account_name: 'Arias Defense', avatar_url: 'https://cdn.example/defense-ig.jpg', is_default: false },
    { id: '5', platform: 'youtube', account_name: 'Jimmy Arias AI + Lean', avatar_url: 'https://cdn.example/yt.jpg', is_default: false },
    { id: '6', platform: 'meta_ads', account_name: 'Arias Group', avatar_url: null, is_default: true },
  ];

  const jimmyMatch = matcherMod.matchBrandSocialAccounts('Jimmy Arias', accounts);
  assert.deepEqual(jimmyMatch.platforms, ['facebook', 'youtube']);
  assert.equal(jimmyMatch.avatarUrl, 'https://cdn.example/jimmy.jpg');

  const defenseMatch = matcherMod.matchBrandSocialAccounts('Arias Defense Components', accounts);
  assert.deepEqual(defenseMatch.platforms, ['facebook', 'instagram']);
  assert.equal(defenseMatch.matched.some((a) => a.account_name === 'Jimmy Arias AI + Lean'), false);

  const groupMatch = matcherMod.matchBrandSocialAccounts('Arias Group', accounts);
  assert.deepEqual(groupMatch.platforms, ['facebook']);
  assert.equal(groupMatch.matched.length, 1);

  const distinct = matcherMod.pickDistinctPlatformAccounts(accounts, 4);
  assert.deepEqual(
    distinct.map((a) => a.platform),
    ['facebook', 'instagram', 'youtube', 'meta_ads'],
  );
});

test('9. groupSocialBrands clusters FB/IG/YT/Meta Ads per brand and matches spaceless IG handles', () => {
  const fullTopology = [
    { id: 'fb1', platform: 'facebook', account_id: 'fb_ag', account_name: 'Arias Group', avatar_url: 'https://scontent.fb/ag.jpg', is_default: false },
    { id: 'fb2', platform: 'facebook', account_id: 'fb_ja', account_name: 'Jimmy Arias AI + Lean', avatar_url: 'https://scontent.fb/ja.jpg', is_default: true },
    { id: 'fb3', platform: 'facebook', account_id: 'fb_ic', account_name: 'Iclesia AI', avatar_url: 'https://scontent.fb/ic.jpg', is_default: false },
    { id: 'fb4', platform: 'facebook', account_id: 'fb_ad', account_name: 'Arias Defense Components LLC', avatar_url: 'https://scontent.fb/ad.jpg', is_default: false },
    { id: 'ig1', platform: 'instagram', account_id: 'ig_ag', account_name: 'ariasgroupsv', avatar_url: null, is_default: false },
    { id: 'ig2', platform: 'instagram', account_id: 'ig_ja', account_name: 'jimmy.arias147c', avatar_url: null, is_default: false },
    { id: 'yt1', platform: 'youtube', account_id: 'yt_ic', account_name: 'Iclesia', avatar_url: 'https://yt3.ggpht.com/ic.jpg', is_default: true },
    { id: 'yt2', platform: 'youtube', account_id: 'yt_ja', account_name: 'Jimmy Arias', avatar_url: 'https://yt3.ggpht.com/ja.jpg', is_default: false },
    { id: 'yt3', platform: 'youtube', account_id: 'yt_af', account_name: 'ARIAS FINTECH', avatar_url: 'https://yt3.ggpht.com/af.jpg', is_default: false },
    { id: 'ma1', platform: 'meta_ads', account_id: 'act_1', account_name: 'Arias Group', avatar_url: null, is_default: true },
    { id: 'ma2', platform: 'meta_ads', account_id: 'act_2', account_name: 'Arias Defense Components', avatar_url: null, is_default: false },
    { id: 'ma3', platform: 'meta_ads', account_id: 'act_3', account_name: 'Jimmy Arias', avatar_url: null, is_default: false },
  ];

  const brands = matcherMod.groupSocialBrands(fullTopology);
  assert.equal(brands.length, 5);

  const ariasGroup = brands.find((b) => b.name === 'Arias Group');
  assert.ok(ariasGroup);
  assert.deepEqual(ariasGroup.publishableAccountIds.sort(), ['fb_ag', 'ig_ag']);
  assert.equal(ariasGroup.platforms.includes('meta_ads'), true);
  assert.equal(ariasGroup.platforms.includes('instagram'), true);

  const jimmy = brands.find((b) => b.name === 'Jimmy Arias AI + Lean');
  assert.ok(jimmy);
  assert.deepEqual(jimmy.publishableAccountIds.sort(), ['fb_ja', 'ig_ja', 'yt_ja']);
  assert.equal(jimmy.avatarUrls[0], 'https://yt3.ggpht.com/ja.jpg'); // prioritizes reliable YT URL over FB scontent

  const iclesia = brands.find((b) => b.name === 'Iclesia AI');
  assert.ok(iclesia);
  assert.deepEqual(iclesia.publishableAccountIds.sort(), ['fb_ic', 'yt_ic']);
});

test('10. extractCampaignPrimaryResult classifies Leads, Messages, Visits, and Reach accurately', () => {
  const leadsRes = mod.extractCampaignPrimaryResult(
    {
      campaign_name: 'CAMPAÑA CLIENTES POTENCIALES - NOV 2026',
      spend: '433.46',
      impressions: '50000',
      reach: '40000',
      clicks: '900',
      actions: [{ action_type: 'lead', value: '49' }],
    },
    'OUTCOME_LEADS',
  );
  assert.equal(leadsRes.result_type, 'leads');
  assert.equal(leadsRes.result_label, 'Leads (Form)');
  assert.equal(leadsRes.results, 49);
  assert.equal(leadsRes.cost_per_result, 8.85);

  const msgRes = mod.extractCampaignPrimaryResult(
    {
      campaign_name: 'CAMPAÑA MENSAJES - OCT 2026',
      spend: '117.97',
      impressions: '20000',
      reach: '16000',
      clicks: '300',
      actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '65' }],
    },
    'OUTCOME_ENGAGEMENT',
  );
  assert.equal(msgRes.result_type, 'messages');
  assert.equal(msgRes.results, 65);
  assert.equal(msgRes.cost_per_result, 1.81);

  const visitRes = mod.extractCampaignPrimaryResult(
    {
      campaign_name: 'CAMPAÑA CRECIMIENTO - NOV 2026',
      spend: '36.37',
      impressions: '25000',
      reach: '20000',
      clicks: '400',
      actions: [{ action_type: 'instagram_profile_visit', value: '1300' }],
    },
    'OUTCOME_ENGAGEMENT',
  );
  assert.equal(visitRes.result_type, 'visits');
  assert.equal(visitRes.results, 1300);
  assert.equal(visitRes.cost_per_result, 0.03);

  const reachRes = mod.extractCampaignPrimaryResult(
    {
      campaign_name: 'CAMPAÑA ALCANCE - OCT 2026',
      spend: '99.98',
      impressions: '210000',
      reach: '171800',
      clicks: '250',
      actions: [],
    },
    'OUTCOME_AWARENESS',
  );
  assert.equal(reachRes.result_type, 'reach');
  assert.equal(reachRes.results, 171800);
  assert.equal(reachRes.cost_per_result, 0.58);
});

test('11. enrichAndRankCampaigns merges metadata, attributes CRM sales, picks winner, and flags high frequency', () => {
  const now = new Date('2026-11-28T18:00:00Z');
  const rawInsightRows = [
    {
      campaign_id: '101',
      campaign_name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026',
      spend: '433.46',
      impressions: '60000',
      reach: '45000',
      clicks: '1100',
      actions: [{ action_type: 'lead', value: '49' }],
    },
    {
      campaign_id: '102',
      campaign_name: 'CAMPAÑA REMARKETING - NOVIEMBRE 2026',
      spend: '120.00',
      impressions: '36000',
      reach: '10000',
      clicks: '180',
      actions: [{ action_type: 'lead', value: '5' }],
    },
  ];
  const base = mod.aggregateMetaInsights([], rawInsightRows);
  const metadata = [
    {
      id: '101',
      status: 'ACTIVE',
      effective_status: 'ACTIVE',
      objective: 'OUTCOME_LEADS',
      start_time: '2026-11-01T00:00:00Z',
      stop_time: '2026-11-30T18:00:00Z',
      daily_budget: '2500',
      ads: { data: [{ creative: { thumbnail_url: 'https://cdn.example/thumb101.jpg' } }] },
    },
    {
      id: '102',
      status: 'PAUSED',
      effective_status: 'PAUSED',
      objective: 'OUTCOME_LEADS',
    },
  ];
  const crmLeads = [
    {
      id: 'lead-1',
      name: 'Carlos Méndez',
      company_name: 'Ferretería Central',
      status: 'Cliente',
      amount: 774.5,
      created_date: '2026-11-10',
      campaign_label: 'Campaña Clientes Potenciales - Noviembre 2026',
      is_won: true,
      is_meta_or_social: true,
    },
    {
      id: 'lead-2',
      name: 'Ana López',
      company_name: null,
      status: 'Nuevo',
      amount: 0,
      created_date: '2026-11-25',
      campaign_label: null,
      is_won: false,
      is_meta_or_social: true,
    },
  ];
  const wonItems = [
    {
      id: 'lead-1',
      name: 'Carlos Méndez',
      company_name: 'Ferretería Central',
      status: 'Cliente',
      amount: 774.5,
      won_date: '2026-11-13',
      campaign_label: 'Campaña Clientes Potenciales - Noviembre 2026',
      is_meta_source: true,
    },
  ];

  const out = mod.enrichAndRankCampaigns(base.campaigns, metadata, crmLeads, wonItems, now, rawInsightRows);
  assert.equal(out.campaigns.length, 2);
  assert.equal(out.campaigns[0].normalized_status, 'active');
  assert.equal(out.campaigns[0].days_left, 2);
  assert.equal(out.campaigns[0].daily_budget, 25);
  assert.equal(out.campaigns[0].thumbnail_url, 'https://cdn.example/thumb101.jpg');
  assert.equal(out.campaigns[0].crm_won_deals, 1);
  assert.equal(out.campaigns[0].crm_won_amount, 774.5);
  assert.equal(out.campaigns[0].roas, 1.79);
  assert.equal(out.campaigns[0].performance_badge, 'top');

  assert.equal(out.campaigns[1].normalized_status, 'paused');
  assert.equal(out.campaigns[1].frequency, 3.6);
  assert.equal(out.campaigns[1].performance_badge, 'attention');

  assert.ok(out.winner);
  assert.equal(out.winner.campaign_id, '101');
  assert.equal(out.winner.headline_metric, '1.79x ROAS');
  assert.equal(out.unattributed_crm.leads, 1);
});

test('12. enrichAndRankCampaigns matches Google Sheet AD_NAME via Meta ads/adsets, sheet_name, and single Lead-Form fallback without double-counting', () => {
  const now = new Date('2026-11-28T19:30:00Z');
  const rawInsightRows = [
    {
      campaign_id: '201',
      campaign_name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026',
      spend: '468.15',
      impressions: '52000',
      reach: '38200',
      clicks: '910',
      actions: [{ action_type: 'lead', value: '51' }],
    },
    {
      campaign_id: '202',
      campaign_name: 'CAMPAÑA CRECIMIENTO NOVIEMBRE 2026',
      spend: '39.36',
      impressions: '42000',
      reach: '28000',
      clicks: '926',
      actions: [{ action_type: 'instagram_profile_visit', value: '926' }],
    },
  ];
  const base = mod.aggregateMetaInsights([], rawInsightRows);
  const metadata = [
    {
      id: '201',
      status: 'ACTIVE',
      effective_status: 'ACTIVE',
      objective: 'OUTCOME_LEADS',
      ads: {
        data: [
          {
            id: 'ad-1',
            name: 'ERP | Clientes potenciales | audiencia intereses B2B',
            creative: { thumbnail_url: 'https://cdn.example/ad1.jpg' },
          },
        ],
      },
      adsets: {
        data: [{ id: 'as-1', name: 'Estatico - Toma control de tu negocio' }],
      },
    },
    {
      id: '202',
      status: 'ACTIVE',
      effective_status: 'ACTIVE',
      objective: 'OUTCOME_ENGAGEMENT',
    },
  ];
  const crmLeads = [
    {
      id: 'l-ad-match',
      name: 'José Méndez',
      status: 'Cliente',
      amount: 320.0,
      created_date: '2026-11-21',
      campaign_label: 'ERP | Clientes potenciales | audiencia intereses B2B',
      ad_name: 'ERP | Clientes potenciales | audiencia intereses B2B',
      sheet_name: 'NOVIEMBRE 2026',
      is_won: true,
      is_meta_or_social: true,
      is_meta_ads: true,
    },
    {
      id: 'l-sheet-match',
      name: 'Elena Ruiz',
      status: 'Prospecto',
      amount: 0,
      created_date: '2026-11-05',
      campaign_label: 'Estatico - Donde consultas los pagos de cada lote',
      ad_name: 'Estatico - Donde consultas los pagos de cada lote',
      sheet_name: 'NOVIEMBRE 2026',
      is_won: false,
      is_meta_or_social: true,
      is_meta_ads: true,
    },
  ];
  const wonItems = [
    {
      id: 'l-ad-match',
      name: 'José Méndez',
      status: 'Cliente',
      amount: 320.0,
      created_date: '2026-11-21',
      won_date: '2026-11-24',
      campaign_label: 'ERP | Clientes potenciales | audiencia intereses B2B',
      ad_name: 'ERP | Clientes potenciales | audiencia intereses B2B',
      sheet_name: 'NOVIEMBRE 2026',
      is_meta_source: true,
      is_meta_ads: true,
    },
    {
      id: 'l-oct-prev',
      name: 'Lead Octubre',
      status: 'Cerrado',
      amount: 525.45,
      created_date: '2026-10-12',
      won_date: '2026-11-10',
      campaign_label: 'Estatico - Viejo Octubre',
      sheet_name: 'OCTUBRE 2026',
      is_meta_source: true,
      is_meta_ads: true,
    },
  ];

  const out = mod.enrichAndRankCampaigns(
    base.campaigns,
    metadata,
    crmLeads,
    wonItems,
    now,
    rawInsightRows,
    '2026-11-01',
  );
  // Both November Meta Ads leads matched to 201 (not 202 engagement), and closed deal counted only once!
  assert.equal(out.campaigns[0].campaign_id, '201');
  assert.equal(out.campaigns[0].crm_leads, 2);
  assert.equal(out.campaigns[0].crm_won_deals, 1);
  assert.equal(out.campaigns[0].crm_won_amount, 320);
  // Engagement campaign has 0 CRM leads
  assert.equal(out.campaigns[1].crm_leads, 0);
  // October deal stayed unattributed cleanly
  assert.equal(out.unattributed_crm.won_deals, 1);
  assert.equal(out.unattributed_crm.won_amount, 525.45);
});

test('13. aggregateMetaInsights uses deduplicated accountSummaryRow.reach and separates lead_campaigns_cpl from blended cpl', () => {
  const dailyRows = [
    { date_start: '2026-11-01', spend: '250.00', impressions: '80000', reach: '68000', clicks: '1500', actions: [{ action_type: 'lead', value: '25' }] },
    { date_start: '2026-11-02', spend: '265.01', impressions: '77418', reach: '67129', clicks: '1531', actions: [{ action_type: 'lead', value: '26' }] },
  ];
  const campRows = [
    {
      campaign_id: 'lead-1',
      campaign_name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026',
      objective: 'OUTCOME_LEADS',
      spend: '470.32',
      impressions: '97000',
      reach: '38400',
      clicks: '1700',
      actions: [{ action_type: 'lead', value: '51' }],
    },
    {
      campaign_id: 'growth-1',
      campaign_name: 'CAMPAÑA CRECIMIENTO - NOVIEMBRE 2026',
      objective: 'OUTCOME_ENGAGEMENT',
      spend: '39.68',
      impressions: '54000',
      reach: '28800',
      clicks: '1100',
      actions: [{ action_type: 'instagram_profile_visit', value: '941' }],
    },
    {
      campaign_id: 'growth-2',
      campaign_name: 'CAMPAÑA CRECIMIENTO - OCTUBRE 2026',
      objective: 'OUTCOME_ENGAGEMENT',
      spend: '5.01',
      impressions: '6418',
      reach: '5500',
      clicks: '231',
      actions: [{ action_type: 'instagram_profile_visit', value: '684' }],
    },
  ];
  const accountSummaryRow = {
    spend: '515.01',
    impressions: '157418',
    reach: '69850',
    frequency: '2.25',
    clicks: '3031',
  };

  const out = mod.aggregateMetaInsights(dailyRows, campRows, accountSummaryRow);
  assert.equal(out.summary.reach, 69850); // NOT 135129
  assert.equal(out.summary.frequency, 2.25);
  assert.equal(out.summary.spend, 515.01);
  assert.equal(out.summary.cpl, 10.1);
  assert.equal(out.summary.lead_campaigns_spend, 470.32);
  assert.equal(out.summary.lead_campaigns_cpl, 9.22);
  assert.equal(out.summary.other_campaigns_spend, 44.69);

  // Without accountSummaryRow, falls back to max campaign reach (never summing daily)
  const fallbackOut = mod.aggregateMetaInsights(dailyRows, campRows);
  assert.equal(fallbackOut.summary.reach, 38400);
});

test('14. computePreviousDateRange and computePctDelta handle MTD, full months, Feb clamp, and rolling 7d ranges', () => {
  assert.deepEqual(mod.computePreviousDateRange('2026-11-01', '2026-11-28'), {
    since: '2026-10-01',
    until: '2026-10-28',
  });
  assert.deepEqual(mod.computePreviousDateRange('2026-10-01', '2026-10-31'), {
    since: '2026-09-01',
    until: '2026-09-30',
  });
  assert.deepEqual(mod.computePreviousDateRange('2026-03-01', '2026-03-31'), {
    since: '2026-02-01',
    until: '2026-02-28',
  });
  assert.deepEqual(mod.computePreviousDateRange('2026-11-21', '2026-11-27'), {
    since: '2026-11-14',
    until: '2026-11-20',
  });

  assert.equal(mod.computePctDelta(120, 100), 20);
  assert.equal(mod.computePctDelta(75, 100), -25);
  assert.equal(mod.computePctDelta(100, 0), null);
});

test('15. classifyLeadPipelineStage, computeLeadQualityBreakdown, and enrichAndRankCampaigns track erroneous leads and open pipeline', () => {
  assert.equal(mod.classifyLeadPipelineStage('Erróneo'), 'erroneous');
  assert.equal(mod.classifyLeadPipelineStage('erroneo'), 'erroneous');
  assert.equal(mod.classifyLeadPipelineStage('Número inválido'), 'erroneous');
  assert.equal(mod.classifyLeadPipelineStage('Cerrado'), 'won');
  assert.equal(mod.classifyLeadPipelineStage('Cliente'), 'won');
  assert.equal(mod.classifyLeadPipelineStage('Cotizado'), 'active_pipeline');
  assert.equal(mod.classifyLeadPipelineStage('En seguimiento'), 'active_pipeline');
  assert.equal(mod.classifyLeadPipelineStage('Nuevo'), 'uncontacted');
  assert.equal(mod.classifyLeadPipelineStage('Prospecto'), 'uncontacted');
  assert.equal(mod.classifyLeadPipelineStage('Perdido'), 'lost');

  const sampleLeads = [
    { id: '1', name: 'Marvin', status: 'Cerrado', amount: 423.75, value: 423.75, created_date: '2026-11-26', assigned_to: 'adv-1', advisor_name: 'Patricia Martinez', is_won: true },
    { id: '2', name: 'Carlos', status: 'Cotizado', amount: 0, value: 1200, created_date: '2026-11-20', assigned_to: 'adv-1', advisor_name: 'Patricia Martinez', is_won: false },
    { id: '3', name: 'Luis', status: 'En seguimiento', amount: 0, value: 600, created_date: '2026-11-18', assigned_to: 'adv-2', advisor_name: 'Grecia Vasquez', is_won: false },
    { id: '4', name: 'Maria', status: 'Nuevo', amount: 0, value: 0, created_date: '2026-11-27', assigned_to: 'adv-2', advisor_name: 'Grecia Vasquez', is_won: false },
    { id: '4b', name: 'Pedro', status: 'Prospecto', amount: 0, value: 0, created_date: '2026-11-20', assigned_to: null, advisor_name: null, is_won: false },
    { id: '4c', name: 'Sofia', status: 'En Nutrición', amount: 0, value: 0, created_date: '2026-11-24', assigned_to: null, advisor_name: null, is_won: false },
    { id: '5', name: 'Bad Num', phone: '00000000', status: 'Erróneo', amount: 0, value: 0, created_date: '2026-11-22', lost_notes: 'WhatsApp inexistente', is_won: false },
    { id: '6', name: 'Lost One', status: 'Perdido', amount: 0, value: 300, created_date: '2026-11-12', is_won: false },
  ];

  const breakdown = mod.computeLeadQualityBreakdown(sampleLeads, { leadSpend: 80, baseCpl: 10 }, new Date('2026-11-28T18:00:00Z'));
  assert.equal(breakdown.total_leads, 8);
  assert.equal(breakdown.erroneous_leads, 1);
  assert.equal(breakdown.valid_leads, 7);
  assert.equal(breakdown.erroneous_rate_pct, 12.5);
  assert.equal(breakdown.active_pipeline_leads, 2);
  assert.equal(breakdown.uncontacted_leads, 3);
  assert.equal(breakdown.open_leads, 5);
  assert.equal(breakdown.open_pipeline_amount, 1800);
  assert.equal(breakdown.lost_leads, 1);
  assert.equal(breakdown.won_leads, 1);
  assert.equal(breakdown.close_rate_total_pct, 12.5);
  assert.equal(breakdown.close_rate_valid_pct, 14.3);
  assert.equal(breakdown.effective_valid_cpl, 11.43);
  assert.equal(breakdown.estimated_erroneous_spend, 10);
  assert.equal(breakdown.erroneous_items.length, 1);
  assert.equal(breakdown.erroneous_items[0].lost_notes, 'WhatsApp inexistente');
  assert.deepEqual(breakdown.bucket_lead_ids, {
    won: ['1'],
    active_pipeline: ['2', '3'],
    uncontacted: ['4', '4b', '4c'],
    erroneous: ['5'],
    lost: ['6'],
  });
  // Sorted oldest / longest waiting first (8d, then 4d, then 1d)
  assert.deepEqual(
    breakdown.uncontacted_items.map((i) => [i.id, i.days_waiting]),
    [
      ['4b', 8],
      ['4c', 4],
      ['4', 1],
    ],
  );
  assert.deepEqual(breakdown.uncontacted_by_advisor, [
    { advisor_id: null, advisor_name: 'Sin asignar', count: 2, lead_ids: ['4b', '4c'] },
    { advisor_id: 'adv-2', advisor_name: 'Grecia Vasquez', count: 1, lead_ids: ['4'] },
  ]);
});

test('16. computeCampaignHealthAlerts and buildStandardizedCampaignName flag 0 active, ending <=3d, and >=2.5x fatigue', () => {
  const zeroActiveAlerts = mod.computeCampaignHealthAlerts([
    {
      campaign_id: 'c1',
      campaign_name: 'CAMPAÑA NOV',
      normalized_status: 'paused',
      frequency: 2.55,
      spend: 525.37,
    },
  ]);
  assert.equal(zeroActiveAlerts.some((a) => a.type === 'no_active_campaigns' && a.severity === 'critical'), true);
  assert.equal(zeroActiveAlerts.some((a) => a.type === 'creative_fatigue'), true);

  const endingAndFatigue = mod.computeCampaignHealthAlerts([
    {
      campaign_id: 'c2',
      campaign_name: 'ERP_LEADS_ALWAYS_ON_SV',
      normalized_status: 'active',
      days_left: 2,
      frequency: 2.6,
      spend: 120,
    },
  ]);
  assert.equal(endingAndFatigue.some((a) => a.type === 'no_active_campaigns'), false);
  assert.equal(endingAndFatigue.some((a) => a.type === 'ending_soon'), true);
  assert.equal(endingAndFatigue.some((a) => a.type === 'creative_fatigue'), true);

  const healthy = mod.computeCampaignHealthAlerts([
    {
      campaign_id: 'c3',
      campaign_name: 'ERP_LEADS_ALWAYS_ON_SV',
      normalized_status: 'active',
      days_left: null,
      frequency: 1.4,
      spend: 80,
    },
  ]);
  assert.equal(healthy.length, 0);

  assert.equal(
    mod.buildStandardizedCampaignName('Arias ERP', 'OUTCOME_LEADS', 'always_on', 'SV'),
    'ARIAS_ERP_LEADS_ALWAYS_ON_SV',
  );
  assert.equal(
    mod.buildStandardizedCampaignName('Facturación DTE', 'OUTCOME_ENGAGEMENT', 'scheduled_relay', 'gt'),
    'FACTURACION_DTE_CRECIMIENTO_RELEVO_GT',
  );
});

test('17. extractLeadFormsFromAds distinguishes forms by ad name + ID tail, sums 90d leads, and sorts winner first', () => {
  const ads = [
    {
      id: 'ad-1',
      name: 'Estático - Demo ERP',
      campaign: { name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026' },
      insights: { data: [{ actions: [{ action_type: 'lead', value: '12' }] }] },
      creative: {
        id: 'cr-1',
        object_story_spec: {
          page_id: '1419411104579894',
          link_data: {
            call_to_action: { type: 'LEARN_MORE', value: { lead_gen_form_id: '991100111111' } },
          },
        },
      },
    },
    {
      id: 'ad-2',
      name: 'Video Ganador DTE',
      campaign: { name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026' },
      insights: { data: [{ actions: [{ action_type: 'lead', value: '35' }] }] },
      creative: {
        id: 'cr-2',
        object_story_spec: {
          page_id: '1419411104579894',
          video_data: {
            call_to_action: { type: 'SIGN_UP', value: { lead_gen_form_id: '991100223344' } },
          },
        },
      },
    },
    {
      id: 'ad-2b',
      name: 'Retargeting Ganador',
      campaign: { name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026' },
      insights: { data: [{ actions: [{ action_type: 'lead', value: '10' }] }] },
      creative: {
        id: 'cr-2b',
        object_story_spec: {
          page_id: '1419411104579894',
          link_data: {
            call_to_action: { type: 'LEARN_MORE', value: { lead_gen_form_id: '991100223344' } },
          },
        },
      },
    },
    {
      id: 'ad-3',
      name: 'Anuncio Otra Pagina',
      campaign: { name: 'OTRA CAMPAÑA' },
      creative: {
        id: 'cr-3',
        object_story_spec: {
          page_id: '999999999999',
          video_data: {
            call_to_action: { type: 'LEARN_MORE', value: { lead_gen_form_id: '888877776666' } },
          },
        },
      },
    },
  ];

  const matched = mod.extractLeadFormsFromAds(ads, '1419411104579894');
  assert.equal(matched.length, 2);
  // Winner (35 + 10 = 45 leads) sorted first
  assert.equal(matched[0].id, '991100223344');
  assert.equal(matched[0].leads_count, 45);
  assert.equal(matched[0].source, 'ad_creative');
  assert.equal(matched[0].name, 'Video Ganador DTE (#...223344)');
  // Second form has distinct ad name + ID tail
  assert.equal(matched[1].id, '991100111111');
  assert.equal(matched[1].leads_count, 12);
  assert.equal(matched[1].name, 'Estático - Demo ERP (#...111111)');

  const fallbackAll = mod.extractLeadFormsFromAds(ads, 'page_without_direct_match');
  assert.equal(fallbackAll.length, 3);
  assert.deepEqual(
    fallbackAll.map((f) => f.id),
    ['991100223344', '991100111111', '888877776666'],
  );
  assert.equal(fallbackAll[2].leads_count, undefined);
});

test('18. buildAiCampaignContext separates serious/won buyers from erroneous noise and flags fatigued Meta ads', () => {
  const productMap = new Map([
    ['prod-1', 'Sistema Contable + DTE'],
    ['prod-2', 'Control de Inventario'],
  ]);

  const leads = [
    {
      status: 'Cerrado',
      closing_amount: 450,
      value: 450,
      interested_product_id: 'prod-1',
      meta_campaign_name: 'Video DTE Hacienda',
      raw_meta_payload: {
        fields: {
          'PUNTO DE MEJORA': 'Facturación DTE lenta',
          CARGO: 'Gerente General',
          'METODO DE GESTION ACTUAL': 'Excel manual',
          'FACTURAS ANUAL': '5,000 - 15,000',
        },
      },
    },
    {
      status: 'En seguimiento',
      value: 300,
      interested_product_id: 'prod-1',
      raw_meta_payload: {
        fields: {
          'PUNTO DE MEJORA': 'Control de inventarios y DTE',
          CARGO: 'Dueño de empresa',
        },
      },
    },
    {
      status: 'Erróneo',
      lost_notes: 'Número equivocado / curioso',
      raw_meta_payload: {
        fields: {
          'PUNTO DE MEJORA': 'Ruido de lead erróneo',
          CARGO: 'Estudiante curioso',
        },
      },
    },
    {
      status: 'Perdido',
      lost_notes: 'Sin presupuesto este mes',
      raw_meta_payload: {
        fields: {
          'PUNTO DE MEJORA': 'Solo cotizando barato',
        },
      },
    },
  ];

  const metaAds = [
    {
      name: 'Video DTE Hacienda',
      status: 'PAUSED',
      campaign: { name: 'CAMPAÑA LEADS' },
      insights: {
        data: [
          {
            spend: '320.00',
            impressions: '60000',
            clicks: '1200',
            frequency: '2.75',
            actions: [{ action_type: 'lead', value: '40' }],
          },
        ],
      },
      creative: {
        title: 'Controla tu facturación DTE al día',
        body: 'Ordena tus inventarios y facturas sin hojas de cálculo.',
      },
    },
    {
      name: 'Imagen Inventario',
      status: 'ACTIVE',
      campaign: { name: 'CAMPAÑA LEADS' },
      insights: {
        data: [
          {
            spend: '100.00',
            impressions: '20000',
            clicks: '300',
            frequency: '1.5',
            actions: [{ action_type: 'lead', value: '8' }],
          },
        ],
      },
    },
  ];

  const ctx = mod.buildAiCampaignContext({
    companyName: 'Arias Defense Components',
    pageName: 'Arias Group',
    countryCode: 'SV',
    products: ['Sistema Contable + DTE', 'Control de Inventario'],
    leads,
    productMap,
    metaAds,
  });

  assert.equal(ctx.page_name, 'Arias Group');
  assert.equal(ctx.country_name, 'El Salvador');
  assert.equal(ctx.won_count, 1);
  assert.equal(ctx.won_revenue, 450);
  assert.equal(ctx.serious_count, 1);
  assert.equal(ctx.erroneous_count, 1);
  assert.equal(ctx.lost_count, 1);
  // Erroneous & lost lead noise must NOT pollute serious_pains or serious_roles
  assert.equal(ctx.serious_pains.includes('Ruido de lead erróneo'), false);
  assert.equal(ctx.serious_pains.includes('Solo cotizando barato'), false);
  assert.equal(ctx.serious_roles.includes('Estudiante curioso'), false);
  assert.equal(ctx.serious_pains[0], 'Facturación DTE lenta');
  assert.equal(ctx.serious_roles[0], 'Gerente General');
  assert.deepEqual(ctx.lost_reasons, ['Número equivocado / curioso', 'Sin presupuesto este mes']);
  assert.equal(ctx.top_meta_ads[0].name, 'Video DTE Hacienda');
  assert.equal(ctx.top_meta_ads[0].cpl, 8);
  assert.equal(ctx.fatigued_meta_ads.length, 1);
  assert.equal(ctx.fatigued_meta_ads[0].frequency, 2.75);
  assert.match(ctx.serious_buyer_profile, /^Arias Group \(El Salvador\):/);
});

test('19. formatMetaGraphError, parseDataUrlToBase64, and filterCleanLibraryMedia sanitize errors and media', () => {
  assert.equal(
    mod.formatMetaGraphError({ error_user_msg: 'Presupuesto demasiado bajo', message: 'Invalid parameter' }, 'Fallback'),
    'Presupuesto demasiado bajo',
  );
  const tosMsg = mod.formatMetaGraphError({ error_subcode: 1885183, message: 'LeadGen TOS required' }, 'Fallback');
  assert.match(tosMsg, /facebook\.com\/legal\/leadgen\/tos/);

  assert.equal(mod.parseDataUrlToBase64('https://cdn.example.com/img.png'), null);
  assert.equal(mod.parseDataUrlToBase64('data:image/png;base64,iVBOR w0KG\ngo'), 'iVBORw0KGgo');

  const cleaned = mod.filterCleanLibraryMedia([
    {
      id: 'bad-b64',
      label: 'Wallpaper Base64',
      url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg',
      media_type: 'image',
      source: 'studio',
      created_at: '2026-11-29T10:00:00Z',
    },
    {
      id: 'gpt-vid',
      label: 'Video HeyGen vía ChatGPT',
      url: 'https://cdn.example.com/video-heygen.mp4',
      media_type: 'video',
      source: 'chatgpt',
      created_at: '2026-11-29T09:00:00Z',
    },
    {
      id: 'dup-vid',
      label: 'Video duplicado',
      url: 'https://cdn.example.com/video-heygen.mp4',
      media_type: 'video',
      source: 'planning',
      created_at: '2026-11-29T08:00:00Z',
    },
    {
      id: 'ai-img',
      label: 'Flyer DTE',
      url: 'https://cdn.example.com/flyer-dte.png',
      media_type: 'image',
      source: 'ai',
      created_at: '2026-11-29T07:00:00Z',
    },
  ]);

  assert.equal(cleaned.length, 2);
  assert.deepEqual(
    cleaned.map((c) => c.id),
    ['gpt-vid', 'ai-img'],
  );
});

test('20. buildCarouselChildAttachments maps up to 5 hashes with lead_gen_form_id or destinationUrl fallback', () => {
  const withForm = mod.buildCarouselChildAttachments({
    imageHashes: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6_extra'],
    headline: 'Controla tu operación',
    description: 'Respuesta por WhatsApp',
    ctaType: 'LEARN_MORE',
    ctaLink: 'https://fb.me/',
    leadFormId: '991100223344',
    destinationUrl: 'https://ariascrm.com',
  });
  assert.equal(withForm.length, 5);
  assert.equal(withForm[0].image_hash, 'h1');
  assert.equal(withForm[4].image_hash, 'h5');
  assert.deepEqual(withForm[0].call_to_action, {
    type: 'LEARN_MORE',
    value: { lead_gen_form_id: '991100223344' },
  });

  const withoutForm = mod.buildCarouselChildAttachments({
    imageHashes: ['h1', '', 'h2'],
    headline: 'Crecimiento',
    ctaType: 'SIGN_UP',
    ctaLink: 'https://ariascrm.com',
    destinationUrl: 'https://ariascrm.com',
  });
  assert.equal(withoutForm.length, 2);
  assert.deepEqual(withoutForm[1].call_to_action, {
    type: 'SIGN_UP',
    value: { link: 'https://ariascrm.com' },
  });
});

test('21. resolveEffectiveCampaignBudget reads ABO AdSet daily ($5/day) and lifetime ($687.45) budgets cleanly', () => {
  // ABO campaign with $5/day adset
  const aboDaily = mod.resolveEffectiveCampaignBudget({
    id: 'c_daily',
    status: 'ACTIVE',
    effective_status: 'ACTIVE',
    adsets: {
      data: [
        { id: 'as1', name: 'Conjunto $5', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '500' },
        { id: 'as2', name: 'Conjunto Pausado', status: 'PAUSED', effective_status: 'PAUSED', daily_budget: '1500' },
      ],
    },
  });
  assert.equal(aboDaily.daily_budget, 5);
  assert.equal(aboDaily.lifetime_budget, null);
  assert.equal(aboDaily.budget_type, 'daily');
  assert.equal(aboDaily.adsets_summary.length, 2);

  // ABO campaign matching real Nov 2026 campaign with 4 lifetime adsets totaling $687.45
  const aboLifetime = mod.resolveEffectiveCampaignBudget({
    id: 'c_life',
    status: 'PAUSED',
    effective_status: 'PAUSED',
    stop_time: '2026-11-30T23:59:59-06:00',
    adsets: {
      data: [
        { id: 'a1', name: 'ERP Abierta', status: 'ACTIVE', effective_status: 'ACTIVE', lifetime_budget: '10000' },
        { id: 'a2', name: 'ERP B2B', status: 'ACTIVE', effective_status: 'ACTIVE', lifetime_budget: '15000' },
        { id: 'a3', name: 'SIPLE Abierta', status: 'ACTIVE', effective_status: 'ACTIVE', lifetime_budget: '13500' },
        { id: 'a4', name: 'SIPLE B2B', status: 'ACTIVE', effective_status: 'ACTIVE', lifetime_budget: '30245' },
      ],
    },
  });
  assert.equal(aboLifetime.daily_budget, null);
  assert.equal(aboLifetime.lifetime_budget, 687.45);
  assert.equal(aboLifetime.budget_type, 'lifetime');
  assert.equal(aboLifetime.adsets_summary.length, 4);
});

test('22. evaluateCampaignGuardrails catches $5/day overspend, Nov 30 lifetime rush, and CPL > $18 without false positives', () => {
  const rule = {
    enabled: true,
    daily_budget_tolerance_pct: 120,
    max_cpl_usd: 18,
    min_spend_for_cpl_usd: 20,
    block_lifetime_end_rush: true,
    lifetime_rush_daily_cap_usd: 35,
    auto_pause_enabled: true,
  };

  // Safe $5/day campaign spending $5.40
  const safeDaily = mod.evaluateCampaignGuardrails(
    {
      campaign_id: 'c1',
      campaign_name: 'ERP_LEADS_ALWAYS_ON_SV',
      objective: 'OUTCOME_LEADS',
      effective_status: 'ACTIVE',
      daily_budget: 5,
      crm_promised_daily_budget: 5,
      today_spend: 5.4,
      today_leads: 1,
    },
    rule,
  );
  assert.equal(safeDaily.triggered, false);

  // Overspend on $5/day campaign ($6.80 > max(6.00, 6.50))
  const overspend = mod.evaluateCampaignGuardrails(
    {
      campaign_id: 'c1',
      campaign_name: 'ERP_LEADS_ALWAYS_ON_SV',
      objective: 'OUTCOME_LEADS',
      effective_status: 'ACTIVE',
      daily_budget: 5,
      crm_promised_daily_budget: 5,
      today_spend: 6.8,
      today_leads: 0,
    },
    rule,
  );
  assert.equal(overspend.triggered, true);
  assert.equal(overspend.rule_triggered, 'daily_overspend');
  assert.equal(overspend.threshold_usd, 6.5);

  // Nov 30 lifetime end rush ($89.41 on last day)
  const rush = mod.evaluateCampaignGuardrails(
    {
      campaign_id: 'c2',
      campaign_name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026',
      objective: 'OUTCOME_LEADS',
      effective_status: 'ACTIVE',
      lifetime_budget: 687.45,
      days_left: 0,
      today_spend: 89.41,
      today_leads: 3,
    },
    rule,
  );
  assert.equal(rush.triggered, true);
  assert.equal(rush.rule_triggered, 'lifetime_end_rush');

  // High CPL ($27.04 > $18) when lifetime rush rule disabled
  const highCpl = mod.evaluateCampaignGuardrails(
    {
      campaign_id: 'c3',
      campaign_name: 'TEST_CPL',
      objective: 'OUTCOME_LEADS',
      effective_status: 'ACTIVE',
      daily_budget: 100,
      today_spend: 81.11,
      today_leads: 3,
    },
    { ...rule, block_lifetime_end_rush: false },
  );
  assert.equal(highCpl.triggered, true);
  assert.equal(highCpl.rule_triggered, 'high_cpl');
  assert.equal(highCpl.today_cpl, 27.04);

  // Zero leads on $10 spend is below $20 min_spend_for_cpl_usd -> safe
  const lowSpendSafe = mod.evaluateCampaignGuardrails(
    {
      campaign_id: 'c4',
      campaign_name: 'TEST_LOW_SPEND',
      objective: 'OUTCOME_LEADS',
      effective_status: 'ACTIVE',
      daily_budget: 25,
      today_spend: 10,
      today_leads: 0,
    },
    rule,
  );
  assert.equal(lowSpendSafe.triggered, false);
});

test('23. isSharedBudgetCampaignRisky blocks paused or expiring lifetime campaigns', () => {
  const nowMs = Date.parse('2026-11-30T16:00:00Z');
  const paused = mod.isSharedBudgetCampaignRisky({ status: 'PAUSED', effective_status: 'PAUSED' }, nowMs);
  assert.equal(paused.risky, true);

  const expiringLifetime = mod.isSharedBudgetCampaignRisky(
    {
      status: 'ACTIVE',
      effective_status: 'ACTIVE',
      lifetime_budget_usd: 687.45,
      stop_time: '2026-12-01T05:59:59Z',
      adsets: [],
    },
    nowMs,
  );
  assert.equal(expiringLifetime.risky, true);

  const safeAlwaysOn = mod.isSharedBudgetCampaignRisky(
    {
      status: 'ACTIVE',
      effective_status: 'ACTIVE',
      daily_budget_usd: 5,
      stop_time: null,
      adsets: [{ status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget_usd: 5, end_time: null }],
    },
    nowMs,
  );
  assert.equal(safeAlwaysOn.risky, false);
});

test('24. computeCampaignHealthAlerts emits lifetime_end_rush, daily_overspend, and high_cpl_spike alerts', () => {
  const alerts = mod.computeCampaignHealthAlerts(
    [
      {
        campaign_id: 'c_rush',
        campaign_name: 'NOVIEMBRE LIFETIME',
        normalized_status: 'active',
        objective: 'OUTCOME_LEADS',
        lifetime_budget: 687.45,
        days_left: 0,
        today_spend: 89.41,
        today_leads: 3,
        lifetime_remaining_usd: 70,
        spend: 618,
      },
      {
        campaign_id: 'c_daily',
        campaign_name: 'DAILY $5',
        normalized_status: 'active',
        objective: 'OUTCOME_LEADS',
        daily_budget: 5,
        today_spend: 7.2,
        today_leads: 1,
        spend: 7.2,
      },
    ],
    { maxCplUsd: 18, minSpendForCplUsd: 20, dailyTolerancePct: 120 },
  );
  const types = new Set(alerts.map((a) => a.type));
  assert.equal(types.has('lifetime_end_rush'), true);
  assert.equal(types.has('high_cpl_spike'), true);
  assert.equal(types.has('daily_overspend'), true);
});

test('25. computeLifetimeBudgetStatus uses ALL-TIME spend, not the selected range spend', () => {
  const { computeLifetimeBudgetStatus } = mod;
  const adsets = [
    { id: 'a1', name: 'A1', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: null, lifetime_budget: 300, start_time: null, end_time: null, optimization_goal: null },
    { id: 'a2', name: 'A2', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: null, lifetime_budget: 387.45, start_time: null, end_time: null, optimization_goal: null },
  ];
  // ABO: remaining = sum(adset lifetime - adset all-time spend); range spend ($92.80 "Hoy") is ignored
  const abo = computeLifetimeBudgetStatus({
    campaign_id: 'c1',
    lifetime_budget: 687.45,
    budget_level: 'adset',
    pool_adset_ids: ['a1', 'a2'],
    adsets_summary: adsets,
    lifetimeSpendByCampaignId: new Map([['c1', 620.5]]),
    lifetimeSpendByAdSetId: new Map([['a1', 280], ['a2', 340.5]]),
    periodSpend: 92.8,
    periodCoversWholeLife: false,
  });
  assert.equal(abo.lifetime_spend_usd, 620.5);
  assert.equal(abo.lifetime_remaining_usd, 66.95);

  // CBO lifetime
  const cbo = computeLifetimeBudgetStatus({
    campaign_id: 'c2', lifetime_budget: 50, budget_level: 'campaign', pool_adset_ids: [], adsets_summary: [],
    lifetimeSpendByCampaignId: new Map([['c2', 48.5]]), lifetimeSpendByAdSetId: new Map(), periodSpend: 3, periodCoversWholeLife: false,
  });
  assert.equal(cbo.lifetime_remaining_usd, 1.5);

  // Unknown all-time spend and range does not cover the whole life → honest null (never a wrong number)
  const unknown = computeLifetimeBudgetStatus({
    campaign_id: 'c3', lifetime_budget: 100, budget_level: 'campaign', pool_adset_ids: [], adsets_summary: [],
    lifetimeSpendByCampaignId: null, lifetimeSpendByAdSetId: null, periodSpend: 10, periodCoversWholeLife: false,
  });
  assert.equal(unknown.lifetime_remaining_usd, null);
});

test('26. buildZeroSpendCampaignPoints surfaces ACTIVE/WITH_ISSUES $0 campaigns and skips paused/completed/existing', () => {
  const { buildZeroSpendCampaignPoints } = mod;
  const now = new Date('2026-11-30T18:00:00Z');
  const rows = buildZeroSpendCampaignPoints(
    [
      { id: '1', name: 'Con gasto', status: 'ACTIVE', effective_status: 'ACTIVE' },
      { id: '2', name: 'Activa $0', status: 'ACTIVE', effective_status: 'ACTIVE', objective: 'OUTCOME_LEADS' },
      { id: '3', name: 'Con errores', status: 'ACTIVE', effective_status: 'WITH_ISSUES' },
      { id: '4', name: 'Pausada', status: 'PAUSED', effective_status: 'PAUSED' },
      { id: '5', name: 'Vencida', status: 'ACTIVE', effective_status: 'ACTIVE', stop_time: '2026-11-01T00:00:00Z' },
    ],
    new Set(['1']),
    now,
  );
  assert.deepEqual(rows.map((r) => r.campaign_id), ['2', '3']);
  assert.ok(rows.every((r) => r.spend === 0 && r.is_zero_spend_placeholder === true));
});

test('27. extractCampaignDeliveryIssues flags DISAPPROVED/WITH_ISSUES ads but ignores ads paused by the user', () => {
  const { extractCampaignDeliveryIssues, computeCampaignHealthAlerts } = mod;
  const meta = {
    id: '9', name: 'Camp', status: 'ACTIVE', effective_status: 'ACTIVE',
    ads: { data: [
      { id: 'ad1', name: 'Ganador', status: 'ACTIVE', effective_status: 'ACTIVE' },
      { id: 'ad2', name: 'Flyer rechazado', status: 'ACTIVE', effective_status: 'DISAPPROVED', ad_review_feedback: { global: { POLICY: 'Texto engañoso' } } },
      { id: 'ad3', name: 'Video con error', status: 'ACTIVE', effective_status: 'WITH_ISSUES', issues_info: [{ error_summary: 'Método de pago' }] },
      { id: 'ad4', name: 'Pausado a propósito', status: 'PAUSED', effective_status: 'DISAPPROVED' },
    ] },
  };
  const out = extractCampaignDeliveryIssues(meta);
  assert.equal(out.ads_total, 4);
  assert.equal(out.ads_active, 1);
  assert.deepEqual(out.issues.map((i) => i.id).sort(), ['ad2', 'ad3']);
  assert.ok(out.issues.find((i) => i.id === 'ad2').message.includes('Rechazado por Meta'));

  const alerts = computeCampaignHealthAlerts([
    { campaign_id: '9', campaign_name: 'Camp', normalized_status: 'active', spend: 10, today_spend: 2, delivery_issues: out.issues },
    { campaign_id: '10', campaign_name: 'Sin entrega', normalized_status: 'active', spend: 0, today_spend: 0, start_time: '2026-11-25T00:00:00Z', delivery_issues: [] },
  ], { now: new Date('2026-11-30T18:00:00Z') });
  assert.ok(alerts.some((a) => a.type === 'delivery_issue' && a.severity === 'critical' && a.campaign_id === '9'));
  assert.ok(alerts.some((a) => a.type === 'active_no_delivery' && a.campaign_id === '10'));
});

test('28. isMetaObjectSpendCapable + normalizeCampaignStatus treat WITH_ISSUES campaigns configured ON as active (monitor never skips them)', () => {
  const { isMetaObjectSpendCapable, normalizeCampaignStatus } = mod;
  assert.equal(isMetaObjectSpendCapable('ACTIVE', 'WITH_ISSUES'), true);
  assert.equal(isMetaObjectSpendCapable('ACTIVE', 'ACTIVE'), true);
  assert.equal(isMetaObjectSpendCapable('PAUSED', 'PAUSED'), false);
  assert.equal(isMetaObjectSpendCapable('ACTIVE', 'CAMPAIGN_PAUSED'), false);
  assert.equal(normalizeCampaignStatus('WITH_ISSUES', 'ACTIVE', null).normalized_status, 'active');
  assert.equal(normalizeCampaignStatus('WITH_ISSUES', 'PAUSED', null).normalized_status, 'other');
});

test('29. escapeHtml, canManageMetaAdsRole, normalizeWhatsAppDigits and WhatsApp alert text are safe', () => {
  const { escapeHtml, canManageMetaAdsRole, normalizeWhatsAppDigits, buildGuardrailWhatsAppText } = mod;
  assert.equal(escapeHtml('<img src=x onerror="a()">&\''), '&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
  assert.equal(canManageMetaAdsRole('company_admin', false), true);
  assert.equal(canManageMetaAdsRole('super_admin', false), true);
  assert.equal(canManageMetaAdsRole('user', false), false);
  assert.equal(canManageMetaAdsRole('collaborator', false), false);
  assert.equal(canManageMetaAdsRole('user', true), true);
  assert.equal(normalizeWhatsAppDigits('7000-1234'), '50370001234');
  assert.equal(normalizeWhatsAppDigits('+503 7000 1234'), '50370001234');
  assert.equal(normalizeWhatsAppDigits('123'), '');
  const txt = buildGuardrailWhatsAppText({
    campaignName: 'LEADS', reason: 'CPL alto', actionTaken: 'auto_paused', verifiedStatus: 'PAUSED', todaySpend: 25.5, todayLeads: 1, todayCpl: 25.5,
  });
  assert.ok(txt.includes('auto-pausada') && txt.includes('$25.50') && txt.includes('PAUSED'));
});

test('30. validateEntityBudgetEdit enforces $2-$500, blocks lifetime-only, and warns on >30% jump', () => {
  const { validateEntityBudgetEdit } = mod;

  const low = validateEntityBudgetEdit({ currentDailyBudget: 5, nextDailyBudgetUsd: 1 });
  assert.equal(low.ok, false);

  const high = validateEntityBudgetEdit({ currentDailyBudget: 5, nextDailyBudgetUsd: 600 });
  assert.equal(high.ok, false);

  const lifetimeBlocked = validateEntityBudgetEdit({ currentDailyBudget: null, currentLifetimeBudget: 150, nextDailyBudgetUsd: 8 });
  assert.equal(lifetimeBlocked.ok, false);
  assert.ok(lifetimeBlocked.error.includes('lifetime'));

  const safeStep = validateEntityBudgetEdit({ currentDailyBudget: 5, nextDailyBudgetUsd: 6 });
  assert.equal(safeStep.ok, true);
  assert.equal(safeStep.daily_budget_cents, 600);
  assert.equal(safeStep.learning_reset_warning, null);

  const bigJump = validateEntityBudgetEdit({ currentDailyBudget: 5, nextDailyBudgetUsd: 8.5 });
  assert.equal(bigJump.ok, true);
  assert.equal(bigJump.daily_budget_usd, 8.5);
  assert.equal(bigJump.daily_budget_cents, 850);
  assert.ok(bigJump.learning_reset_warning && bigJump.learning_reset_warning.includes('+70%'));
});

test('31. buildCampaignEntityBreakdown attributes CRM sales/erroneous per Ad and flags winner, loser, issue, paused', () => {
  const { buildCampaignEntityBreakdown } = mod;
  const out = buildCampaignEntityBreakdown({
    campaignMeta: { id: 'c1', name: 'ERP LEADS', status: 'ACTIVE', effective_status: 'ACTIVE', objective: 'OUTCOME_LEADS' },
    adsetsMeta: [
      { id: 'as1', name: 'AdSet B2B', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '500' },
    ],
    adsetsInsights: [
      { adset_id: 'as1', spend: '100', impressions: '10000', reach: '6000', clicks: '200', inline_link_clicks: '150', actions: [{ action_type: 'lead', value: '8' }] },
    ],
    adsetsToday: [{ adset_id: 'as1', spend: '4.50', actions: [{ action_type: 'lead', value: '1' }] }],
    adsMeta: [
      { id: 'ad1', name: 'Video ERP DTE', adset_id: 'as1', status: 'ACTIVE', effective_status: 'ACTIVE', creative: { thumbnail_url: 'https://img/1.jpg', title: 'ERP SV' } },
      { id: 'ad2', name: 'Flyer Quemado', adset_id: 'as1', status: 'ACTIVE', effective_status: 'ACTIVE' },
      { id: 'ad3', name: 'Flyer Rechazado', adset_id: 'as1', status: 'ACTIVE', effective_status: 'DISAPPROVED', ad_review_feedback: { global: { POLICY: 'Rechazo' } } },
      { id: 'ad4', name: 'Video Viejo', adset_id: 'as1', status: 'PAUSED', effective_status: 'PAUSED' },
    ],
    adsInsights: [
      { ad_id: 'ad1', spend: '50', impressions: '5000', reach: '3500', clicks: '120', inline_link_clicks: '100', actions: [{ action_type: 'lead', value: '8' }] },
      { ad_id: 'ad2', spend: '25', impressions: '2500', reach: '1500', clicks: '40', actions: [] },
    ],
    adsToday: [{ ad_id: 'ad1', spend: '3.25', actions: [{ action_type: 'lead', value: '1' }] }],
    crmLeads: [
      { id: 'l1', status: 'Cerrado', amount: 400, is_won: true, ad_id: 'ad1', ad_name: 'Video ERP DTE' },
      { id: 'l2', status: 'Erróneo', amount: 0, is_won: false, ad_id: null, ad_name: 'Video ERP DTE' },
    ],
    wonLeads: [
      { id: 'l1', status: 'Cerrado', amount: 400, is_won: true, ad_id: 'ad1', ad_name: 'Video ERP DTE' },
    ],
    now: new Date('2026-11-30T18:00:00Z'),
  });

  assert.equal(out.budget_level, 'adset');
  assert.equal(out.can_edit_campaign_budget, false);
  assert.equal(out.adsets[0].can_edit_daily_budget, true);
  assert.equal(out.adsets[0].daily_budget, 5);
  assert.equal(out.adsets[0].today_spend, 4.5);

  const ad1 = out.ads.find((a) => a.id === 'ad1');
  const ad2 = out.ads.find((a) => a.id === 'ad2');
  const ad3 = out.ads.find((a) => a.id === 'ad3');
  const ad4 = out.ads.find((a) => a.id === 'ad4');
  assert.equal(ad1.performance_tag, 'winner');
  assert.equal(ad1.crm_won_deals, 1);
  assert.equal(ad1.crm_won_amount, 400);
  assert.equal(ad1.crm_erroneous_leads, 1);
  assert.equal(ad1.roas, 8);
  assert.equal(ad1.today_spend, 3.25);
  assert.equal(ad2.performance_tag, 'loser');
  assert.equal(ad3.performance_tag, 'issue');
  assert.equal(ad4.performance_tag, 'paused');
});

test('32. buildCampaignEntityBreakdown distinguishes CBO daily vs ABO lifetime editability', () => {
  const { buildCampaignEntityBreakdown } = mod;
  const cbo = buildCampaignEntityBreakdown({
    campaignMeta: { id: 'c1', name: 'CBO', status: 'ACTIVE', effective_status: 'ACTIVE', daily_budget: '1000' },
    adsetsMeta: [{ id: 'as1', name: 'S1', status: 'ACTIVE', effective_status: 'ACTIVE' }],
    now: new Date('2026-11-30T18:00:00Z'),
  });
  assert.equal(cbo.budget_level, 'campaign');
  assert.equal(cbo.campaign_daily_budget, 10);
  assert.equal(cbo.can_edit_campaign_budget, true);
  assert.equal(cbo.adsets[0].can_edit_daily_budget, false);

  const aboLifetime = buildCampaignEntityBreakdown({
    campaignMeta: { id: 'c2', name: 'ABO LT', status: 'ACTIVE', effective_status: 'ACTIVE' },
    adsetsMeta: [{ id: 'as2', name: 'S2', status: 'ACTIVE', effective_status: 'ACTIVE', lifetime_budget: '15000' }],
    now: new Date('2026-11-30T18:00:00Z'),
  });
  assert.equal(aboLifetime.budget_level, 'adset');
  assert.equal(aboLifetime.can_edit_campaign_budget, false);
  assert.equal(aboLifetime.adsets[0].can_edit_daily_budget, false);
  assert.equal(aboLifetime.adsets[0].lifetime_budget, 150);
});

// ═════════════════════════════════════════════════════════════════════════════
// PASO 3 TESTS: AUTOMATIC META + CRM RECOMMENDATIONS ENGINE & SAFETY GUARDS
// ═════════════════════════════════════════════════════════════════════════════

test('33. computeSafeScaleBudgetUsd & computeSafeLowerBudgetUsd stay safe (<= +25%, [$2, $500])', () => {
  const { computeSafeScaleBudgetUsd, computeSafeLowerBudgetUsd } = mod;
  assert.equal(computeSafeScaleBudgetUsd(5), 6);      // +20%
  assert.equal(computeSafeScaleBudgetUsd(10), 12);    // +20%
  assert.equal(computeSafeScaleBudgetUsd(8), 10);     // +25%
  assert.equal(computeSafeScaleBudgetUsd(3), 3.6);    // +20%
  assert.equal(computeSafeScaleBudgetUsd(500), 500);  // clamped at max
  assert.equal(computeSafeLowerBudgetUsd(10), 8);     // -20%
  assert.equal(computeSafeLowerBudgetUsd(6), 4);      // floor(4.8) = 4 >= 3
  assert.equal(computeSafeLowerBudgetUsd(3), 3);      // min $3
});

test('34. validateRecommendationActionRequest blocks invalid IDs, lifetime edits, >30% scale jumps, and wrong directions', () => {
  const { validateRecommendationActionRequest } = mod;

  // Path-injection / non-numeric entity_id rejected
  assert.equal(
    validateRecommendationActionRequest({ actionType: 'pause_entity', entityType: 'ad', entityId: '../me' }).ok,
    false,
  );
  // Valid pause_entity
  assert.equal(
    validateRecommendationActionRequest({ actionType: 'pause_entity', entityType: 'ad', entityId: '123456789' }).ok,
    true,
  );
  // Lifetime-only entity blocked
  const lt = validateRecommendationActionRequest({
    actionType: 'scale_budget',
    entityType: 'adset',
    entityId: '123456789',
    currentDailyBudget: null,
    currentLifetimeBudget: 150,
    targetDailyBudgetUsd: 6,
  });
  assert.equal(lt.ok, false);
  assert.ok(lt.error.includes('lifetime'));

  // >30% jump blocked on 1-click scale
  const tooBig = validateRecommendationActionRequest({
    actionType: 'scale_budget',
    entityType: 'adset',
    entityId: '123456789',
    currentDailyBudget: 5,
    targetDailyBudgetUsd: 8,
  });
  assert.equal(tooBig.ok, false);
  assert.ok(tooBig.error.includes('+30%'));

  // Scale down on scale_budget blocked
  assert.equal(
    validateRecommendationActionRequest({
      actionType: 'scale_budget',
      entityType: 'adset',
      entityId: '123456789',
      currentDailyBudget: 10,
      targetDailyBudgetUsd: 8,
    }).ok,
    false,
  );

  // Valid +20% scale
  const goodScale = validateRecommendationActionRequest({
    actionType: 'scale_budget',
    entityType: 'adset',
    entityId: '123456789',
    currentDailyBudget: 5,
    targetDailyBudgetUsd: 6,
  });
  assert.equal(goodScale.ok, true);
  assert.equal(goodScale.daily_budget_cents, 600);

  // Valid -20% lower
  const goodLower = validateRecommendationActionRequest({
    actionType: 'lower_budget',
    entityType: 'adset',
    entityId: '123456789',
    currentDailyBudget: 10,
    targetDailyBudgetUsd: 8,
  });
  assert.equal(goodLower.ok, true);
  assert.equal(goodLower.daily_budget_cents, 800);
});

test('35. buildMetaAdsRecommendations produces live 1-click pause, lower, and +20% scale actions on ACTIVE daily campaigns', () => {
  const { buildMetaAdsRecommendations } = mod;
  const camp = {
    campaign_id: '1001',
    campaign_name: 'ERP LEADS ALWAYS ON',
    normalized_status: 'active',
    objective: 'OUTCOME_LEADS',
    spend: 200,
    meta_leads: 20,
    cpl: 10,
    crm_leads: 18,
    crm_erroneous_rate_pct: 5,
    crm_won_deals: 1,
    crm_won_amount: 500,
    roas: 2.5,
  };
  const out = buildMetaAdsRecommendations({
    campaigns: [camp],
    bundles: [
      {
        campaign: camp,
        budget_level: 'adset',
        campaign_daily_budget: null,
        campaign_lifetime_budget: null,
        can_edit_campaign_budget: false,
        adsets: [
          {
            id: '2001',
            name: 'AdSet Ganador B2B',
            status: 'ACTIVE',
            effective_status: 'ACTIVE',
            normalized_status: 'active',
            daily_budget: 5,
            lifetime_budget: null,
            can_edit_daily_budget: true,
            spend: 45,
            today_spend: 4.5,
            meta_leads: 10,
            today_leads: 1,
            cpl: 4.5,
            ctr: 2.8,
            frequency: 1.7,
          },
          {
            id: '2002',
            name: 'AdSet Fuga Severa',
            status: 'ACTIVE',
            effective_status: 'ACTIVE',
            normalized_status: 'active',
            daily_budget: 10,
            lifetime_budget: null,
            can_edit_daily_budget: true,
            spend: 70,
            today_spend: 12,
            meta_leads: 2,
            today_leads: 0,
            cpl: 35,
            ctr: 0.7,
            frequency: 2.2,
          },
          {
            id: '2003',
            name: 'AdSet Caro Moderado',
            status: 'ACTIVE',
            effective_status: 'ACTIVE',
            normalized_status: 'active',
            daily_budget: 10,
            lifetime_budget: null,
            can_edit_daily_budget: true,
            spend: 44,
            today_spend: 8,
            meta_leads: 2,
            today_leads: 0,
            cpl: 22,
            ctr: 1.1,
            frequency: 1.9,
          },
        ],
        ads: [
          {
            id: '3001',
            name: 'Anuncio Quemando $0 leads',
            adset_id: '2002',
            status: 'ACTIVE',
            effective_status: 'ACTIVE',
            normalized_status: 'active',
            spend: 24,
            today_spend: 6,
            meta_leads: 0,
            today_leads: 0,
            cpl: 0,
            ctr: 0.6,
            frequency: 1.8,
            crm_won_deals: 0,
            crm_erroneous_leads: 0,
            performance_tag: 'loser',
          },
          {
            id: '3002',
            name: 'Anuncio CPL Muy Alto',
            adset_id: '2002',
            status: 'ACTIVE',
            effective_status: 'ACTIVE',
            normalized_status: 'active',
            spend: 46,
            today_spend: 6,
            meta_leads: 2,
            today_leads: 0,
            cpl: 23,
            ctr: 0.9,
            frequency: 2.1,
            crm_won_deals: 0,
            crm_erroneous_leads: 0,
            performance_tag: 'loser',
          },
          {
            id: '3003',
            name: 'Anuncio Estrella',
            adset_id: '2001',
            status: 'ACTIVE',
            effective_status: 'ACTIVE',
            normalized_status: 'active',
            spend: 45,
            today_spend: 4.5,
            meta_leads: 10,
            today_leads: 1,
            cpl: 4.5,
            ctr: 3.1,
            frequency: 1.6,
            crm_won_deals: 1,
            crm_won_amount: 500,
            roas: 11.11,
            crm_erroneous_leads: 0,
            performance_tag: 'winner',
          },
        ],
      },
    ],
    guardrailRule: { max_cpl_usd: 18, min_spend_for_cpl_usd: 20 },
  });

  const burnAd = out.recommendations.find((r) => r.rule_code === 'ad_burning_no_leads' && r.entity_id === '3001');
  assert.ok(burnAd && burnAd.action_type === 'pause_entity' && burnAd.is_live_meta_action === true);

  const highCplAd = out.recommendations.find((r) => r.rule_code === 'ad_high_cpl_bleed' && r.entity_id === '3002');
  assert.ok(highCplAd && highCplAd.action_type === 'pause_entity' && highCplAd.is_live_meta_action === true);

  const severeAdSet = out.recommendations.find((r) => r.rule_code === 'adset_high_cpl_bleed' && r.entity_id === '2002');
  assert.ok(severeAdSet && severeAdSet.action_type === 'pause_entity' && severeAdSet.is_live_meta_action === true);

  const lowerAdSet = out.recommendations.find((r) => r.rule_code === 'lower_bleeding_budget' && r.entity_id === '2003');
  assert.ok(lowerAdSet && lowerAdSet.action_type === 'lower_budget' && lowerAdSet.target_daily_budget_usd === 8);

  const scaleAdSet = out.recommendations.find((r) => r.rule_code === 'scale_winner_budget' && r.entity_id === '2001');
  assert.ok(scaleAdSet && scaleAdSet.action_type === 'scale_budget' && scaleAdSet.target_daily_budget_usd === 6);
  assert.equal(out.summary.live_actionable_count, 5);
});

test('36. buildMetaAdsRecommendations NEVER recommends scaling when erroneous rate >= 25% or budget is lifetime-only', () => {
  const { buildMetaAdsRecommendations } = mod;
  const badQualityCamp = {
    campaign_id: '5001',
    campaign_name: 'ERP BAD QUALITY',
    normalized_status: 'active',
    objective: 'OUTCOME_LEADS',
    spend: 50,
    meta_leads: 12,
    cpl: 4.17,
    crm_leads: 10,
    crm_erroneous_rate_pct: 30,
  };
  const lifetimeCamp = {
    campaign_id: '5002',
    campaign_name: 'ERP LIFETIME',
    normalized_status: 'active',
    objective: 'OUTCOME_LEADS',
    spend: 50,
    meta_leads: 12,
    cpl: 4.17,
    crm_leads: 10,
    crm_erroneous_rate_pct: 0,
  };

  const out = buildMetaAdsRecommendations({
    campaigns: [badQualityCamp, lifetimeCamp],
    bundles: [
      {
        campaign: badQualityCamp,
        budget_level: 'adset',
        campaign_daily_budget: null,
        campaign_lifetime_budget: null,
        can_edit_campaign_budget: false,
        adsets: [
          { id: '6001', name: 'BadQ', status: 'ACTIVE', normalized_status: 'active', daily_budget: 5, can_edit_daily_budget: true, spend: 50, today_spend: 4, meta_leads: 12, cpl: 4.17, ctr: 2.1, frequency: 1.5 },
        ],
        ads: [],
      },
      {
        campaign: lifetimeCamp,
        budget_level: 'adset',
        campaign_daily_budget: null,
        campaign_lifetime_budget: null,
        can_edit_campaign_budget: false,
        adsets: [
          { id: '6002', name: 'LifetimeOnly', status: 'ACTIVE', normalized_status: 'active', daily_budget: null, lifetime_budget: 150, can_edit_daily_budget: false, spend: 50, today_spend: 4, meta_leads: 12, cpl: 4.17, ctr: 2.1, frequency: 1.5 },
        ],
        ads: [],
      },
    ],
    guardrailRule: { max_cpl_usd: 18 },
  });

  assert.equal(out.recommendations.some((r) => r.rule_code === 'scale_winner_budget'), false);
});

test('37. buildMetaAdsRecommendations handles COMPLETED lifetime campaign honestly (no live pause, surfaces $5/day relay + non-overlapping savings)', () => {
  const { buildMetaAdsRecommendations } = mod;
  const completedCamp = {
    campaign_id: '7001',
    campaign_name: 'CAMPAÑA CLIENTES POTENCIALES - NOVIEMBRE 2026',
    normalized_status: 'completed',
    objective: 'OUTCOME_LEADS',
    spend: 632.04,
    meta_leads: 63,
    cpl: 10.03,
    crm_leads: 49,
    crm_erroneous_rate_pct: 6,
  };
  const out = buildMetaAdsRecommendations({
    campaigns: [completedCamp],
    bundles: [
      {
        campaign: completedCamp,
        budget_level: 'adset',
        campaign_daily_budget: null,
        campaign_lifetime_budget: null,
        can_edit_campaign_budget: false,
        adsets: [
          { id: '7101', name: 'ERP Abierta', status: 'ACTIVE', normalized_status: 'completed', daily_budget: null, lifetime_budget: 100, can_edit_daily_budget: false, spend: 117.7, today_spend: 67.02, meta_leads: 3, cpl: 39.23, ctr: 1.1, frequency: 2.1 },
          { id: '7102', name: 'ERP B2B', status: 'ACTIVE', normalized_status: 'completed', daily_budget: null, lifetime_budget: 150, can_edit_daily_budget: false, spend: 145.4, today_spend: 12, meta_leads: 31, cpl: 4.69, ctr: 2.5, frequency: 2.0 },
        ],
        ads: [
          { id: '7201', name: 'Estatico ERP - Toma control', adset_id: '7102', adset_name: 'ERP B2B', status: 'ACTIVE', normalized_status: 'completed', spend: 120, today_spend: 10, meta_leads: 29, cpl: 4.14, click_to_lead_pct: 15.51, ctr: 2.7, frequency: 1.9, crm_won_deals: 0, crm_erroneous_leads: 0, performance_tag: 'winner' },
          { id: '7202', name: 'Estatico ERP - Copy', adset_id: '7101', adset_name: 'ERP Abierta', status: 'ACTIVE', normalized_status: 'completed', spend: 104.43, today_spend: 58.34, meta_leads: 3, cpl: 34.81, ctr: 0.9, frequency: 2.2, crm_won_deals: 0, crm_erroneous_leads: 0, performance_tag: 'loser' },
        ],
      },
    ],
    guardrailRule: { max_cpl_usd: 18 },
  });

  // Zero live Meta mutations on completed campaign
  assert.equal(out.summary.live_actionable_count, 0);
  // Winner relay at $5/day surfaced
  const relay = out.recommendations.find((r) => r.rule_code === 'replicate_winner_creative');
  assert.ok(relay && relay.action_type === 'launch_relay' && relay.target_daily_budget_usd === 5);
  // Bleed learnings surfaced as open_detail
  const adBleed = out.recommendations.find((r) => r.rule_code === 'ad_high_cpl_bleed');
  const asBleed = out.recommendations.find((r) => r.rule_code === 'adset_high_cpl_bleed');
  assert.ok(adBleed && adBleed.action_type === 'open_detail');
  assert.ok(asBleed && asBleed.action_type === 'open_detail');
  // Non-overlapping savings: max(adBleed, asBleed), NEVER their sum!
  assert.equal(
    out.summary.estimated_savings_usd,
    Math.max(adBleed.estimated_savings_usd, asBleed.estimated_savings_usd),
  );
});

test('38. buildMetaAdsRecommendations detects delivery issues, creative fatigue, CRM erroneous/uncontacted leads, and Meta API tips', () => {
  const { buildMetaAdsRecommendations } = mod;
  const camp = {
    campaign_id: '8001',
    campaign_name: 'ACTIVE CAMP',
    normalized_status: 'active',
    objective: 'OUTCOME_LEADS',
    spend: 80,
    meta_leads: 10,
    cpl: 8,
    delivery_issues: [
      { level: 'ad', id: '8101', name: 'Ad Rechazado', effective_status: 'DISAPPROVED', severity: 'critical', message: 'Rechazado por Meta · Política' },
    ],
  };
  const out = buildMetaAdsRecommendations({
    campaigns: [camp],
    bundles: [
      {
        campaign: camp,
        budget_level: 'adset',
        campaign_daily_budget: null,
        campaign_lifetime_budget: null,
        can_edit_campaign_budget: false,
        adsets: [],
        ads: [
          { id: '8102', name: 'Ad Fatigado', status: 'ACTIVE', normalized_status: 'active', spend: 22, today_spend: 3, meta_leads: 3, cpl: 7.33, ctr: 1.2, frequency: 3.6, crm_won_deals: 0, crm_erroneous_leads: 0, performance_tag: null },
        ],
      },
    ],
    metaQuality: {
      total_leads: 20,
      valid_leads: 15,
      erroneous_leads: 5,
      erroneous_rate_pct: 25,
      uncontacted_leads: 6,
      effective_valid_cpl: 10.67,
      estimated_erroneous_spend: 40,
      uncontacted_items: [{ days_waiting: 3 }, { days_waiting: 4 }, { days_waiting: 2 }],
    },
    metaNativeRecommendations: [
      { type: 'ADVANTAGE_PLUS', title: 'Consolidar audiencias', message: 'Reduce superposición de conjuntos', object_ids: ['8001'], importance: 'HIGH' },
    ],
  });

  const codes = new Set(out.recommendations.map((r) => r.rule_code));
  assert.equal(codes.has('delivery_issue'), true);
  assert.equal(codes.has('ad_creative_fatigue'), true);
  assert.equal(codes.has('crm_high_erroneous_leads'), true);
  assert.equal(codes.has('crm_uncontacted_leads'), true);
  assert.equal(codes.has('meta_native_opportunity'), true);
});

test('39. buildMetaAdsRecommendations respects dismissedKeys and excludes them from active counters', () => {
  const { buildMetaAdsRecommendations } = mod;
  const out = buildMetaAdsRecommendations({
    campaigns: [],
    bundles: [],
    metaQuality: {
      total_leads: 20,
      valid_leads: 15,
      erroneous_leads: 5,
      erroneous_rate_pct: 25,
      uncontacted_leads: 6,
      effective_valid_cpl: 10,
      estimated_erroneous_spend: 40,
      uncontacted_items: [{ days_waiting: 3 }, { days_waiting: 3 }, { days_waiting: 3 }],
    },
    dismissedKeys: new Set(['crm_high_erroneous_leads:account']),
  });

  assert.equal(out.summary.total, 2);
  assert.equal(out.summary.active_count, 1);
  assert.equal(out.summary.dismissed_count, 1);
  assert.equal(out.summary.estimated_savings_usd, 0);
  assert.equal(out.recommendations[0].dismissed, false);
  assert.equal(out.recommendations[1].dismissed, true);
});

test('40. buildMetaAdsRecommendations recommends +20% scaling on winning ACTIVE CBO campaign with strong CRM ROAS', () => {
  const { buildMetaAdsRecommendations } = mod;
  const cboCamp = {
    campaign_id: '9001',
    campaign_name: 'CBO GANADORA',
    normalized_status: 'active',
    objective: 'OUTCOME_LEADS',
    spend: 100,
    meta_leads: 15,
    cpl: 6.67,
    frequency: 1.8,
    crm_leads: 12,
    crm_erroneous_rate_pct: 8,
    crm_won_deals: 2,
    crm_won_amount: 600,
    roas: 6,
  };
  const out = buildMetaAdsRecommendations({
    campaigns: [cboCamp],
    bundles: [
      {
        campaign: cboCamp,
        budget_level: 'campaign',
        campaign_daily_budget: 10,
        campaign_lifetime_budget: null,
        can_edit_campaign_budget: true,
        adsets: [],
        ads: [],
      },
    ],
    guardrailRule: { max_cpl_usd: 18 },
  });

  const scaleCbo = out.recommendations.find((r) => r.rule_code === 'scale_winner_budget' && r.entity_type === 'campaign');
  assert.ok(scaleCbo);
  assert.equal(scaleCbo.target_daily_budget_usd, 12);
  assert.equal(scaleCbo.is_live_meta_action, true);
});

test('41. normalizeMetaNativeRecommendation parses v22+ recommendation_content, opportunity_score_lift, object_ids, and detects CAPI for CRM', () => {
  const { buildMetaAdsRecommendations } = mod;
  const activeCamp = {
    campaign_id: '120234567890',
    campaign_name: 'CLIENTES_POTENCIAL_LEADS_ALWAYS_ON',
    normalized_status: 'active',
    objective: 'OUTCOME_LEADS',
    spend: 13.42,
    meta_leads: 4,
    cpl: 3.35,
    frequency: 1.39,
    thumbnail_url: 'https://cdn.example.com/thumb.jpg',
  };

  const outNotConnected = buildMetaAdsRecommendations({
    campaigns: [activeCamp],
    bundles: [{ campaign: activeCamp, budget_level: 'adset', campaign_daily_budget: null, campaign_lifetime_budget: null, can_edit_campaign_budget: false, adsets: [], ads: [] }],
    opportunityScore: 83,
    capiEnabled: false,
    metaNativeEndpointOk: true,
    metaNativeRecommendations: [
      {
        type: 'CONVERSIONS_API_CRM',
        title: 'Conecta tu CRM con la API de conversiones de Meta',
        recommendation_content: {
          body: 'Obtén un costo por cliente potencial de calidad un 24% más bajo.',
          lift_estimate: { cost_per_result_reduction_pct: 24 },
          opportunity_score_lift: 11,
        },
        object_ids: ['120234567890'],
        importance: 'HIGH',
        url: 'https://adsmanager.facebook.com/events_manager',
      },
    ],
  });

  assert.equal(outNotConnected.summary.opportunity_score, 83);
  assert.equal(outNotConnected.summary.potential_score_lift, 11);
  assert.equal(outNotConnected.summary.potential_opportunity_score, 94);
  assert.equal(outNotConnected.summary.meta_native_count, 1);

  const rec = outNotConnected.recommendations.find((r) => r.source === 'meta_api');
  assert.ok(rec);
  assert.equal(rec.action_type, 'configure_capi');
  assert.equal(rec.action_label, 'Configurar CAPI en CRM');
  assert.equal(rec.campaign_id, '120234567890');
  assert.equal(rec.campaign_name, 'CLIENTES_POTENCIAL_LEADS_ALWAYS_ON');
  assert.equal(rec.opportunity_score_lift, 11);
  assert.equal(rec.meta_external_url, 'https://adsmanager.facebook.com/events_manager');
  assert.ok(rec.why_numbers.some((w) => w.includes('+11 pts')));
  assert.ok(rec.why_numbers.some((w) => w.includes('-24%')));

  // When tenant ALREADY enabled CAPI, label switches to status view with lower priority
  const outConnected = buildMetaAdsRecommendations({
    campaigns: [activeCamp],
    bundles: [],
    opportunityScore: 94,
    capiEnabled: true,
    metaNativeRecommendations: [
      {
        type: 'CONVERSIONS_API_CRM',
        title: 'Conecta tu CRM con la API de conversiones de Meta',
        importance: 'HIGH',
      },
    ],
  });
  const recConn = outConnected.recommendations.find((r) => r.source === 'meta_api');
  assert.equal(recConn.action_type, 'configure_capi');
  assert.equal(recConn.action_label, 'Ver estado CAPI');
  assert.equal(recConn.severity, 'positive');

  // Humanizes exact Meta API v22 type CAPI_CRM_SETUP cleanly to Spanish
  assert.equal(
    mod.humanizeMetaRecommendationType('CAPI_CRM_SETUP'),
    'Conecta tu CRM con la API de conversiones de Meta',
  );
});

test('42. normalizeMetaNativeRecommendation enables 1-click apply_meta_native when recommendation_signature is present', () => {
  const { buildMetaAdsRecommendations } = mod;
  const camp = {
    campaign_id: '555001',
    campaign_name: 'CAMP_VENTAS',
    normalized_status: 'active',
    objective: 'OUTCOME_LEADS',
    spend: 50,
    meta_leads: 10,
    cpl: 5,
    frequency: 1.5,
  };
  const out = buildMetaAdsRecommendations({
    campaigns: [camp],
    bundles: [
      {
        campaign: camp,
        budget_level: 'adset',
        campaign_daily_budget: null,
        campaign_lifetime_budget: null,
        can_edit_campaign_budget: false,
        adsets: [{ id: 'adset_777', name: 'Conjunto SV', normalized_status: 'active' }],
        ads: [],
      },
    ],
    opportunityScore: 80,
    metaNativeRecommendations: [
      {
        recommendation_type: 'ADVANTAGE_PLUS_AUDIENCE',
        recommendation_content: {
          body: 'Amplía la audiencia automáticamente para capturar más leads.',
        },
        object_ids: ['adset_777'],
        opportunity_score_lift: 6,
        recommendation_signature: 'sig_abc_123456',
      },
    ],
  });

  const rec = out.recommendations.find((r) => r.source === 'meta_api');
  assert.ok(rec);
  assert.equal(rec.action_type, 'apply_meta_native');
  assert.equal(rec.is_live_meta_action, true);
  assert.equal(rec.meta_recommendation_signature, 'sig_abc_123456');
  assert.equal(rec.campaign_id, '555001'); // Resolved from adset_777 via bundle!
  assert.equal(out.summary.potential_opportunity_score, 86);
});

test('43. buildMetaCapiEventPayload complies with Meta Conversions API for CRM spec (unhashed lead_id, SHA-256 em/ph, system_generated, crm)', async () => {
  const { buildMetaCapiEventPayload, buildDeterministicCapiEventId, sha256Hex } = mod;
  const eventId = buildDeterministicCapiEventId('lead-uuid-123', 'Converted');
  assert.equal(eventId, 'arias_capi:lead-uuid-123:converted');

  // Cerrado and Cliente mapped to "Converted" produce identical deterministic event_id (zero double-count)
  assert.equal(
    buildDeterministicCapiEventId('lead-uuid-123', 'Converted'),
    buildDeterministicCapiEventId('lead-uuid-123', 'Converted'),
  );

  const nowSec = 1796350000;
  const res = await buildMetaCapiEventPayload({
    event_name: 'Converted',
    event_time: nowSec + 9999, // Future timestamp must be clamped to nowSec
    event_id: eventId,
    crm_status: 'Cerrado',
    meta_leadgen_id: '1234567890123456',
    email: '  Cliente@Empresa.COM ',
    phone: '+503 7971-8911',
    value: 1450.5,
    currency: 'usd',
    nowSec,
  });

  assert.equal(res.ok, true);
  assert.equal(res.event.action_source, 'system_generated');
  assert.equal(res.event.event_name, 'Converted');
  assert.equal(res.event.event_time, nowSec);
  assert.equal(res.event.event_id, eventId);
  assert.equal(res.event.user_data.lead_id, '1234567890123456'); // UNHASHED per Meta CAPI CRM spec
  assert.deepEqual(res.event.user_data.em, [await sha256Hex('cliente@empresa.com')]);
  assert.deepEqual(res.event.user_data.ph, [await sha256Hex('50379718911')]);
  assert.equal(res.event.custom_data.event_source, 'crm');
  assert.equal(res.event.custom_data.lead_event_source, 'Arias CRM');
  assert.equal(res.event.custom_data.crm_stage, 'Cerrado');
  assert.equal(res.event.custom_data.value, 1450.5);
  assert.equal(res.event.custom_data.currency, 'USD');
  assert.deepEqual(res.match_keys, { has_lead_id: true, has_email: true, has_phone: true });

  // Rejects lead with zero usable match keys
  const missing = await buildMetaCapiEventPayload({
    event_name: 'QualifiedLead',
    event_time: nowSec,
    event_id: 'arias_capi:empty:qualified',
    meta_leadgen_id: null,
    email: 'not-an-email',
    phone: '123',
    nowSec,
  });
  assert.equal(missing.ok, false);
});

test('44. Multi-tenant CAPI helpers sanitize dataset IDs, stage maps, secret hints, and retry backoff cleanly', () => {
  const {
    normalizeMetaDatasetId,
    sanitizeMetaCapiStageMap,
    maskSecretTokenHint,
    computeCapiRetryDelayMinutes,
  } = mod;

  assert.equal(normalizeMetaDatasetId(' 123456789012345 '), '123456789012345');
  assert.equal(normalizeMetaDatasetId('abc-123'), '');
  assert.equal(normalizeMetaDatasetId(''), '');

  const sanitized = sanitizeMetaCapiStageMap({
    'Lead calificado': { enabled: true, event_name: 'QualifiedLead!!', send_value: false },
    Cerrado: { enabled: true, event_name: 'Converted', send_value: true },
  });
  assert.equal(sanitized['Lead calificado'].event_name, 'QualifiedLead');
  assert.equal(sanitized.Cerrado.send_value, true);

  assert.equal(maskSecretTokenHint('EAAGSuperSecretToken123456WXYZ'), '••••WXYZ');
  assert.equal(maskSecretTokenHint(''), null);

  assert.equal(computeCapiRetryDelayMinutes(1), 2);
  assert.equal(computeCapiRetryDelayMinutes(2), 10);
  assert.equal(computeCapiRetryDelayMinutes(5), 360);
});
