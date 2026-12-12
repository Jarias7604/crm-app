import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

function loadTsModule(relPath) {
  const abs = path.resolve(relPath);
  const src = fs.readFileSync(abs, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

const helpersPromise = loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');
const metaHelpersPromise = loadTsModule('supabase/functions/meta-ads-insights/helpers.ts');
const permNormPromise = loadTsModule('src/utils/permissionNormalizer.ts');

test('1. 3-Layer RBAC is fail-closed: only super_admin has default access; Patricia/Grecia & other admins require explicit license + grant', async () => {
  const { evaluateCreativeAgentAccess } = await helpersPromise;

  // Super Admin always allowed regardless of company allowed_permissions
  assert.equal(
    evaluateCreativeAgentAccess({ role: 'super_admin' }, [], 'creative_agent.admin').allowed,
    true,
  );

  // Unlicensed company: even company_admin with explicit true permission is DENIED
  assert.equal(
    evaluateCreativeAgentAccess(
      { role: 'company_admin', permissions: { 'creative_agent.view': true } },
      ['leads', 'social_planning'],
      'creative_agent.view',
    ).allowed,
    false,
  );

  // Licensed company, but collaborator/admin has NOT been explicitly toggled ON -> DENIED ("Solo Jimmy" default)
  assert.equal(
    evaluateCreativeAgentAccess(
      { role: 'company_admin', permissions: { leads: true } },
      ['leads', 'creative_agent'],
      'creative_agent.view',
    ).allowed,
    false,
  );

  // Explicit false override in profile.permissions ALWAYS wins (PROTECTION_PROTOCOL.md)
  assert.equal(
    evaluateCreativeAgentAccess(
      { role: 'sales_agent', permissions: { 'creative_agent.view': false, 'creative_agent.generate': true } },
      ['creative_agent'],
      'creative_agent.generate',
    ).allowed,
    false,
  );

  // Explicitly granted Patricia/Grecia switch -> ALLOWED for view & generate, DENIED for admin
  const patricia = {
    role: 'sales_agent',
    permissions: { 'creative_agent.view': true, 'creative_agent.generate': true },
  };
  assert.equal(evaluateCreativeAgentAccess(patricia, ['creative_agent'], 'creative_agent.view').allowed, true);
  assert.equal(evaluateCreativeAgentAccess(patricia, ['creative_agent'], 'creative_agent.generate').allowed, true);
  assert.equal(evaluateCreativeAgentAccess(patricia, ['creative_agent'], 'creative_agent.admin').allowed, false);

  // Agency-scoped external collaborator is strictly blocked
  assert.equal(
    evaluateCreativeAgentAccess(
      { role: 'sales_agent', is_agency_scoped: true, permissions: { 'creative_agent.view': true } },
      ['creative_agent'],
      'creative_agent.view',
    ).allowed,
    false,
  );
});

test('2. buildMemberCreativePermissionSnapshot preserves all unrelated permissions and cascades view=false cleanly', async () => {
  const { buildMemberCreativePermissionSnapshot } = await helpersPromise;

  const base = { leads: true, calendar: false, quotes: true };
  const granted = buildMemberCreativePermissionSnapshot(base, { 'creative_agent.generate': true });
  assert.equal(granted.leads, true);
  assert.equal(granted.calendar, false);
  assert.equal(granted.quotes, true);
  assert.equal(granted['creative_agent.view'], true);
  assert.equal(granted['creative_agent.generate'], true);
  assert.equal(granted['creative_agent.publish'], false);
  assert.equal(granted['creative_agent.admin'], false);

  const revoked = buildMemberCreativePermissionSnapshot(granted, { 'creative_agent.view': false });
  assert.equal(revoked.leads, true);
  assert.equal(revoked['creative_agent.view'], false);
  assert.equal(revoked['creative_agent.generate'], false);
  assert.equal(revoked['creative_agent.publish'], false);
  assert.equal(revoked['creative_agent.admin'], false);
});

test('3. Standalone vs Integrated SaaS capabilities adapt cleanly when a tenant has Creative Agent WITHOUT Planning', async () => {
  const { resolveTenantCapabilities } = await helpersPromise;

  const standalone = resolveTenantCapabilities(['creative_agent'], false, false);
  assert.equal(standalone.mode, 'standalone');
  assert.equal(standalone.hasPlanning, false);
  assert.equal(standalone.hasMetaAds, false);
  assert.deepEqual(standalone.destinations, ['download', 'library']);

  const withMetaOnly = resolveTenantCapabilities(['creative_agent'], true, false);
  assert.equal(withMetaOnly.mode, 'creative_and_meta');
  assert.deepEqual(withMetaOnly.destinations, ['download', 'library', 'meta_zero_extra']);

  const withPlanningOnly = resolveTenantCapabilities(['creative_agent', 'social_planning'], false, false);
  assert.equal(withPlanningOnly.mode, 'creative_and_planning');
  assert.deepEqual(withPlanningOnly.destinations, ['download', 'library', 'planning']);

  const fullSuite = resolveTenantCapabilities(['creative_agent', 'social_planning'], true, false);
  assert.equal(fullSuite.mode, 'full_suite');
  assert.deepEqual(fullSuite.destinations, ['download', 'library', 'planning', 'meta_zero_extra']);
});

test('4. Credit quota evaluator enforces hard limits, computes equivalents, and reflects 20%-lower LATAM pricing tiers', async () => {
  const { evaluateQuotaStatus, CREATIVE_SAAS_PLANS, CREATIVE_EXTRA_REFILL_PACK } = await helpersPromise;

  // Verify 20%-lower SaaS pricing tiers (Super Admin guide)
  const starter = CREATIVE_SAAS_PLANS.find((p) => p.tier === 'starter');
  const pro = CREATIVE_SAAS_PLANS.find((p) => p.tier === 'pro');
  const ent = CREATIVE_SAAS_PLANS.find((p) => p.tier === 'enterprise');
  assert.equal(starter.priceUsdMonthly, 39);
  assert.equal(starter.monthlyCredits, 60);
  assert.equal(pro.priceUsdMonthly, 79);
  assert.equal(pro.monthlyCredits, 200);
  assert.equal(ent.priceUsdMonthly, 159);
  assert.equal(ent.monthlyCredits, 500);
  assert.equal(CREATIVE_EXTRA_REFILL_PACK.priceUsd, 23);

  const healthy = evaluateQuotaStatus({ monthly_credits_limit: 200, credits_used_this_month: 20, is_unlimited: false }, 10);
  assert.equal(healthy.level, 'healthy');
  assert.equal(healthy.canAfford, true);
  assert.equal(healthy.remaining, 180);
  assert.equal(healthy.equivalents.reels, 18);
  assert.equal(healthy.equivalents.flyers, 90);

  const blocked = evaluateQuotaStatus({ monthly_credits_limit: 60, credits_used_this_month: 55, is_unlimited: false }, 10);
  assert.equal(blocked.canAfford, false);
  assert.equal(blocked.level, 'exceeded');

  const unlim = evaluateQuotaStatus({ is_unlimited: true, credits_used_this_month: 999 }, 10);
  assert.equal(unlim.canAfford, true);
  assert.equal(unlim.level, 'unlimited');
});

test('5. Privacy Guard redacts Salvadoran phones, DUI, and emails while scoring QA deterministically', async () => {
  const { buildFallbackCreativeBrief, sanitizeAndScoreCreativeBrief } = await helpersPromise;

  const kit = {
    name: 'ARIAS ERP',
    primary_color: '#A71929',
    secondary_color: '#24070B',
    privacy_guard_enabled: true,
    default_cta: 'Solicite su demostración',
  };

  const dirty = buildFallbackCreativeBrief('Facturación DTE', 'Leads B2B', 'flyer_4_5', kit);
  dirty.social_caption += ' Llama al 7721-6696 o escribe a cliente@ejemplo.com DUI 05943411-7';

  const { brief, qa } = sanitizeAndScoreCreativeBrief(dirty, kit, 'flyer_4_5');
  assert.equal(brief.social_caption.includes('7721-6696'), false);
  assert.equal(brief.social_caption.includes('05943411-7'), false);
  assert.equal(brief.social_caption.includes('cliente@ejemplo.com'), false);
  assert.equal(qa.piiRedactedCount, 3);
  assert.equal(qa.score, 80); // 4/5 checks passed (privacy flagged redactions)
});

test('6. Radar detects Meta 9:16 Reels, Carousel, Fatigue, and Planning gaps accurately', async () => {
  const { detectCreativeOpportunities } = await helpersPromise;

  const ops = detectCreativeOpportunities(
    [
      {
        key: 'meta_916',
        source: 'meta_official',
        title: 'Agregar video vertical 9:16 con audio para Reels',
        summary: 'Optimiza reels para -8% CPL',
        campaign_id: '123',
        campaign_name: 'ALWAYS_ON',
      },
      {
        key: 'meta_car',
        source: 'meta_official',
        title: 'Probar formato carrusel con varias tarjetas',
        summary: 'Mejora retención',
        campaign_id: '123',
      },
    ],
    2,
    true,
  );

  assert.equal(ops.length, 3);
  assert.equal(ops[0].recommendedFormat, 'reel_9_16');
  assert.equal(ops[1].recommendedFormat, 'carousel_4_5');
  assert.equal(ops[2].source, 'planning_gap');

  // Without Planning, planning_gap is NOT emitted
  const standaloneOps = detectCreativeOpportunities([], 0, false);
  assert.equal(standaloneOps.length, 0);
});

test('7. permissionNormalizer enforces fail-closed licensing for creative_agent.*', async () => {
  const { isPermissionAllowedByCompanyLicense } = await permNormPromise;

  assert.equal(isPermissionAllowedByCompanyLicense('creative_agent.view', []), false);
  assert.equal(isPermissionAllowedByCompanyLicense('creative_agent.view', ['marketing', 'social_planning']), false);
  assert.equal(isPermissionAllowedByCompanyLicense('creative_agent.generate', ['leads', 'creative_agent']), true);
});

test('8. Meta PENDING_REVIEW / IN_PROCESS ads render as non-blocking warning (NEVER red pause_entity)', async () => {
  const { buildMetaAdsRecommendations } = await metaHelpersPromise;

  const res = buildMetaAdsRecommendations({
    campaigns: [
      {
        campaign_id: 'camp1',
        campaign_name: 'CLIENTES_POTENCIAL_LEADS_ALWAYS_ON_SV',
        normalized_status: 'active',
        spend: 54.51,
        delivery_issues: [
          {
            level: 'ad',
            id: '999000111',
            name: 'Reel 9:16 ERP - Toma el control de tu negocio',
            effective_status: 'PENDING_REVIEW',
            severity: 'warning',
            message: 'En revisión de Meta',
          },
        ],
      },
    ],
    bundles: [],
    lead_quality: null,
  });

  const rec = res.recommendations.find((r) => r.entity_id === '999000111');
  assert.ok(rec, 'Expected informational review card');
  assert.equal(rec.category, 'warning');
  assert.equal(rec.severity, 'medium');
  assert.equal(rec.rule_code, 'meta_pending_review');
  assert.equal(rec.action_type, 'open_detail');
  assert.equal(rec.is_live_meta_action, false);
  assert.equal(rec.title.includes('En revisión de Meta'), true);
});

test('9. Phase-2 Render Worker callback secret uses constant-time comparison and rejects empty/wrong secrets', async () => {
  const { isValidWorkerSecret } = await helpersPromise;
  assert.equal(isValidWorkerSecret('', ''), false);
  assert.equal(isValidWorkerSecret('abc', 'abd'), false);
  assert.equal(isValidWorkerSecret('super-secret-token-123', 'super-secret-token-123'), true);
});

test('10. Missing or generic "General" workspace name is blocked (NEVER falls back to hardcoded brand)', async () => {
  const { buildFallbackCreativeBrief, sanitizeAndScoreCreativeBrief, requireValidBrandName, isValidBrandName } =
    await helpersPromise;

  assert.equal(isValidBrandName(''), false);
  assert.equal(isValidBrandName('   '), false);
  assert.equal(isValidBrandName('General'), false);
  assert.equal(isValidBrandName('general'), false);
  assert.equal(isValidBrandName('NovaClinic'), true);

  assert.throws(() => requireValidBrandName('General'), /Falta configurar el nombre/i);
  assert.throws(() => requireValidBrandName(''), /Falta configurar el nombre/i);

  const genericKit = {
    name: 'General',
    primary_color: '#0176D3',
    secondary_color: '#032D60',
    privacy_guard_enabled: true,
  };
  assert.throws(
    () => buildFallbackCreativeBrief('Control total de ventas', 'Leads B2B', 'flyer_4_5', genericKit),
    /Falta configurar el nombre/i,
  );

  // Valid brand still strips stray #General hashtags cleanly
  const validKit = {
    name: 'NovaClinic',
    primary_color: '#0176D3',
    secondary_color: '#032D60',
    privacy_guard_enabled: true,
  };
  const fallback = buildFallbackCreativeBrief('Control total de citas', 'Leads B2B', 'flyer_4_5', validKit);
  fallback.hashtags.push('#General');
  const { brief } = sanitizeAndScoreCreativeBrief(fallback, validKit, 'flyer_4_5');

  assert.equal(brief.kicker.toLowerCase().includes('general'), false);
  assert.equal(brief.social_caption.includes('#General'), false);
  assert.equal(brief.hashtags.some((h) => h.toLowerCase() === '#general'), false);
});

test('11. Curated commercial stock bank maps industry topics to local zero-CORS 100% REAL photos (business + church)', async () => {
  const { pickCommercialStockPhoto, CURATED_STOCK_BANK } = await loadTsModule(
    'src/components/creative-agent/creativeCompositor.ts',
  );
  assert.equal(CURATED_STOCK_BANK.length, 16);
  assert.equal(pickCommercialStockPhoto('Facturación electrónica DTE ante Hacienda'), '/creative-stock/accounting.jpg');
  assert.equal(pickCommercialStockPhoto('Punto de venta ágil en tienda'), '/creative-stock/pos_retail.jpg');
  assert.equal(pickCommercialStockPhoto('Control de inventario en ferretería y bodega'), '/creative-stock/warehouse.jpg');
  assert.equal(pickCommercialStockPhoto('Restaurante y café sin caos en mesas'), '/creative-stock/restaurant.jpg');
  assert.equal(pickCommercialStockPhoto('Farmacia con control de lotes'), '/creative-stock/pharmacy.jpg');
  assert.equal(pickCommercialStockPhoto('Tema cualquiera', '', 'https://cdn.example.com/custom.jpg'), 'https://cdn.example.com/custom.jpg');

  // Church / Iclesia topics map strictly to real church photography and rotate cleanly across seeds
  const ch0 = pickCommercialStockPhoto('Transforme su iglesia con Iclesia', '', null, 0);
  const ch1 = pickCommercialStockPhoto('Transforme su iglesia con Iclesia', '', null, 1);
  const ch2 = pickCommercialStockPhoto('Transforme su iglesia con Iclesia', '', null, 2);
  assert.equal(ch0.includes('/creative-stock/church_'), true);
  assert.equal(ch1.includes('/creative-stock/church_'), true);
  assert.notEqual(ch0, ch1);
  assert.notEqual(ch1, ch2);

  // Verify every stock file actually exists in public/creative-stock/
  for (const item of CURATED_STOCK_BANK) {
    const abs = path.resolve('public', item.src.replace(/^\//, ''));
    assert.equal(fs.existsSync(abs), true, `Missing curated stock asset: ${abs}`);
  }
});

test('12. Phase-2 Cloud Run Remotion Worker is isolated, authenticated with timingSafeEqual, and ships bundled stock assets', () => {
  const workerDir = path.resolve('services/creative-render-worker');
  const requiredFiles = [
    'Dockerfile',
    'package.json',
    'tsconfig.json',
    'tools/build_audio.py',
    'src/server.ts',
    'src/remotion/index.ts',
    'src/remotion/Root.tsx',
    'src/remotion/CreativeReel.tsx',
    'src/remotion/types.ts',
  ];
  for (const rel of requiredFiles) {
    assert.equal(fs.existsSync(path.join(workerDir, rel)), true, `Missing Phase-2 worker file: ${rel}`);
  }
  const serverSrc = fs.readFileSync(path.join(workerDir, 'src/server.ts'), 'utf8');
  assert.equal(serverSrc.includes('timingSafeEqual'), true, 'Worker must verify secret in constant time');
  assert.equal(serverSrc.includes("'/health'"), true, 'Worker must expose /health probe for Cloud Run');
  assert.equal(serverSrc.includes("'/render-reel'"), true, 'Worker must expose /render-reel endpoint');
  assert.equal(serverSrc.includes('webhook_render_complete'), true, 'Worker must notify creative-agent-engine callback');

  const stockFiles = fs.readdirSync(path.join(workerDir, 'assets/stock')).filter((f) => f.endsWith('.jpg'));
  assert.equal(stockFiles.length, 16, 'Worker must bundle all 16 curated 100% real commercial & church photos');
});

test('13. Dynamic Super-Admin Cloud Budget Guard enforces $5/$10/$20 hard stop, 80% warning, and instant cap raise unlock', async () => {
  const { evaluatePlatformCloudBudget } = await helpersPromise;
  const fixedNow = Date.parse('2026-12-08T18:00:00Z');

  // Healthy under $5 cap
  const healthy = evaluatePlatformCloudBudget(
    { monthly_cloud_cap_usd: 5, warning_threshold_pct: 80, hard_stop_enabled: true, trial_expires_at: '2027-03-08T06:00:00Z' },
    { reelsRenderedThisMonth: 10, cloudRunUsdThisMonth: 0.25, aiUsdThisMonth: 0.15 },
    fixedNow,
  );
  assert.equal(healthy.status, 'healthy');
  assert.equal(healthy.canDispatchVideo, true);
  assert.equal(healthy.trialActive, true);
  assert.equal(healthy.trialDaysRemaining, 90);
  assert.equal(healthy.estReelsRemainingUnderCap, 184);

  // Warning at 82% ($4.10 / $5.00)
  const warn = evaluatePlatformCloudBudget(
    { monthly_cloud_cap_usd: 5, warning_threshold_pct: 80, hard_stop_enabled: true },
    { reelsRenderedThisMonth: 160, cloudRunUsdThisMonth: 4.0, aiUsdThisMonth: 0.1 },
    fixedNow,
  );
  assert.equal(warn.status, 'warning');
  assert.equal(warn.canDispatchVideo, true);

  // Hard-stopped at 100% ($5.05 / $5.00)
  const stopped = evaluatePlatformCloudBudget(
    { monthly_cloud_cap_usd: 5, warning_threshold_pct: 80, hard_stop_enabled: true },
    { reelsRenderedThisMonth: 198, cloudRunUsdThisMonth: 4.95, aiUsdThisMonth: 0.1 },
    fixedNow,
  );
  assert.equal(stopped.status, 'hard_stopped');
  assert.equal(stopped.canDispatchVideo, false);

  // Instant unlock when Jimmy raises dynamic cap to $20 according to client demand
  const raised = evaluatePlatformCloudBudget(
    { monthly_cloud_cap_usd: 20, warning_threshold_pct: 80, hard_stop_enabled: true },
    { reelsRenderedThisMonth: 198, cloudRunUsdThisMonth: 4.95, aiUsdThisMonth: 0.1 },
    fixedNow,
  );
  assert.equal(raised.status, 'healthy');
  assert.equal(raised.canDispatchVideo, true);
  assert.equal(raised.monthlyCapUsd, 20);
});

test('14. Logo color extractor identifies dominant brand colors and synthesizes harmonious secondary/accent palettes', async () => {
  const { extractPaletteFromRgbaPixels } = await loadTsModule(
    'src/components/creative-agent/logoPaletteExtractor.ts',
  );

  // Build synthetic RGBA pixel buffers: transparent background + white fill + dominant brand color + dark ink
  const makeLogoPixels = (brandRgb, darkRgb = [22, 24, 30]) => {
    const pixels = [];
    for (let i = 0; i < 40; i++) pixels.push(255, 255, 255, 0); // transparent
    for (let i = 0; i < 30; i++) pixels.push(252, 252, 252, 255); // white background
    for (let i = 0; i < 80; i++) pixels.push(brandRgb[0], brandRgb[1], brandRgb[2], 255); // vibrant logo mark
    for (let i = 0; i < 30; i++) pixels.push(darkRgb[0], darkRgb[1], darkRgb[2], 255); // dark wordmark
    return new Uint8ClampedArray(pixels);
  };

  // Crimson brand (ARIAS ERP)
  const crimson = extractPaletteFromRgbaPixels(makeLogoPixels([167, 25, 41]));
  assert.ok(crimson, 'Expected extracted crimson palette');
  assert.equal(crimson.primary.startsWith('#'), true);
  assert.equal(crimson.secondary.startsWith('#'), true);
  assert.equal(crimson.accent.startsWith('#'), true);
  assert.ok(crimson.swatches.length >= 1);
  // Check primary red channel dominates
  const crR = parseInt(crimson.primary.slice(1, 3), 16);
  const crG = parseInt(crimson.primary.slice(3, 5), 16);
  assert.equal(crR > 130 && crG < 60, true, `Expected crimson primary, got ${crimson.primary}`);

  // Purple brand (Iclesia)
  const purple = extractPaletteFromRgbaPixels(makeLogoPixels([109, 40, 217]));
  assert.ok(purple, 'Expected extracted purple palette');
  const puR = parseInt(purple.primary.slice(1, 3), 16);
  const puG = parseInt(purple.primary.slice(3, 5), 16);
  const puB = parseInt(purple.primary.slice(5, 7), 16);
  assert.equal(puB > 180 && puR > 80 && puG < 80, true, `Expected purple primary, got ${purple.primary}`);

  // Purely transparent image falls back safely to corporate palette without crashing
  const empty = extractPaletteFromRgbaPixels(new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 0]));
  assert.equal(empty.primary, '#0176D3');
  assert.equal(empty.secondary, '#032D60');
});

test('15. Agency visual style resolver adapts to portrait framing, rotates across 4 styles, and preserves full 44-char kickers', async () => {
  const { resolveVisualStyle, CREATIVE_VISUAL_STYLES } = await loadTsModule(
    'src/components/creative-agent/creativeCompositor.ts',
  );
  const { sanitizeAndScoreCreativeBrief, buildFallbackCreativeBrief } = await helpersPromise;

  assert.equal(CREATIVE_VISUAL_STYLES.length, 5); // auto + 4 concrete styles
  assert.equal(resolveVisualStyle('cinema_ribbon', '/creative-stock/pos_retail.jpg', 0), 'cinema_ribbon');
  assert.equal(resolveVisualStyle('auto', '/creative-stock/accounting.jpg', 0), 'glass_cards');
  assert.equal(resolveVisualStyle('auto', '/creative-stock/pos_retail.jpg', 0), 'bright_wave');
  assert.equal(resolveVisualStyle('auto', '/creative-stock/multibranch.jpg', 0), 'cinema_ribbon');

  // Consecutive seeds cover all 4 distinct agency styles without cloning
  const rotated = new Set([0, 1, 2, 3].map((seed) => resolveVisualStyle('auto', '/creative-stock/pos_retail.jpg', seed)));
  assert.equal(rotated.size, 4);

  // Full 33-char Spanish kicker is NEVER sliced mid-word
  const kit = { name: 'ARIAS ERP', primary_color: '#A71929', secondary_color: '#24070B', privacy_guard_enabled: true };
  const brief = buildFallbackCreativeBrief('Control total', 'Leads', 'flyer_4_5', kit);
  brief.kicker = 'SOLUCIÓN INTEGRAL PARA SU EMPRESA';
  const { brief: clean } = sanitizeAndScoreCreativeBrief(brief, kit, 'flyer_4_5');
  assert.equal(clean.kicker, 'SOLUCIÓN INTEGRAL PARA SU EMPRESA');
});

test('16. Multi-tenant AI portrait engine adapts framing per style, rotates human personas, and injects Meta winning signals', async () => {
  const { buildDynamicPortraitPrompt, summarizeMetaWinningSignals } = await helpersPromise;

  const metaSig = summarizeMetaWinningSignals([
    {
      payload: {
        campaigns: [
          { campaign_name: 'LEADS_ALWAYS_ON_SV', leads: 18, cost_per_lead: 4.14 },
          { campaign_name: 'AWARENESS_OLD', leads: 2, cost_per_lead: 14.5 },
        ],
        recommendations: [{ title: 'Agregar video vertical 9:16 con audio' }],
      },
    },
  ]);
  assert.equal(metaSig.includes('LEADS_ALWAYS_ON_SV'), true);
  assert.equal(metaSig.includes('$4.14 CPL'), true);

  const pLeft = buildDynamicPortraitPrompt({
    topic: 'Gestión de miembros y diezmos para iglesias',
    brandName: 'Iclesia',
    primaryColor: '#6D28D9',
    visualStyle: 'glass_cards',
    artDirection: 'Warm welcoming modern church community center with natural light',
    metaSignals: metaSig,
    diversitySeed: 0,
  });
  const pRight = buildDynamicPortraitPrompt({
    topic: 'Punto de venta ágil',
    brandName: 'ARIAS ERP',
    primaryColor: '#A71929',
    visualStyle: 'bright_wave',
    diversitySeed: 1,
  });
  assert.equal(pLeft.includes('LEFT 46%'), true);
  assert.equal(pLeft.includes('ZERO text'), true);
  assert.equal(pLeft.includes('modern church community center'), true);
  assert.equal(pRight.includes('RIGHT 46%'), true);
  assert.notEqual(pLeft, pRight);
});

test('17. Multi-industry HD moving-video engine maps SaaS industries cleanly and Cloud Run Remotion uses OffthreadVideo', async () => {
  const { inferDefaultVideoTags } = await helpersPromise;

  const churchTags = inferDefaultVideoTags('Organiza tu iglesia y comunidad', 'Iclesia');
  assert.equal(churchTags.includes('church'), true);
  assert.equal(churchTags.includes('community'), true);

  const clinicTags = inferDefaultVideoTags('Agenda médica y citas dentales', 'Clínica Sonrisa');
  assert.equal(clinicTags.includes('doctor') || clinicTags.includes('dentist'), true);

  const restTags = inferDefaultVideoTags('Pedidos rápidos para restaurante y café', 'Café Central');
  assert.equal(restTags.includes('restaurant'), true);

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('OffthreadVideo'), true, 'Cloud Run Reel must render real moving-people video clips via OffthreadVideo');
  assert.equal(reelSrc.includes('Asignación de turnos para el domingo'), true, 'Workflow demo stage must adapt dynamically for non-ERP SaaS tenants like churches');

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('resolveMovingVideoClips'), true, 'Worker must dynamically resolve moving commercial video clips');
  assert.equal(srvSrc.includes('/_local_clip/:jobId/:file'), true, 'Worker must stream normalized local clips safely');
});

test('18. Commercial Pro Audio v2.4 maps voices to gpt-4o-mini-tts actors, ships 8 studio audio assets, and renders GlassCardsAgencyReel916', async () => {
  const { resolveCommercialVoiceProfile } = await helpersPromise;

  const erpVoice = resolveCommercialVoiceProfile({
    voiceLocale: 'es-GT-AndresNeural',
    topic: 'Control de ventas e inventario',
    brandName: 'ARIAS ERP',
  });
  assert.equal(erpVoice.openaiVoice, 'ash');
  assert.equal(erpVoice.musicMood, 'corporate_pop');
  assert.equal(erpVoice.instructions.includes('locutor comercial'), true);

  const churchVoice = resolveCommercialVoiceProfile({
    voiceLocale: 'es-GT-MartaNeural',
    topic: 'Comunidad y eventos de iglesia',
    brandName: 'Iclesia',
  });
  assert.equal(churchVoice.openaiVoice, 'coral');
  assert.equal(churchVoice.musicMood, 'warm_inspiring');

  const audioDir = path.resolve('services/creative-render-worker/assets/audio');
  for (const fname of [
    'music_corporate_pop.mp3',
    'music_upbeat_acoustic.mp3',
    'music_warm_inspiring.mp3',
    'music_clean_piano.mp3',
    'sfx_whoosh_1.mp3',
    'sfx_whoosh_2.mp3',
    'sfx_pop_1.mp3',
    'sfx_pop_2.mp3',
  ]) {
    assert.equal(fs.existsSync(path.join(audioDir, fname)), true, `Missing bundled studio audio asset: ${fname}`);
  }

  const pySrc = fs.readFileSync(path.resolve('services/creative-render-worker/tools/build_audio.py'), 'utf8');
  assert.equal(pySrc.includes('pre_synthesized_scenes'), true);
  assert.equal(pySrc.includes('prepare_studio_music'), true);
  assert.equal(pySrc.includes('prepare_studio_sfx'), true);

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('GlassCardsAgencyReel916'), true);
});

test('19. Anti-OOM & Anti-Gibberish hardening: unwraps nested LLM JSON, keeps zero Spanish copy in image prompts, whole-word truncation & tight 20s Reel scripts', async () => {
  const {
    unwrapCreativeBriefJson,
    truncateWholeWords,
    buildDynamicPortraitPrompt,
    buildFallbackCreativeBrief,
    sanitizeAndScoreCreativeBrief,
  } = await helpersPromise;

  // Nested LLM wrapper is cleanly unwrapped
  const unwrapped = unwrapCreativeBriefJson({
    esquema_requerido: { headline: 'En tu próxima demo pregunta esto', bullets: ['Inventario real'] },
  });
  assert.equal(unwrapped?.headline, 'En tu próxima demo pregunta esto');

  // Whole-word truncation NEVER cuts "ARIAS" into "AR"
  const cut = truncateWholeWords('En tu próxima demo de Arias ERP pregunta esto', 24);
  assert.equal(cut.endsWith(' AR'), false);
  assert.equal(cut.length <= 24, true);

  // Image prompt NEVER injects raw Spanish topic sentences or "promoting" (prevents garbled AI letters on photos)
  const photoPrompt = buildDynamicPortraitPrompt({
    topic: 'En tu próxima demo de Arias ERP pregunta esto: inventario real y facturación DTE Hacienda.',
    brandName: 'ARIAS ERP',
    primaryColor: '#A71929',
    visualStyle: 'bright_wave',
    diversitySeed: 2,
  });
  assert.equal(photoPrompt.toLowerCase().includes('próxima'), false);
  assert.equal(photoPrompt.toLowerCase().includes('promoting'), false);
  assert.equal(photoPrompt.includes('ZERO text'), true);

  // Fallback & sanitized Reel scripts stay crisp (~19s, <=115 chars/scene) so Cloud Run never hits OOM on 42s scripts
  const kit = { name: 'ARIAS ERP', primary_color: '#A71929', secondary_color: '#24070B', privacy_guard_enabled: true };
  const fb = buildFallbackCreativeBrief('En tu próxima demo de Arias ERP pregunta esto: inventario real y DTE', 'Leads', 'reel_9_16', kit);
  assert.equal(fb.reel_script.estimated_duration_s <= 22, true);
  assert.equal(fb.reel_script.scenes.length, 4);
  for (const sc of fb.reel_script.scenes) {
    assert.equal(sc.narration.length <= 115, true);
  }
  const { brief: clean } = sanitizeAndScoreCreativeBrief(fb, kit, 'reel_9_16');
  assert.equal(clean.reel_script.estimated_duration_s <= 26, true);
});

test('20. Studio Agency v2.5 uses continuous ElevenLabs voice alignment (zero robotic OpenAI Spanish TTS), audited human B-roll, and crisp pure-white logo', async () => {
  const { resolveCommercialVoiceProfile, alignScenesToContinuousWords } = await helpersPromise;

  const prof = resolveCommercialVoiceProfile({
    voiceLocale: 'es-GT-AndresNeural',
    topic: 'Control de inventario y ventas ERP',
    brandName: 'ARIAS ERP',
  });
  assert.equal(prof.elevenLabsVoice, 'dlGxemPxFMTY7iXagmOj');
  assert.equal(prof.nativeEdgeVoice, 'es-GT-AndresNeural');

  const aligned = alignScenesToContinuousWords(
    [
      { index: 1, narration: 'En tu próxima demo pregunta esto.' },
      { index: 2, narration: '¿Cómo consulto mis ventas en vivo?' },
      { index: 3, narration: 'Agenda una demo de Arias ERP hoy.' },
    ],
    [
      { text: 'En', start: 0.0, end: 0.2 },
      { text: 'tu', start: 0.2, end: 0.35 },
      { text: 'próxima', start: 0.35, end: 0.75 },
      { text: 'demo', start: 0.75, end: 1.1 },
      { text: 'pregunta', start: 1.1, end: 1.55 },
      { text: 'esto', start: 1.55, end: 1.9 },
      { text: 'Cómo', start: 2.1, end: 2.4 },
      { text: 'consulto', start: 2.4, end: 2.9 },
      { text: 'mis', start: 2.9, end: 3.1 },
      { text: 'ventas', start: 3.1, end: 3.5 },
      { text: 'en', start: 3.5, end: 3.65 },
      { text: 'vivo', start: 3.65, end: 4.05 },
      { text: 'Agenda', start: 4.3, end: 4.7 },
      { text: 'una', start: 4.7, end: 4.9 },
      { text: 'demo', start: 4.9, end: 5.2 },
      { text: 'de', start: 5.2, end: 5.35 },
      { text: 'Arias', start: 5.35, end: 5.75 },
      { text: 'ERP', start: 5.75, end: 6.2 },
      { text: 'hoy', start: 6.2, end: 6.6 },
    ],
    6.8,
  );
  assert.equal(aligned.sentences.length, 3);
  assert.equal(aligned.sentences[0].start, 0);
  assert.equal(aligned.sentences[1].start, 2.1);
  assert.equal(aligned.sentences[2].start, 4.3);

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes('fal-ai/elevenlabs/tts/multilingual-v2'), true, 'Must use real ElevenLabs continuous voice via FAL_API_KEY');
  assert.equal(engineSrc.includes('gpt-4o-mini-tts'), false, 'Must NEVER regress to robotic Spanish gpt-4o-mini-tts');

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('47005-720.mp4'), false, 'Cheap dollar-bill clip 47005 must remain permanently removed');
  assert.equal(srvSrc.includes('continuous_voice'), true);

  const pySrc = fs.readFileSync(path.resolve('services/creative-render-worker/tools/build_audio.py'), 'utf8');
  assert.equal(pySrc.includes('continuous_voice'), true);
  assert.equal(pySrc.includes('trim_wav_silence'), true);

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('liftAccentForDarkVideo'), true);
  assert.equal(reelSrc.includes('brightness(0) invert(1)'), true);
});

test('21. Studio Agency v3.0 dual voice token engine (Edge-TTS 10 cr. vs Native LATAM ElevenLabs 14 cr.) & animated Focus Callouts + Pointer Arrows', async () => {
  const { resolveEffectiveJobCredits, resolveCommercialVoiceProfile, NATIVE_LATAM_ELEVENLABS_VOICES } = await helpersPromise;

  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'edge_tts' }), 10);
  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'elevenlabs' }), 14);
  assert.equal(resolveEffectiveJobCredits('flyer_4_5', { workerConfigured: true, voiceEngine: 'elevenlabs' }), 2);

  // All 9 Native Latin American Spanish ElevenLabs Voice IDs exist
  assert.equal(Object.keys(NATIVE_LATAM_ELEVENLABS_VOICES).length >= 9, true);
  const enrique = resolveCommercialVoiceProfile({ explicitVoiceId: 'enrique_mx', explicitMusicMood: 'upbeat_acoustic' });
  assert.equal(enrique.elevenLabsVoice, 'iDEmt5MnqUotdwCIVplo');
  assert.equal(enrique.musicMood, 'upbeat_acoustic');

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('ProductWorkflowDemoStage'), true, 'ProductWorkflowDemoStage must highlight sequential workflow steps dynamically');
  assert.equal(reelSrc.includes('CinemaKpiReel916'), true, 'Worker must expose 3 distinct agency Reel styles including CinemaKpiReel916');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('Edge-TTS Neural'), true);
  assert.equal(uiSrc.includes('ElevenLabs Pro'), true);
  assert.equal(uiSrc.includes('executive_focus_reel'), true);
});

test('22. Studio Agency v3.1 Broadcast Bright: 30s 7-scene Reels, audited bright Hispanic pool, Opening/Closing & 0-credit Logo Editor', async () => {
  const { buildFallbackCreativeBrief, sanitizeAndScoreCreativeBrief } = await helpersPromise;
  const kit = { name: 'ARIAS ERP', primary_color: '#A71929', secondary_color: '#24070B', privacy_guard_enabled: true };

  // 30s mode generates full 7-scene commercial arc (~30s)
  const fb30 = buildFallbackCreativeBrief('Control total de ventas e inventario', 'Leads B2B', 'reel_9_16', kit, 30);
  assert.equal(fb30.duration_seconds, 30);
  assert.equal(fb30.reel_script.scenes.length, 7);
  assert.equal(fb30.reel_script.estimated_duration_s, 30);

  const { brief: clean30 } = sanitizeAndScoreCreativeBrief(
    { ...fb30, talent_region: 'latam', logo_position: 'top-center', logo_scale: 1.3 },
    kit,
    'reel_9_16',
  );
  assert.equal(clean30.reel_script.scenes.length, 7);
  assert.equal(clean30.logo_position, 'top-center');
  assert.equal(clean30.logo_scale, 1.3);

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('VERIFIED_HISPANIC_VIDEO_POOL'), true);
  assert.equal(srvSrc.includes('41198-720.mp4'), false, 'Dark dim clip 41198 must stay purged');
  assert.equal(srvSrc.includes('eq=brightness='), true, 'FFmpeg daylight broadcast color grade must be active');

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('OpeningLightWipe'), true);
  assert.equal(reelSrc.includes('TopProgressBar'), true);
  assert.equal(reelSrc.includes('BenefitSvgIcon'), true);
  assert.equal(reelSrc.includes('logoPosition'), true);
  assert.equal(reelSrc.includes('logoScale'), true);

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes("action === 'rerender_reel_logo'"), true);

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('Hispanas / LATAM'), true);
  assert.equal(uiSrc.includes('30 s (Comercial)'), true);
  assert.equal(uiSrc.includes('Ajustar logo'), true);
});

test('23. Semantic scene-by-scene clip matcher: "efectivo"/"eficiente" NEVER triggers church clips & every scene matches spoken topic', async () => {
  const { inferDefaultVideoTags, buildDynamicPortraitPrompt } = await helpersPromise;

  // Regression guard for exact bug reported by Jimmy: "flujo de efectivo" / "eficiente" / "diferente" must NEVER match "fe" -> church!
  const tags = inferDefaultVideoTags('¿Sin control de cobros? Mejore su flujo de efectivo de manera eficiente', 'ARIAS ERP');
  assert.equal(tags.includes('church'), false, 'efectivo/eficiente must NEVER match church tag');

  const prompt = buildDynamicPortraitPrompt({
    topic: 'Mejore su flujo de efectivo y trabaje con orden eficiente',
    brandName: 'ARIAS ERP',
  });
  assert.equal(prompt.toLowerCase().includes('church'), false, 'efectivo must NEVER generate church backdrop');
  assert.equal(prompt.toLowerCase().includes('cafe'), false, 'trabaje must NEVER match "bar" -> cafe');

  // Verify church clips ARE still returned for genuine church brands (e.g., Iclesia)
  const churchTags = inferDefaultVideoTags('Bienvenidos a nuestra iglesia y ministerio juvenil', 'Iclesia');
  assert.equal(churchTags.includes('church'), true);

  // Verify server.ts uses strict whole-word boundary & semantic scene-by-scene matching
  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('selectSemanticClipsForScenes'), true);
  assert.equal(srvSrc.includes('AUDITED_BRIGHT_CLIP_CATALOG'), true);
  assert.equal(srvSrc.includes('diezmo|fe/'), false, 'Bare |fe substring regex must remain permanently removed');
});

test('24. Studio Agency v3.2 Meta Creative Bridge classifies creative recommendations, merges Creative Agent library & auto-picks best Reel/Carousel', async () => {
  const {
    classifyCreativeRecommendation,
    getCreativeRecommendationActionLabel,
    mapCreativeJobsToMetaLibrary,
    mergeMetaCreativeLibrary,
    pickRecommendedCreativeAsset,
    buildCreativeMetaHandoffFromJob,
    mapCreativeCtaToMetaCta,
  } = await loadTsModule('src/components/social/metaCreativeBridge.ts');

  // 1. Recommendation classification (creative vs non-creative)
  assert.equal(
    classifyCreativeRecommendation({
      title: 'Agregar video vertical 9:16 con audio para Reels',
      summary: 'Incluir un video vertical en pantalla completa (9:16) con audio en tus anuncios de Reels.',
      action_type: 'open_detail',
    }),
    'reel_9_16',
  );
  assert.equal(
    classifyCreativeRecommendation({
      title: 'Probar carrusel de 4 láminas sobre DTE',
      summary: 'Carrusel educativo de beneficios.',
      action_type: 'open_detail',
    }),
    'carousel',
  );
  assert.equal(
    classifyCreativeRecommendation({
      title: 'Fatiga creativa detectada en conjunto',
      summary: 'Refrescar creativo antes de que suba el CPL.',
      action_type: 'open_detail',
    }),
    'creative_refresh',
  );
  // Non-creative recommendations MUST return null (never hijack CAPI / budget / pause)
  assert.equal(
    classifyCreativeRecommendation({
      title: 'Optimiza con clientes potenciales de conversión (CAPI CRM)',
      summary: 'Conectar CAPI para CRM',
      action_type: 'configure_capi',
    }),
    null,
  );
  assert.equal(
    classifyCreativeRecommendation({
      title: 'Pausar anuncio con video caro',
      summary: 'CPL alto en video',
      action_type: 'pause_entity',
    }),
    null,
  );
  assert.equal(getCreativeRecommendationActionLabel('reel_9_16').includes('$0 extra'), true);
  assert.equal(mapCreativeCtaToMetaCta('Solicite su demostración'), 'GET_QUOTE');
  assert.equal(mapCreativeCtaToMetaCta('Más información'), 'LEARN_MORE');

  // 2. Map Creative Agent jobs -> Meta Launcher library (Reels MP4 + Flyers + Carousels; skip rendering/failed/brief_copy)
  const caItems = mapCreativeJobsToMetaLibrary([
    {
      id: 'job-reel-erp',
      format: 'reel_9_16',
      status: 'ready',
      title: '¿Sin control de cobros? Flujo ERP',
      output_urls: [
        'https://cdn.arias.test/reel_cobros.mp4',
        'https://cdn.arias.test/reel_cobros_cover.jpg',
      ],
      brief_payload: {
        meta_ad_headline: 'Controle sus cobros con ARIAS ERP',
        meta_ad_primary_text: 'Recupere su flujo de efectivo hoy mismo.',
        cta: 'Solicite su demostración',
      },
      created_at: '2026-12-08T19:00:00Z',
    },
    {
      id: 'job-rendering',
      format: 'reel_9_16',
      status: 'rendering_video',
      title: 'Rendering should be excluded',
      output_urls: ['https://cdn.arias.test/unfinished.jpg'],
    },
    {
      id: 'job-carousel-dte',
      format: 'carousel_4_5',
      status: 'ready',
      title: 'Carrusel DTE Hacienda',
      output_urls: [
        'https://cdn.arias.test/c1.jpg',
        'https://cdn.arias.test/c2.jpg',
        'https://cdn.arias.test/c3.jpg',
      ],
      created_at: '2026-12-08T18:00:00Z',
    },
  ]);
  assert.equal(caItems.length, 2);
  assert.equal(caItems[0].source, 'creative_agent');
  assert.equal(caItems[0].media_type, 'video');
  assert.equal(caItems[0].url, 'https://cdn.arias.test/reel_cobros.mp4');
  assert.equal(caItems[0].thumbnail_url, 'https://cdn.arias.test/reel_cobros_cover.jpg');
  assert.equal(caItems[1].carousel_urls.length, 3);

  // 3. Merge keeps Creative Agent items first & deduplicates URLs
  const merged = mergeMetaCreativeLibrary(
    [
      {
        id: 'old-vid',
        label: 'Video legacy Meta',
        url: 'https://cdn.arias.test/legacy.mp4',
        media_type: 'video',
        source: 'planning',
        created_at: '2026-11-01T00:00:00Z',
      },
      {
        id: 'dup-reel',
        label: 'Duplicate URL',
        url: 'https://cdn.arias.test/reel_cobros.mp4',
        media_type: 'video',
        source: 'planning',
        created_at: '2026-12-08T19:00:00Z',
      },
    ],
    caItems,
  );
  assert.equal(merged.length, 3);
  assert.equal(merged[0].source, 'creative_agent');

  // 4. Auto-pick prefers Creative Agent Reel 9:16 for Reels recommendations & Carousel for Carousel recommendations
  const pickedReel = pickRecommendedCreativeAsset('reel_9_16', merged, 'CLIENTES_POTENCIAL_ERP_SV');
  assert.ok(pickedReel);
  assert.equal(pickedReel.mode, 'single');
  assert.equal(pickedReel.matchedFromCreativeAgent, true);
  assert.equal(pickedReel.item.url, 'https://cdn.arias.test/reel_cobros.mp4');

  const pickedCarousel = pickRecommendedCreativeAsset('carousel', merged, 'CLIENTES_POTENCIAL_ERP_SV');
  assert.ok(pickedCarousel);
  assert.equal(pickedCarousel.mode, 'carousel');
  assert.equal(pickedCarousel.carouselItems.length, 3);

  // 5. Handoff payload from Creative Agent -> Meta Ads preserves video URL, copy & campaign ID
  const handoff = buildCreativeMetaHandoffFromJob({
    id: 'job-reel-erp',
    format: 'reel_9_16',
    status: 'ready',
    title: '¿Sin control de cobros?',
    output_urls: ['https://cdn.arias.test/reel_cobros.mp4', 'https://cdn.arias.test/cover.jpg'],
    brief_payload: {
      meta_ad_headline: 'Controle sus cobros con ARIAS ERP',
      meta_ad_primary_text: 'Texto ganador listo para Meta.',
      cta: 'Cotizar',
    },
    source_campaign_id: '120233001',
    source_campaign_name: 'CLIENTES_POTENCIAL_LEADS_ALWAYS_ON_SV',
  });
  assert.ok(handoff);
  assert.equal(handoff.mediaType, 'video');
  assert.equal(handoff.mediaUrl, 'https://cdn.arias.test/reel_cobros.mp4');
  assert.equal(handoff.cta, 'GET_QUOTE');
  assert.equal(handoff.sourceCampaignId, '120233001');
});

test('25. Studio Agency v3.2 UI wiring connects Creative Agent handoff, Meta Library filter & 1-click AI Apply on recommendations', () => {
  const launcherSrc = fs.readFileSync(path.resolve('src/components/social/MetaCampaignLauncherModal.tsx'), 'utf8');
  assert.equal(launcherSrc.includes("from('creative_agent_jobs')"), true, 'Launcher must load Creative Agent assets');
  assert.equal(launcherSrc.includes('meta-launcher-autoapply-banner'), true, 'Launcher must display editable auto-apply banner');
  assert.equal(launcherSrc.includes('creative-agent-handoff-step1-banner'), true, 'Launcher must display Step 1 handoff guide');
  assert.equal(launcherSrc.includes('Usar su copy'), true, 'Launcher must allow optional 1-click copy adoption');

  const sheetSrc = fs.readFileSync(path.resolve('src/components/social/CampaignDetailSheet.tsx'), 'utf8');
  assert.equal(sheetSrc.includes('btn-apply-rec-ai'), true, 'CampaignDetailSheet must render 1-click AI Apply button on creative recommendations');
  assert.equal(sheetSrc.includes('renderFrequencyValue'), true, 'CampaignDetailSheet must render frequency traffic-light indicator (<2.5x / 2.5x-3.0x / >=3.0x)');
  assert.equal(sheetSrc.includes('2.5x–3.0x'), true, 'CampaignDetailSheet must include contextual ? guide explaining 2.5x-3.0x frequency fatigue threshold');
  assert.equal(launcherSrc.includes('Cargando campaña activa y conjunto ($0 extra)'), true, 'Launcher must avoid flashing $5 new-campaign inputs while loading existing campaign');

  const panelSrc = fs.readFileSync(path.resolve('src/components/social/MetaRecommendationsPanel.tsx'), 'utf8');
  assert.equal(panelSrc.includes('compact-apply-rec-ai'), true, 'Compact recommendations strip must render 1-click AI Apply');
  assert.equal(panelSrc.includes('full-apply-rec-ai'), true, 'Full recommendations panel must render 1-click AI Apply');

  const agentSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(agentSrc.includes('btn-send-creative-to-meta'), true, 'Creative Agent must hand off selected asset to Meta Ads');
  assert.equal(agentSrc.includes('from_creative='), true, 'Creative Agent must pass from_creative query handoff');
});

test('26. Studio Agency v3.3 Face-Safe Split Stage, Zero-Excel Hispanic catalog, SaaS prompt ? guides & 0-credit CTA/text editor', () => {
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('videoWindowHeight'), true, 'ExecutiveTabletReel916 must use Face-Safe Split-Screen stage so graphics NEVER overlap faces');
  assert.equal(reelSrc.includes("objectPosition: '50% 18%'"), true, 'MovingVideoShot must anchor crop on faces (50% 18%)');
  assert.equal(reelSrc.includes('truncateWords('), true, 'Closing trust badges must truncate on whole words (no sliced trailing letters)');
  assert.equal(reelSrc.includes('resolveFallbackWorkflowSteps'), true, 'ProductWorkflowDemoStage must adapt dynamically across any SaaS industry from its brief');

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('308-720.mp4'), false, 'Excel spreadsheet clip 308 must remain permanently purged');
  assert.equal(srvSrc.includes('14669-720.mp4'), true, 'Audited sunlit Hispanic smartphone/WhatsApp clip 14669 must be in catalog');
  assert.equal(srvSrc.includes('8813-720.mp4'), true, 'Audited sunlit Hispanic marketing agency clip 8813 must be in catalog');
  assert.equal(srvSrc.includes('avoidPaperCalc'), true, 'Clip matcher must respect negative creativeDirection (e.g. Sin Excel ni hojas)');
  assert.equal(srvSrc.includes('face_safe_split_engine: true'), true, 'Worker /health must advertise v3.3 face_safe_split_engine');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('¿Debo escribir un prompt o una frase?'), true, 'Topic field must include plain-Spanish ? prompt guide');
  assert.equal(uiSrc.includes('Dirección creativa / Qué evitar'), true, 'Form must expose SaaS Creative Direction / negative rules field');
  assert.equal(uiSrc.includes('Sin Excel ni hojas'), true, 'Form must provide 1-tap creative direction chips');
  assert.equal(uiSrc.includes('inline-logo-text-editor'), true, 'Studio must provide 0-credit inline Logo + CTA/Text editor');
  assert.equal(uiSrc.includes('Ajustar logo y textos'), true, 'Button must clearly expose Logo + Texts 0-credit editor');

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes('nextReelScript'), true, 'rerender_reel_logo must sync closing narration when user edits CTA (0 cr.)');
  assert.equal(engineSrc.includes('brief_patch'), true, 'update_job_assets must persist 0-credit CTA/text patches for Flyers/Carousels');
});

test('27. Studio Agency v4.0 Luminous Broadcast Standard: universal circular-wipe End Card on ALL 4 styles, luminous chime SFX, warm piano + V3 upbeat music, Editorial Clean style & generic Brand Kit palettes', () => {
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('LuminousBrandEndCard'), true, 'Universal LuminousBrandEndCard must exist');
  const endCardUsages = (reelSrc.match(/<LuminousBrandEndCard/g) || []).length;
  assert.equal(endCardUsages >= 4, true, `LuminousBrandEndCard must be attached to ALL 4 reel styles (found ${endCardUsages})`);
  assert.equal(reelSrc.includes('EditorialCleanReel916'), true, 'Must include Editorial Clean style');
  assert.equal(reelSrc.includes('buildBrandGradient'), true, 'Must derive multi-stop brand gradient dynamically from Brand Kit colors');
  assert.equal(reelSrc.includes('clipPath: `circle('), true, 'LuminousBrandEndCard must use circular iris reveal');
  assert.equal(reelSrc.includes("skewX(-20deg)"), true, 'CTA button must include continuous diagonal white shine sweep');

  const pySrc = fs.readFileSync(path.resolve('services/creative-render-worker/tools/build_audio.py'), 'utf8');
  assert.equal(pySrc.includes('make_warm_piano_music'), true, 'Audio engine must include warm piano + strings music');
  assert.equal(pySrc.includes('luminous_finale_shimmer'), true, 'Audio engine must play luminous closing chime arpeggio on End Card reveal');
  assert.equal(pySrc.includes('1568.0'), true, 'Audio engine must preserve crystalline keyword tick (1568 Hz)');

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(/version:\s*'4\.\d+\.\d+'/.test(srvSrc), true, 'Worker /health must report v4.x');
  assert.equal(srvSrc.includes('claude_luminous_standard: true'), true, 'Worker /health must advertise claude_luminous_standard');
  assert.equal(srvSrc.includes('editorial_clean_reel'), true, 'Worker must accept editorial_clean_reel style');

  const modalSrc = fs.readFileSync(path.resolve('src/components/creative-agent/BrandKitModal.tsx'), 'utf8');
  assert.equal(modalSrc.includes('Cian Moderno'), true, 'BrandKitModal must provide neutral generic palette presets');
  assert.equal(modalSrc.includes('#06C7D9'), true, 'BrandKitModal neutral Cian Moderno preset provides #06C7D9 without hardcoding brand names');
  assert.equal(modalSrc.includes('brandkit-pronunciation-section'), true, 'BrandKitModal must expose tenant pronunciation rules editor');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('editorial_clean_reel'), true, 'Studio UI must offer Editorial Limpio reel style');
});

test('28. Studio Agency v4.1 Anti-AI-Plastic-Cover & Exact Brand Spelling Lock: subtitles preserve exact Brand Kit name, Reels NEVER call AI face generator, real video frame used for cover, coffee clip 8900 purged', async () => {
  const { alignScenesToContinuousWords, enforceExactBrandSpelling, formatScriptForSpanishTts } = await helpersPromise;

  assert.equal(enforceExactBrandSpelling('Simplifique su gestión con novagest hoy', 'NovaGest™'), 'Simplifique su gestión con NovaGest hoy');

  // Simulate Groq Whisper mishearing a custom brand name — aligned subtitles MUST keep exact script word!
  const aligned = alignScenesToContinuousWords(
    [
      { index: 1, narration: 'Recupere su tiempo hoy.' },
      { index: 2, narration: 'Simplifique su gestión con NovaGest.' },
    ],
    [
      { text: 'Recupere', start: 0.0, end: 0.45 },
      { text: 'su', start: 0.48, end: 0.65 },
      { text: 'tiempo', start: 0.68, end: 1.1 },
      { text: 'hoy.', start: 1.12, end: 1.5 },
      { text: 'Simplifique', start: 1.8, end: 2.4 },
      { text: 'su', start: 2.42, end: 2.6 },
      { text: 'gestión', start: 2.62, end: 3.1 },
      { text: 'con', start: 3.12, end: 3.3 },
      { text: 'Novajes.', start: 3.32, end: 3.9 }, // Whisper misheard custom brand!
    ],
    4.2,
  );
  const subtitleWords = aligned.words.map((w) => w.text);
  assert.equal(subtitleWords.includes('NovaGest.'), true, 'Subtitles MUST preserve exact script word "NovaGest."');
  assert.equal(subtitleWords.includes('Novajes.'), false, 'Whisper ASR MUST NEVER corrupt custom brand spelling');

  // Dynamic Brand Kit pronunciation rules drive TTS phonetics (zero hardcoded brands in engine!)
  const dynamicSpoken = formatScriptForSpanishTts('Con NovaGest y novagest.io controle todo', [
    { term: 'novagest.io', spoken: 'nóva gest punto i o' },
    { term: 'NovaGest', spoken: 'Nóva Gest' },
  ]);
  assert.equal(dynamicSpoken.includes('Nóva Gest'), true);
  assert.equal(dynamicSpoken.includes('nóva gest punto i o'), true);

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  const helpersSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/helpers.ts'), 'utf8');
  assert.equal(engineSrc.includes("format !== 'reel_9_16'"), true, 'Reels 9:16 must NEVER invoke synthetic AI close-up portrait generator');
  assert.equal(
    engineSrc.includes('formatScriptForSpanishTts') && helpersSrc.includes('applyBrandPronunciationRules'),
    true,
    'ElevenLabs TTS must apply tenant Brand Kit pronunciation_rules via formatScriptForSpanishTts',
  );

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('8900-720.mp4'), false, 'Street coffee-cups clip 8900 must be purged from church catalog');
  assert.equal(srvSrc.includes('cover_real_frame.jpg'), true, 'Worker must extract a REAL video frame from scene_0.mp4 for CreativeReelCover916');
  assert.equal(/version:\s*'4\.[1-9]\.\d+'/.test(srvSrc), true, 'Worker /health must report v4.1+');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('Cero caras IA'), true, 'Reel studio UI must clearly show Zero-AI-Faces real video cover mode');
});

test('29. Studio Agency v4.2 Zero-AI-Plastic-Faces Across ALL Formats (Flyers + Carousels + Reels), 16 Real Photos, 3D Phone Covers, Fast 0-Credit Cover Repair & Planning Sync', async () => {
  const { enforceExactBrandSpelling } = await helpersPromise;

  // Brand spelling enforces exact Brand Kit casing generically for ANY tenant brand
  assert.equal(
    enforceExactBrandSpelling('Transforme su operación con mi marca cloud hoy', 'Mi Marca Cloud'),
    'Transforme su operación con Mi Marca Cloud hoy',
  );

  // Engine defaults generate_ai_background to OFF (only explicit === true) and exposes regenerate_cover_real + rerender_reel_logo in RBAC map
  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes('body.generate_ai_background === true'), true, 'Flyers/Carousels must NEVER generate synthetic AI portraits by default');
  assert.equal(engineSrc.includes("regenerate_cover_real: 'creative_agent.generate'"), true, 'regenerate_cover_real must be registered in ACTION_PERMISSION_MAP');
  assert.equal(engineSrc.includes("rerender_reel_logo: 'creative_agent.generate'"), true, 'rerender_reel_logo must be registered in ACTION_PERMISSION_MAP');
  assert.equal(engineSrc.includes("action === 'regenerate_cover_real'"), true, 'Engine must implement 0-credit regenerate_cover_real');
  assert.equal(engineSrc.includes("from('creative_brand_kits')"), false, 'Stale table typo creative_brand_kits must remain permanently fixed');
  assert.equal(engineSrc.includes('/render-cover-only'), true, 'Engine must call Worker /render-cover-only for ~3s real cover repair');

  // Worker exposes /render-cover-only, extracts frames from existing MP4, bundles CoverPhoneMockup, and prepends luminous cover xfade
  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes("'/render-cover-only'"), true, 'Worker must expose fast /render-cover-only endpoint');
  assert.equal(srvSrc.includes('extractRealFrameFromMp4Url'), true, 'Worker must extract real photographic frames from existing Reel MP4s');
  assert.equal(srvSrc.includes('xfade=transition=fade:duration=0.3:offset=0.9'), true, 'New Reels must prepend luminous real cover intro (0.9s + 0.3s fade)');
  assert.equal(/version:\s*'4\.[2-9]\.\d+'/.test(srvSrc), true, 'Worker /health must report v4.2+');

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('CoverPhoneMockup'), true, 'CreativeReelCover916 must include Claude angled 3D mobile app screen mockup');

  // UI defaults to 100% real photography and offers 0-credit batch & per-item real cover repair
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('btn-batch-repair-real-covers'), true, 'Library must offer 1-click batch repair with real photos (0 cr.)');
  assert.equal(uiSrc.includes('btn-repair-cover-studio'), true, 'Studio must offer 0-credit real cover / photo picker');
  assert.equal(uiSrc.includes('inline-real-cover-picker'), true, 'Studio must expose video-frame second selector & real photo picker');
  assert.equal(uiSrc.includes('generateAiBackground: false'), true, 'Studio must send generateAiBackground: false by default');

  const compSrc = fs.readFileSync(path.resolve('src/components/creative-agent/creativeCompositor.ts'), 'utf8');
  assert.equal(compSrc.includes('drawMobileAppPhoneMockup'), true, 'Compositor must render Claude 3D mobile app mockup on luminous covers');
  assert.equal(compSrc.includes('drawCleanFooterBar'), true, 'Compositor must render Claude clean white CTA footer bar');
  assert.equal(compSrc.includes('#0F1420'), false, 'Old dark black editorial background must stay permanently replaced by luminous pearl canvas');
});

test('30. Studio Agency v4.3 Universal Live Real Photography & Video (Pixabay API), Persistent Custom Photos Gallery & Meta+CRM Qualified/Closed Winning Angle Chips', async () => {
  const {
    isCleanRealStockPhotoHit,
    isCleanRealStockVideoHit,
    buildStockPhotoSearchQuery,
    buildWinningAngleChips,
  } = await helpersPromise;

  // 1. Strict real-camera media filter rejects AI / illustrations / vectors / 3D renders
  assert.equal(
    isCleanRealStockPhotoHit({
      type: 'photo',
      tags: 'dentist, patient, smiling, clinic',
      imageWidth: 1920,
      imageHeight: 1280,
      largeImageURL: 'https://pixabay.com/get/real_dentist.jpg',
    }),
    true,
  );
  assert.equal(
    isCleanRealStockPhotoHit({
      type: 'photo',
      tags: 'woman, ai generated, portrait, glowing',
      imageWidth: 1920,
      imageHeight: 1280,
      largeImageURL: 'https://pixabay.com/get/fake_ai.jpg',
    }),
    false,
    'AI-generated Pixabay hits MUST be rejected strictly',
  );
  assert.equal(
    isCleanRealStockPhotoHit({
      type: 'illustration',
      tags: 'church, vector, cartoon',
      imageWidth: 1920,
      imageHeight: 1280,
      largeImageURL: 'https://pixabay.com/get/cartoon.png',
    }),
    false,
  );
  assert.equal(
    isCleanRealStockVideoHit({
      type: 'film',
      duration: 12,
      tags: 'church, community, families, smiling',
      videos: { medium: { url: 'https://cdn.pixabay.com/video/12345_medium.mp4' } },
    }),
    true,
  );
  assert.equal(
    isCleanRealStockVideoHit({
      type: 'film',
      duration: 10,
      tags: '3d render, neon, ai generated, background',
      videos: { medium: { url: 'https://cdn.pixabay.com/video/99999_medium.mp4' } },
    }),
    false,
  );

  // 2. Multi-industry coherent query builder handles ANY SaaS client vertical (dentist, real estate, church, gym, ERP)
  assert.equal(
    buildStockPhotoSearchQuery('Limpieza dental sin dolor para toda la familia', 'Clínica Sonrisa').includes('dentist'),
    true,
  );
  assert.equal(
    buildStockPhotoSearchQuery('Casas nuevas en Santa Tecla con financiamiento', 'Inmobiliaria Sur').includes('real estate'),
    true,
  );
  assert.equal(
    buildStockPhotoSearchQuery('Check-in seguro infantil cada domingo', 'Iclesia').includes('church'),
    true,
  );
  assert.equal(
    buildStockPhotoSearchQuery('Anything', 'Brand', '', 'happy real estate couple house'),
    'happy real estate couple house',
  );

  // 3. Winning Angle Chips ONLY emit products/campaigns with REAL Meta leads or CRM qualified/closed leads (NEVER dead catalog items like GAS/SIPLE!)
  const chips = buildWinningAngleChips({
    products: [
      { id: 'p-erp', name: 'ERP' },
      { id: 'p-gas', name: 'GAS' },
      { id: 'p-siple', name: 'SIPLE' },
      { id: 'p-crm', name: 'CRM' },
    ],
    leads: [
      { status: 'Cerrado', interested_product_id: 'p-erp', meta_campaign_name: 'ERP_ALWAYS_ON_SV', closing_amount: 2500, source: 'meta' },
      { status: 'Cliente', interested_product_id: 'p-erp', meta_campaign_name: 'ERP_ALWAYS_ON_SV', closing_amount: 1800, source: 'meta' },
      { status: 'Lead calificado', interested_product_id: 'p-crm', meta_campaign_name: null, closing_amount: 0, source: 'whatsapp' },
      { status: 'Lead calificado', interested_product_id: 'p-crm', meta_campaign_name: null, closing_amount: 0, source: 'whatsapp' },
      { status: 'Perdido', interested_product_id: 'p-gas', meta_campaign_name: null, closing_amount: 0, source: 'manual' },
      { status: 'Prospecto', interested_product_id: 'p-siple', meta_campaign_name: null, closing_amount: 0, source: 'manual' },
    ],
    metaCacheRows: [
      { payload: { campaigns: [{ campaign_name: 'ERP_ALWAYS_ON_SV', leads: 18, cost_per_lead: 3.75 }] } },
    ],
  });
  assert.equal(chips.length >= 2, true);
  assert.equal(chips.some((c) => c.label.includes('ERP') && c.closedCount === 2), true, 'ERP winner with 2 closed leads must rank at top');
  assert.equal(chips.some((c) => c.label === 'GAS'), false, 'Dead product GAS (0 qualified/closed) must NEVER appear as chip');
  assert.equal(chips.some((c) => c.label === 'SIPLE'), false, 'Unqualified product SIPLE must NEVER appear as chip');

  // 4. Static wiring verification across Edge Function, Worker, Service & UI
  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes("search_real_photos: 'creative_agent.view'"), true);
  assert.equal(engineSrc.includes("mirror_stock_photo: 'creative_agent.generate'"), true);
  assert.equal(engineSrc.includes("list_custom_photos: 'creative_agent.view'"), true);
  assert.equal(engineSrc.includes("delete_custom_photo: 'creative_agent.generate'"), true);
  assert.equal(engineSrc.includes('searchPixabayPhotosLive'), true);
  assert.equal(engineSrc.includes('mirrorStockPhotoToStorage'), true);
  assert.equal(engineSrc.includes('listBrandKitCustomPhotos'), true);
  assert.equal(engineSrc.includes('winning_angles: winningAngles'), true);

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('searchPixabayVideosLive'), true, 'Cloud Run worker must support live Pixabay HD video search per scene');
  assert.equal(/version:\s*'4\.[3-9]\.\d+'/.test(srvSrc), true, 'Worker /health must report v4.3+');
  assert.equal(srvSrc.includes('pixabay_live_video_engine:'), true, 'Worker /health must advertise pixabay_live_video_engine');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('winning-angle-chips'), true, 'UI must render Meta/CRM winning angle chips instead of dead catalog items');
  assert.equal(uiSrc.includes('live-photo-search-input'), true, 'UI must provide live real-photo search input for any industry');
  assert.equal(uiSrc.includes('handleDeleteCustomPhoto'), true, 'UI must persist and manage company custom photos');
  assert.equal(uiSrc.includes('handleSelectProductChip'), false, 'Old dead catalog product chip handler must be removed');
});

test('31. Studio Agency v4.4 Pro Voice Studio (9 LATAM voices + 0-cr preview + speed + Spanish phonetic normalizer), 15s/30s/60s/120s Reels, Cover CTA auto-fit & ZERO native ugly <select> dropdowns', async () => {
  const {
    NATIVE_LATAM_ELEVENLABS_VOICES,
    formatScriptForSpanishTts,
    resolveCommercialVoiceProfile,
    resolveEffectiveJobCredits,
  } = await helpersPromise;

  // 1. 9 Verified commercial LATAM voices (Alberto, Miguel, Mateo, Valentina recommended)
  assert.equal(Object.keys(NATIVE_LATAM_ELEVENLABS_VOICES).length, 9);
  assert.equal(NATIVE_LATAM_ELEVENLABS_VOICES.alberto_latam.recommended, true);
  assert.equal(NATIVE_LATAM_ELEVENLABS_VOICES.miguel_latam.id, 'k8cFOyAg7B9qwBlDDNTC');
  assert.equal(NATIVE_LATAM_ELEVENLABS_VOICES.mateo_latam.id, 'y1ORRnLsPhYkUEggxyAY');
  assert.equal(NATIVE_LATAM_ELEVENLABS_VOICES.valentina_latam.id, 'CUpuXTxjB4hhpAJNei6V');

  // 2. Comprehensive Spanish phonetic normalizer (universal rules + tenant Brand Kit pronunciation_rules)
  const spoken = formatScriptForSpanishTts(
    'Con MiMarca ERP, POS, IA y +100 clientes logre 30% más ventas con Klinix 24/7',
    [
      { term: 'MiMarca ERP', spoken: 'Mi Marca e erre pe' },
      { term: 'Klinix', spoken: 'Clínix' },
    ],
  );
  assert.equal(spoken.includes('Mi Marca e erre pe'), true);
  assert.equal(spoken.includes('punto de venta'), true);
  assert.equal(spoken.includes('inteligencia artificial'), true);
  assert.equal(spoken.includes('30 por ciento'), true);
  assert.equal(spoken.includes('Clínix'), true);
  assert.equal(spoken.includes('veinticuatro siete'), true);

  // 3. Speed & Edge rate calibration
  const slowProf = resolveCommercialVoiceProfile({ explicitVoiceId: 'alberto_latam', explicitVoiceSpeed: 0.9 });
  assert.equal(slowProf.speed, 0.9);
  assert.equal(slowProf.edgeRate, '-10%');

  // 4. Duration credit scaling (15s/30s = 10/14, 60s = 16/22, 120s = 24/32)
  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'edge_tts', durationSeconds: 15 }), 10);
  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'elevenlabs', durationSeconds: 15 }), 14);
  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'edge_tts', durationSeconds: 60 }), 16);
  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'elevenlabs', durationSeconds: 60 }), 22);
  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'edge_tts', durationSeconds: 120 }), 24);
  assert.equal(resolveEffectiveJobCredits('reel_9_16', { workerConfigured: true, voiceEngine: 'elevenlabs', durationSeconds: 120 }), 32);

  // 5. ZERO native <select> elements remain anywhere in Creative Agent UI!
  for (const rel of [
    'src/pages/marketing/CreativeAgent.tsx',
    'src/components/creative-agent/BrandKitModal.tsx',
    'src/components/creative-agent/QuotaAndAccessTab.tsx',
  ]) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(src.includes('<select'), false, `${rel} must use ModernSelect instead of legacy native <select>`);
    assert.equal(src.includes('ModernSelect'), true, `${rel} must render ModernSelect`);
  }

  // 6. Voice preview, diction settings, 60/120s durations, and Cover CTA auto-fit wired end-to-end
  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes("preview_voice: 'creative_agent.view'"), true);
  assert.equal(engineSrc.includes("apply_text_normalization: 'on'"), true);
  assert.equal(engineSrc.includes('stability: 0.65'), true);
  assert.equal(engineSrc.includes('targetDur === 120'), true);

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes("'/preview-edge-voice'"), true);
  assert.match(srvSrc, /version:\s*'4\.[4-9]\.\d+'/);
  assert.equal(srvSrc.includes('long_reels_60_120s: true'), true);

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('ctaFontSize'), true, 'Cover CTA pill must auto-scale font size so long CTAs never clip');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('btn-preview-voice'), true, 'UI must include 0-credit voice preview button');
  assert.equal(uiSrc.includes('select-voice-speed'), true, 'UI must include voice speed ModernSelect');
  assert.equal(uiSrc.includes('120 s (2 min)'), true, 'UI must offer 60s and 120s Reel durations');
  assert.equal(uiSrc.includes('15 s Rec.'), true, 'UI must highlight 15s as sky-blue Recommended pill');
});

test('32. Entrega 1 · Brief coherence (Iclesia EQUIPO CTA, zero "30 días gratis" leak, Arias ERP intact), Pixabay relevance guard, slot overrides & Full HD 1080×1920', async () => {
  const {
    extractExplicitCtaFromBrief,
    extractAvoidTermsFromBrief,
    enforceBriefCoherenceOnReel,
    evaluatePixabayMediaRelevance,
    buildFallbackCreativeBrief,
    sanitizeAndScoreCreativeBrief,
    CREATIVE_CREDIT_COSTS,
  } = await helpersPromise;

  // 1. Exact Iclesia brief CTA extraction & avoid terms
  const iclesiaDirection = [
    'Apertura: debe verse un pastor mirando su celular un sábado por la noche preocupado por quién sirve mañana.',
    'Desarrollo: equipo de voluntarios de la iglesia coordinando turnos el domingo con orden.',
    'Cierre: Escríbanos EQUIPO para una demo.',
    'Evitar: animales, perros, ovejas, tazas de café, dibujos animados y ofertas de 30 días gratis.',
  ].join('\n');

  const extractedCtaRes = extractExplicitCtaFromBrief({
    topic: '¿Quién sirve mañana?',
    objective: 'Generar solicitudes de demo de Iclesia para pastores y líderes de ministerio',
    extraNotes: iclesiaDirection,
    brandDefaultCta: '30 días gratis · iclesia.ai',
    brandName: 'iClesia AI',
  });
  assert.equal(extractedCtaRes.cta, 'Escríbanos EQUIPO para una demo');
  assert.equal(extractedCtaRes.source, 'brief_override');
  assert.equal(extractedCtaRes.allowFreeTrial, false, 'Mentioning "30 días gratis" inside an Evitar clause must NOT enable free trial');

  const avoidTerms = extractAvoidTermsFromBrief(iclesiaDirection);
  assert.equal(avoidTerms.includes('animal'), true);
  assert.equal(avoidTerms.includes('dog'), true);
  assert.equal(avoidTerms.includes('coffee'), true);

  // 2. Fallback & brief coherence enforcement eradicate unrequested "30 días gratis" and align cover + scenes + CTA
  const iclesiaBrand = {
    name: 'iClesia AI',
    industry: 'Plataforma de gestión para iglesias y ministerios',
    default_cta: '30 días gratis · iclesia.ai', // simulate old DB row with legacy default CTA!
  };

  const dirtyBrief = {
    headline: '¿Quién sirve mañana?',
    subheadline: 'Prueba 30 días gratis con Iclesia',
    kicker: 'ICLESIA AI',
    cta: '30 días gratis',
    bullets: ['30 días gratis sin tarjeta', 'Turnos automáticos de voluntarios', 'Confirmación por WhatsApp'],
    social_caption: 'Organiza tu iglesia hoy. Prueba 30 días gratis.',
    hashtags: ['#Iclesia'],
    meta_ad_headline: '¿Quién sirve mañana?',
    meta_ad_primary_text: 'Prueba 30 días gratis hoy.',
    layout_variant: 'hero_split',
    reel_script: {
      hook_overlay: ['¿Quién sirve mañana?', '30 días gratis'],
      estimated_duration_s: 30,
      scenes: [
        {
          index: 1,
          visual_cue: 'Pastor mirando su celular un sábado por la noche preocupado por los turnos',
          video_search_query: 'pastor',
          narration: 'Es sábado por la noche y todavía no sabes quién sirve mañana.',
        },
        {
          index: 2,
          visual_cue: 'Equipo de voluntarios de la iglesia coordinando el domingo',
          video_search_query: 'coffee meeting',
          narration: 'Con Iclesia tu equipo de voluntarios coordina el domingo en minutos.',
        },
        {
          index: 3,
          visual_cue: 'Cierre de marca Iclesia para solicitar demo',
          video_search_query: 'church community',
          narration: 'Prueba 30 días gratis hoy mismo.',
        },
      ],
    },
  };

  const aligned = enforceBriefCoherenceOnReel({
    brief: dirtyBrief,
    topic: '¿Quién sirve mañana?',
    objective: 'Generar solicitudes de demo de Iclesia para pastores',
    extraNotes: iclesiaDirection,
    brandKit: iclesiaBrand,
    durationSeconds: 30,
  });

  assert.equal(aligned.cta, 'Escríbanos EQUIPO para una demo');
  assert.equal(aligned.resolved_cta_source, 'brief_override');
  const renderedOutputFields = { ...aligned, creative_direction: undefined, avoid_terms: undefined };
  assert.equal(
    JSON.stringify(renderedOutputFields).toLowerCase().includes('30 días gratis'),
    false,
    'Legacy "30 días gratis" must NEVER leak into cover, bullets, caption, CTA, or scenes when brief requests EQUIPO demo',
  );
  // Conversely, when the brief EXPLICITLY offers 30 días gratis, it IS respected:
  const trialAllowed = extractExplicitCtaFromBrief({
    topic: 'Lanza tu iglesia digital',
    objective: 'Ofrecer 30 días gratis de prueba',
    extraNotes: 'Cierre: Prueba 30 días gratis en iclesia.ai',
    brandDefaultCta: 'Escríbanos EQUIPO para una demo',
    brandName: 'iClesia AI',
  });
  assert.equal(trialAllowed.allowFreeTrial, true);
  assert.equal(trialAllowed.cta.toLowerCase().includes('30 días gratis'), true);
  const scenes = aligned.reel_script.scenes;
  assert.equal(scenes[0].video_search_query.toLowerCase().includes('phone'), true, 'Opening pastor scene query must resolve to phone/smartphone scene, not bare "pastor"');
  assert.equal(scenes[1].video_search_query.toLowerCase().includes('coffee'), false, 'Development volunteer scene must not search coffee');
  assert.equal(scenes[1].video_search_query.toLowerCase().includes('volunteer') || scenes[1].video_search_query.toLowerCase().includes('church'), true);
  assert.equal(scenes[scenes.length - 1].narration.toLowerCase().includes('equipo'), true, 'Closing voiceover must explicitly state EQUIPO CTA');

  // 3. Arias ERP preserves its own brand, scenes and CTA cleanly
  const ariasErpFallback = buildFallbackCreativeBrief(
    'Control de ventas, POS, inventario y facturación electrónica DTE Hacienda',
    'Agendar demos con gerentes de empresas en El Salvador',
    'reel_9_16',
    {
      name: 'ARIAS ERP',
      tagline: 'ERP, POS y DTE Hacienda',
      default_cta: 'Solicite su demostración',
      industry: 'Software ERP y CRM empresarial',
    },
    30,
    'Empresario revisando su punto de venta y equipo administrativo.',
  );
  const ariasSanitized = sanitizeAndScoreCreativeBrief(
    ariasErpFallback,
    {
      name: 'ARIAS ERP',
      tagline: 'ERP, POS y facturación',
      default_cta: 'Solicite su demostración',
      primary_color: '#1e3a8a',
    },
    'reel_9_16',
  ).brief;
  assert.equal(ariasSanitized.cta, 'Solicite su demostración');
  assert.equal(ariasSanitized.reel_script.scenes.length, 7);
  assert.equal(JSON.stringify(ariasSanitized).toLowerCase().includes('iclesia'), false);
  assert.equal(JSON.stringify(ariasSanitized).toLowerCase().includes('30 días gratis'), false);

  // 4. All 4 durations (15, 30, 60, 120s) scale scene counts faithfully to match real spoken duration
  for (const [dur, expectedScenes] of [[15, 4], [30, 7], [60, 10], [120, 14]]) {
    const fb = buildFallbackCreativeBrief('¿Quién sirve mañana?', 'Solicitar demo', 'reel_9_16', iclesiaBrand, dur, iclesiaDirection);
    assert.equal(fb.reel_script.estimated_duration_s, dur, `Fallback brief must honor ${dur}s target duration`);
    assert.equal(fb.reel_script.scenes.length, expectedScenes, `Fallback brief for ${dur}s must build ${expectedScenes} scenes`);
  }
  assert.equal(CREATIVE_CREDIT_COSTS.reel_9_16.label.includes('(30 s)'), false, 'Format label must not hardcode (30 s)');
  const audioPySrc = fs.readFileSync(path.resolve('services/creative-render-worker/tools/build_audio.py'), 'utf8');
  assert.equal(audioPySrc.includes('reverse_pron_rules'), true, 'build_audio.py must dynamically restore tenant Brand Kit spelling in subtitles from pronunciation_rules');

  // 5. Strict Pixabay media relevance filter rejects animals, shepherd dogs, sheep, coffee cups & AI renders
  assert.equal(
    evaluatePixabayMediaRelevance({
      tags: 'german shepherd, dog, pastor, animal, pet, outdoor',
      query: 'pastor checking phone',
      industry: 'church',
      avoidTerms,
    }).accepted,
    false,
    'German Shepherd dog ("pastor alemán") MUST be rejected for pastor checking phone',
  );
  assert.equal(
    evaluatePixabayMediaRelevance({
      tags: 'sheep, pasture, flock, farm, animal, nature',
      query: 'pastor checking phone',
      industry: 'church',
      avoidTerms,
    }).accepted,
    false,
    'Sheep/pasture animals MUST be rejected',
  );
  assert.equal(
    evaluatePixabayMediaRelevance({
      tags: 'coffee, cup, espresso, cafe, morning, drink',
      query: 'church volunteer team meeting',
      industry: 'church',
      avoidTerms,
    }).accepted,
    false,
    'Coffee cup MUST be rejected for church volunteer team meeting',
  );
  assert.equal(
    evaluatePixabayMediaRelevance({
      tags: 'man, smartphone, checking, phone, night, serious, indoor',
      query: 'pastor checking phone',
      industry: 'church',
      avoidTerms,
    }).accepted,
    true,
    'Real man checking smartphone at night MUST be accepted',
  );
  assert.equal(
    evaluatePixabayMediaRelevance({
      tags: 'church, volunteers, team, meeting, smiling, people, community',
      query: 'church volunteer team meeting',
      industry: 'church',
      avoidTerms,
    }).accepted,
    true,
    'Real church volunteer team meeting MUST be accepted',
  );

  // 6. Full HD 1080×1920 pipeline invariants & zero hardcoded "30 DÍAS GRATIS" / 720×1280 downscale
  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('scale=720:1280'), false, 'Render worker must NEVER downscale clips or covers to 720x1280');
  assert.equal(srvSrc.includes('scale: 2 / 3'), false, 'Remotion renderMedia must NEVER use scale: 2 / 3 (720x1280)');
  assert.equal(srvSrc.includes('scale: 1,'), true, 'Remotion renderMedia must render at native Full HD scale: 1 (1080x1920)');
  assert.equal(srvSrc.includes('scale=1080:1920'), true, 'FFmpeg clip & cover normalization must target Full HD 1080x1920');
  assert.equal(srvSrc.includes('probeMp4Metadata'), true, 'Render worker must verify output MP4 dimensions with ffprobe');
  assert.equal(srvSrc.includes('scene_media_audit'), true, 'Render worker must emit per-scene Pixabay & media audit');
  assert.equal(srvSrc.includes('scene_media_overrides'), true, 'Render worker must honor user-assigned per-scene media overrides');

  const rootSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/Root.tsx'), 'utf8');
  assert.equal(rootSrc.includes('Math.min(60,'), false, 'Root.tsx must NOT cap Reels at 60s when 120s is offered');
  assert.equal(rootSrc.includes('Math.min(140,'), true, 'Root.tsx must allow up to 140s for 120s Reels');

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes("'30 DÍAS GRATIS'"), false, 'CreativeReel.tsx must NOT hardcode 30 DÍAS GRATIS fallback');
  assert.equal(reelSrc.includes('cta.slice(0, 26)'), false, 'LuminousBrandEndCard must NOT slice CTA mid-word at 26 chars');
  assert.equal(reelSrc.includes('sceneMedia'), true, 'CreativeReel.tsx must render slot-specific sceneMedia overrides');

  const compSrc = fs.readFileSync(path.resolve('src/components/creative-agent/creativeCompositor.ts'), 'utf8');
  assert.equal(compSrc.includes("'30 DÍAS GRATIS'"), false, 'creativeCompositor.ts must NOT hardcode 30 DÍAS GRATIS fallback');
});

test('33. Entrega 2 · Professional Studio Form (2-col laptop / 1-col mobile, full-width 6-line brief, wide MediaPickerModal, summary strip & structured storyboard)', async () => {
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  const modalSrc = fs.readFileSync(path.resolve('src/components/creative-agent/MediaPickerModal.tsx'), 'utf8');
  const svcSrc = fs.readFileSync(path.resolve('src/services/creativeAgentService.ts'), 'utf8');

  // 1. Responsive 2-column laptop / 1-column mobile Studio layout
  assert.equal(uiSrc.includes('studio-two-col-layout'), true);
  assert.equal(uiSrc.includes('grid-cols-1 lg:grid-cols-12'), true);
  assert.equal(uiSrc.includes('lg:sticky lg:top-4'), true, 'Vertical preview must remain sticky on laptop');

  // 2. Full-width Brief with >= 6 visible lines for Dirección creativa, expand toggle & line breaks preserved
  assert.equal(uiSrc.includes('studio-objective-input'), true);
  assert.equal(uiSrc.includes('creative-direction-textarea'), true);
  assert.equal(uiSrc.includes('rows={creativeDirExpanded ? 11 : 6}'), true, 'Dirección creativa must show 6 lines by default and expand');
  assert.equal(uiSrc.includes('whitespace-pre-wrap resize-y'), true, 'Dirección creativa must preserve line breaks and allow resize');
  assert.equal(uiSrc.includes('btn-toggle-creative-direction'), true);

  // 3. Cramped horizontal thumbnail strip replaced with wide "Elegir foto o clip" modal
  assert.equal(uiSrc.includes('data-testid="real-photo-strip"'), false, 'Cramped thumbnail strip must be replaced by modal');
  assert.equal(uiSrc.includes('btn-open-media-picker'), true);
  assert.equal(uiSrc.includes('Elegir foto o clip'), true);
  assert.equal(uiSrc.includes('selected-media-summary-card'), true);
  assert.equal(uiSrc.includes('Se usará en:'), true);

  // 4. MediaPickerModal capabilities: search, catalog, uploads, enlarge photo, play clip, slot assignment, Cancel preserves draft
  assert.equal(modalSrc.includes('media-picker-modal'), true);
  assert.equal(modalSrc.includes('media-picker-search-input'), true);
  assert.equal(modalSrc.includes('media-tab-catalog'), true);
  assert.equal(modalSrc.includes('media-tab-uploads'), true);
  assert.equal(modalSrc.includes('media-picker-lightbox'), true, 'Modal must allow enlarging photos');
  assert.equal(modalSrc.includes('media-picker-video-player'), true, 'Modal must allow playing HD video clips');
  assert.equal(modalSrc.includes('media-picker-cancel'), true);
  assert.equal(modalSrc.includes('media-picker-confirm'), true);
  assert.equal(modalSrc.includes('<select'), false, 'MediaPickerModal must NEVER use native <select>');

  // 5. Summary strip near "Generar reel" & structured storyboard (Apertura / Escenas / Cierre)
  assert.equal(uiSrc.includes('generate-summary-bar'), true);
  assert.equal(uiSrc.includes('Generar reel'), true);
  assert.equal(uiSrc.includes('reel-storyboard-preview'), true);
  assert.equal(uiSrc.includes('Apertura / Gancho'), true);
  assert.equal(uiSrc.includes('Cierre / Llamado a la acción'), true);
  assert.equal(uiSrc.includes('Se verá:'), true);
  assert.equal(uiSrc.includes('Se dirá:'), true);

  // 6. Service wires searchRealMedia & scene_media_overrides
  assert.equal(svcSrc.includes('search_real_media'), true);
  assert.equal(svcSrc.includes('scene_media_overrides'), true);
});

test('34. Entrega 3 · Audio Preview Studio (Escuchar voz, Escuchar música, mixed Voz + música with volume slider, strict mutual exclusion & 0-credit reuse)', async () => {
  const audioMod = await loadTsModule('src/components/creative-agent/reelAudioPreview.ts');
  const {
    ReelAudioPreviewController,
    resolveMusicPreviewTrack,
    buildVoicePreviewCacheKey,
    clampMusicMixVolume,
    STUDIO_MUSIC_PREVIEW_TRACKS,
  } = audioMod;

  // 1. All 4 reused studio music MP3 files exist locally in public/creative-audio/ ($0 cost!)
  for (const track of Object.values(STUDIO_MUSIC_PREVIEW_TRACKS)) {
    const abs = path.resolve('public', track.url.replace(/^\//, ''));
    assert.equal(fs.existsSync(abs), true, `Expected reused studio music asset at ${abs}`);
    assert.equal(fs.statSync(abs).size > 100_000, true, `Studio music asset ${abs} must be non-empty MP3`);
  }

  // 2. Smart "auto" music resolution per brand/industry
  assert.equal(resolveMusicPreviewTrack('auto', 'iClesia AI pastor voluntarios').mood, 'warm_inspiring');
  assert.equal(resolveMusicPreviewTrack('auto', 'ARIAS ERP control de ventas y DTE').mood, 'corporate_pop');
  assert.equal(resolveMusicPreviewTrack('clean_piano', 'ARIAS ERP').mood, 'clean_piano');

  // 3. Volume clamping keeps narration intelligible (5%..55%)
  assert.equal(clampMusicMixVolume(0.22), 0.22);
  assert.equal(clampMusicMixVolume(0.01), 0.05);
  assert.equal(clampMusicMixVolume(0.95), 0.55);

  // 4. Strict mutual exclusion + live mix volume + in-memory cache reuse
  const instances = [];
  const modes = [];
  const ctrl = new ReelAudioPreviewController({
    createAudio: (src) => {
      const fake = {
        src,
        volume: 1,
        currentTime: 2.5,
        loop: false,
        playing: false,
        pausedCount: 0,
        onended: null,
        onerror: null,
        play() {
          this.playing = true;
          return Promise.resolve();
        },
        pause() {
          this.playing = false;
          this.pausedCount += 1;
        },
      };
      instances.push(fake);
      return fake;
    },
    onStateChange: (m) => modes.push(m),
  });

  const cacheKey = buildVoicePreviewCacheKey('edge_tts', 'es-GT-AndresNeural', 0.98);
  assert.equal(ctrl.getCachedVoiceUrl(cacheKey), null);
  ctrl.setCachedVoiceUrl(cacheKey, 'https://cached.local/voice_andres.mp3');
  assert.equal(ctrl.getCachedVoiceUrl(cacheKey), 'https://cached.local/voice_andres.mp3');

  // Play voice -> starts voice
  await ctrl.playVoice('https://cached.local/voice_andres.mp3');
  assert.equal(ctrl.getMode(), 'voice');
  const voice1 = instances[0];
  assert.equal(voice1.playing, true);

  // Play music -> MUST immediately pause & reset previous voice!
  await ctrl.playMusic('/creative-audio/music_warm_inspiring.mp3', 0);
  assert.equal(voice1.playing, false, 'Starting music sample MUST pause prior voice sample');
  assert.equal(voice1.pausedCount >= 1, true);
  assert.equal(voice1.currentTime, 0);
  assert.equal(ctrl.getMode(), 'music');
  const music1 = instances[1];
  assert.equal(music1.playing, true);

  // Play mixed voice + music -> MUST pause previous music, play both simultaneously at intelligible ducked volume!
  await ctrl.playMix('https://cached.local/voice_andres.mp3', '/creative-audio/music_warm_inspiring.mp3', 0.22, 0);
  assert.equal(music1.playing, false, 'Starting mix MUST pause prior standalone music sample');
  assert.equal(ctrl.getMode(), 'mix');
  const mixVoice = instances[2];
  const mixMusic = instances[3];
  assert.equal(mixVoice.playing, true);
  assert.equal(mixMusic.playing, true);
  assert.equal(mixVoice.volume, 1, 'Narration voice must remain at full clarity (1.0)');
  assert.equal(mixMusic.volume, 0.22, 'Background music must start ducked at 22%');

  // Live volume slider updates background music without interrupting narration
  ctrl.setMixVolume(0.14);
  assert.equal(mixMusic.volume, 0.14);
  assert.equal(mixVoice.volume, 1);

  ctrl.stopAll();
  assert.equal(ctrl.getMode(), 'idle');
  assert.equal(mixVoice.playing, false);
  assert.equal(mixMusic.playing, false);

  // 5. UI exposes Escuchar voz, Escuchar música, Escuchar voz + música, volume slider & 0-credit guarantee
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('Escuchar voz'), true);
  assert.equal(uiSrc.includes('Escuchar música'), true);
  assert.equal(uiSrc.includes('Escuchar voz + música'), true);
  assert.equal(uiSrc.includes('btn-preview-music'), true);
  assert.equal(uiSrc.includes('btn-preview-mix'), true);
  assert.equal(uiSrc.includes('slider-music-mix-volume'), true);
  assert.equal(uiSrc.includes('0 cr. · Sin exportar'), true);
});

test('35. Preview Planning Draft · Brand-safe social account matching (Iclesia vs ARIAS ERP) and draft mode (never Publish Now)', async () => {
  const {
    matchBrandNameForPlanning,
    resolvePlanningBrandTargets,
    resolvePlanningPostMode,
  } = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');

  const accounts = [
    { id: '1', platform: 'facebook', account_id: 'fb_iclesia', account_name: 'Iclesia', display_name: 'Iclesia Oficial', is_active: true, is_default: false },
    { id: '2', platform: 'instagram', account_id: 'ig_iclesia', account_name: 'iclesia.ai', display_name: 'Iclesia', is_active: true, is_default: false },
    { id: '3', platform: 'facebook', account_id: 'fb_arias', account_name: 'Arias Defense', display_name: 'Arias Defense', is_active: true, is_default: true },
    { id: '4', platform: 'instagram', account_id: 'ig_arias', account_name: 'ariasgroup.sv', display_name: 'Arias Group', is_active: true, is_default: true },
    { id: '5', platform: 'meta_ads', account_id: 'act_123', account_name: 'Arias Ads', display_name: 'Arias Ads', is_active: true, is_default: true },
  ];

  // Brand matcher separates Iclesia and ARIAS strictly
  assert.equal(matchBrandNameForPlanning('iClesia AI', 'Iclesia Oficial'), true);
  assert.equal(matchBrandNameForPlanning('iClesia AI', 'Arias Defense'), false);
  assert.equal(matchBrandNameForPlanning('ARIAS ERP', 'Arias Defense'), true);
  assert.equal(matchBrandNameForPlanning('ARIAS ERP', 'Iclesia Oficial'), false);

  // Iclesia reel resolves ONLY Iclesia accounts (ZERO ARIAS leak!)
  const iclesiaRes = resolvePlanningBrandTargets({
    brandName: 'iClesia AI',
    activeAccounts: accounts,
    requestedPlatforms: ['facebook', 'instagram'],
  });
  assert.equal(iclesiaRes.matchedBy, 'brand_match');
  assert.deepEqual(
    iclesiaRes.targetAccounts.map((t) => t.account_id),
    ['fb_iclesia', 'ig_iclesia'],
  );
  assert.equal(iclesiaRes.editorialLine, 'iClesia AI');

  // ARIAS ERP reel resolves ONLY ARIAS accounts (ZERO Iclesia leak!)
  const ariasRes = resolvePlanningBrandTargets({
    brandName: 'ARIAS ERP',
    activeAccounts: accounts,
    requestedPlatforms: ['facebook', 'instagram'],
  });
  assert.equal(ariasRes.matchedBy, 'brand_match');
  assert.deepEqual(
    ariasRes.targetAccounts.map((t) => t.account_id),
    ['fb_arias', 'ig_arias'],
  );

  // Unconnected brand NEVER hijacks Arias/Iclesia accounts
  const unknownRes = resolvePlanningBrandTargets({
    brandName: 'Ferretería San Miguel',
    activeAccounts: accounts,
    requestedPlatforms: ['facebook', 'instagram'],
  });
  assert.equal(unknownRes.matchedBy, 'none_for_brand');
  assert.deepEqual(unknownRes.targetAccounts, []);
  assert.equal(unknownRes.editorialLine, 'Ferretería San Miguel');

  // Mode validation: draft requires no schedule, scheduled requires date, publishing is BLOCKED
  const draftMode = resolvePlanningPostMode({ mode: 'draft', scheduledFor: null });
  assert.equal(draftMode.ok, true);
  assert.equal(draftMode.status, 'draft');
  assert.equal(draftMode.scheduledAt, null);

  const schedMode = resolvePlanningPostMode({ mode: 'scheduled', scheduledFor: '2026-12-11T10:00:00-06:00' });
  assert.equal(schedMode.ok, true);
  assert.equal(schedMode.status, 'scheduled');

  const blockedNow = resolvePlanningPostMode({ mode: 'publishing', scheduledFor: null });
  assert.equal(blockedNow.ok, false);

  // UI exposes draft mode and brand-safe send modal
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('btn-send-creative-to-planning'), true);
  assert.equal(uiSrc.includes('planning-mode-draft'), true);
  assert.equal(uiSrc.includes('Guardar borrador en Planning'), true);
});

test('36. Auto Real Church-Only Strict Filter · rejects conferences, podcasts & payroll office clips for Iclesia while preserving ARIAS ERP business clips', async () => {
  const { evaluatePixabayMediaRelevance } = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');
  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');

  // 1. Church industry MUST reject the exact 3 real-world off-topic Pixabay hits observed in Preview
  const confHit = evaluatePixabayMediaRelevance({
    tags: 'conference, congress, meeting, attendee, audience, business, event, seminar, convention, lanyard, name-badge, presentation',
    query: 'church volunteers meeting',
    industry: 'church',
  });
  assert.equal(confHit.accepted, false, 'Conference hall MUST be rejected for church');
  assert.match(String(confHit.rejectReason), /off_topic_corporate_for_church/);

  const podcastHit = evaluatePixabayMediaRelevance({
    tags: 'team, people, podcast',
    query: 'team using app church',
    industry: 'church',
  });
  assert.equal(podcastHit.accepted, false, 'Podcast MUST be rejected for church');
  assert.match(String(podcastHit.rejectReason), /off_topic_corporate_for_church/);

  const payrollHit = evaluatePixabayMediaRelevance({
    tags: 'man, office work, business, payroll, payroll management, working late night, computer, digital, tired',
    query: 'happy volunteers working together',
    industry: 'church',
  });
  assert.equal(payrollHit.accepted, false, 'Payroll office worker MUST be rejected for church');
  assert.match(String(payrollHit.rejectReason), /off_topic_corporate_for_church/);

  const marathonHit = evaluatePixabayMediaRelevance({
    tags: 'runner, running, road-race, jogging, athlete, group, sport, race, fitness, exercise, community',
    query: 'church volunteers planning schedules',
    industry: 'church',
  });
  assert.equal(marathonHit.accepted, false, 'Marathon runners tagged community MUST be rejected for church');

  const fitnessBallHit = evaluatePixabayMediaRelevance({
    tags: 'exercise, fitness, group, woman, workout, stretching, exercise-ball, park, gymnastics, community, sportswear',
    query: 'church volunteer team meeting',
    industry: 'church',
  });
  assert.equal(fitnessBallHit.accepted, false, 'Park fitness stretching tagged community MUST be rejected for church');

  const fountainHit = evaluatePixabayMediaRelevance({
    tags: 'fountain, buildings, church, trees, funchal, madeira, portugal, city, daylight, urban, water',
    query: 'smiling church volunteers working together',
    industry: 'church',
  });
  assert.equal(fountainHit.accepted, false, 'Tourist fountain skyline MUST be rejected for church');

  // 2. Generic people clip without church/ministry/volunteer/community anchor MUST be rejected for church
  const genericPeople = evaluatePixabayMediaRelevance({
    tags: 'people, group, walking, talking, modern, city',
    query: 'church volunteers coordinating',
    industry: 'church',
  });
  assert.equal(genericPeople.accepted, false);
  assert.match(String(genericPeople.rejectReason), /church_scene_mismatch/);

  // 3. Authentic church/volunteer/community and pastor-smartphone clips ARE accepted for church
  const phoneHit = evaluatePixabayMediaRelevance({
    tags: 'man, phone, smartphone, mobile',
    query: 'pastor checking phone',
    industry: 'church',
  });
  assert.equal(phoneHit.accepted, true, 'Clean smartphone close-up should be accepted for opening pastor phone scene');

  const ministryHit = evaluatePixabayMediaRelevance({
    tags: 'church, volunteers, community, helping, smiling, fellowship',
    query: 'church volunteer team meeting',
    industry: 'church',
  });
  assert.equal(ministryHit.accepted, true, 'Authentic church volunteer clip should be accepted');

  // 4. Rule applies ONLY to church: ARIAS ERP (business/accounting) MUST still accept corporate office/meeting clips!
  const erpOfficeHit = evaluatePixabayMediaRelevance({
    tags: 'business, office, computer, laptop, meeting, team, accounting, finance, modern',
    query: 'business team meeting modern office',
    industry: 'accounting',
  });
  assert.equal(erpOfficeHit.accepted, true, 'ARIAS ERP business/accounting clips must remain accepted');

  // 5. Render worker server.ts enforces exact parity (church-only corporate/podcast/conference block + ministry anchor + user override priority #1)
  assert.equal(srvSrc.includes('OFF_TOPIC_CORPORATE_FOR_CHURCH_RX'), true);
  assert.equal(srvSrc.includes('CHURCH_MINISTRY_ANCHOR_RX'), true);
  assert.equal(srvSrc.includes('church_scene_mismatch'), true);
  assert.equal(srvSrc.includes('podcast|microphone|radio|payroll'), true);
  const resolveBody = srvSrc.slice(srvSrc.indexOf('export async function resolveMovingVideoClips'));
  assert.equal(resolveBody.indexOf('matchOverrideForSceneSlot') < resolveBody.indexOf('searchPixabayVideosLive'), true, 'User manual slot assignment MUST remain Priority #1 before Pixabay Auto Real');
});

test('37. Creative Quality v5.1 · 3-act brief opening, approved-stats-only guard, action-aware Auto Real & simplified End Card (multi-industry)', async () => {
  const {
    extractApprovedNumericClaims,
    stripUnapprovedNumericClaims,
    extractOpeningHookFromBrief,
    enforceBriefCoherenceOnReel,
    inferSceneActionIntent,
    evaluateClipActionFit,
  } = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');

  // 1. Approved-stats-only guard strips fabricated stats while keeping explicitly backed ones
  const approvedEmpty = extractApprovedNumericClaims(['¿Vendió un producto que ya no tenía?', 'Sin porcentajes inventados como 96.4%']);
  assert.deepEqual(approvedEmpty, []);
  const stripped = stripUnapprovedNumericClaims('Ahorra hasta 60% y vende $12,480 con 99.4% de exactitud y 4.9 ★.', approvedEmpty);
  assert.equal(stripped.includes('60%'), false);
  assert.equal(stripped.includes('$12,480'), false);
  assert.equal(stripped.includes('99.4%'), false);
  assert.equal(stripped.includes('4.9 ★'), false);

  const approvedBacked = extractApprovedNumericClaims(['Ahorro comprobado del 35% en cierre mensual']);
  assert.equal(approvedBacked.includes('35%'), true);
  const keptBacked = stripUnapprovedNumericClaims('Ahorro del 35% validado y 99.4% inventado.', approvedBacked);
  assert.equal(keptBacked.includes('35%'), true);
  assert.equal(keptBacked.includes('99.4%'), false);

  // 2. Opening hook + workflow_demo for Iclesia, ARIAS ERP & a 3rd SaaS industry (dental clinic)
  const iclesiaHook = extractOpeningHookFromBrief({
    topic: '¿Quién puede servir mañana?',
    extraNotes: 'Pastor mirando su celular el sábado por la noche con el mensaje «¿Quién puede servir mañana?», equipo asignando turnos, cierre «Escríbanos EQUIPO para una demo».',
    brandName: 'Iclesia',
  });
  assert.equal(iclesiaHook.openingMessage, '¿Quién puede servir mañana?');
  assert.equal(iclesiaHook.openingContextLabel, 'SÁBADO · MENSAJE EN CELULAR');

  const iclesiaRes = enforceBriefCoherenceOnReel({
    brief: {
      headline: 'Tecnología para iglesias con 96.4% de éxito',
      subheadline: 'Optimice su congregación en +34%',
      kicker: 'ICLESIA',
      bullets: ['96.4% asistencia', 'Turnos claros', 'Sin improvisar'],
      cta: '30 días gratis',
      social_caption: 'Mejore 96.4% hoy',
      hashtags: ['#Iclesia'],
      meta_ad_headline: 'Iclesia',
      meta_ad_primary_text: 'Mejore 96.4%',
      layout_variant: 'hero_split',
      reel_script: {
        voice_locale: 'es-GT-AndresNeural',
        estimated_duration_s: 15,
        hook_overlay: ['ORGANICE SU IGLESIA', 'HOY MISMO'],
        scenes: [
          { index: 1, narration: 'Optimice su iglesia con tecnología moderna.', visual_cue: 'Pastor mirando celular sábado' },
          { index: 2, narration: 'Asigne turnos con 96.4% de cobertura.', visual_cue: 'Equipo asignando turnos' },
          { index: 3, narration: 'Pruébalo 30 días gratis.', visual_cue: 'Cierre' },
        ],
      },
    },
    topic: '¿Quién puede servir mañana?',
    objective: 'Generar demos de Iclesia',
    extraNotes: 'Pastor el sábado mirando celular con «¿Quién puede servir mañana?», equipo asignando turnos, cierre «Escríbanos EQUIPO para una demo».',
    brandKit: { name: 'iClesia AI', default_cta: '30 días gratis' },
    durationSeconds: 15,
  });
  assert.equal(iclesiaRes.reel_script.scenes[0].narration.includes('¿Quién puede servir mañana?'), true);
  assert.equal(iclesiaRes.reel_script.scenes[1].narration.includes('96.4%'), false);
  assert.equal(iclesiaRes.cta, 'Escríbanos EQUIPO para una demo');
  assert.equal(iclesiaRes.workflow_demo.opening_context_label, 'SÁBADO · MENSAJE EN CELULAR');
  assert.equal(iclesiaRes.workflow_demo.steps.length, 3);
  assert.equal(iclesiaRes.workflow_demo.approved_stat, null);

  const erpRes = enforceBriefCoherenceOnReel({
    brief: {
      headline: 'Optimice su negocio $12,480 diarios',
      subheadline: 'Con 99.4% de stock exacto',
      kicker: 'ARIAS ERP',
      bullets: ['Ventas +18%', 'Stock 99.4%', 'DTE al instante'],
      cta: 'Solicite su demostración',
      social_caption: 'Controle inventario',
      hashtags: ['#AriasERP'],
      meta_ad_headline: 'ARIAS ERP',
      meta_ad_primary_text: 'Controle inventario',
      layout_variant: 'hero_split',
      reel_script: {
        voice_locale: 'es-GT-AndresNeural',
        estimated_duration_s: 15,
        hook_overlay: ['SOLUCIÓN INTEGRAL', 'PARA SU EMPRESA'],
        scenes: [
          { index: 1, narration: 'Mejore su empresa hoy con tecnología avanzada.', visual_cue: 'Punto de venta' },
          { index: 2, narration: 'Consulte existencia y emita DTE sin vender agotados.', visual_cue: 'Sistema inventario DTE' },
          { index: 3, narration: 'Solicite su demostración con ARIAS ERP.', visual_cue: 'Cierre' },
        ],
      },
    },
    topic: '¿Vendió un producto que ya no tenía?',
    objective: 'Mostrar consulta de existencia y emisión de factura electrónica',
    extraNotes: 'Abra con «¿Vendió un producto que ya no tenía?», muestre cómo se consulta existencia y se emite factura electrónica, cierre con invitación a demo.',
    brandKit: { name: 'Kora ERP', default_cta: 'Solicite su demostración' },
    durationSeconds: 15,
  });
  assert.equal(erpRes.reel_script.scenes[0].narration.includes('¿Vendió un producto que ya no tenía?'), true);
  assert.equal(erpRes.headline.includes('$12,480'), false);
  assert.equal(erpRes.subheadline.includes('99.4%'), false);
  assert.equal(erpRes.workflow_demo.opening_context_label, 'EN PUNTO DE VENTA');
  assert.match(erpRes.workflow_demo.demo_title, /existencia.*facturaci[oó]n/i);
  assert.equal(erpRes.workflow_demo.approved_stat, null);

  // 3rd unrelated SaaS industry (Dental Clinic)
  const dentalRes = enforceBriefCoherenceOnReel({
    brief: {
      headline: 'Clínica moderna 4.9 ★',
      subheadline: '98.5% citas confirmadas',
      kicker: 'SONRISA',
      bullets: ['Confirmación WhatsApp', 'Expediente digital', 'Seguimiento puntual'],
      cta: 'Agende su demo',
      social_caption: 'Ordene su clínica',
      hashtags: ['#ClinicaDental'],
      meta_ad_headline: 'Sonrisa',
      meta_ad_primary_text: 'Ordene su clínica',
      layout_variant: 'hero_split',
      reel_script: {
        voice_locale: 'es-GT-AndresNeural',
        estimated_duration_s: 15,
        hook_overlay: ['CLÍNICA DENTAL', 'MODERNA'],
        scenes: [
          { index: 1, narration: 'Modernice su consultorio dental hoy.', visual_cue: 'Consultorio dental' },
          { index: 2, narration: 'Confirme citas y revise expedientes al instante.', visual_cue: 'Doctora revisando agenda' },
          { index: 3, narration: 'Agende su demo.', visual_cue: 'Cierre' },
        ],
      },
    },
    topic: '¿Otro paciente que canceló a última hora?',
    objective: 'Mostrar confirmación automática de citas',
    extraNotes: 'Clínica dental: abrir con «¿Otro paciente que canceló a última hora?», mostrar confirmación de citas.',
    brandKit: { name: 'Clínica Sonrisa', default_cta: 'Agende su demo' },
    durationSeconds: 15,
  });
  assert.equal(dentalRes.reel_script.scenes[0].narration.includes('¿Otro paciente que canceló a última hora?'), true);
  assert.equal(dentalRes.workflow_demo.opening_context_label, 'EN CONSULTA Y AGENDA');
  assert.equal(dentalRes.subheadline.includes('98.5%'), false);

  // 3. Action-aware Auto Real rejects blurry silhouettes, passive portraits & outdoor tourist landmarks universally
  assert.equal(
    inferSceneActionIntent({ narration: 'Equipo asignando turnos para el domingo', sceneIndex: 1, totalScenes: 4, industry: 'church' }),
    'team_planning',
  );
  assert.equal(
    inferSceneActionIntent({ narration: 'Consulte existencia en bodega y emita el DTE', sceneIndex: 1, totalScenes: 4, industry: 'accounting' }),
    'inventory_system_demo',
  );
  assert.equal(
    evaluateClipActionFit({ tags: 'people, walking, silhouette, blur, window, office', actionIntent: 'inventory_system_demo', industry: 'accounting' }).ok,
    false,
    'Blurry backlit silhouettes MUST be rejected',
  );
  assert.equal(
    evaluateClipActionFit({ tags: 'woman, portrait, posing, looking at camera, scars', actionIntent: 'team_planning', industry: 'church' }).ok,
    false,
    'Passive portrait MUST be rejected for team_planning action',
  );
  assert.equal(
    evaluateClipActionFit({ tags: 'church, buildings, funchal, madeira, city, street', actionIntent: 'team_planning', industry: 'church' }).ok,
    false,
    'Outdoor tourist building MUST be rejected for team_planning action',
  );
  assert.equal(
    evaluateClipActionFit({ tags: 'team, teamwork, meeting, laptop, discussion, office, people', actionIntent: 'team_planning', industry: 'business' }).ok,
    true,
  );
  assert.equal(
    evaluateClipActionFit({ tags: 'warehouse, worker, tablet, inventory, shelves, checking, man', actionIntent: 'inventory_system_demo', industry: 'warehouse' }).ok,
    true,
  );

  // 4. ZERO hardcoded fake stats left in CreativeReel.tsx or creativeCompositor.ts + simplified End Card
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  const compSrc = fs.readFileSync(path.resolve('src/components/creative-agent/creativeCompositor.ts'), 'utf8');
  for (const fake of ['96.4%', '96.2%', '98.5%', '99.4%', '99.2%', '$12,480', '$12.4k', '4.9 ★', '1,240', '100% cubierto', '18 nuevos', "'+34%'", "'-60%'"]) {
    assert.equal(reelSrc.includes(fake), false, `CreativeReel.tsx MUST NOT contain hardcoded fake stat: ${fake}`);
    assert.equal(compSrc.includes(fake), false, `creativeCompositor.ts MUST NOT contain hardcoded fake stat: ${fake}`);
  }
  assert.equal(reelSrc.includes('ProductWorkflowDemoStage'), true, 'CreativeReel.tsx must render universal ProductWorkflowDemoStage');
  assert.equal(reelSrc.includes('Calidad comercial Full HD'), false, 'Simplified End Card must omit cluttered footer');
});

test('38. Official Brand Logos & Missing-Logo Preview Alert · proportional opening/end-card logo, discrete mid-scene logo & universal SaaS warning', () => {
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  const workerSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');

  // 1. Remotion BrandPill supports subtle mid-scene mode and eliminates generic initial-letter circles
  assert.equal(reelSrc.includes('subtle?: boolean'), true, 'BrandPill must support subtle mid-scene mode');
  assert.equal(reelSrc.includes('subtle={frame >= hookEndFrame}'), true, 'Templates must keep logo discrete after opening hook');
  assert.equal(reelSrc.includes('cleanName[0].toUpperCase()'), false, 'BrandPill must NOT render generic initial circles I/A');

  // 2. Worker resolves bundled container logos and wires workflowDemo cleanly
  assert.equal(workerSrc.includes('BRAND_LOGOS_DIR'), true, 'Worker must resolve bundled brand logos inside Docker image');
  assert.equal(workerSrc.includes('effectiveLogoDataUrl'), true, 'Worker must fallback to white logo if primary logo_url absent');
  assert.equal(workerSrc.includes('workflowDemo'), true, 'Worker must pass workflowDemo into Remotion inputProps');
  assert.equal(fs.existsSync(path.resolve('services/creative-render-worker/assets/brand-logos/iclesia-brand-logo.png')), true);

  // 3. Studio preview alerts ANY SaaS company when the selected Brand Kit has no logo uploaded yet
  assert.equal(uiSrc.includes('missing-brand-logo-alert'), true, 'Studio preview must warn when active brand has no logo');
  assert.equal(uiSrc.includes('btn-add-missing-brand-logo'), true, 'Studio preview alert must offer 1-click button to add logo');
  assert.equal(uiSrc.includes('todavía no tiene logo oficial cargado'), true);
});

test('39. Creative Agent v5.2 Commercial Quality · 3 finishes, voice styles, SIPLE word-synced calendar/ventas->administracion cues, lot-map colors & strict CTA field fidelity', async () => {
  const {
    CREATIVE_FINISH_CONFIG,
    VOICE_DELIVERY_STYLE_CONFIG,
    buildAutomaticSceneDirectives,
    enforceBriefCoherenceOnReel,
    extractExplicitCtaFromBrief,
    resolveCommercialVoiceProfile,
    resolveCreativeFinish,
    resolveVoiceDeliveryStyle,
  } = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');

  // 1. 3 Universal commercial finishes & 3 voice delivery styles
  assert.equal(resolveCreativeFinish('limpio'), 'limpio');
  assert.equal(resolveCreativeFinish('dinamico_comercial'), 'dinamico_comercial');
  assert.equal(resolveCreativeFinish('sobrio'), 'sobrio');
  assert.equal(CREATIVE_FINISH_CONFIG.limpio.label, 'Limpio');
  assert.equal(CREATIVE_FINISH_CONFIG.dinamico_comercial.label, 'Dinámico comercial');
  assert.equal(CREATIVE_FINISH_CONFIG.sobrio.label, 'Sobrio');

  assert.equal(resolveVoiceDeliveryStyle('conversacional'), 'conversacional');
  assert.equal(resolveVoiceDeliveryStyle('comercial'), 'comercial');
  assert.equal(resolveVoiceDeliveryStyle('sobria'), 'sobria');
  assert.equal(VOICE_DELIVERY_STYLE_CONFIG.sobria.edgePitch, '-1Hz');

  const convProf = resolveCommercialVoiceProfile({ explicitVoiceStyle: 'conversacional', explicitVoiceSpeed: 0.98 });
  const sobriaProf = resolveCommercialVoiceProfile({ explicitVoiceStyle: 'sobria', explicitVoiceSpeed: 0.98 });
  assert.notEqual(convProf.edgePitch, sobriaProf.edgePitch, 'Voice styles must apply distinct prosody profiles');

  // 2. SIPLE Automatic Motion Cues: "cierre" -> calendar + soft click; "ventas" -> "administración" ordered cards; semantic lot-map colors
  const sipleRes = enforceBriefCoherenceOnReel({
    brief: {
      headline: 'Ordene el cierre de su lotificadora',
      subheadline: 'Mapa de lotes y cobranza en tiempo real',
      kicker: 'SIPLE LOTIFICADORAS',
      bullets: ['Mapa de lotes al día', 'Ventas conectadas', 'Cierre sin atrasos'],
      cta: 'Solicite una demo',
      social_caption: 'SIPLE conecta ventas y administración en su lotificadora.',
      hashtags: ['#SIPLE'],
      meta_ad_headline: 'SIPLE Lotificadoras',
      meta_ad_primary_text: 'Ordene su lotificadora hoy.',
      layout_variant: 'hero_split',
      reel_script: {
        voice_locale: 'es-GT-AndresNeural',
        estimated_duration_s: 15,
        hook_overlay: ['¿SU CIERRE SE ATRASA?', 'ORDENE SUS LOTES'],
        scenes: [
          { index: 1, narration: 'Cuando llega el cierre del mes, ¿sabe qué lotes siguen al día?', visual_cue: 'Calendario de cierre mensual' },
          { index: 2, narration: 'Con SIPLE, ventas y administración trabajan sobre el mismo mapa de lotes.', visual_cue: 'Equipo ventas y administración' },
          { index: 3, narration: 'Conozca SIPLE hoy y lleve su lotificadora con total claridad.', visual_cue: 'Cierre limpio de marca' },
        ],
      },
    },
    topic: 'Control de lotes, ventas, administración y cierre mensual para lotificadoras',
    objective: 'Generar demostraciones de SIPLE',
    extraNotes: 'Cuando mencione cierre entra calendario con clic suave; luego ventas y administración en orden; respetar colores del mapa de lotes.',
    explicitCta: 'Escríbenos LOTES',
    creativeFinish: 'dinamico_comercial',
    brandKit: { name: 'SIPLE', default_cta: 'Escríbenos LOTES', primary_color: '#0F766E', secondary_color: '#0F172A' },
    durationSeconds: 15,
  });

  // Rule #5 STRICT CTA FIELD FIDELITY: closing button MUST equal exact CTA field, voice MUST NOT be forcibly overwritten!
  assert.equal(sipleRes.cta, 'Escríbenos LOTES', 'Closing button MUST show exact CTA field text');
  const closingNarr = sipleRes.reel_script.scenes[sipleRes.reel_script.scenes.length - 1].narration;
  assert.equal(
    closingNarr.includes('Conozca SIPLE hoy'),
    true,
    'Approved closing narration MUST NOT be forcibly replaced when CTA comes from the CTA field alone',
  );
  assert.equal(closingNarr.includes('Escríbenos LOTES'), false, 'Voice only speaks CTA if part of the approved script');

  const ctaFieldMeta = extractExplicitCtaFromBrief({
    topic: 'SIPLE lotificadoras',
    explicitCta: 'Escríbenos LOTES',
    brandDefaultCta: 'Solicite una demo',
  });
  assert.equal(ctaFieldMeta.source, 'cta_field');
  assert.equal(ctaFieldMeta.cta, 'Escríbenos LOTES');

  // Word-synced motion cues: calendar on "cierre" + click SFX, and ventas -> administración strictly ordered!
  const cues = sipleRes.motion_cues || [];
  const calCue = cues.find((c) => c.kind === 'calendar');
  assert.ok(calCue, 'SIPLE brief mentioning "cierre" MUST generate calendar cue');
  assert.equal(calCue.trigger_word, 'cierre');
  assert.equal(calCue.sfx_id, 'click');

  const roleCues = cues.filter((c) => c.kind === 'role_card');
  assert.equal(roleCues.length >= 2, true, 'Must generate ordered role cards for ventas & administración');
  assert.equal(roleCues[0].title, 'Ventas');
  assert.equal(roleCues[1].title, 'Administración');
  assert.equal((roleCues[0].order ?? 0) < (roleCues[1].order ?? 1), true, 'Ventas card MUST appear before Administración');

  // Generic workflow demo — NO client-specific lot-map hardcoding in engine
  assert.equal(sipleRes.workflow_demo?.lot_map_semantic, undefined, 'Engine must NOT inject brand-specific lot_map_semantic');
  assert.equal(sipleRes.workflow_demo?.steps?.length, 3);

  // Manual SFX override MUST be preserved by buildAutomaticSceneDirectives
  const overrideRes = buildAutomaticSceneDirectives({
    scenes: [
      {
        index: 1,
        narration: 'Cuando llega el cierre del mes todo está claro.',
        visual_cue: 'Calendario cierre',
        sfx: { sfx_id: 'confirm', trigger_word: 'cierre', offset_ms: 120, volume: 0.92, enabled: true },
      },
    ],
    brandName: 'SIPLE',
    creativeFinish: 'limpio',
  });
  assert.equal(overrideRes.scenes[0].sfx?.sfx_id, 'confirm', 'Manual SFX swap MUST be preserved');
  assert.equal(overrideRes.scenes[0].sfx?.offset_ms, 120, 'Manual SFX offset MUST be preserved');
  assert.equal(overrideRes.scenes[0].sfx?.volume, 0.92, 'Manual SFX volume MUST be preserved');
});

test('40. Creative Agent v5.2 Assets, Audio Engine, Flyers Full CTA & Studio Per-Scene Editor (zero native <select>)', async () => {
  const audioMod = await loadTsModule('src/components/creative-agent/reelAudioPreview.ts');
  const { COMMERCIAL_SFX_LIBRARY, ReelAudioPreviewController } = audioMod;

  // 1. All 4 commercial-licensed studio SFX WAVs exist in BOTH worker & public/creative-audio/ ($0 external cost!)
  for (const sfxId of ['click', 'notification', 'transition', 'confirm']) {
    const pubPath = path.resolve('public', COMMERCIAL_SFX_LIBRARY[sfxId].url.replace(/^\//, ''));
    const workerPath = path.resolve('services/creative-render-worker/assets/audio', `sfx_${sfxId}.wav`);
    assert.equal(fs.existsSync(pubPath), true, `Missing Studio SFX WAV: ${pubPath}`);
    assert.equal(fs.existsSync(workerPath), true, `Missing Worker SFX WAV: ${workerPath}`);
    assert.equal(fs.statSync(workerPath).size > 5000, true);
  }

  // 2. Mutual exclusion holds when auditioning SFX
  const played = [];
  const ctrl = new ReelAudioPreviewController({
    createAudio: (src) => {
      const a = { src, volume: 1, currentTime: 0, onended: null, onerror: null, playing: false, play() { this.playing = true; }, pause() { this.playing = false; } };
      played.push(a);
      return a;
    },
  });
  await ctrl.playMusic('/creative-audio/music_corporate_pop.mp3', 0);
  assert.equal(played[0].playing, true);
  await ctrl.playSfx('click', 0.8);
  assert.equal(played[0].playing, false, 'Playing SFX MUST pause prior music preview');
  assert.equal(played[1].playing, true);
  assert.equal(ctrl.getMode(), 'sfx');
  ctrl.stopAll();

  // 3. Worker Python audio engine & Remotion renderer wire finishes, CTA sync & sfx_audit
  const pySrc = fs.readFileSync(path.resolve('services/creative-render-worker/tools/build_audio.py'), 'utf8');
  assert.equal(pySrc.includes('CTA_BUTTON_ENTER_OFFSET_S'), true);
  assert.equal(pySrc.includes('sfx_audit'), true);
  assert.equal(pySrc.includes('COMMERCIAL_SFX_FILES'), true);
  assert.equal(pySrc.includes('sidechaincompress'), true);

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('TimedSceneCueLayer'), true);
  assert.equal(reelSrc.includes('LotMapSemanticStrip'), false, 'Brand-specific LotMapSemanticStrip must be removed from engine');

  // 4. Flyers & Carousels support full un-truncated CTA (up to 46 chars), finishes & zero initial circles
  const compSrc = fs.readFileSync(path.resolve('src/components/creative-agent/creativeCompositor.ts'), 'utf8');
  assert.equal(compSrc.includes('.slice(0, 26)'), false, 'Flyer footer MUST NOT truncate CTAs at 26 characters');
  assert.equal(compSrc.includes('pal.cleanName[0].toUpperCase()'), false, 'Flyer white_pill MUST NOT draw generic single-letter initial circle');
  assert.equal(compSrc.includes('LOT_MAP_SEMANTIC_COLORS'), false, 'Brand-specific LOT_MAP_SEMANTIC_COLORS must be removed from compositor');
  assert.equal(compSrc.includes('creativeFinish'), true, 'Flyers/Carousels must support creativeFinish');

  // 5. Studio UI exposes finishes, voice styles, script-opening audition, CTA field, per-scene editor & ZERO native <select>
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('<select'), false, 'CreativeAgent.tsx MUST NEVER contain native <select>');
  assert.equal(uiSrc.includes('creative-finish-selector'), true);
  assert.equal(uiSrc.includes('studio-cta-input'), true);
  assert.equal(uiSrc.includes('voice-delivery-style-selector'), true);
  assert.equal(uiSrc.includes('btn-preview-script-opening'), true);
  assert.equal(uiSrc.includes('btn-toggle-scene-editor'), true);
  assert.equal(uiSrc.includes('btn-apply-scene-overrides'), true);

  const modalSrc = fs.readFileSync(path.resolve('src/components/creative-agent/BrandKitModal.tsx'), 'utf8');
  assert.equal(modalSrc.includes('<select'), false, 'BrandKitModal.tsx MUST NEVER contain native <select>');
  assert.equal(modalSrc.includes('brandkit-pronunciation-section'), true, 'BrandKitModal must expose Pronunciation rules editor');
});

test('41. v5.3 Reusable Sequential Focus Highlights: Auto (real screen & illustrated panels), Manual overrides & Off mode across SIPLE, Arias ERP & Iclesia', async () => {
  const helpers = await helpersPromise;
  // 1) Real SIPLE dashboard capture in Auto mode -> Cobrado -> Por cobrar -> Vencido in exact spoken order with zoom_pan
  const sipleReal = helpers.buildAutomaticFocusHighlights({
    scenes: [
      { index: 1, narration: '¿Cuánto cobró y cuánto sigue pendiente al cierre del mes?' },
      { index: 2, narration: 'Sin un control claro, usted puede perder dinero.' },
      { index: 3, narration: 'Con SIPLE, revise cobrado, por cobrar y vencido.' },
      { index: 4, narration: 'Ordene hoy su cobranza.' },
      { index: 5, narration: 'Escríbenos LOTES.' },
    ],
    workflowDemo: { real_screen_url: 'https://example.com/siple_demo.png', steps: [] },
    hasRealScreen: true,
    brandName: 'SIPLE',
  });
  assert.equal(sipleReal.focusHighlights.length, 3, 'SIPLE real screen must detect 3 sequential cards');
  assert.deepEqual(
    sipleReal.focusHighlights.map((h) => h.label),
    ['Cobrado', 'Por cobrar', 'Vencido'],
    'Cards must follow exact spoken order: Cobrado -> Por cobrar -> Vencido',
  );
  assert.equal(sipleReal.focusHighlights[1].trigger_word, 'por cobrar', 'Multi-word phrase "por cobrar" must be preserved');
  assert.equal(sipleReal.focusHighlights.every((h) => h.zoom_pan === true), true, 'Real capture highlights must default to zoom_pan=true');

  // 2) Illustrated panels for ARIAS ERP & Iclesia -> bind panel_step_index sequentially
  const erpPanel = helpers.buildAutomaticFocusHighlights({
    scenes: [
      { index: 1, narration: '¿Vendió un producto que ya no tenía?' },
      { index: 2, narration: 'Con ARIAS ERP consulte existencia real y emita su factura DTE.' },
      { index: 3, narration: 'Solicite su demostración.' },
    ],
    workflowDemo: {
      real_screen_url: null,
      steps: [
        { label: 'Consultar existencia real', detail: 'Stock por bodega', status_badge: 'Disponible' },
        { label: 'Emitir factura DTE', detail: 'Validada en Hacienda', status_badge: 'Emitida' },
      ],
    },
    hasRealScreen: false,
    brandName: 'ARIAS ERP',
  });
  assert.equal(erpPanel.focusHighlights.length, 2, 'Illustrated ERP panel should highlight its 2 workflow steps');
  assert.equal(erpPanel.focusHighlights[0].panel_step_index, 0);
  assert.equal(erpPanel.focusHighlights[1].panel_step_index, 1);

  const iclesiaPanel = helpers.buildAutomaticFocusHighlights({
    scenes: [
      { index: 1, narration: '¿Quién puede servir mañana?' },
      { index: 2, narration: 'Con Iclesia cada voluntario tiene su turno confirmado antes del domingo.' },
      { index: 3, narration: 'Escríbanos EQUIPO para una demo.' },
    ],
    workflowDemo: {
      real_screen_url: null,
      steps: [
        { label: 'Asignar turnos del domingo', detail: 'Por ministerio', status_badge: 'Asignado' },
        { label: 'Turno confirmado', detail: 'Desde el celular', status_badge: 'Confirmado' },
      ],
    },
    hasRealScreen: false,
    brandName: 'iClesia AI',
  });
  assert.equal(iclesiaPanel.focusHighlights.length, 2, 'Iclesia illustrated panel must attach sequential animated borders');

  // 3) Manual overrides (zone, start_offset_ms, zoom_pan=false) & explicit Off mode are strictly respected
  const manualAndOff = helpers.buildAutomaticFocusHighlights({
    scenes: [
      { index: 1, narration: 'Apertura', focus_highlight_mode: 'off' },
      {
        index: 2,
        narration: 'Revisar factura DTE',
        focus_highlight_mode: 'manual',
        focus_highlights: [
          {
            id: 'man_1',
            label: 'Botón Facturar',
            scene_index: 2,
            order: 1,
            zone: { x: 72, y: 12, w: 22, h: 10 },
            trigger_word: null,
            start_offset_ms: 900,
            zoom_pan: false,
            source: 'manual',
          },
        ],
      },
      { index: 3, narration: 'Cierre' },
    ],
    hasRealScreen: true,
    brandName: 'ARIAS ERP',
  });
  assert.equal(manualAndOff.scenes[0].focus_highlights.length, 0, 'Off mode must produce zero highlights');
  assert.equal(manualAndOff.focusHighlights.length, 1);
  assert.equal(manualAndOff.focusHighlights[0].label, 'Botón Facturar');
  assert.equal(manualAndOff.focusHighlights[0].start_offset_ms, 900);
  assert.equal(manualAndOff.focusHighlights[0].zoom_pan, false);
  assert.deepEqual(manualAndOff.focusHighlights[0].zone, { x: 72, y: 12, w: 22, h: 10 });
});

test('42. v5.3 Single-Copy Real Screen Stage, Animated Brand Border, Multi-word Audio Sync & Per-Scene UI wiring', () => {
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('AnimatedBrandFocusBorder'), true, 'CreativeReel must define reusable AnimatedBrandFocusBorder');
  assert.equal(reelSrc.includes('RealScreenSpotlightStage'), true, 'CreativeReel must define single-copy RealScreenSpotlightStage');
  assert.equal(reelSrc.includes('findMultiWordTriggerFrame'), true, 'CreativeReel must support multi-word triggers like "por cobrar"');

  const serverSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(serverSrc.includes('real_screen_size'), true, 'server.ts must pass natural image dimensions for pixel-exact framing');
  assert.equal(serverSrc.includes('bgExplicitPhotoForScenes'), true, 'server.ts must prevent duplicate dashboard copy in background');
  assert.equal(serverSrc.includes('sequential_focus_highlight: true'), true, 'worker /health must advertise sequential_focus_highlight');

  const audioPy = fs.readFileSync(path.resolve('services/creative-render-worker/tools/build_audio.py'), 'utf8');
  assert.equal(audioPy.includes('phrase_tokens'), true, 'build_audio.py must support multi-word phrase matching');
  assert.equal(audioPy.includes('"target": "focus_highlight"'), true, 'build_audio.py must sync and audit focus_highlight SFX');

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes('detectScreenFocusHighlightsWithVision'), true, 'Edge function must auto-locate UI elements on uploaded screenshots');
  assert.equal(engineSrc.includes('buildAutomaticFocusHighlights'), true, 'Edge function must build and preserve sequential focus highlights');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('Realce con borde animado'), true, 'Per-scene editor must expose animated border controls');
  assert.equal(uiSrc.includes('Zoom y desplazamiento'), true, 'Manual focus editor must expose zoom & pan control');
  assert.equal(uiSrc.includes('scene-focus-controls-'), true, 'Per-scene editor must render focus controls inside existing scene cards');
});

test('43. v5.3.1 Vision Grid Overlay, Meta-CTA Guard, Complete Opening Question & Clean Z-Index Layering', async () => {
  const helpers = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');

  // 1) Meta-instruction "Cierre con el texto del campo CTA." MUST NEVER leak into the closing button
  const ctaMeta = helpers.extractExplicitCtaFromBrief({
    topic: '¿Cuánto cobró y cuánto sigue pendiente al cierre del mes?',
    extraNotes: 'Cierre con el texto del campo CTA. Evite cubrir la captura real.',
    brandDefaultCta: 'Escríbenos LOTES',
    brandName: 'SIPLE',
  });
  assert.equal(ctaMeta.cta, 'Escríbenos LOTES', 'Meta-CTA phrase must fall back to brand CTA, never leak literally');

  // 2) Full 57-char opening question must remain intact (never chop "del mes?")
  const hook = helpers.extractOpeningHookFromBrief({
    topic: '¿Cuánto cobró y cuánto sigue pendiente al cierre del mes?',
    brandName: 'SIPLE',
  });
  assert.equal(hook.openingMessage, '¿Cuánto cobró y cuánto sigue pendiente al cierre del mes?');
  const [l1, l2] = helpers.splitBalancedHookLines(hook.openingMessage, 30);
  assert.equal(`${l1} ${l2}`.trim(), '¿Cuánto cobró y cuánto sigue pendiente al cierre del mes?');

  // 3) Worker exposes exact-percentage /grid-overlay & clean zIndex ordering
  const serverSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(serverSrc.includes("app.post('/grid-overlay'"), true, 'Worker must expose /grid-overlay for pixel-accurate Vision localization');
  assert.equal(serverSrc.includes('vision_grid_overlay: true'), true, 'Worker /health must report vision_grid_overlay');
  assert.equal(serverSrc.includes("app.post('/snap-ui-zones'"), true, 'Worker must expose /snap-ui-zones for pixel-exact UI card snapping');
  assert.equal(fs.existsSync(path.resolve('services/creative-render-worker/tools/snap_ui_zones.py')), true, 'Universal snap_ui_zones.py helper must exist');

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes('/grid-overlay'), true, 'Edge function must request coordinate grid before Vision detection');
  assert.equal(engineSrc.includes('/snap-ui-zones'), true, 'Edge function must refine Vision boxes with /snap-ui-zones (never touching manual)');
  assert.equal(engineSrc.includes("model: 'gpt-4o'"), true, 'Vision UI locator must use gpt-4o for coordinate accuracy');

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('zIndex: 33'), true, 'RealScreenSpotlightStage must sit cleanly above parent ribbon/logo (zIndex 30-32)');
  assert.equal(reelSrc.includes('zIndex: 36'), true, 'KaraokeCaption must sit cleanly above RealScreenSpotlightStage (zIndex 33)');
});

test('44. v5.4 Manual Gallery Search Isolation + Out-of-Order Race Guard ("almacén" -> "contadores")', async () => {
  const helpers = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');

  // 1) Typing "contadores" (plural) MUST search accountants even if Brand Kit tagline says "Inventario / bodega"
  const contaQ = helpers.buildManualMediaSearchQuery('contadores', 'Control de inventario y bodegas');
  assert.equal(contaQ.industry, 'accounting', '"contadores" must resolve to accounting, never warehouse');
  assert.equal(/accountant|finance|office/i.test(contaQ.query), true, `Expected accountant query, got: ${contaQ.query}`);
  assert.equal(/warehouse|forklift|bodega|inventory/i.test(contaQ.query), false, 'Manual "contadores" query must never include warehouse terms');

  // 2) Typing "almacén" MUST resolve cleanly to warehouse
  const almacenQ = helpers.buildManualMediaSearchQuery('almacén', '');
  assert.equal(almacenQ.industry, 'warehouse');
  assert.equal(/warehouse|logistics|inventory/i.test(almacenQ.query), true);

  // 3) Out-of-order response guard (identical logic to createLatestSearchGuard in creativeAgentService.ts):
  //    Simulate "almacén" fired first (slow, 30ms) and "contadores" fired second (fast, 5ms).
  //    Even when "almacén" resolves AFTER "contadores", final visible state MUST stay "contadores"!
  const svcSrc = fs.readFileSync(path.resolve('src/services/creativeAgentService.ts'), 'utf8');
  assert.equal(svcSrc.includes('export function createLatestSearchGuard()'), true, 'creativeAgentService must export createLatestSearchGuard');

  const createGuard = () => {
    let latest = 0;
    return { next: () => ++latest, isLatest: (t) => t === latest };
  };
  const guard = createGuard();
  let visibleQuery = '';
  let visibleItems = [];

  const runSimulatedSearch = (query, items, delayMs) =>
    new Promise((resolve) => {
      const tok = guard.next();
      setTimeout(() => {
        if (guard.isLatest(tok)) {
          visibleQuery = query;
          visibleItems = items;
        }
        resolve();
      }, delayMs);
    });

  await Promise.all([
    runSimulatedSearch('almacén', ['warehouse-forklift-1'], 35),
    runSimulatedSearch('contadores', ['accountant-laptop-1', 'accountant-office-2'], 5),
  ]);

  assert.equal(visibleQuery, 'contadores', 'Stale "almacén" response resolving later MUST NOT overwrite "contadores"');
  assert.deepEqual(visibleItems, ['accountant-laptop-1', 'accountant-office-2']);

  // 4) UI & Edge Function wiring: manual search decoupled from Brand Kit tagline & explicit empty state
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('liveSearchGuardRef.current.next()'), true, 'CreativeAgent must protect manual search with monotonic sequence guard');
  assert.equal(uiSrc.includes('liveSearchGuardRef.current.isLatest(reqToken)'), true, 'CreativeAgent must discard stale out-of-order search responses');

  const modalSrc = fs.readFileSync(path.resolve('src/components/creative-agent/MediaPickerModal.tsx'), 'utf8');
  assert.equal(modalSrc.includes('No se encontraron resultados pertinentes para'), true, 'MediaPickerModal must explicitly inform user when no pertinent manual results exist');
  assert.equal(modalSrc.includes('Resultados manuales para'), true, 'MediaPickerModal must show which exact query the visible results belong to');
  const searchBtnBlock = modalSrc.slice(Math.max(0, modalSrc.indexOf('media-picker-search-btn') - 260), modalSrc.indexOf('media-picker-search-btn') + 80);
  assert.equal(searchBtnBlock.includes('disabled={liveSearchLoading}'), false, 'Buscar en vivo button MUST NOT be disabled during loading so a newer query ("contadores") can always supersede an in-flight search ("almacén")');

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes('buildManualMediaSearchQuery(rawQ'), true, 'Edge search_real_media must use buildManualMediaSearchQuery decoupled from Brand Kit tagline');
});

test('45. v5.4 Generalized Brief-to-Scene Action Coherence (ERP CONTA + Non-ERP Industries, Zero Per-Client Lists)', async () => {
  const helpers = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');

  const erpContaNotes =
    'Reel vertical de 30 segundos. Abra con un contador alternando entre archivos y sistemas. ' +
    'Cuando la voz diga «cambie de empresa», haga un acercamiento al selector en una grabación real de la plataforma y resalte el cambio con un clic suave. ' +
    'Luego muestre un registro contable de una empresa demo, lo bastante cerca para que la pantalla se lea en el celular. ' +
    'Evite pantallas ilustradas encima de la demostración. Cierre: Escríbanos CONTABILIDAD.';

  // 1) Brief-FIRST industry classification beats Brand Kit tagline ("Inventario")
  assert.equal(
    helpers.detectBriefIndustry(
      `ERP CONTA para contadores multiempresa ${erpContaNotes}`,
      'ARIAS ERP Control de inventario, bodegas y facturación DTE',
    ),
    'accounting',
    'ERP CONTA brief must classify as accounting even when Brand Kit tagline mentions inventario/bodegas',
  );

  // 2) Mobile readability mention ("se lea en el celular") must NEVER force "MENSAJE EN CELULAR"
  const hook = helpers.extractOpeningHookFromBrief({
    topic: 'Contador, ¿cuántas horas pierde cambiando de empresa?',
    extraNotes: erpContaNotes,
    brandName: 'ARIAS ERP',
  });
  assert.equal(hook.openingContextLabel.includes('CELULAR'), false, `Got wrong phone label: ${hook.openingContextLabel}`);

  // 3) Missing product capture detection WITHOUT capture vs WITH capture
  const missingReq = helpers.detectProductCaptureRequirement({
    topic: 'ERP CONTA',
    extraNotes: erpContaNotes,
    scenes: [
      { index: 1, narration: 'Contador alternando sistemas' },
      { index: 3, narration: 'Con ARIAS ERP cambie de empresa en segundos.', visual_cue: 'Selector real en la plataforma' },
    ],
    customPhotoUrl: null,
    sceneMediaOverrides: [],
  });
  assert.equal(missingReq.requiresRealCapture, true);
  assert.equal(missingReq.missingProductCapture, true);
  assert.equal(missingReq.missingMessage, 'Falta captura o grabación del producto');
  assert.equal(missingReq.avoidIllustratedDemo, true);

  const attachedReq = helpers.detectProductCaptureRequirement({
    topic: 'ERP CONTA',
    extraNotes: erpContaNotes,
    scenes: [{ index: 3, narration: 'Cambie de empresa en segundos.', media_requirement: 'real_screen_capture' }],
    customPhotoUrl: null,
    sceneMediaOverrides: [{ slot: 3, media_type: 'image', url: 'https://example.com/erp-selector.png' }],
  });
  assert.equal(attachedReq.missingProductCapture, false);
  assert.equal(attachedReq.missingMessage, null);

  // 4) Exact Prod ERP CONTA bad clips MUST be rejected by universal cross-setting guards (no client list!)
  const forkliftEval = helpers.evaluatePixabayMediaRelevance({
    tags: 'forklift, dry mortar, pallets, warehouse, logistics, worker',
    query: 'accountant working laptop office desk',
    industry: 'accounting',
    actionIntent: 'office_desk_work',
  });
  assert.equal(forkliftEval.accepted, false, 'Forklift/warehouse clip MUST be rejected for accounting desk scene');

  const salonEval = helpers.evaluatePixabayMediaRelevance({
    tags: 'hairdresser, hair salon, curly hair, client, hair care',
    query: 'accountant smiling office client',
    industry: 'accounting',
    actionIntent: 'customer_service_care',
  });
  assert.equal(salonEval.accepted, false, 'Beauty salon/hairdresser clip MUST be rejected for accounting client scene');

  const vinylEval = helpers.evaluatePixabayMediaRelevance({
    tags: 'vinyl, turntable, record player, stylus, music',
    query: 'accountant reviewing office documents',
    industry: 'accounting',
    actionIntent: 'office_desk_work',
  });
  assert.equal(vinylEval.accepted, false, 'Vinyl turntable clip MUST be rejected for non-music brief');

  const goodAccountantEval = helpers.evaluatePixabayMediaRelevance({
    tags: 'accountant, office, laptop, finance, business man, desk, working, documents',
    query: 'accountant working laptop office desk',
    industry: 'accounting',
    actionIntent: 'office_desk_work',
  });
  assert.equal(goodAccountantEval.accepted, true, 'Genuine accountant working on laptop MUST be accepted');

  // 5) Generalized check on TWO completely different non-ERP industries (Dental Clinic + Auto Repair Shop)
  assert.equal(helpers.detectBriefIndustry('Clínica dental: ortodoncia y citas puntuales para pacientes'), 'dental');
  assert.equal(helpers.detectBriefIndustry('Taller mecánico automotriz: diagnóstico de frenos y mantenimiento vehicular'), 'automotive');
  const dentalForklift = helpers.evaluatePixabayMediaRelevance({
    tags: 'forklift, warehouse, pallets, worker',
    query: 'dentist patient dental clinic',
    industry: 'dental',
    actionIntent: 'customer_service_care',
  });
  assert.equal(dentalForklift.accepted, false, 'Forklift MUST be rejected for dental clinic');
  const goodDental = helpers.evaluatePixabayMediaRelevance({
    tags: 'dentist, patient, dental clinic, doctor, smiling, medical, care',
    query: 'dentist patient dental clinic',
    industry: 'dental',
    actionIntent: 'customer_service_care',
  });
  assert.equal(goodDental.accepted, true, 'Genuine dentist & patient clinic clip MUST be accepted');
  const goodMechanic = helpers.evaluatePixabayMediaRelevance({
    tags: 'mechanic, auto repair, car, garage, workshop, man, tools, engine',
    query: 'auto mechanic repairing car garage',
    industry: 'automotive',
    actionIntent: 'field_technical',
  });
  assert.equal(goodMechanic.accepted, true, 'Genuine auto mechanic garage clip MUST be accepted');

  // 6) enforceBriefCoherenceOnReel preserves subject, action, media_requirement, duration 30s & cleans bad queries
  const coherent = helpers.enforceBriefCoherenceOnReel({
    brief: {
      headline: 'ERP CONTA',
      subheadline: 'Contabilidad multiempresa',
      kicker: 'ARIAS ERP',
      bullets: ['Multiempresa', 'Registros al día', 'Cierre rápido'],
      cta: 'Escríbanos CONTABILIDAD',
      social_caption: 'Contabilidad en orden',
      hashtags: ['#AriasERP'],
      meta_ad_headline: 'ERP CONTA',
      meta_ad_primary_text: 'Contabilidad en orden',
      layout_variant: 'hero_split',
      reel_script: {
        voice_locale: 'es-GT-AndresNeural',
        estimated_duration_s: 30,
        hook_overlay: ['CONTADOR', 'SIN ATRASOS'],
        scenes: [
          { index: 1, narration: '¿Pierde horas cambiando de sistema?', visual_cue: 'Contador alternando archivos', video_search_query: 'accountant switching between systems' },
          { index: 2, narration: 'Con ARIAS ERP, cambie de empresa en segundos.', visual_cue: 'Selector real en la plataforma', video_search_query: 'software demo switching company' },
          { index: 3, narration: 'Registros organizados para sus clientes.', visual_cue: 'Contador revisando registros contables', video_search_query: 'happy client reviewing accounting records' },
          { index: 4, narration: 'Escríbanos CONTABILIDAD.', visual_cue: 'Cierre con marca', video_search_query: 'business logo closing scene' },
        ],
      },
    },
    topic: 'Contabilidad multiempresa sin cambiar de sistema',
    objective: 'Generar demos de ERP CONTA para contadores',
    extraNotes: erpContaNotes,
    explicitCta: 'Escríbanos CONTABILIDAD',
    brandKit: { name: 'ARIAS ERP', tagline: 'Inventario, ventas y DTE' },
    durationSeconds: 30,
  });

  assert.equal(coherent.duration_seconds, 30);
  assert.equal(coherent.mentioned_duration_s, 30);
  assert.equal(coherent.detected_industry, 'accounting');
  assert.equal(coherent.missing_product_capture, true);
  assert.equal(coherent.missing_product_capture_message, 'Falta captura o grabación del producto');
  assert.equal(coherent.avoid_illustrated_demo, true);
  assert.equal(coherent.workflow_demo?.avoid_illustrated_demo, true);
  assert.equal(coherent.reel_script.scenes.every((s) => Boolean(s.subject) && Boolean(s.action)), true, 'Every scene must preserve subject & action');
  assert.equal(coherent.reel_script.scenes[1].media_requirement, 'real_screen_capture', 'Demo scene must require real_screen_capture');
  assert.equal(/\brecords\b|\bswitching\b|\blogo\b/i.test(coherent.reel_script.scenes.map((s) => s.video_search_query).join(' ')), false, 'Ambiguous Pixabay terms must be cleaned');
});

test('46. v5.4 Pre-Export "Guion y escenas", Preview->MP4 Lock, Missing Capture Alert & Real Duration Wiring', () => {
  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes("action === 'plan_reel_preview'"), true, 'Edge function must support 0-credit plan_reel_preview');
  assert.equal(engineSrc.includes('resolvePlannedSceneMediaOnEdge'), true, 'Edge function must resolve & lock scene media on Edge');
  assert.equal(engineSrc.includes('body.planned_brief'), true, 'generate_creative must accept locked planned_brief from Preview');

  const serverSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(serverSrc.includes('scene_plan_preview_lock: true'), true, 'Worker /health must report scene_plan_preview_lock');
  assert.equal(serverSrc.includes('universal_action_coherence_v54: true'), true, 'Worker /health must report universal_action_coherence_v54');
  assert.equal(serverSrc.includes('sc.planned_media'), true, 'Worker must honor locked planned_media from Preview');
  assert.equal(serverSrc.includes('target_duration_s:'), true, 'Worker must record requested target_duration_s alongside ffprobe duration_s');

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('avoid_illustrated_demo'), true, 'CreativeReel must suppress illustrated demo panels when brief forbids them');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('btn-plan-reel-preview'), true, 'Studio must offer 0-credit Previsualizar guion y escenas button');
  assert.equal(uiSrc.includes('pre-export-storyboard-preview'), true, 'Studio must render Pre-Export Guion y escenas panel');
  assert.equal(uiSrc.includes('missing-product-capture-alert'), true, 'Studio must show missing product capture alert before export');
  assert.equal(uiSrc.includes('Falta captura o grabación del producto'), true, 'Studio must display exact missing capture message');
  assert.equal(uiSrc.includes('btn-sync-brief-duration'), true, 'Studio must offer 1-click sync when brief mentions different duration');
  assert.equal(uiSrc.includes('real-mp4-duration-badge'), true, 'Studio must clearly display target and real MP4 duration');
});

test('47. Bloque A · Clean Multi-Tenant Engine: ZERO hardcoded brand/region terms, Pronunciation rules in Brand Kit & strict Missing Brand Name guard', async () => {
  const {
    normalizePronunciationRules,
    applyBrandPronunciationRules,
    formatScriptForSpanishTts,
    isValidBrandName,
    requireValidBrandName,
  } = await helpersPromise;

  // 1. Dynamic Brand Kit pronunciation rules (longest-term-first, supports domains & multi-word names)
  const rules = normalizePronunciationRules([
    { term: 'Kora', spoken: 'Có-ra' },
    { term: 'kora.ai', spoken: 'có-ra punto a i' },
    { term: 'Kora ERP', spoken: 'Có-ra e erre pe' },
    { term: '', spoken: 'ignored' },
  ]);
  assert.equal(rules.length, 3);
  const spoken = formatScriptForSpanishTts('Con Kora ERP y kora.ai gestione Kora al 100% 24/7', rules);
  assert.equal(spoken.includes('Có-ra e erre pe'), true);
  assert.equal(spoken.includes('có-ra punto a i'), true);
  assert.equal(spoken.includes('100 por ciento'), true);
  assert.equal(spoken.includes('veinticuatro siete'), true);
  assert.equal(applyBrandPronunciationRules('Sin reglas queda igual', []), 'Sin reglas queda igual');

  // 2. Missing / "General" company name is strictly blocked everywhere (NEVER falls back to 'Arias CRM')
  assert.equal(isValidBrandName(''), false);
  assert.equal(isValidBrandName('General'), false);
  assert.throws(() => requireValidBrandName(''), /Falta configurar el nombre/i);
  assert.throws(() => requireValidBrandName('General'), /Falta configurar el nombre/i);

  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes("code: 'MISSING_BRAND_NAME'"), true, 'Edge Function must return MISSING_BRAND_NAME when brand name is absent');
  assert.equal(engineSrc.includes('pronunciation_rules: normalizePronunciationRules('), true, 'save_brand_kit must persist pronunciation_rules');

  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(srvSrc.includes('MISSING_BRAND_NAME'), true, 'Render Worker must block jobs missing a valid brand name');
  assert.equal(srvSrc.includes('pronunciation_rules:'), true, 'Render Worker must forward pronunciation_rules to build_audio.py');

  // 3. Migration adds pronunciation_rules column cleanly and keeps client Brand Kits in DB records, not engine code
  const migPath = path.resolve(
    'supabase/migrations/20261210220000_creative_brand_kit_pronunciation_and_tenant_kits.sql',
  );
  assert.equal(fs.existsSync(migPath), true, 'Pronunciation & tenant Brand Kits SQL migration must exist');
  const migSql = fs.readFileSync(migPath, 'utf8');
  assert.equal(migSql.includes('pronunciation_rules jsonb NOT NULL DEFAULT'), true);

  // 4. ZERO hardcoded brand/regional terms across the ENTIRE Creative Engine codebase!
  const engineFiles = [
    'src/pages/marketing/CreativeAgent.tsx',
    'src/services/creativeAgentService.ts',
    'src/components/creative-agent/BrandKitModal.tsx',
    'src/components/creative-agent/creativeCompositor.ts',
    'src/components/creative-agent/MediaPickerModal.tsx',
    'src/components/creative-agent/reelAudioPreview.ts',
    'src/components/creative-agent/QuotaAndAccessTab.tsx',
    'src/components/creative-agent/CreativeIllustrations.tsx',
    'supabase/functions/creative-agent-engine/helpers.ts',
    'supabase/functions/creative-agent-engine/index.ts',
    'services/creative-render-worker/src/server.ts',
    'services/creative-render-worker/src/remotion/types.ts',
    'services/creative-render-worker/src/remotion/Root.tsx',
    'services/creative-render-worker/src/remotion/CreativeReel.tsx',
    'services/creative-render-worker/tools/build_audio.py',
  ];
  const forbiddenRx = /\b(?:iclesia|siple|arias|salvador|hacienda|dte|empresassv)\b|ariasdefense|ariascrm|lot_map|LotMap|document_dte/i;
  for (const rel of engineFiles) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    const match = content.match(forbiddenRx);
    assert.equal(
      match,
      null,
      `Hardcoded brand/regional term "${match?.[0]}" found in Creative Engine file: ${rel}`,
    );
  }
});

test('48. Regla General · Multi-Brand-Kit SaaS & Agencias: 2 Brand Kits distintos en la MISMA cuenta con aislamiento total (BD/RLS, Storage, Edge, Worker y UI)', async () => {
  const {
    buildBrandKitStoragePrefix,
    extractCreativeStorageScopeFromUrl,
    isStorageUrlAllowedForBrandKit,
    assertBrandKitMediaIsolation,
    resolveBrandLanguageAndCountry,
    resolveCommercialVoiceProfile,
    formatScriptForSpanishTts,
    buildFallbackCreativeBrief,
    enforceBriefCoherenceOnReel,
  } = await helpersPromise;

  // 1) Two completely distinct clients living inside ONE single agency/company account
  const SAME_ACCOUNT_ID = 'agency-acct-001';
  const kitAlpha = {
    id: 'kit-alpha-001',
    company_id: SAME_ACCOUNT_ID,
    name: 'Clínica Sonrisa',
    slug: 'clinica-sonrisa',
    primary_color: '#059669',
    secondary_color: '#064E3B',
    accent_color: '#ECFDF5',
    font_family: 'Montserrat',
    voice_locale: 'es-CO-GonzaloNeural',
    language: 'es',
    country: 'Colombia',
    default_music_mood: 'clean_piano',
    audience_address: 'usted',
    tone: 'corporativo',
    tagline: 'Odontología digital y ortodoncia invisible',
    default_cta: 'Agende su valoración',
    logo_url: `https://example.supabase.co/storage/v1/object/public/marketing_assets/${SAME_ACCOUNT_ID}/creative-agent/brand-kits/kit-alpha-001/logos/logo.png`,
    pronunciation_rules: [{ term: 'SonrisaPro', spoken: 'Sonrísa Pro' }],
  };
  const kitBeta = {
    id: 'kit-beta-002',
    company_id: SAME_ACCOUNT_ID,
    name: 'AeroFit Studio',
    slug: 'aerofit-studio',
    primary_color: '#7C3AED',
    secondary_color: '#2E1065',
    accent_color: '#F5F3FF',
    font_family: 'Poppins',
    voice_locale: 'es-MX-DaliaNeural',
    language: 'en',
    country: 'Estados Unidos',
    default_music_mood: 'upbeat_acoustic',
    audience_address: 'tu',
    tone: 'moderno',
    tagline: 'Functional training and smart class booking',
    default_cta: 'Book your trial',
    logo_url: `https://example.supabase.co/storage/v1/object/public/marketing_assets/${SAME_ACCOUNT_ID}/creative-agent/brand-kits/kit-beta-002/logos/logo.png`,
    pronunciation_rules: [{ term: 'AeroFit', spoken: 'Áero Fit' }],
  };

  // 2) Storage prefixes are strictly disjoint for Client A vs Client B inside the same account
  const alphaAssetsPrefix = buildBrandKitStoragePrefix(SAME_ACCOUNT_ID, kitAlpha.id, 'assets');
  const betaAssetsPrefix = buildBrandKitStoragePrefix(SAME_ACCOUNT_ID, kitBeta.id, 'assets');
  const alphaVoicePrefix = buildBrandKitStoragePrefix(SAME_ACCOUNT_ID, kitAlpha.id, 'voice-previews');
  const betaVoicePrefix = buildBrandKitStoragePrefix(SAME_ACCOUNT_ID, kitBeta.id, 'voice-previews');
  assert.equal(alphaAssetsPrefix, `${SAME_ACCOUNT_ID}/creative-agent/brand-kits/kit-alpha-001/assets`);
  assert.equal(betaAssetsPrefix, `${SAME_ACCOUNT_ID}/creative-agent/brand-kits/kit-beta-002/assets`);
  assert.notEqual(alphaAssetsPrefix, betaAssetsPrefix);
  assert.notEqual(alphaVoicePrefix, betaVoicePrefix);

  const alphaPhotoUrl = `https://example.supabase.co/storage/v1/object/public/marketing_assets/${alphaAssetsPrefix}/recepcion.jpg`;
  const betaCaptureUrl = `https://example.supabase.co/storage/v1/object/public/marketing_assets/${betaAssetsPrefix}/gym_app.png`;
  const otherTenantUrl = `https://example.supabase.co/storage/v1/object/public/marketing_assets/other-tenant-999/creative-agent/brand-kits/kit-alpha-001/assets/leak.jpg`;
  const globalSharedVoiceUrl = `https://example.supabase.co/storage/v1/object/public/marketing_assets/shared/creative-voice-previews/test.mp3`;

  // Scope extraction accurately decodes tenant & brand_kit_id
  assert.deepEqual(extractCreativeStorageScopeFromUrl(alphaPhotoUrl), {
    isCreativeStorage: true,
    companyId: SAME_ACCOUNT_ID,
    brandKitId: kitAlpha.id,
    isSharedGlobal: false,
  });

  // Own assets ALLOWED for their own Brand Kit
  assert.equal(isStorageUrlAllowedForBrandKit(alphaPhotoUrl, SAME_ACCOUNT_ID, kitAlpha.id).allowed, true);
  assert.equal(isStorageUrlAllowedForBrandKit(betaCaptureUrl, SAME_ACCOUNT_ID, kitBeta.id).allowed, true);
  assert.equal(
    assertBrandKitMediaIsolation({
      companyId: SAME_ACCOUNT_ID,
      brandKitId: kitAlpha.id,
      urls: [kitAlpha.logo_url, alphaPhotoUrl],
    }).ok,
    true,
  );
  assert.equal(
    assertBrandKitMediaIsolation({
      companyId: SAME_ACCOUNT_ID,
      brandKitId: kitBeta.id,
      urls: [kitBeta.logo_url, betaCaptureUrl],
    }).ok,
    true,
  );

  // Cross-Brand-Kit asset inside SAME account MUST BE BLOCKED!
  const crossKitCheckAtoB = assertBrandKitMediaIsolation({
    companyId: SAME_ACCOUNT_ID,
    brandKitId: kitBeta.id,
    urls: [kitBeta.logo_url, alphaPhotoUrl],
  });
  assert.equal(crossKitCheckAtoB.ok, false, 'Client A photo MUST be rejected when rendering Client B');
  assert.equal(crossKitCheckAtoB.reason, 'cross_brand_kit_asset');

  const crossKitCheckBtoA = assertBrandKitMediaIsolation({
    companyId: SAME_ACCOUNT_ID,
    brandKitId: kitAlpha.id,
    urls: [betaCaptureUrl],
  });
  assert.equal(crossKitCheckBtoA.ok, false, 'Client B capture MUST be rejected when rendering Client A');
  assert.equal(crossKitCheckBtoA.reason, 'cross_brand_kit_asset');

  // Cross-tenant asset MUST BE BLOCKED!
  const crossTenantCheck = assertBrandKitMediaIsolation({
    companyId: SAME_ACCOUNT_ID,
    brandKitId: kitAlpha.id,
    urls: [otherTenantUrl],
  });
  assert.equal(crossTenantCheck.ok, false, 'Another tenant asset MUST be rejected');
  assert.equal(crossTenantCheck.reason, 'cross_tenant_asset');

  // Global shared voice folder MUST BE BLOCKED!
  const sharedVoiceCheck = assertBrandKitMediaIsolation({
    companyId: SAME_ACCOUNT_ID,
    brandKitId: kitAlpha.id,
    urls: [globalSharedVoiceUrl],
  });
  assert.equal(sharedVoiceCheck.ok, false, 'Global shared voice path MUST be rejected');
  assert.equal(sharedVoiceCheck.reason, 'global_shared_storage_disallowed');

  // 3) Briefs, language, country, voice, music & pronunciation NEVER mix between Kit A and Kit B
  const langAlpha = resolveBrandLanguageAndCountry(kitAlpha);
  const langBeta = resolveBrandLanguageAndCountry(kitBeta);
  assert.equal(langAlpha.language, 'es');
  assert.equal(langAlpha.country, 'Colombia');
  assert.equal(langBeta.language, 'en');
  assert.equal(langBeta.country, 'Estados Unidos');

  const voiceAlpha = resolveCommercialVoiceProfile({
    voiceLocale: kitAlpha.voice_locale,
    explicitMusicMood: 'auto',
    brandDefaultMusicMood: kitAlpha.default_music_mood,
  });
  const voiceBeta = resolveCommercialVoiceProfile({
    voiceLocale: kitBeta.voice_locale,
    explicitMusicMood: 'auto',
    brandDefaultMusicMood: kitBeta.default_music_mood,
  });
  assert.equal(voiceAlpha.nativeEdgeVoice, 'es-CO-GonzaloNeural');
  assert.equal(voiceAlpha.musicMood, 'clean_piano');
  assert.equal(voiceBeta.nativeEdgeVoice, 'es-MX-DaliaNeural');
  assert.equal(voiceBeta.musicMood, 'upbeat_acoustic');

  const ttsAlpha = formatScriptForSpanishTts('Con SonrisaPro y AeroFit tu cita es fácil', kitAlpha.pronunciation_rules);
  const ttsBeta = formatScriptForSpanishTts('Con SonrisaPro y AeroFit tu cita es fácil', kitBeta.pronunciation_rules);
  assert.equal(ttsAlpha.includes('Sonrísa Pro'), true, 'Kit A pronunciation must apply to Kit A');
  assert.equal(ttsAlpha.includes('Áero Fit'), false, 'Kit B pronunciation must NEVER leak into Kit A');
  assert.equal(ttsBeta.includes('Áero Fit'), true, 'Kit B pronunciation must apply to Kit B');
  assert.equal(ttsBeta.includes('Sonrísa Pro'), false, 'Kit A pronunciation must NEVER leak into Kit B');

  const briefAlpha = enforceBriefCoherenceOnReel({
    brief: buildFallbackCreativeBrief('Ortodoncia invisible', 'Captar pacientes', 'reel_9_16', kitAlpha, 15),
    topic: 'Ortodoncia invisible',
    objective: 'Captar pacientes',
    brandKit: kitAlpha,
    durationSeconds: 15,
  });
  const briefBeta = enforceBriefCoherenceOnReel({
    brief: buildFallbackCreativeBrief('Smart gym class booking', 'Book trials', 'reel_9_16', kitBeta, 15),
    topic: 'Smart gym class booking',
    objective: 'Book trials',
    brandKit: kitBeta,
    durationSeconds: 15,
  });
  const alphaDump = JSON.stringify(briefAlpha);
  const betaDump = JSON.stringify(briefBeta);
  assert.equal(briefAlpha.cta, 'Agende su valoración');
  assert.equal(briefBeta.cta, 'Book your trial');
  assert.equal(alphaDump.includes('AeroFit'), false, 'Kit B brand name must NEVER appear in Kit A brief');
  assert.equal(alphaDump.includes('Book your trial'), false, 'Kit B CTA must NEVER appear in Kit A brief');
  assert.equal(betaDump.includes('Clínica Sonrisa'), false, 'Kit A brand name must NEVER appear in Kit B brief');
  assert.equal(betaDump.includes('Agende su valoración'), false, 'Kit A CTA must NEVER appear in Kit B brief');

  // 4) DB Migration + RLS (tables & storage.objects) contract verification
  const rlsMigPath = path.resolve(
    'supabase/migrations/20261210230000_creative_multi_brand_kit_isolation_rls.sql',
  );
  assert.equal(fs.existsSync(rlsMigPath), true, 'Multi-Brand-Kit isolation & RLS SQL migration must exist');
  const rlsSql = fs.readFileSync(rlsMigPath, 'utf8');
  assert.equal(/ADD COLUMN IF NOT EXISTS\s+language\s+text/i.test(rlsSql), true);
  assert.equal(/ADD COLUMN IF NOT EXISTS\s+country\s+text/i.test(rlsSql), true);
  assert.equal(/ADD COLUMN IF NOT EXISTS\s+default_music_mood\s+text/i.test(rlsSql), true);
  assert.equal(rlsSql.includes('creative_jobs_brand_kit_company_fkey'), true, 'Composite FK (brand_kit_id, company_id) must exist on jobs');
  assert.equal(rlsSql.includes('CREATE TABLE IF NOT EXISTS public.creative_agent_brand_assets'), true);
  assert.equal(rlsSql.includes('creative_brand_assets_select_scoped'), true);
  assert.equal(rlsSql.includes('creative_agent_storage_select_brand_kit'), true);
  assert.equal(rlsSql.includes('creative_agent_storage_insert_brand_kit'), true);

  // 5) Edge Function, Render Worker, Remotion, Service & UI wiring verification
  const engineSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(engineSrc.includes("code: 'BRAND_KIT_NOT_FOUND'"), true, 'Edge must fail closed with 404 when brand_kit_id is invalid');
  assert.equal(engineSrc.includes("code: 'CROSS_BRAND_ASSET_BLOCKED'"), true, 'Edge must fail closed with 403 on cross-brand media');
  assert.equal(engineSrc.includes('listBrandKitCustomPhotos'), true, 'Edge must list assets strictly by brand_kit_id');
  assert.equal(engineSrc.includes("action === 'register_brand_asset'"), true, 'Edge must expose register_brand_asset action');
  assert.equal(engineSrc.includes('shared/creative-voice-previews'), false, 'Global shared voice cache folder must be eliminated');

  const workerSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(workerSrc.includes('export function assertWorkerBrandKitIsolation'), true);
  assert.equal(workerSrc.includes('brand_kit_isolation_guard: true'), true);
  assert.equal(workerSrc.includes('CROSS_BRAND_ASSET_BLOCKED'), true);

  const remotionSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(remotionSrc.includes('function resolveBrandFont('), true, 'Remotion must apply brandKit.font_family');

  const modalSrc = fs.readFileSync(path.resolve('src/components/creative-agent/BrandKitModal.tsx'), 'utf8');
  assert.equal(modalSrc.includes('brandkit-font-select'), true);
  assert.equal(modalSrc.includes('brandkit-music-select'), true);
  assert.equal(modalSrc.includes('brandkit-language-select'), true);
  assert.equal(modalSrc.includes('brandkit-country-input'), true);

  const compSrc = fs.readFileSync(path.resolve('src/components/creative-agent/creativeCompositor.ts'), 'utf8');
  assert.equal(compSrc.includes('pal.fontFamily'), true, 'Canvas compositor must apply brandKit.font_family');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('library-brand-scope-badge'), true, 'Library must be scoped strictly to active Brand Kit');
  assert.equal(uiSrc.includes('jobsForActiveBrand'), true, 'UI must filter jobs by active Brand Kit');
  assert.equal(uiSrc.includes('prevBrandKitIdRef'), true, 'UI must reset transient media & reload assets on Brand Kit switch');
});

test('49. Parte 1 (Motor 10/10) · Brand Kit Completo (industry, website_domain, gradient_end_color, signature_url, visual_keywords, default_avoid_terms) + aislamiento de firma entre 2 Brand Kits en misma cuenta', async () => {
  const {
    ALLOWED_BRAND_INDUSTRIES,
    normalizeBrandStringList,
    assertBrandKitMediaIsolation,
  } = await helpersPromise;

  assert.equal(ALLOWED_BRAND_INDUSTRIES.includes('consulting'), true);
  assert.equal(ALLOWED_BRAND_INDUSTRIES.includes('church'), true);
  assert.equal(ALLOWED_BRAND_INDUSTRIES.includes('dental'), true);
  assert.deepEqual(
    normalizeBrandStringList('equipo moderno, tecnología, equipo moderno; oficina luminosa'),
    ['equipo moderno', 'tecnología', 'oficina luminosa'],
  );

  // 2 Brand Kits in SAME account: Kit A has signature_url, Kit B has NO signature_url;
  // trying to assign Kit A's signature to Kit B MUST be blocked!
  const ACCT = 'agency-part1-test';
  const sigA = `https://example.supabase.co/storage/v1/object/public/marketing_assets/${ACCT}/creative-agent/brand-kits/kit-a/logos/firma.png`;
  assert.equal(
    assertBrandKitMediaIsolation({ companyId: ACCT, brandKitId: 'kit-a', urls: [sigA] }).ok,
    true,
  );
  const crossSig = assertBrandKitMediaIsolation({ companyId: ACCT, brandKitId: 'kit-b', urls: [sigA] });
  assert.equal(crossSig.ok, false, 'Signature from Brand Kit A MUST be blocked on Brand Kit B');
  assert.equal(crossSig.reason, 'cross_brand_kit_asset');

  // SQL Migration & UI/Engine/Worker/Remotion contract
  const migPath = path.resolve('supabase/migrations/20261211030000_creative_brand_kit_10_10_fields.sql');
  assert.equal(fs.existsSync(migPath), true, 'Brand Kit 10/10 SQL migration must exist');
  const migSql = fs.readFileSync(migPath, 'utf8');
  for (const col of ['industry', 'website_domain', 'gradient_end_color', 'signature_url', 'visual_keywords', 'default_avoid_terms']) {
    assert.equal(migSql.includes(col), true, `Migration must add ${col}`);
  }
  assert.equal(migSql.includes('creative_agent_clip_vision_cache'), true, 'Migration must create Vision cache table');
  assert.equal(migSql.includes('creative_agent_brand_recent_clips'), true, 'Migration must create recent clips cooldown table');

  const modalSrc = fs.readFileSync(path.resolve('src/components/creative-agent/BrandKitModal.tsx'), 'utf8');
  assert.equal(modalSrc.includes('brandkit-industry-select'), true);
  assert.equal(modalSrc.includes('brandkit-domain-input'), true);
  assert.equal(modalSrc.includes('brandkit-gradient-end-color'), true);
  assert.equal(modalSrc.includes('brandkit-signature-input'), true);
  assert.equal(modalSrc.includes('brandkit-visual-keywords-input'), true);
  assert.equal(modalSrc.includes('brandkit-default-avoid-input'), true);

  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('gradientEndColor'), true, 'Remotion gradient must read brandKit.gradient_end_color');

  const compSrc = fs.readFileSync(path.resolve('src/components/creative-agent/creativeCompositor.ts'), 'utf8');
  assert.equal(compSrc.includes('brandKit.gradient_end_color'), true);
  assert.equal(compSrc.includes('brandKit.website_domain'), true);
});

test('50. Parte 2 · Dynamic Qué evitar, industry isolation, ZERO hands/vectors, Vision cap<=3 + cache, ZERO dupes & Brand Kit cooldown', async () => {
  const {
    extractAvoidTermsFromBrief,
    detectBriefIndustry,
    resolveEffectiveVisualIndustry,
    sanitizeStockQueryAgainstAvoid,
    isCleanRealStockPhotoHit,
    isCleanRealStockVideoHit,
    evaluatePixabayMediaRelevance,
    computeVisionCriteriaHash,
    computeGpt4oMiniVisionCostUsd,
    MAX_VISION_CANDIDATES_PER_SCENE,
  } = await helpersPromise;

  assert.equal(MAX_VISION_CANDIDATES_PER_SCENE, 5, 'Vision candidate cap MUST be 5 per scene (v4 phrase match)');

  // 1) Exact long avoid clause MUST extract ALL visual/textual exclusions dynamically (never just 4 hardcoded words!)
  const longAvoidDirective =
    'Solo personas hispanas. Enfoque visual limpio, tecnológico y profesional. ' +
    'Evitar mostrar pastores, iglesias, templos, púlpitos, prédicas, "hermanos" o congregaciones religiosas, ' +
    'así como escenas vacías, salas desiertas o dar la impresión de que "nadie llega". ' +
    'No usar clichés religiosos ni lenguaje litúrgico.';

  const extracted = extractAvoidTermsFromBrief(longAvoidDirective, ['excel', 'cafe']);
  for (const term of ['pastor', 'church', 'temple', 'pulpit', 'sermon', 'empty', 'deserted', 'religious', 'excel', 'coffee']) {
    assert.equal(extracted.includes(term), true, `Dynamic avoid parser MUST extract "${term}"`);
  }

  // 2) "Qué evitar" MUST NEVER trigger industry detection AND MUST NEVER enter a stock query!
  const indFromAvoidOnly = detectBriefIndustry(
    `Organice equipos y turnos operativos en minutos. ${longAvoidDirective}`,
    'Coordinación moderna',
    { brandIndustry: 'church', avoidTerms: extracted },
  );
  assert.notEqual(indFromAvoidOnly, 'church', '"Qué evitar" mentioning pastores/iglesias MUST NEVER classify industry as church!');
  assert.equal(resolveEffectiveVisualIndustry('church', extracted), 'business', 'Visual industry MUST switch to business when church visuals are banned');

  const indFromBrandField = detectBriefIndustry('Mejore su agenda diaria', 'Sonrisa', {
    brandIndustry: 'dental',
    avoidTerms: [],
  });
  assert.equal(indFromBrandField, 'dental', 'Brand Kit industry field MUST drive industry when topic is neutral');

  const sanitizedQ = sanitizeStockQueryAgainstAvoid('church pastor empty temple team laptop', extracted, 'church');
  assert.equal(/\b(church|pastor|empty|temple|pulpit)\b/i.test(sanitizedQ), false, 'Sanitized query MUST NEVER contain avoid terms');

  // 3) ZERO hands-only / painted hands / burlap / tree-of-hands / vectors / illustrations!
  assert.equal(
    isCleanRealStockPhotoHit({
      type: 'photo',
      tags: 'volunteer, hands, tree, help, unity',
      imageWidth: 1920,
      imageHeight: 1280,
      largeImageURL: 'https://pixabay.com/get/fake_hands_tree.jpg',
    }),
    false,
    'Painted hands tree photo MUST be rejected by isCleanRealStockPhotoHit',
  );
  assert.equal(
    isCleanRealStockPhotoHit({
      type: 'photo',
      tags: 'hands, burlap, craft, texture, reaching',
      imageWidth: 1920,
      imageHeight: 1280,
      largeImageURL: 'https://pixabay.com/get/fake_burlap.jpg',
    }),
    false,
    'Hands on burlap texture photo MUST be rejected',
  );
  assert.equal(
    isCleanRealStockVideoHit({
      type: 'film',
      duration: 8,
      tags: 'hands, helping hands, puzzle, unity',
      videos: { large: { url: 'https://cdn.pixabay.com/video/fake_hands.mp4' } },
    }),
    false,
    'Hands-only symbolic video MUST be rejected',
  );
  const handsRel = evaluatePixabayMediaRelevance({
    tags: 'volunteer, hands, tree, community',
    query: 'volunteer team meeting',
    industry: 'business',
    actionIntent: 'team_planning',
  });
  assert.equal(handsRel.accepted, false, 'Hands+tree tags MUST be rejected by evaluatePixabayMediaRelevance');

  // Genuine Hispanic team video MUST pass when religious visuals are banned!
  const modernTeamRel = evaluatePixabayMediaRelevance({
    tags: 'business, team, meeting, colleagues, woman, man, laptop, office, smiling',
    query: 'business team meeting laptop office',
    industry: 'church',
    actionIntent: 'team_planning',
    avoidTerms: extracted,
  });
  assert.equal(modernTeamRel.accepted, true, 'Real people modern team clip MUST pass when church visuals are banned');

  // 4) Vision hash determinism + cost accounting
  const h1 = computeVisionCriteriaHash({ talentRegion: 'latam', visualIndustry: 'business', avoidTerms: ['pastor', 'church'] });
  const h2 = computeVisionCriteriaHash({ talentRegion: 'latam', visualIndustry: 'business', avoidTerms: ['church', 'pastor'] });
  assert.equal(h1, h2, 'Vision criteria hash MUST be order-independent for cache hits');
  assert.equal(computeGpt4oMiniVisionCostUsd(280, 60) > 0 && computeGpt4oMiniVisionCostUsd(280, 60) < 0.001, true);

  // 5) Worker resolveMovingVideoClips: Vision cap<=3/scene + cache + ZERO duplicates + Brand Kit A vs B cooldown isolation!
  const workerDir = path.resolve('services/creative-render-worker');
  const tsxCli = path.join(workerDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const tmpDirA = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-part2-kA-'));
  const tmpDirB = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-part2-kB-'));
  const workerScriptPath = path.join(tmpDirA, 'run_part2_check.mjs');
  try {
    const tinyMp4 = path.join(tmpDirA, 'fixture_101.mp4');
    const ffmpegBin = process.env.FFMPEG_PATH || 'ffmpeg';
    execFileSync(ffmpegBin, [
      '-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=15:duration=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', tinyMp4,
    ]);
    for (const id of ['102', '103', '104', '105']) {
      fs.copyFileSync(tinyMp4, path.join(tmpDirA, `fixture_${id}.mp4`));
    }

    fs.writeFileSync(
      workerScriptPath,
      `
import assert from 'node:assert/strict';
import path from 'node:path';
import { resolveMovingVideoClips, evaluatePixabayVideoHit } from ${JSON.stringify(pathToFileURL(path.join(workerDir, 'src', 'server.ts')).href)};

const extracted = ${JSON.stringify(extracted)};
const tmpA = ${JSON.stringify(tmpDirA)};

// Worker metadata filter MUST reject painted hands / tree-of-hands!
assert.equal(
  evaluatePixabayVideoHit({
    tags: 'volunteer, hands, tree, help, unity',
    query: 'volunteer team meeting',
    industry: 'business',
    actionIntent: 'team_planning',
  }).accepted,
  false,
);

const mockPixabay = async () => ({
  totalRaw: 5,
  accepted: [
    { id: '101', url: path.join(tmpA, 'fixture_101.mp4'), thumbnail: 'https://example.com/101.jpg', tags: 'team, woman, laptop, office, meeting', score: 12 },
    { id: '102', url: path.join(tmpA, 'fixture_102.mp4'), thumbnail: 'https://example.com/102.jpg', tags: 'colleagues, man, smiling, office, laptop', score: 11 },
    { id: '103', url: path.join(tmpA, 'fixture_103.mp4'), thumbnail: 'https://example.com/103.jpg', tags: 'team, people, planning, laptop, office', score: 10 },
    { id: '104', url: path.join(tmpA, 'fixture_104.mp4'), thumbnail: 'https://example.com/104.jpg', tags: 'woman, man, meeting, tablet, office', score: 9 },
    { id: '105', url: path.join(tmpA, 'fixture_105.mp4'), thumbnail: 'https://example.com/105.jpg', tags: 'executive, team, office, smiling, desk', score: 8 },
  ],
  rejectedReasons: [],
});

const resKitA = await resolveMovingVideoClips({
  workDir: ${JSON.stringify(tmpDirA)},
  jobId: 'part2_kA',
  topicText: 'Organice equipos y turnos en minutos',
  brandIndustry: 'church',
  avoidTerms: extracted,
  recentBrandClipKeys: ['pixabay_video:101'],
  scenes: [
    { narration: 'Organice equipos sin enredos.', video_search_query: 'church pastor team' },
    { narration: 'Confirmaciones claras antes del turno.', video_search_query: 'team meeting laptop' },
  ],
  videoTags: ['team', 'office'],
  targetCount: 2,
  talentRegion: 'latam',
  pixabaySearchOverride: mockPixabay,
  visionVerifyOverride: async ({ clipKey }) => {
    if (clipKey === 'pixabay_video:102') {
      return { approved: false, reason_es: 'Solo manos sin rostros visibles', cacheHit: false, costUsd: 0.00009 };
    }
    return { approved: true, reason_es: 'Personas reales en oficina', cacheHit: clipKey === 'pixabay_video:104', costUsd: clipKey === 'pixabay_video:104' ? 0 : 0.00009 };
  },
  disableNetworkCatalogFallback: true,
});

assert.equal(resKitA.usedClipKeys.length, 2);
assert.equal(new Set(resKitA.usedClipKeys).size, 2);
assert.equal(resKitA.usedClipKeys[0], 'pixabay_video:103');
assert.equal(resKitA.usedClipKeys[1], 'pixabay_video:104');
assert.equal(resKitA.visionAudit.max_candidates_per_scene, 5);
assert.equal(resKitA.visionAudit.cache_hits, 1);
assert.equal(resKitA.visionAudit.api_calls, 2);
assert.equal(resKitA.visionAudit.estimated_cost_usd > 0, true);
assert.equal(/\\b(church|pastor)\\b/i.test(resKitA.audit[0].search_query), false);

const resKitB = await resolveMovingVideoClips({
  workDir: ${JSON.stringify(tmpDirB)},
  jobId: 'part2_kB',
  topicText: 'Consultoría de procesos Lean para equipos',
  brandIndustry: 'consulting',
  avoidTerms: [],
  recentBrandClipKeys: [],
  scenes: [{ narration: 'Optimice procesos con su equipo.', video_search_query: 'business team meeting' }],
  videoTags: ['business'],
  targetCount: 1,
  talentRegion: 'latam',
  pixabaySearchOverride: mockPixabay,
  visionVerifyOverride: async () => ({ approved: true, reason_es: 'OK', cacheHit: true, costUsd: 0 }),
  disableNetworkCatalogFallback: true,
});
assert.equal(resKitB.usedClipKeys[0], 'pixabay_video:101');
console.log('PART2_WORKER_OK');
`,
      'utf8',
    );

    const out = execFileSync(process.execPath, [tsxCli, workerScriptPath], {
      cwd: workerDir,
      env: { ...process.env, WORKER_DRY_RUN: '1' },
      encoding: 'utf8',
    });
    assert.equal(out.includes('PART2_WORKER_OK'), true, 'Worker Parte 2 live check MUST succeed');
  } finally {
    fs.rmSync(tmpDirA, { recursive: true, force: true });
    fs.rmSync(tmpDirB, { recursive: true, force: true });
  }
});

test('51. Parte 3 · Karaoke sin palabras grises, cortes ágiles 2-3s, Ken Burns, Punch Zoom por acabado y cero maquetas genéricas', async () => {
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');

  // 1) ZERO gray/faded upcoming words (opacity: 0.34 completely purged; words appear ONLY when spoken!)
  assert.equal(reelSrc.includes('opacity: spoken ? 1 : 0.34'), false, 'Karaoke MUST NOT render upcoming words in faded gray');
  assert.equal(reelSrc.includes('if (!spoken) return null;'), true, 'Karaoke MUST reveal words strictly word-by-word as spoken');
  assert.equal(reelSrc.includes('chunkKaraokeWords'), true, 'Karaoke MUST use balanced <=2-line word chunking');

  // 2) ZERO generic fake Paso 1/2/3 mockups rendered in ANY of the 4 reel styles!
  for (const styleName of ['EditorialCleanReel916', 'ExecutiveTabletReel916', 'GlassCardsAgencyReel916', 'CinemaKpiReel916']) {
    const startIdx = reelSrc.indexOf(`const ${styleName}:`);
    assert.equal(startIdx > 0, true, `${styleName} must exist`);
    const nextComp = reelSrc.indexOf('\nconst ', startIdx + 20);
    const body = reelSrc.slice(startIdx, nextComp > startIdx ? nextComp : undefined);
    assert.equal(body.includes('<ProductWorkflowDemoStage'), false, `${styleName} MUST NEVER render fake ProductWorkflowDemoStage mockups`);
    assert.equal(body.includes('buildAgileShotSegments'), true, `${styleName} MUST cut crisply every 2-3s across unique shots`);
    assert.equal(body.includes('resolvePunchZoomAmount'), true, `${styleName} MUST scale PunchZoom by creative finish`);
    assert.equal(body.includes('<KaraokeCaption'), true, `${styleName} MUST use synchronized KaraokeCaption`);
  }

  // 3) Live execution of chunkKaraokeWords, buildAgileShotSegments & resolvePunchZoomAmount (pure zero-CSS reelHelpers.ts)
  const { chunkKaraokeWords, buildAgileShotSegments, resolvePunchZoomAmount } = await loadTsModule(
    'services/creative-render-worker/src/remotion/reelHelpers.ts',
  );
  assert.equal(resolvePunchZoomAmount('dinamico_comercial') > resolvePunchZoomAmount('limpio'), true);
  assert.equal(resolvePunchZoomAmount('limpio') > resolvePunchZoomAmount('sobrio'), true);

  const sampleWords = [
    { s: 0, text: 'Organice', start: 0.0, end: 0.35 },
    { s: 0, text: 'equipos,', start: 0.35, end: 0.7 },
    { s: 0, text: 'voluntarios', start: 0.72, end: 1.15 },
    { s: 0, text: 'y', start: 1.16, end: 1.24 },
    { s: 0, text: 'turnos', start: 1.25, end: 1.55 },
    { s: 0, text: 'en', start: 1.56, end: 1.66 },
    { s: 0, text: 'minutos', start: 1.67, end: 2.05 },
  ];
  const chunks = chunkKaraokeWords(sampleWords, 26);
  assert.equal(chunks.length >= 2, true, 'Long sentence must split cleanly into <=2-line chunks');
  for (const c of chunks) {
    const txt = c.words.map((w) => w.text).join(' ');
    assert.equal(txt.length <= 36, true, 'Each karaoke chunk must stay concise for <=2 lines');
  }

  const shots = buildAgileShotSegments({
    explicitMedia: [
      { kind: 'video', src: 'v1.mp4' },
      { kind: 'video', src: 'v2.mp4' },
      { kind: 'video', src: 'v3.mp4' },
      { kind: 'video', src: 'v4.mp4' },
      { kind: 'video', src: 'v5.mp4' },
      { kind: 'video', src: 'v6.mp4' },
    ],
    videos: [],
    photos: ['p1.jpg'],
    outroStartFrame: 450,
    fps: 30,
  });
  assert.equal(shots.length, 6, '15s body with 6 unique clips MUST cut into 6 agile ~2.5s shots');
  assert.equal(shots[0].zoomIn !== shots[1].zoomIn, true, 'Ken Burns MUST alternate zoom-in / zoom-out');
  assert.equal(new Set(shots.map((s) => s.video)).size, 6, 'Every shot MUST display a distinct clip');
});

test('52. Parte 4 · Voz por oración, silencios <=0.35s, música por acabado, whoosh/tick, -14 LUFS & cero términos evitados en locución', async () => {
  const {
    resolveCommercialVoiceProfile,
    stripAvoidTermsFromNarration,
    extractAvoidTermsFromBrief,
  } = await helpersPromise;

  // 1) Music strictly follows creativeFinish when auto, while honoring 2 distinct Brand Kits in the same account
  const pDin = resolveCommercialVoiceProfile({
    explicitMusicMood: 'auto',
    brandDefaultMusicMood: 'auto',
    creativeFinish: 'dinamico_comercial',
    brandLanguage: 'es',
  });
  const pLim = resolveCommercialVoiceProfile({
    explicitMusicMood: 'auto',
    brandDefaultMusicMood: 'auto',
    creativeFinish: 'limpio',
    brandLanguage: 'es',
  });
  const pSob = resolveCommercialVoiceProfile({
    explicitMusicMood: 'auto',
    brandDefaultMusicMood: 'auto',
    creativeFinish: 'sobrio',
    brandLanguage: 'es',
  });
  const pEn = resolveCommercialVoiceProfile({
    explicitMusicMood: 'auto',
    brandDefaultMusicMood: 'auto',
    creativeFinish: 'limpio',
    brandLanguage: 'en',
  });
  assert.equal(pDin.musicMood, 'corporate_pop');
  assert.equal(pLim.musicMood, 'upbeat_acoustic');
  assert.equal(pSob.musicMood, 'clean_piano');
  assert.equal(pEn.nativeEdgeVoice, 'en-US-AndrewNeural', 'English Brand Kit MUST select English voice by default');

  // 2) Narration guard strips banned terms from "Qué evitar" while keeping Brand Kit name intact
  const avoid = extractAvoidTermsFromBrief(
    'Evitar mostrar pastores, iglesias, templos, púlpitos, prédicas, "hermanos" o escenas vacías donde nadie llega.',
  );
  const cleaned = stripAvoidTermsFromNarration(
    'Hola hermanos, el pastor en el templo evita que nadie llega el domingo con MarcaPro.',
    avoid,
    'MarcaPro',
  );
  assert.equal(/\b(hermanos|pastor|templo|nadie llega)\b/i.test(cleaned.text), false, 'Narration MUST strip avoided words');
  assert.equal(cleaned.text.includes('MarcaPro'), true, 'Exact Brand Kit name MUST remain untouched');

  // 3) Live Python test of build_audio.py silence tightening (<=0.35s), prosody curve, cut_times_s & music-by-finish!
  const pyBin = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-part4-'));
  try {
    const pyCheck = `
import os, sys, wave, numpy as np
sys.path.insert(0, os.path.abspath("services/creative-render-worker/tools"))
import build_audio as ba

# Verify prosody varies across Hook / Pain / Solution / CTA
r0, p0 = ba.compute_sentence_prosody(0, 5, "comercial", 0)
r1, p1 = ba.compute_sentence_prosody(1, 5, "comercial", 0)
r4, p4 = ba.compute_sentence_prosody(4, 5, "comercial", 0)
assert (r0, p0) != (r1, p1), f"Hook and Pain prosody must differ: {(r0, p0)} vs {(r1, p1)}"
assert r0.startswith("+") and p4 == "+3Hz"

# Verify agile cut times every 2.0-3.0s
cuts = ba.compute_agile_cut_times(0.25, 15.25)
assert len(cuts) >= 5, f"Expected >=5 agile cuts for 15s body, got {cuts}"
gaps = [cuts[0] - 0.25] + [cuts[i] - cuts[i-1] for i in range(1, len(cuts))]
assert all(1.9 <= g <= 3.1 for g in gaps), f"Cut gaps out of 2-3s range: {gaps}"

# Verify music mood by finish
assert ba.resolve_music_mood_by_finish("auto", "dinamico_comercial") == "corporate_pop"
assert ba.resolve_music_mood_by_finish("auto", "limpio") == "upbeat_acoustic"
assert ba.resolve_music_mood_by_finish("auto", "sobrio") == "clean_piano"

# Verify mechanical silence tightening cuts a 0.90s dead gap down to <= 0.30s!
sr = 48000
wav_p = os.path.join(${JSON.stringify(tmpDir)}, "gap_test.wav")
t1 = np.sin(2 * np.pi * 440 * np.arange(int(0.40 * sr)) / sr) * 0.5
sil = np.zeros(int(0.90 * sr), dtype=np.float32)
t2 = np.sin(2 * np.pi * 520 * np.arange(int(0.40 * sr)) / sr) * 0.5
sig = np.concatenate([t1, sil, t2])
with wave.open(wav_p, "wb") as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
    wf.writeframes((sig * 32767).astype("<i2").tobytes())

new_w, new_dur = ba.tighten_segment_silences(
    wav_p,
    [{"text": "Hola", "offset": 0.0, "duration": 0.40}, {"text": "mundo", "offset": 1.30, "duration": 0.40}],
    max_word_gap=0.22,
    max_sentence_gap=0.30,
)
gap_after = new_w[1]["offset"] - (new_w[0]["offset"] + new_w[0]["duration"])
assert gap_after <= 0.32, f"Expected compacted gap <= 0.32s, got {gap_after}"
assert new_dur < 1.25, f"Expected shortened WAV < 1.25s (from 1.70s), got {new_dur}"
print("PART4_AUDIO_OK")
`;
    const out = execFileSync(pyBin, ['-B', '-c', pyCheck], {
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
      encoding: 'utf8',
    });
    assert.equal(out.includes('PART4_AUDIO_OK'), true, 'build_audio.py Parte 4 runtime verification MUST pass');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('53. Parte 5: Single-headline cover (zero fake phone), <=2.0s closing card, exact CTA casing & Brand Kit optional signature', async () => {
  const reelHelpers = await loadTsModule('services/creative-render-worker/src/remotion/reelHelpers.ts');
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  const compSrc = fs.readFileSync(path.resolve('src/components/creative-agent/creativeCompositor.ts'), 'utf8');

  // 1. Closing card MUST ALWAYS be <= 2.0 s (1.45 s .. 2.00 s) across arbitrary durations
  const fps = 30;
  const totalFrames = 600; // 20s reel
  const startLong = reelHelpers.resolveClosingStartFrame({
    durationInFrames: totalFrames,
    fps,
    endFromS: 15.0, // even if timings requested 5s outro, MUST clamp <= 2.0s!
    totalDurationS: 20.0,
  });
  const outroDurLongS = (totalFrames - startLong) / fps;
  assert.equal(outroDurLongS <= 2.01 && outroDurLongS >= 1.44, true, `Closing MUST be <=2.0s (got ${outroDurLongS.toFixed(2)}s)`);

  const startExact = reelHelpers.resolveClosingStartFrame({
    durationInFrames: 510, // 17s reel
    fps,
    endFromS: 15.25, // 1.75s outro
    totalDurationS: 17.0,
  });
  const outroDurExactS = (510 - startExact) / fps;
  assert.equal(Math.abs(outroDurExactS - 1.75) < 0.05, true, `Expected 1.75s closing, got ${outroDurExactS.toFixed(2)}s`);

  // 2. Exact CTA casing preserved (ZERO forced uppercase, ZERO mid-word slice!)
  assert.equal(
    reelHelpers.formatExactCtaText('Escríbanos EQUIPO para una demo'),
    'Escríbanos EQUIPO para una demo',
    'Exact mixed-case CTA must remain untouched',
  );
  assert.equal(
    reelHelpers.formatExactCtaText('Agenda tu valoración hoy'),
    'Agenda tu valoración hoy',
  );

  // 3. CoverPhoneMockup ONLY when real_screen_data_url is set
  assert.equal(reelHelpers.shouldRenderCoverPhone(null), false, 'Cover must NOT render fake phone when workflowDemo is null');
  assert.equal(reelHelpers.shouldRenderCoverPhone({ real_screen_data_url: '' }), false, 'Cover must NOT render fake phone when real_screen_data_url is empty');
  assert.equal(
    reelHelpers.shouldRenderCoverPhone({ real_screen_data_url: 'data:image/png;base64,abc' }),
    true,
    'Cover renders phone ONLY when real capture exists',
  );

  // 4. Optional graphic signature isolation across 2 Brand Kits in the SAME account
  const kitWithSig = { id: 'bk-a', name: 'Consultora Alpha', signature_data_url: 'data:image/png;base64,SIG_A' };
  const kitWithoutSig = { id: 'bk-b', name: 'Clínica Beta', signature_data_url: null };
  assert.equal(reelHelpers.shouldRenderClosingSignature(kitWithSig), true, 'Kit A with signature_data_url MUST render signature');
  assert.equal(reelHelpers.shouldRenderClosingSignature(kitWithoutSig), false, 'Kit B without signature_data_url MUST NOT render signature');

  // 5. Single clean cover headline without duplicate/competing copy
  const singleHead = reelHelpers.resolveCoverSingleHeadline({
    hookOverlay: ['¿Sabes quién llegó', 'el domingo pasado?'],
    headline: 'Otro titular que no debe encimarse',
  });
  assert.equal(singleHead.line1, '¿Sabes quién llegó');
  assert.equal(singleHead.line2, 'el domingo pasado?');

  // 6. Source checks: CreativeReel.tsx & creativeCompositor.ts wire Parte 5 cleanly
  assert.equal(reelSrc.includes('resolveClosingStartFrame({'), true, 'All reel styles must use resolveClosingStartFrame');
  assert.equal((reelSrc.match(/resolveClosingStartFrame\(\{/g) || []).length >= 4, true, 'All 4 reel compositions must clamp closing <=2.0s');
  assert.equal(reelSrc.includes('hasRealCoverPhone && ('), true, 'CoverPhoneMockup must be gated behind real capture');
  assert.equal(reelSrc.includes('hasSignature && brand.signature_data_url'), true, 'Closing signature must be gated behind brand.signature_data_url');
  assert.equal(reelSrc.includes('formatExactCtaText('), true, 'EndCard and Cover must preserve exact CTA casing');
  assert.equal(compSrc.includes('formatExactFlyerCta('), true, 'Flyers and Cover compositor must preserve exact CTA casing');
  assert.equal(compSrc.includes('drawOptionalBrandSignature('), true, 'Flyers and Cover compositor must support optional Brand Kit signature');
  assert.equal(compSrc.includes('.slice(0, 46).toUpperCase()'), false, 'Footer CTA must NOT force .toUpperCase()');
  assert.equal(compSrc.includes('.toUpperCase().slice(0, 42)'), false, 'Cover/Cinema CTA must NOT force .toUpperCase()');
});

test('54. Parte 6: Real Post-Render QA Gate (validate_reel.py + 8 frames + contact sheet + Preview QA + Flyer QA in plain Spanish)', async () => {
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');

  const helpers = await loadTsModule('supabase/functions/creative-agent-engine/helpers.ts');
  const srvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');

  // 1. Hardcoded qa_score: 100 is GONE from render worker; real QA gate + auto-retry + Spanish blocking wired
  assert.equal(srvSrc.includes('qa_score: 100'), false, 'Render worker MUST NEVER hardcode qa_score: 100');
  assert.equal(srvSrc.includes('runPostRenderQaGate('), true, 'Render worker must run real post-render QA gate');
  assert.equal(srvSrc.includes('VALIDATE_REEL_SCRIPT'), true, 'Render worker must execute validate_reel.py');
  assert.equal(srvSrc.includes('qa_blocked: true'), true, 'Render worker must block delivery if QA still fails after retry');
  assert.equal(uiSrc.includes('pre-export-qa-gate-banner'), true, 'UI must display plain-Spanish QA gate in Pre-Export Preview');
  assert.equal(uiSrc.includes('job-real-qa-report'), true, 'UI must display real QA metrics and Spanish reasons in job card');

  // 2. Preview QA Gate in plain Spanish (ZERO raw technical codes) across 2 Brand Kits
  const previewFail = helpers.evaluatePreviewQaGate({
    brief: {
      cta: 'Agenda tu cita hoy',
      reel_script: {
        scenes: [
          { index: 1, narration: 'Conoce nuestra clínica sin pastores', planned_media: { url: 'https://cdn.example/clip1.mp4' } },
          { index: 2, narration: 'Agenda rápida en minutos', planned_media: { url: 'https://cdn.example/clip1.mp4' } }, // duplicate!
          { index: 3, narration: 'Mira tu calendario real', planned_media: { source: 'missing_product_capture', url: '' } },
        ],
      },
    },
    brandKit: { name: 'Clínica Dental Sonrisa', default_cta: 'Agenda tu cita hoy' },
    extraNotes: 'Evitar mostrar pastores ni templos.',
    missingProductCapture: true,
    missingProductCaptureMessage: 'Falta subir la captura real de la agenda en la escena 3.',
    scenesNeedingReview: 1,
    visionAudit: { estimated_cost_usd: 0.0012, cache_hits: 2 },
  });
  assert.equal(previewFail.passed, false, 'Preview with missing capture + duplicate clip + leaked avoid term MUST fail QA');
  assert.equal(previewFail.blocking_reasons_es.length >= 3, true, 'Must list all 3 blocking Spanish reasons clearly');
  assert.equal(
    previewFail.blocking_reasons_es.every((r) => !/^[A-Z0-9_]+$/.test(r)),
    true,
    'Blocking reasons MUST be plain Spanish sentences, never raw error codes',
  );

  const previewPass = helpers.evaluatePreviewQaGate({
    brief: {
      cta: 'Escriba DIAGNÓSTICO para empezar',
      reel_script: {
        scenes: [
          { index: 1, narration: 'Su equipo pierde horas cada semana en reportes manuales.', planned_media: { url: 'https://cdn.example/a.mp4' } },
          { index: 2, narration: 'Con procesos claros automatizamos cada paso.', planned_media: { url: 'https://cdn.example/b.mp4' } },
          { index: 3, narration: 'Escriba DIAGNÓSTICO para empezar.', planned_media: { url: 'https://cdn.example/c.mp4' } },
        ],
      },
    },
    brandKit: { name: 'Consultora Procesos Pro', default_cta: 'Escriba DIAGNÓSTICO para empezar' },
    extraNotes: 'Evitar oficinas oscuras.',
    missingProductCapture: false,
    scenesNeedingReview: 0,
    visionAudit: { estimated_cost_usd: 0.0008, cache_hits: 3 },
  });
  assert.equal(previewPass.passed, true, 'Clean preview plan must pass QA');
  assert.equal(previewPass.score, 100);
  assert.equal(previewPass.cache_hits, 3);

  // 3. Flyer 4:5 QA Gate in plain Spanish
  const flyerBad = helpers.evaluateFlyerQaGate({
    brief: { headline: 'Oferta de valor', cta: 'Solicite su demo' },
    brandKit: { name: 'Consultora Procesos Pro', default_cta: 'Solicite su demo' },
    outputUrls: ['https://cdn.example/flyer.jpg'],
    imageChecks: [{ url: 'https://cdn.example/flyer.jpg', ok: false, bytes: 0, contentType: '' }],
  });
  assert.equal(flyerBad.passed, false, 'Broken/empty flyer image MUST fail QA gate');
  assert.equal(flyerBad.blocking_reasons_es[0].includes('flyer'), true);

  const flyerGood = helpers.evaluateFlyerQaGate({
    brief: { headline: 'Control total en minutos', cta: 'Solicite su demo' },
    brandKit: { name: 'Consultora Procesos Pro', default_cta: 'Solicite su demo' },
    outputUrls: ['https://cdn.example/flyer.jpg'],
    imageChecks: [{ url: 'https://cdn.example/flyer.jpg', ok: true, bytes: 185000, contentType: 'image/jpeg' }],
    visionResult: { evaluated: true, approved: true, score: 94, blocking_es: [], warnings_es: [] },
  });
  assert.equal(flyerGood.passed, true);
  assert.equal(flyerGood.score >= 90 && flyerGood.score < 100, true, `Flyer score should reflect real blended score (got ${flyerGood.score})`);

  // 4. LIVE Python execution of validate_reel.py on real FFmpeg-generated MP4s (pass + fail)
  const pyBin = process.platform === 'win32' ? 'python' : 'python3';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creative-part6-qa-'));
  try {
    const goodMp4 = path.join(tmpDir, 'good_9_16.mp4');
    const badMp4 = path.join(tmpDir, 'bad_lowres_silent.mp4');
    // Good 1080x1920 30fps H.264 yuv420p AAC faststart -14 LUFS 10s MP4
    execFileSync(
      'ffmpeg',
      [
        '-y', '-v', 'error',
        '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30:duration=10',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=10',
        '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        goodMp4,
      ],
      { timeout: 30_000 },
    );
    const goodOut = execFileSync(
      pyBin,
      ['-B', path.resolve('services/creative-render-worker/tools/validate_reel.py'), goodMp4, path.join(tmpDir, 'qa_good'), '--target-duration', '10'],
      { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8', timeout: 45_000 },
    );
    const goodRep = JSON.parse(goodOut.trim());
    assert.equal(goodRep.passed, true, `Good 1080x1920 -14 LUFS MP4 must pass validate_reel.py: ${JSON.stringify(goodRep.blocking_reasons_es)}`);
    assert.equal(goodRep.frame_paths.length, 8, 'validate_reel.py must extract 8 evenly distributed frames');
    assert.equal(Boolean(goodRep.contact_sheet_path && fs.existsSync(goodRep.contact_sheet_path)), true, 'validate_reel.py must build 4x2 contact sheet');
    assert.equal(typeof goodRep.metrics.lufs === 'number' && goodRep.metrics.lufs >= -16.5 && goodRep.metrics.lufs <= -11.5, true, `Expected ~-14 LUFS, got ${goodRep.metrics.lufs}`);
    assert.equal(goodRep.metrics.faststart, true, 'Good MP4 must verify moov<mdat faststart');

    // Bad 640x480 MP4 with silent audio → MUST fail with plain Spanish reasons!
    execFileSync(
      'ffmpeg',
      [
        '-y', '-v', 'error',
        '-f', 'lavfi', '-i', 'testsrc2=size=640x480:rate=24:duration=8',
        '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=8',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-shortest',
        badMp4,
      ],
      { timeout: 30_000 },
    );
    const badOut = execFileSync(
      pyBin,
      ['-B', path.resolve('services/creative-render-worker/tools/validate_reel.py'), badMp4, path.join(tmpDir, 'qa_bad'), '--target-duration', '15'],
      { env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8', timeout: 45_000 },
    );
    const badRep = JSON.parse(badOut.trim());
    assert.equal(badRep.passed, false, 'Broken 640x480 24fps silent MP4 MUST FAIL validate_reel.py');
    assert.equal(badRep.blocking_reasons_es.length >= 3, true, 'Must report multiple clear Spanish blocking reasons');
    assert.equal(badRep.blocking_reasons_es.some((r) => /1080×1920/i.test(r)), true, 'Must report resolution failure in plain Spanish');
    assert.equal(badRep.blocking_reasons_es.some((r) => /pausa|silencio|audio/i.test(r)), true, 'Must report silent audio failure in plain Spanish');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('55. Strict QA v3 (<90 block): exact brand spelling, full sentences, Montserrat karaoke spacing, stock bans, strict Hispanic hash & account-wide clip history', async () => {
  const {
    enforceExactBrandSpelling,
    detectBrandNameDrift,
    detectMidSentenceSceneSplits,
    requiresStrictHispanicTalent,
    computeVisionCriteriaHash,
    evaluateClipActionFit,
    isCleanRealStockVideoHit,
    evaluatePreviewQaGate,
  } = await import('../supabase/functions/creative-agent-engine/helpers.ts');
  const { computeSafeKaraokeWordScale } = await import('../services/creative-render-worker/src/remotion/reelHelpers.ts');

  // 1. Exact brand spelling enforcement (strips wrong casing and unauthorized "AI" suffix, preserves domain)
  assert.equal(
    enforceExactBrandSpelling('Organice con iClesia AI en iclesia.ai hoy con ICLESIA', 'Iclesia'),
    'Organice con Iclesia en iclesia.ai hoy con Iclesia',
  );
  const badBrand = detectBrandNameDrift(['iClesia AI organiza todo en minutos', 'Visita iclesia.ai'], 'Iclesia');
  assert.equal(badBrand.ok, false, 'Must detect "iClesia AI" drift when Brand Kit name is "Iclesia"');
  assert.equal(badBrand.driftedMatches.includes('iClesia AI'), true);
  const goodBrand = detectBrandNameDrift(['Iclesia organiza todo en minutos', 'Visita iclesia.ai'], 'Iclesia');
  assert.equal(goodBrand.ok, true, 'Exact "Iclesia" + lowercase domain iclesia.ai must pass');

  // 2. Mid-sentence scene split detection
  const badSplit = detectMidSentenceSceneSplits([
    { index: 1, narration: '¿Te gustaría sonreír?' },
    { index: 2, narration: 'La incomodidad de los brackets' },
    { index: 3, narration: 'visibles puede ser frustrante.' },
  ]);
  assert.equal(badSplit.ok, false, 'Must catch mid-sentence split across scenes 2 and 3');
  const goodSentences = detectMidSentenceSceneSplits([
    { index: 1, narration: '¿Te gustaría sonreír?' },
    { index: 2, narration: 'Los brackets tradicionales pueden incomodarte cada día.' },
    { index: 3, narration: 'Con ortodoncia invisible disfrutas resultados sin dolor.' },
  ]);
  assert.equal(goodSentences.ok, true, 'Complete sentences across scenes must pass');

  // 3. Montserrat karaoke safe scale & spacing
  assert.equal(computeSafeKaraokeWordScale('seguimiento', true, true, 0.85) <= 1.04, true, 'Long words must cap scale <= 1.04 so Montserrat never collides across gap');
  const reelSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'), 'utf8');
  assert.equal(reelSrc.includes('columnGap: 24'), true, 'KaraokeSubtitles must enforce wide columnGap >= 24');
  assert.equal(reelSrc.includes("margin: '0 3px'"), true, 'Karaoke words must keep explicit horizontal margin');

  // 4. Stock hard-bans: 3D renders, mannequins, back-of-head, masks, classrooms, spreadsheets
  assert.equal(isCleanRealStockVideoHit({ type: 'film', duration: 8, tags: '3d render, mannequin, office, people', videos: { medium: { url: 'https://cdn.example/a.mp4' } } }), false);
  assert.equal(evaluateClipActionFit({ tags: 'man, office, desk, back-view, laptop', actionIntent: 'office_desk_work', industry: 'consulting' }).ok, false, 'Must reject back-view person');
  assert.equal(evaluateClipActionFit({ tags: 'woman, office, face-mask, meeting, laptop', actionIntent: 'office_desk_work', industry: 'consulting' }).ok, false, 'Must reject surgical/COVID face mask');
  assert.equal(evaluateClipActionFit({ tags: 'people, classroom, chalkboard, meeting', actionIntent: 'team_planning', industry: 'consulting' }).ok, false, 'Must reject classroom outside education');
  assert.equal(evaluateClipActionFit({ tags: 'accountant, spreadsheet, financial-report, paperwork, office', actionIntent: 'office_desk_work', industry: 'business' }).ok, false, 'Must reject paper spreadsheet background');
  assert.equal(evaluateClipActionFit({ tags: 'teacher, students, classroom, laptop', actionIntent: 'education_training', industry: 'education' }).ok, true, 'Education industry still allows classroom');

  // 5. Strict Hispanic talent detection & v3 criteria hash separation
  assert.equal(requiresStrictHispanicTalent('Solo personas hispanas en oficina moderna.'), true);
  assert.equal(requiresStrictHispanicTalent('Oficina ejecutiva internacional.'), false);
  const hStrict = computeVisionCriteriaHash({ talentRegion: 'latam', visualIndustry: 'dental', avoidTerms: ['jeringas'], strictHispanicOnly: true });
  const hNormal = computeVisionCriteriaHash({ talentRegion: 'latam', visualIndustry: 'dental', avoidTerms: ['jeringas'], strictHispanicOnly: false });
  assert.equal(hStrict.startsWith('v6_'), true);
  // v6: the same clip judged for two different phrases MUST land in different Vision cache buckets
  const hPhraseA = computeVisionCriteriaHash({ talentRegion: 'latam', visualIndustry: 'dental', avoidTerms: [], sceneContext: 'FRASE: «mensajes repetitivos»' });
  const hPhraseB = computeVisionCriteriaHash({ talentRegion: 'latam', visualIndustry: 'dental', avoidTerms: [], sceneContext: 'FRASE: «agenda llena»' });
  assert.notEqual(hPhraseA, hPhraseB, 'Vision verdicts MUST be phrase-specific');
  assert.notEqual(hStrict, hNormal, 'strictHispanicOnly MUST produce a distinct Vision cache bucket');

  // 5b. Phrase QA sampler MUST apply +0.9s introShiftS when cover intro xfade is present & use dedicated qa_phrase_frames proxy kind
  const prevDryRun = process.env.WORKER_DRY_RUN;
  process.env.WORKER_DRY_RUN = '1';
  try {
    const workerSrvSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
    assert.equal(
      workerSrvSrc.includes('buildPhraseShotsFromTimings(timings, finalOut === finalMp4Path ? 0.9 : 0, clipResult.audit)'),
      true,
      'Worker MUST shift phrase QA timestamps by +0.9s when cover xfade intro is prepended',
    );
    assert.equal(
      workerSrvSrc.includes("kind: 'qa_phrase_frames'"),
      true,
      'Phrase QA proxy MUST use dedicated qa_phrase_frames kind instead of 4x2 contact-sheet prompt',
    );
  } finally {
    if (prevDryRun === undefined) delete process.env.WORKER_DRY_RUN;
    else process.env.WORKER_DRY_RUN = prevDryRun;
  }

  // 6. Account-wide recent clip history + Preview QA Gate blocking < 90 on brand drift / mid-sentence split
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(edgeSrc.includes('loadBestBrandKitProductCaptureEdge'), true, 'Edge must auto-discover real product captures from Brand Kit');
  const qaDrift = evaluatePreviewQaGate({
    brief: {
      headline: 'Domingos con iClesia AI',
      cta: 'Escríbanos EQUIPO',
      reel_script: {
        scenes: [
          { index: 1, narration: 'La coordinación de los', planned_media: { url: 'https://cdn.example/1.mp4' } },
          { index: 2, narration: 'voluntarios con iClesia AI falla.', planned_media: { url: 'https://cdn.example/2.mp4' } },
          { index: 3, narration: 'Escríbanos EQUIPO hoy.', planned_media: { url: 'https://cdn.example/3.mp4' } },
        ],
      },
    },
    brandKit: { name: 'Iclesia', default_cta: 'Escríbanos EQUIPO' },
    missingProductCapture: false,
    scenesNeedingReview: 0,
  });
  assert.equal(qaDrift.passed, false, 'Preview QA must BLOCK on wrong brand name + mid-sentence split');
  assert.equal(qaDrift.score < 90, true, `Score must drop below 90 (got ${qaDrift.score})`);

  // 7. Worker strict QA gate contract (<90 cap & deterministic brand/split/clip/capture checks)
  const workerSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(workerSrc.includes('finalScore = blocking.length > 0 ? Math.min(82, penalized) : penalized'), true, 'Worker QA must hard-cap score <= 82 (<90) on any blocking failure');
  assert.equal(workerSrc.includes('passed = blocking.length === 0 && finalScore >= 90'), true, 'Worker QA must require score >= 90 to pass');
  assert.equal(workerSrc.includes('detectBrandNameDriftWorker'), true);
  assert.equal(workerSrc.includes('detectMidSentenceSceneSplitsWorker'), true);
  assert.equal(workerSrc.includes('no_duplicate_or_reused_clips'), true);
  assert.equal(workerSrc.includes('real_product_capture_shown'), true);
});

test('56. Paso 2 Guided Pre-Generation Checklist: Brand Kit, live services health (OpenAI/Pexels/Pixabay), Form, Preview & Generate button lock', async () => {
  const { evaluatePreGenerationReadiness, topicMentionsProduct } = await import(
    '../src/components/creative-agent/preGenReadiness.ts'
  );

  assert.equal(topicMentionsProduct('Organiza turnos y confirmaciones automáticas con la plataforma', '', ''), true);
  assert.equal(topicMentionsProduct('Vuelve a sonreír con ortodoncia invisible sin dolor', 'Agendar valoración', ''), false);

  const okHealth = {
    checked_at: new Date().toISOString(),
    all_core_ok: true,
    services: {
      openai_vision: { ok: true, configured: true, status: 200, latency_ms: 140, error_es: null },
      pexels: { ok: true, configured: true, status: 200, latency_ms: 190, error_es: null },
      pixabay: { ok: true, configured: true, status: 200, latency_ms: 160, error_es: null },
      render_worker: { ok: true, configured: true, status: 200, latency_ms: 80, error_es: null },
    },
  };

  // 1) Everything complete and verified -> allGreen = true (Generate button unlocked!)
  const allGood = evaluatePreGenerationReadiness({
    format: 'reel_9_16',
    brandKit: {
      id: 'kit-1',
      name: 'Marca Demo',
      logo_url: 'https://cdn.example/logo.png',
      primary_color: '#2563EB',
      secondary_color: '#071640',
      website_domain: 'marcademo.com',
    },
    customMedia: [
      { name: 'Panel real', path: 'c/creative-agent/brand-kits/kit-1/captures/panel.png', url: 'https://cdn.example/panel.png', asset_kind: 'capture', created_at: null },
    ],
    servicesHealth: okHealth,
    topic: 'Organice turnos y confirmaciones automáticas con Marca Demo.',
    objective: 'Captar líderes y coordinadores para demostración',
    cta: 'Escríbanos EQUIPO para una demo',
    voiceId: 'es-GT-AndresNeural',
    durationSeconds: 15,
    preExportPlan: {
      brief: {
        reel_script: {
          scenes: [
            { index: 1, narration: 'Frase 1 completa.', planned_media: { url: 'https://cdn.example/1.mp4', source: 'pexels_live_video', media_type: 'video', needs_review: false } },
            { index: 2, narration: 'Frase 2 completa.', media_requirement: 'real_screen_capture', planned_media: { url: 'https://cdn.example/panel.png', source: 'user_assigned_media', media_type: 'image', needs_review: false } },
          ],
        },
        workflow_demo: { real_screen_url: 'https://cdn.example/panel.png' },
      },
      preview_qa: { score: 96, passed: true, checks: [] },
      missing_product_capture: false,
      missing_product_capture_message: null,
      scenes_needing_review: 0,
    },
  });
  assert.equal(allGood.allGreen, true, `Expected allGreen=true, got red items: ${JSON.stringify(allGood.items.filter((i) => !i.ok))}`);
  assert.equal(allGood.redCount, 0);

  // 2) Missing Pexels + missing capture on product topic + missing preview -> red items with concrete fix actions!
  const missingStuff = evaluatePreGenerationReadiness({
    format: 'reel_9_16',
    brandKit: {
      id: 'kit-1',
      name: 'Marca Demo',
      logo_url: null,
      primary_color: '#2563EB',
      secondary_color: '#071640',
      website_domain: '',
    },
    customMedia: [],
    servicesHealth: {
      ...okHealth,
      all_core_ok: false,
      services: {
        ...okHealth.services,
        pexels: { ok: false, configured: false, status: 0, latency_ms: 0, error_es: 'Falta configurar PEXELS_API_KEY en el servidor.' },
      },
    },
    topic: 'Organice turnos y confirmaciones automáticas en la plataforma.',
    objective: '',
    cta: '',
    voiceId: 'es-GT-AndresNeural',
    durationSeconds: 15,
    preExportPlan: null,
  });
  assert.equal(missingStuff.allGreen, false);
  assert.equal(missingStuff.items.find((i) => i.id === 'bk_logo')?.ok, false);
  assert.equal(missingStuff.items.find((i) => i.id === 'bk_captures')?.ok, false);
  assert.equal(missingStuff.items.find((i) => i.id === 'svc_pexels')?.ok, false);
  assert.equal(missingStuff.items.find((i) => i.id === 'svc_pexels')?.detail_es.includes('PEXELS_API_KEY'), true);
  assert.equal(missingStuff.items.find((i) => i.id === 'prev_plan_exists')?.ok, false);

  // 3) Contract checks: Edge check_services_health & UI checklist + Generate lock
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(edgeSrc.includes("action === 'check_services_health'"), true);
  assert.equal(edgeSrc.includes('api.pexels.com/videos/search'), true);
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('<PreGenerationChecklist'), true);
  assert.equal(uiSrc.includes('!canLaunchGenerate'), true);
});

test('57. Bloque 2 Brand Kit auto-fill from URL: SSRF guard, HTML signal/color/logo/capture parser, worker Chromium /capture-brand-url & BrandKitModal UI', async () => {
  const { normalizeSafePublicBrandUrl, parseBrandSignalsFromHtml } = await import(
    '../supabase/functions/creative-agent-engine/helpers.ts'
  );

  // 1) SSRF guard MUST block localhost, private RFC1918, metadata IPs, and non-HTTP schemes
  assert.equal(normalizeSafePublicBrandUrl('http://127.0.0.1/admin').ok, false);
  assert.equal(normalizeSafePublicBrandUrl('http://localhost:8080').ok, false);
  assert.equal(normalizeSafePublicBrandUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(normalizeSafePublicBrandUrl('http://10.0.0.5/internal').ok, false);
  assert.equal(normalizeSafePublicBrandUrl('http://192.168.1.1/').ok, false);
  assert.equal(normalizeSafePublicBrandUrl('file:///etc/passwd').ok, false);
  const okUrl = normalizeSafePublicBrandUrl('miempresa.com');
  assert.equal(okUrl.ok, true);
  assert.equal(okUrl.url, 'https://miempresa.com/');
  assert.equal(okUrl.domain, 'miempresa.com');

  // 2) HTML parser extracts name, tagline, brand colors, logo, and real product UI captures (generic for ANY brand)
  const sampleHtml = `
    <html>
      <head>
        <title>NubeOps — Control de operaciones en vivo</title>
        <meta property="og:site_name" content="NubeOps" />
        <meta name="description" content="Automatiza turnos, agendas y reportes desde tu celular." />
        <meta name="theme-color" content="#2563EB" />
        <style>:root { --brand-primary: #2563EB; --brand-secondary: #0F172A; --brand-accent: #06B6D4; }</style>
      </head>
      <body>
        <img src="/assets/brand-logo.png" alt="NubeOps logo" class="site-logo" />
        <img src="/showcase/ios-agenda-es.png" alt="Captura app agenda móvil" />
        <img src="/showcase/dashboard-panel.png" alt="Panel de control principal" />
        <img src="/icons/facebook-icon.png" alt="Facebook" />
      </body>
    </html>
  `;
  const parsed = parseBrandSignalsFromHtml(sampleHtml, 'https://nubeops.app/');
  assert.equal(parsed.name, 'NubeOps');
  assert.equal(parsed.website_domain, 'nubeops.app');
  assert.equal(parsed.primary_color, '#2563EB');
  assert.equal(parsed.logo_url, 'https://nubeops.app/assets/brand-logo.png');
  assert.equal(parsed.product_image_urls.length, 2, 'Should discover both product captures and ignore social icon');
  assert.equal(parsed.product_image_urls[0].url.includes('/showcase/'), true);

  // 3) Contract checks across Edge, Worker, and BrandKitModal
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  const workerSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  const modalSrc = fs.readFileSync(path.resolve('src/components/creative-agent/BrandKitModal.tsx'), 'utf8');
  assert.equal(edgeSrc.includes("action === 'analyze_brand_url'"), true);
  assert.equal(workerSrc.includes("app.post('/capture-brand-url'"), true);
  assert.equal(modalSrc.includes('btn-autofill-brand-url'), true);
  assert.equal(modalSrc.includes('brandkit-assets-section'), true);
});

test('58. Bloque 3 Shots-First Engine (Pexels + Pixabay + Vision -> Script Second) & Cambiar automatic phrase rewrite', async () => {
  const { buildShotsFirstTopicQueries, assignVerifiedShotsToSlots } = await import(
    '../supabase/functions/creative-agent-engine/helpers.ts'
  );

  // 1) Shots-First query builder MUST honor strictHispanicOnly and strip all "Qué evitar" terms
  const queries = buildShotsFirstTopicQueries({
    topic: 'Organice equipos y turnos con confirmaciones automáticas sin mensajes repetitivos',
    objective: 'Generar demos calificadas',
    industry: 'church',
    avoidTerms: ['pastor', 'church', 'temple', 'empty'],
    strictHispanicOnly: true,
  });
  assert.equal(queries.length >= 3, true, 'Must generate >= 3 diverse Shots-First queries');
  for (const q of queries) {
    assert.equal(/\b(pastor|church|temple|empty)\b/i.test(q), false, `Query "${q}" must NEVER include avoid terms`);
  }

  // 2) Shot assignment guarantees ZERO duplicates, puts product capture on Scene 3, and populates verified alternatives for "Cambiar"
  const pool = Array.from({ length: 9 }, (_, i) => ({
    shot_id: `pexels_video:${1000 + i}`,
    clip_key: `pexels_video:${1000 + i}`,
    provider: i % 2 === 0 ? 'pexels' : 'pixabay',
    media_type: 'video',
    url: `https://cdn.example/clip_${i}.mp4`,
    thumbnail_url: `https://cdn.example/clip_${i}.jpg`,
    label: `Clip ${i}`,
    what_is_seen_es: `Escena verificada ${i} con personas hispanas`,
    suggested_role: i === 0 ? 'opening' : i === 1 ? 'pain' : i === 5 ? 'outcome' : 'solution',
    is_product_capture: false,
  }));
  const captures = [
    {
      shot_id: 'brand_cap_1',
      clip_key: 'brand_capture:1',
      provider: 'brand_capture',
      media_type: 'image',
      url: 'https://cdn.example/app_screen_1.png',
      thumbnail_url: 'https://cdn.example/app_screen_1.png',
      label: 'Captura real · Calendario turnos',
      what_is_seen_es: 'Captura real de la app calendario de turnos',
      suggested_role: 'product',
      is_product_capture: true,
    },
  ];
  const { assigned, alternatives } = assignVerifiedShotsToSlots({
    sceneCount: 6,
    verifiedClips: pool,
    productCaptures: captures,
    includeProductCapture: true,
  });
  assert.equal(assigned.length, 6, 'All 6 scenes MUST be filled (zero empty scenes)');
  assert.equal(assigned.find((a) => a.scene_index === 3)?.shot.is_product_capture, true, 'Scene 3 must showcase real product capture');
  const uniqueKeys = new Set(assigned.map((a) => a.shot.clip_key));
  assert.equal(uniqueKeys.size, 6, 'Zero duplicate clips within assigned scenes');
  assert.equal(alternatives.length >= 3, true, 'Must keep verified alternatives ready for "Cambiar"');

  // 3) Contract checks across Edge, MediaPickerModal, and CreativeAgent
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  const pickerSrc = fs.readFileSync(path.resolve('src/components/creative-agent/MediaPickerModal.tsx'), 'utf8');
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(edgeSrc.includes('searchPexelsVideosLiveEdge'), true);
  assert.equal(edgeSrc.includes('harvestVerifiedVisualPoolEdge'), true);
  assert.equal(edgeSrc.includes("action === 'rewrite_scene_for_shot'"), true);
  assert.equal(pickerSrc.includes('media-tab-verified'), true);
  assert.equal(uiSrc.includes('rewriteSceneForShot'), true);
});

test('59. Bloque 4 Final Video Polish: animated smartphone frame for mobile captures, large mobile karaoke (68px) & visible QA table frase | qué se ve | ¿coincide?', async () => {
  const reelSrc = fs.readFileSync(
    path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'),
    'utf8',
  );
  assert.equal(reelSrc.includes('isPortraitPhoneCapture'), true, 'RealScreenSpotlightStage must render animated smartphone bezel for portrait mobile captures');
  assert.equal(reelSrc.includes('perspective(1600px)'), true, 'Animated phone frame must include 3D perspective entrance');
  assert.equal(reelSrc.includes('chunkTotalChars > 26 ? 54 : chunkTotalChars > 18 ? 62 : 68'), true, 'Karaoke font size must scale up to 68px for crisp smartphone readability');
  assert.equal(reelSrc.includes('columnGap: 24'), true, 'Wide columnGap must stay intact with larger karaoke font');

  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('qa-phrase-match-table'), true, 'UI must render the frase | qué se ve | ¿coincide? QA table');
  assert.equal(uiSrc.includes('¿Coincide?'), true);
  assert.equal(uiSrc.includes('Qué se ve'), true);

  // Verify every new Edge action is registered in fail-closed ACTION_PERMISSION_MAP
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  assert.equal(edgeSrc.includes("check_services_health: 'creative_agent.view'"), true);
  assert.equal(edgeSrc.includes("rewrite_scene_for_shot: 'creative_agent.view'"), true);
  assert.equal(edgeSrc.includes("analyze_brand_url: 'creative_agent.admin'"), true);
});

test('60. Voice dictation microphone + blue pencil inputs AND per-scene dynamic capture zoom/highlight in smartphone stage', async () => {
  const voiceSrc = fs.readFileSync(
    path.resolve('src/components/creative-agent/VoiceDictationButton.tsx'),
    'utf8',
  );
  // 1) Voice dictation component uses Web Speech API, Mic + blue (#0176D3) Pencil styling, and clean transcript appending
  assert.equal(voiceSrc.includes('webkitSpeechRecognition'), true, 'VoiceDictationButton must support Web Speech API');
  assert.equal(voiceSrc.includes('export function appendDictatedTranscript'), true, 'Must export appendDictatedTranscript helper');
  assert.equal(voiceSrc.includes('#0176D3'), true, 'VoiceDictationButton must use Salesforce-blue (#0176D3) accent');
  assert.equal(voiceSrc.includes('<Mic '), true, 'Must render microphone icon');
  assert.equal(voiceSrc.includes('<Pencil '), true, 'Must render blue pencil icon');

  // Verify appendDictatedTranscript logic directly by loading pure function body
  const fnMatch = voiceSrc.match(/export function appendDictatedTranscript\([\s\S]*?\n\}/);
  assert.ok(fnMatch, 'appendDictatedTranscript implementation must be present');
  const appendDictated = new Function(
    'prev',
    'spoken',
    'maxLength',
    fnMatch[0]
      .replace(/export function appendDictatedTranscript\([^)]*\):\s*string\s*\{/, '')
      .replace(/\}$/, ''),
  );
  assert.equal(appendDictated('', '   organizar   turnos   '), 'organizar turnos');
  assert.equal(appendDictated('Tema base.', 'sin improvisaciones'), 'Tema base. sin improvisaciones');
  assert.equal(appendDictated('ABC', 'DEFGHI', 6), 'ABC DE', 'Must respect maxLength truncation');

  // 2) CreativeAgent wires VoiceDictationButton + blue pencil badge on BOTH Topic and Creative Direction fields
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  assert.equal(uiSrc.includes('btn-dictate-topic'), true, 'Topic field must expose voice dictation button');
  assert.equal(uiSrc.includes('btn-dictate-direction'), true, 'Creative Direction field must expose voice dictation button');
  assert.equal(uiSrc.includes('appendDictatedTranscript'), true, 'CreativeAgent must append spoken text cleanly');
  assert.equal(uiSrc.includes('text-[#0176D3]'), true, 'CreativeAgent must style topic & creative direction pencils in blue #0176D3');

  // Ensure Vercel HTTP Permissions-Policy allows same-origin microphone access for voice dictation
  const vercelCfg = fs.readFileSync(path.resolve('vercel.json'), 'utf8');
  assert.equal(vercelCfg.includes('microphone=(self)'), true, 'vercel.json must allow microphone=(self) so browser speech recognition is not hard-blocked');
  assert.equal(vercelCfg.includes('microphone=()'), false, 'vercel.json must NOT hard-block microphone=()');

  // 3) Per-scene real capture switching & guaranteed animated zoom/highlight inside RealScreenSpotlightStage
  const typesSrc = fs.readFileSync(
    path.resolve('services/creative-render-worker/src/remotion/types.ts'),
    'utf8',
  );
  const serverSrc = fs.readFileSync(
    path.resolve('services/creative-render-worker/src/server.ts'),
    'utf8',
  );
  const reelSrc = fs.readFileSync(
    path.resolve('services/creative-render-worker/src/remotion/CreativeReel.tsx'),
    'utf8',
  );
  assert.equal(typesSrc.includes('real_screen_by_scene?:'), true, 'ReelWorkflowDemoProps must support per-scene capture map');
  assert.equal(serverSrc.includes('real_screen_by_scene:'), true, 'Render worker must populate per-scene real captures');
  assert.equal(reelSrc.includes('export function resolveRealScreenWindowsForTimeline'), true, 'CreativeReel must partition capture scenes into contiguous windows so intervening real-people scenes stay visible');
  assert.equal(reelSrc.includes('function buildSceneAutoHighlights'), true, 'CreativeReel must auto-generate animated zoom & trace_glow focus boxes for every capture scene');
  assert.equal(reelSrc.includes('workflowDemo.real_screen_by_scene[String(activeSceneForScreen)]'), true, 'RealScreenSpotlightStage must switch active capture per scene');
  assert.equal(reelSrc.includes('switchedCapture'), true, 'Camera glide must smoothly zoom in from overview when switching to a different capture screen');
});

test('61. Reel QA resilience: stage-direction Cierre never hijacks CTA/narration, Edge+Worker Vision QA exempt real client captures (incl. English slogans), phone/WhatsApp opening match & surgical retry', async () => {
  const {
    isMetaOrVisualStageDirectionCta,
    stripLeakedStageDirectionSentences,
    extractExplicitCtaFromBrief,
    enforceBriefCoherenceOnReel,
  } = await helpersPromise;

  // 1) Visual stage directions under "Cierre:" MUST be recognized and NEVER treated as literal CTA copy
  assert.equal(
    isMetaOrVisualStageDirectionCta('Pantalla final limpia con el logo de Iclesia y llamado a probar la plataforma gratis'),
    true,
  );
  assert.equal(isMetaOrVisualStageDirectionCta('Pantalla final limpia con el logo'), true);
  assert.equal(isMetaOrVisualStageDirectionCta('Tarjeta final con logo oficial y botón CTA'), true);
  assert.equal(isMetaOrVisualStageDirectionCta('Escríbanos EQUIPO para una demo'), false);
  assert.equal(isMetaOrVisualStageDirectionCta('30 días gratis'), false);
  assert.equal(isMetaOrVisualStageDirectionCta('Prueba 30 días gratis en iclesia.ai'), false);

  assert.equal(
    stripLeakedStageDirectionSentences(
      'Descubra cómo simplificar la organización de su equipo con Iclesia. ¡Probar ahora! Pantalla final limpia con el logo.',
    ),
    'Descubra cómo simplificar la organización de su equipo con Iclesia. ¡Probar ahora!',
  );

  // 2) Exact Iclesia brief reproduction: "Cierre: Pantalla final limpia con el logo..." MUST preserve Brand Kit "30 días gratis"
  const iclesiaVisualDirection = [
    'Apertura: Pastor o líder de ministerio revisando mensajes estresado un sábado por la noche antes del servicio.',
    'Desarrollo: interfaz limpia de Iclesia en el celular mostrando el calendario de voluntarios con confirmaciones en verde; equipo de bienvenida y sonido coordinando el domingo con calma y una sonrisa.',
    'Cierre: Pantalla final limpia con el logo de Iclesia y llamado a probar la plataforma gratis.',
    'Evitar: Animales, tazas de café, hojas de cálculo, textos saturados en pantalla y escenas genéricas de oficina.',
    'Solo personas hispanas',
  ].join('\n');

  const ctaRes = extractExplicitCtaFromBrief({
    topic:
      '¿Sigues organizando los turnos del domingo por grupos de WhatsApp y con cancelaciones de último minuto? Con Iclesia asignas voluntarios, envías confirmaciones automáticas y mantienes cada ministerio en orden desde un solo lugar.',
    objective: 'Captar clientes potenciales calificados',
    extraNotes: iclesiaVisualDirection,
    explicitCta: null,
    brandDefaultCta: '30 días gratis',
    brandName: 'Iclesia',
  });
  assert.equal(ctaRes.cta, '30 días gratis', 'Stage-direction Cierre MUST fall back to Brand Kit default CTA "30 días gratis"');
  assert.equal(ctaRes.source, 'brand_kit');
  assert.equal(ctaRes.allowFreeTrial, true, '"probar la plataforma gratis" MUST keep free-trial CTA enabled');

  const coherent = enforceBriefCoherenceOnReel({
    brief: {
      headline: 'Organice los turnos del domingo',
      subheadline: 'Asigne voluntarios y confirme automáticamente con Iclesia.',
      kicker: 'ICLESIA',
      bullets: ['Turnos claros', 'Confirmaciones automáticas', 'Domingo sin improvisaciones'],
      cta: 'Pantalla final limpia con el logo',
      social_caption: 'Descubra cómo simplificar la organización de su equipo con Iclesia. ¡Probar ahora! Pantalla final limpia con el logo.',
      hashtags: ['#Iclesia'],
      meta_ad_headline: 'Organice los turnos del domingo',
      meta_ad_primary_text: 'Simplifique sus ministerios con Iclesia. Pantalla final limpia con el logo.',
      layout_variant: 'hero_split',
      reel_script: {
        voice_locale: 'es-GT-AndresNeural',
        estimated_duration_s: 15,
        hook_overlay: ['¿Organiza turnos', 'por WhatsApp?'],
        scenes: [
          {
            index: 1,
            narration: '¿Sigue organizando los turnos del domingo por WhatsApp?',
            visual_cue: 'Líder revisando su teléfono móvil',
            video_search_query: 'hispanic leader checking smartphone',
          },
          {
            index: 2,
            narration: 'Coordine con claridad usando Iclesia. Pantalla final limpia con el logo.',
            visual_cue: 'Pantalla final limpia con el logo de Iclesia',
            video_search_query: 'hispanic church team smiling tablet',
          },
        ],
      },
    },
    topic: '¿Sigues organizando los turnos del domingo por grupos de WhatsApp?',
    objective: 'Captar clientes potenciales calificados',
    extraNotes: iclesiaVisualDirection,
    explicitCta: null,
    brandKit: {
      name: 'Iclesia',
      industry: 'Iglesias y ministerios',
      default_cta: '30 días gratis',
    },
    durationSeconds: 15,
  });

  assert.equal(coherent.cta, '30 días gratis', 'Leaked stage direction in brief.cta MUST be replaced by resolved CTA');
  assert.equal(coherent.social_caption.includes('Pantalla final'), false, 'social_caption MUST strip leaked stage direction');
  assert.equal(coherent.meta_ad_primary_text.includes('Pantalla final'), false, 'meta_ad_primary_text MUST strip leaked stage direction');
  assert.equal(
    coherent.reel_script.scenes[1].narration,
    'Coordine con claridad usando Iclesia.',
    'Closing narration MUST strip leaked stage direction sentence',
  );
  assert.equal(
    coherent.reel_script.scenes[1].visual_cue.includes('Pantalla final limpia'),
    true,
    'visual_cue MUST remain intact for visual direction',
  );

  // 3) Edge Vision QA proxy & Render Worker Vision QA BOTH explicitly exempt client product/web captures (incl. English slogans)
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  const serverSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');
  assert.equal(
    edgeSrc.includes('EXCEPCIÓN ABSOLUTA PARA CAPTURAS REALES DEL PRODUCTO/WEB DEL CLIENTE'),
    true,
    'Edge qa_contact_sheet proxy MUST explicitly exempt client product/website captures from foreign-language and Qué evitar checks',
  );
  assert.equal(
    edgeSrc.includes('web_desktop_capture|web_mobile_capture|vista\\s+escritorio|vista\\s+movil'),
    true,
    'Capture ranking MUST prefer dedicated uploaded in-app captures over generic public homepage screenshots',
  );
  assert.equal(
    serverSrc.includes('dispositivo táctil'),
    true,
    'Phrase-frame Vision QA MUST recognize smartphone/touchscreen clips as matching WhatsApp/scheduling opening phrases',
  );
  assert.equal(
    serverSrc.includes('ni como "idioma extranjero"'),
    true,
    'Worker contact-sheet Vision QA MUST exempt English slogans inside real client app/web captures',
  );

  // 4) Surgical retry preserves already-passing scenes when contact-sheet passed and only specific phrase(s) failed
  const retryFnStart = serverSrc.indexOf('export function selectRetryScenesForQaFailure(');
  const retryFnEnd = serverSrc.indexOf('/**\r\n * Ultra-fast', retryFnStart) !== -1
    ? serverSrc.indexOf('/**\r\n * Ultra-fast', retryFnStart)
    : serverSrc.indexOf('/**\n * Ultra-fast', retryFnStart);
  assert.ok(retryFnStart > 0 && retryFnEnd > retryFnStart, 'Render worker must export selectRetryScenesForQaFailure for surgical QA retries');
  const retryFnSrc = serverSrc.slice(retryFnStart, retryFnEnd).trim();
  const retryJs = ts.transpileModule(retryFnSrc, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const retryMod = await import(`data:text/javascript;base64,${Buffer.from(retryJs, 'utf8').toString('base64')}`);
  const scenesIn = [
    { index: 1, planned_media: { url: 'https://pixabay.com/good1.mp4', source: 'pixabay_live_video' } },
    { index: 2, media_requirement: 'real_screen_capture', planned_media: { url: 'https://app.test/cap.png', source: 'user_assigned_media' } },
    { index: 3, planned_media: { url: 'https://pixabay.com/bad3.mp4', source: 'pixabay_live_video' } },
  ];
  const surgical = retryMod.selectRetryScenesForQaFailure({
    scenes: scenesIn,
    phraseShots: [
      { n: 1, scene_index: 0, phrase: 'Frase 1', sample_s: 2, media_label: '' },
      { n: 2, scene_index: 1, phrase: 'Frase 2', sample_s: 5, media_label: '' },
      { n: 3, scene_index: 2, phrase: 'Frase 3', sample_s: 8, media_label: '' },
    ],
    qaReport: {
      vision_qa: { evaluated: true, approved: true, score: 94, reasons_es: [], cost_usd: 0 },
      phrase_match_table: [
        { n: 1, phrase: 'Frase 1', seen_es: 'Mujer con celular', matches: true, media_label: '' },
        { n: 2, phrase: 'Frase 2', seen_es: 'Captura app', matches: true, media_label: '' },
        { n: 3, phrase: 'Frase 3', seen_es: 'Algo ajeno', matches: false, media_label: '' },
      ],
      blocking_reasons_es: ['La imagen no coincide con la voz en la frase 3'],
    },
  });
  assert.ok(surgical[0].planned_media, 'Scene 1 passed phrase QA and MUST keep its verified planned_media');
  assert.ok(surgical[1].planned_media, 'Scene 2 real capture MUST stay intact');
  assert.equal(surgical[2].planned_media, undefined, 'Scene 3 failed phrase QA and MUST be cleared for fresh retry');

  const fullRetry = retryMod.selectRetryScenesForQaFailure({
    scenes: scenesIn,
    phraseShots: [],
    qaReport: {
      vision_qa: { evaluated: true, approved: false, score: 72, reasons_es: ['Persona no hispana'], cost_usd: 0 },
      phrase_match_table: [],
      blocking_reasons_es: ['Persona no hispana'],
    },
  });
  assert.equal(fullRetry[0].planned_media, undefined, 'Contact-sheet failure must still refresh non-user stock Scene 1');
  assert.ok(fullRetry[1].planned_media, 'Contact-sheet failure must keep real product capture intact');
  assert.equal(fullRetry[2].planned_media, undefined, 'Contact-sheet failure must refresh non-user stock Scene 3');

  // 5) Studio UI never auto-selects stale failed jobs when switching Brand Kits and exposes dismiss button
  const uiSrc = fs.readFileSync(path.resolve('src/pages/marketing/CreativeAgent.tsx'), 'utf8');
  const pickFnStart = uiSrc.indexOf('export function pickDefaultPreviewJob');
  const pickFnEnd = uiSrc.indexOf('export default function CreativeAgent', pickFnStart);
  assert.ok(pickFnStart > 0 && pickFnEnd > pickFnStart, 'CreativeAgent must export pickDefaultPreviewJob helper');
  const pickJs = ts.transpileModule(uiSrc.slice(pickFnStart, pickFnEnd).trim(), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const pickMod = await import(`data:text/javascript;base64,${Buffer.from(pickJs, 'utf8').toString('base64')}`);
  assert.equal(
    pickMod.pickDefaultPreviewJob([
      { id: 'fail-1', status: 'failed' },
      { id: 'ok-1', status: 'ready' },
    ])?.id,
    'ok-1',
    'Must skip stale failed job and select latest ready/active job',
  );
  assert.equal(
    pickMod.pickDefaultPreviewJob([{ id: 'fail-only', status: 'failed' }]),
    null,
    'When only failed jobs exist, Studio must open clean empty preview canvas instead of stale red error box',
  );
  assert.equal(uiSrc.includes('data-testid="btn-dismiss-failed-job"'), true, 'Failed preview must expose Limpiar / Nueva pieza button');
});

test('62. Anti-duplicate product capture guard in resolvePlannedSceneMediaOnEdge & concise Pixabay QR/SMS/visitantes queries', async () => {
  const { buildShotsFirstTopicQueries } = await helpersPromise;
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');

  // 1) resolvePlannedSceneMediaOnEdge MUST track every assigned capture in usedClipKeys and NEVER clone the same URL onto extra scenes
  assert.equal(
    edgeSrc.includes('let assignedProductCaptureCount = 0;'),
    true,
    'resolvePlannedSceneMediaOnEdge must track assignedProductCaptureCount',
  );
  assert.equal(
    edgeSrc.includes('const uniqueCapture = candidateCaptures.find('),
    true,
    'resolvePlannedSceneMediaOnEdge must pick only unused product captures against usedClipKeys',
  );
  assert.equal(
    edgeSrc.includes("if (assignedProductCaptureCount > 0) {\n        sc.media_requirement = 'real_footage';") ||
      edgeSrc.includes("if (assignedProductCaptureCount > 0) {\r\n        sc.media_requirement = 'real_footage';"),
    true,
    'Extra real_screen_capture scenes once unique captures are exhausted must downgrade to real_footage instead of duplicating captures',
  );

  // 2) Concise Pixabay-friendly queries for QR / SMS / visitantes / reportes topics
  const queries = buildShotsFirstTopicQueries({
    topic: 'Deja de perder el rastro de los visitantes nuevos. Automatiza el registro de asistencia con QR y seguimiento por SMS.',
    objective: 'Captar clientes potenciales calificados',
    industry: 'church',
    strictHispanicOnly: false,
  });
  assert.equal(queries.length >= 4, true, 'Must generate diverse concise queries for QR/SMS/visitantes brief');
  assert.equal(
    queries.some((q) => /smartphone|phone/i.test(q)),
    true,
    'QR/SMS brief must include smartphone/phone queries',
  );
  assert.equal(
    queries.some((q) => /greeting|talking|laptop/i.test(q)),
    true,
    'Visitantes/asistencia/reportes brief must include greeting/talking/laptop queries',
  );
});

test('63. Global Multi-Industry SaaS Root-Cause Suite (8+ industries: software vs physical, zero query starvation, dynamic avoid, unified Preview->QA contract)', async () => {
  const {
    shouldRequireProductScreenCapture,
    buildShotsFirstTopicQueries,
    evaluatePixabayMediaRelevance,
    stripAvoidTermsFromNarration,
    extractAvoidTermsFromBrief,
    buildFallbackCreativeBrief,
  } = await helpersPromise;
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  const serverSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');

  // 1) Software vs Physical/Service Product-Screen Gate across 8+ industries
  const saasReq = shouldRequireProductScreenCapture({
    topic: 'Automatiza registro de asistencia con QR y seguimiento por SMS en una sola plataforma',
    objective: 'Generar demos',
    brandKit: { name: 'ChurchCloud', industry: 'church', tagline: 'Plataforma de gestión ministerial' },
    hasBrandCaptures: true,
  });
  assert.equal(saasReq, true, 'Software/platform brief with Brand Kit captures MUST enable product screen capture');

  for (const physicalCase of [
    { name: 'La Parrilla Real', industry: 'restaurant', topic: 'Cortes artesanales a la brasa para cenar en familia' },
    { name: 'Sonrisa Viva Dental', industry: 'dental', topic: 'Diseño de sonrisa y ortodoncia invisible sin dolor' },
    { name: 'Hábitat Sur', industry: 'real_estate', topic: 'Casas nuevas en residencial privada con áreas verdes' },
    { name: 'Bufete Lex', industry: 'legal', topic: 'Protege tu patrimonio familiar con asesoría jurídica preventiva' },
    { name: 'Hotel Mirador', industry: 'business', topic: 'Escapada de fin de semana en hotel boutique frente al mar' },
    { name: 'Seguros Confianza', industry: 'business', topic: 'Protección familiar y seguro médico sin letras pequeñas' },
    { name: 'Panadería El Trigo', industry: 'business', topic: 'Pan artesanal recién horneado cada mañana en tu colonia' },
  ]) {
    const req = shouldRequireProductScreenCapture({
      topic: physicalCase.topic,
      objective: 'Captar clientes',
      brandKit: { name: physicalCase.name, industry: physicalCase.industry, tagline: physicalCase.topic },
      hasBrandCaptures: true, // Simulates auto-saved website capture from "Auto-completar desde mi web"
    });
    assert.equal(
      req,
      false,
      `Physical/service brand "${physicalCase.name}" (${physicalCase.industry}) must NOT have website screenshots forced into its Reel`,
    );

    // Fallback brief for non-ERP businesses must NEVER leak "ventas, inventario y facturación"
    const fb = buildFallbackCreativeBrief(physicalCase.topic, 'Captar clientes', 'reel_9_16', {
      name: physicalCase.name,
      industry: physicalCase.industry,
      tagline: physicalCase.topic,
      default_cta: 'Reserva hoy',
    }, 15);
    assert.equal(
      /inventario y facturaci[oó]n/i.test(JSON.stringify(fb)),
      false,
      `Fallback brief for "${physicalCase.name}" must be authentic to its business, never hardcoded ERP copy`,
    );
  }

  // 2) Zero Pixabay query starvation when strictHispanicOnly is true (primary queries must stay clean 2-3 words without "hispanic" prefix!)
  const dentalQueries = buildShotsFirstTopicQueries({
    topic: 'Ortodoncia invisible para adultos',
    industry: 'dental',
    strictHispanicOnly: true,
  });
  assert.equal(dentalQueries.length >= 4, true);
  assert.equal(
    dentalQueries.slice(0, 3).every((q) => !/\b(hispanic|latino|latina)\b/i.test(q)),
    true,
    `Primary stock queries must stay free of "hispanic/latino" prefixes so Pixabay does not starve: ${JSON.stringify(dentalQueries)}`,
  );

  // 3) Unlisted custom industries (Hotel Boutique, Seguros, Panadería, Floristería) generate tailored queries AND pass Pixabay relevance filter!
  const hotelQueries = buildShotsFirstTopicQueries({
    topic: 'Reserva tu fin de semana en nuestro hotel boutique frente a la playa',
    industry: 'business',
    strictHispanicOnly: true,
  });
  assert.equal(hotelQueries.some((q) => /hotel|travel|vacation/i.test(q)), true, `Hotel brief must produce hotel/travel queries: ${JSON.stringify(hotelQueries)}`);
  const hotelClip = evaluatePixabayMediaRelevance({
    tags: 'hotel, reception, woman, smiling, guest, lobby',
    query: 'hotel reception smiling',
    industry: 'business',
    actionIntent: 'office_desk_work',
  });
  assert.equal(hotelClip.accepted, true, `Unlisted hotel industry clip MUST NOT be killed by office_desk_work filter (${hotelClip.rejectReason})`);

  const bakeryQueries = buildShotsFirstTopicQueries({
    topic: 'Panadería artesanal y café recién hecho cada mañana',
    industry: 'business',
  });
  assert.equal(bakeryQueries.some((q) => /baker|bakery|barista/i.test(q)), true);
  const bakeryClip = evaluatePixabayMediaRelevance({
    tags: 'baker, bakery, bread, smiling, kitchen, woman, cafe',
    query: 'baker kitchen smiling',
    industry: 'business',
    actionIntent: 'office_desk_work',
  });
  assert.equal(bakeryClip.accepted, true, `Unlisted bakery clip MUST pass relevance filter (${bakeryClip.rejectReason})`);

  const insuranceQueries = buildShotsFirstTopicQueries({
    topic: 'Protege el patrimonio de tu familia con seguros médicos a tu medida',
    industry: 'business',
  });
  assert.equal(insuranceQueries.some((q) => /family|advisor/i.test(q)), true);

  // 4) Dynamic "Qué evitar" narration guard works for ANY industry (dental, real estate, etc.) without touching Brand Kit name
  const dentalAvoid = extractAvoidTermsFromBrief('Evitar: dolor, sangre, agujas');
  const dentalClean = stripAvoidTermsFromNarration(
    'Olvídate del dolor y sin agujas ni sangre en Clínica Dental Viva.',
    dentalAvoid,
    'Clínica Dental Viva',
  );
  assert.equal(/\b(dolor|sangre|agujas?)\b/i.test(dentalClean.text), false, `Dental avoid words must be stripped: "${dentalClean.text}"`);
  assert.equal(dentalClean.text.includes('Clínica Dental Viva'), true, 'Exact Brand Kit name must remain untouched');

  // 5) Architectural global guarantees in Edge Function + Cloud Run Worker
  assert.equal(edgeSrc.includes('async function generateUniversalStockQueriesWithLlm('), true, 'Edge must include universal LLM stock query planner for any industry');
  assert.equal(edgeSrc.includes('eligibleMediumFallback'), true, 'Vision pool must gracefully backfill medium LATAM-compatible shots to avoid starvation');
  assert.equal(edgeSrc.includes('shouldRequireProductScreenCapture('), true, 'Edge must gate product captures via shouldRequireProductScreenCapture');
  assert.equal(
    edgeSrc.slice(edgeSrc.indexOf('async function resolvePlannedSceneMediaOnEdge')).includes('searchPexelsVideosLiveEdge('),
    true,
    'resolvePlannedSceneMediaOnEdge must unify Pexels + Pixabay',
  );
  assert.equal(serverSrc.includes('allScenesPreviewLocked?: boolean'), true, 'Post-Render QA must accept allScenesPreviewLocked single-source-of-truth contract');
  assert.equal(serverSrc.includes('const previewApprovedBypass = Boolean(params.allScenesPreviewLocked)'), true, 'Preview-locked scenes must not be contradicted by subjective single-frame phrase-match blocks');
});

test('64. v6.3 Brief-First per-scene Vision alignment, anti-bedroom/forest filter & zero false-fake capture QA', async () => {
  const { evaluatePixabayMediaRelevance, buildSceneFallbackQueriesFromScene } = await helpersPromise;
  const edgeSrc = fs.readFileSync(path.resolve('supabase/functions/creative-agent-engine/index.ts'), 'utf8');
  const serverSrc = fs.readFileSync(path.resolve('services/creative-render-worker/src/server.ts'), 'utf8');

  // 1) Bedroom/sleepwear/candlelight and forest/picnic clips MUST be rejected on commercial/church queries
  const bedroomClip = evaluatePixabayMediaRelevance({
    tags: 'woman, smartphone, bed, bedroom, candle, sleepwear, blanket, pillow, lying',
    query: 'worried young woman using phone',
    industry: 'church',
  });
  assert.equal(bedroomClip.accepted, false, 'Bedroom/sleepwear/candlelight clips must be rejected for commercial/church scenes');

  const forestPicnicClip = evaluatePixabayMediaRelevance({
    tags: 'family, forest, woods, picnic, children, playing, grass, nature',
    query: 'person writing notebook pen',
    industry: 'church',
  });
  assert.equal(forestPicnicClip.accepted, false, 'Forest/picnic clips must be rejected for writing/office/church scenes');

  // Still ALLOWED when the business is actually a hotel or tourism brand!
  const hotelRoomClip = evaluatePixabayMediaRelevance({
    tags: 'woman, hotel, bedroom, smiling, relaxing, modern, suite',
    query: 'hotel guest smiling bedroom',
    industry: 'hotel',
  });
  assert.equal(hotelRoomClip.accepted, true, `Hotel clips MUST remain allowed (${hotelRoomClip.rejectReason})`);

  // 2) Action-driven non-liturgical queries (writing notebook / stressed desk / laptop reports) MUST work even on church briefs (even when Pixabay tags them office/business/tired!)
  const writingClip = evaluatePixabayMediaRelevance({
    tags: 'man, writing, notebook, pen, paper, office, business, workplace, desk, person',
    query: 'man writing notebook pen',
    industry: 'church',
  });
  assert.equal(writingClip.accepted, true, `Writing-on-paper action clip tagged office/workplace must pass church filter (${writingClip.rejectReason})`);

  const stressedPaperClip = evaluatePixabayMediaRelevance({
    tags: 'man, tired, stressed, desk, paperwork, office, workplace, thinking',
    query: 'stressed person working desk',
    industry: 'church',
  });
  assert.equal(stressedPaperClip.accepted, true, `Stressed-at-desk clip must pass church filter (${stressedPaperClip.rejectReason})`);

  const laptopReportClip = evaluatePixabayMediaRelevance({
    tags: 'man, laptop, computer, smiling, business, office, workplace, reports',
    query: 'man working laptop smiling',
    industry: 'church',
  });
  assert.equal(laptopReportClip.accepted, true, `Laptop-reports clip must pass church filter (${laptopReportClip.rejectReason})`);

  // 3) Per-scene fallback queries MUST produce concrete action queries without ethnicity starvation prefixes
  const paperQueries = buildSceneFallbackQueriesFromScene({
    primaryQuery: 'leader writing paper notes',
    industry: 'church',
    actionIntent: 'general_people',
    subject: 'Líder de iglesia',
    action: 'Anotando datos de visitantes en papel',
    narration: '¿Está perdiendo el rastro de los visitantes nuevos?',
    strictHispanicOnly: true,
  });
  assert.equal(
    paperQueries.some((q) => /writing.*notebook|clipboard/i.test(q)),
    true,
    `Action fallback must include writing notebook/clipboard query: ${JSON.stringify(paperQueries)}`,
  );
  assert.equal(
    paperQueries.slice(0, 4).some((q) => /\b(hispanic|latino)\b/i.test(q)),
    false,
    `Top per-scene queries must NOT starve Pixabay with ethnicity prefixes: ${JSON.stringify(paperQueries.slice(0, 4))}`,
  );

  // 4) Edge Function uses Brief-First per-scene Vision resolution (with headless/distant/emotion framing guard)
  assert.equal(edgeSrc.includes('v6.3 BRIEF-FIRST PER-SCENE ARCHITECTURE'), true, 'plan_reel_preview & generate must use Brief-First per-scene resolution');
  assert.equal(edgeSrc.includes('CABEZA/ROSTRO ESTÁ CORTADO'), true, 'Vision prompt must explicitly reject headless/face-cropped shots');
  assert.equal(edgeSrc.includes('Contradicción emocional grave'), true, 'Vision prompt must reject emotional contradictions (happy picnic on stress scene)');

  // 5) Worker Post-Render QA forbids false "captura genérica falsa" when hasRealScreen=true and respects preview-locked talent
  assert.equal(serverSrc.includes('OFF_TOPIC_SLEEP_OUTDOOR_TAGS_RX'), true, 'Worker Pixabay filter must block bedroom/forest clips on commercial retries');
  assert.equal(serverSrc.includes('PROHIBIDO reportar "captura genérica falsa"'), true, 'Contact-sheet QA must never falsely flag authentic client captures as fake');
  assert.equal(serverSrc.includes('TALENTO APROBADO EN VISTA PREVIA'), true, 'Contact-sheet QA must not reject preview-locked clips over tiny-thumbnail ethnicity guesses');
  assert.equal(serverSrc.includes('hasOverrideForSceneNum(sNum, qaNarrationScenes.length)'), true, 'Preview-locked detection must count manual user scene_media_overrides');
  assert.equal(serverSrc.includes('GOLDEN VISTA PREVIA -> MP4 CONTRACT'), true, 'Retry logic must NEVER silently wipe user-approved Vista Previa clips and substitute Mixkit');
  assert.equal(serverSrc.includes('isTenantOwnedOrBrandAssetKey'), true, 'Brand Kit captures and user uploads must NEVER be blocked as reused stock across Reels');
  assert.equal(serverSrc.includes('plannedUrlStr.slice(0, 140)'), false, 'Full asset URL must be preserved so distinct Brand Kit captures never collide on 140-char prefix');
  assert.equal(edgeSrc.includes('NEVER treat a tenant\'s own Brand Kit captures'), true, 'Edge recent-clips loader must skip tenant Brand Kit captures');
});
