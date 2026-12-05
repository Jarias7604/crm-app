import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-fin-nextfu-tests-'));

let quoteMod;
let leadColMod;

test.before(async () => {
  const quoteOut = path.join(tmpDir, 'quoteUtils.mjs');
  const leadColOut = path.join(tmpDir, 'leadFollowUpColumn.mjs');
  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve('src/utils/quoteUtils.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: quoteOut,
    }),
    esbuild.build({
      entryPoints: [path.resolve('src/utils/leadFollowUpColumn.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: leadColOut,
    }),
  ]);
  quoteMod = await import(pathToFileURL(quoteOut).href);
  leadColMod = await import(pathToFileURL(leadColOut).href);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── 1. FINANCING VISIBILITY & PENNY-EXACT CONSOLIDATION ────────────────────

test('Exact Photo 1 scenario: Licencia ILIMITADO $650 + 12 Meses (+20%) hidden consolidates to $780.00 + IVA $101.40 = $881.40', () => {
  const cot = {
    plan_nombre: 'ILIMITADO',
    costo_plan_anual: 650,
    costo_implementacion: 0,
    modulos_adicionales: [],
    servicio_whatsapp: false,
    costo_whatsapp: 0,
    descuento_porcentaje: 0,
    iva_porcentaje: 13,
    cuotas: 12,
    plazo_meses: 12,
  };
  const plan = {
    titulo: '12 Meses',
    cuotas: 12,
    meses: 12,
    interes_porcentaje: 20,
    tipo_ajuste: 'recharge',
    show_breakdown: false,
  };

  const pf = quoteMod.calculateQuoteFinancialsV2(cot, plan);
  const bd = quoteMod.buildPlanBreakdownDisplay({
    lines: quoteMod.buildQuoteBreakdownLines(cot, pf.cuotas),
    plan,
    paymentSettings: { show_financing_breakdown: true },
    isPagoUnico: pf.isPagoUnico,
    recargoMonto: pf.recargoMonto,
    ajustePct: pf.ajustePct,
    tipoAjuste: pf.tipoAjuste,
  });

  assert.equal(bd.showBreakdown, false);
  assert.equal(bd.showFinancingLine, false);
  assert.equal(bd.lines.length, 1);
  assert.equal(bd.lines[0].label, 'Licencia ILIMITADO');
  assert.equal(bd.lines[0].displayAmount, 780);
  assert.equal(bd.showSubtotalLine, false);
  assert.equal(Number((bd.lines[0].displayAmount + pf.ivaLicencia).toFixed(2)), Number(pf.totalLicencia.toFixed(2)));
  assert.equal(Number(pf.totalLicencia.toFixed(2)), 881.4);
  assert.equal(Number(pf.cuotaMensual.toFixed(2)), 73.45);
});

test('Global payment_settings.show_financing_breakdown = false hides financing even when plan.show_breakdown = true', () => {
  assert.equal(
    quoteMod.shouldShowFinancingBreakdown(
      { show_breakdown: true },
      { show_financing_breakdown: false },
    ),
    false,
  );
  assert.equal(
    quoteMod.shouldShowFinancingBreakdown(
      { show_breakdown: false },
      { show_financing_breakdown: true },
    ),
    false,
  );
  assert.equal(
    quoteMod.shouldShowFinancingBreakdown(
      { show_breakdown: true },
      { show_financing_breakdown: true },
    ),
    true,
  );
});

test('Mixed quote with explicit monthly Dual item consolidates 20% ONLY into financeable lines and keeps ALL modules visible', () => {
  const cot = {
    plan_nombre: 'ILIMITADO',
    costo_plan_anual: 650,
    costo_implementacion: 0,
    modulos_adicionales: [
      { nombre: 'Sucursal Adicional', tipo: 'modulo', costo_anual: 150, costo_mensual: 0 },
      { nombre: 'POS Móvil', tipo: 'modulo', costo_anual: 420, costo_mensual: 42, precio_mensual_explicito: true },
    ],
    servicio_whatsapp: false,
    costo_whatsapp: 0,
    descuento_porcentaje: 0,
    iva_porcentaje: 13,
    cuotas: 12,
    plazo_meses: 12,
  };
  const plan = {
    titulo: '12 Meses',
    cuotas: 12,
    meses: 12,
    interes_porcentaje: 20,
    tipo_ajuste: 'recharge',
    show_breakdown: false,
  };

  const pf = quoteMod.calculateQuoteFinancialsV2(cot, plan);
  const bd = quoteMod.buildPlanBreakdownDisplay({
    lines: quoteMod.buildQuoteBreakdownLines(cot, pf.cuotas),
    plan,
    isPagoUnico: pf.isPagoUnico,
    recargoMonto: pf.recargoMonto,
    ajustePct: pf.ajustePct,
    tipoAjuste: pf.tipoAjuste,
  });

  // All 3 lines MUST stay visible (fixes old bug where show_breakdown=false hid add-ons!)
  assert.equal(bd.lines.length, 3);
  assert.equal(bd.showFinancingLine, false);
  assert.equal(bd.showSubtotalLine, true);
  assert.equal(bd.lines[0].displayAmount, 780); // 650 * 1.20
  assert.equal(bd.lines[1].displayAmount, 180); // 150 * 1.20
  assert.equal(bd.lines[2].displayAmount, 504); // 42 * 12 (explicit monthly, NO double 20%)
  assert.equal(bd.subtotalDisplayed, 1464);
  assert.equal(Number((bd.subtotalDisplayed + pf.ivaLicencia).toFixed(2)), Number(pf.totalLicencia.toFixed(2)));
});

test('Penny-exact reconciliation on odd fractions + manual 10% discount reconciliation', () => {
  const oddLines = [
    { key: 'a', label: 'A', baseAmount: 33.33, isFinanceable: true },
    { key: 'b', label: 'B', baseAmount: 33.33, isFinanceable: true },
    { key: 'c', label: 'C', baseAmount: 33.34, isFinanceable: true },
  ];
  const bd = quoteMod.buildPlanBreakdownDisplay({
    lines: oddLines,
    plan: { show_breakdown: false, interes_porcentaje: 20, tipo_ajuste: 'recharge' },
    isPagoUnico: false,
    recargoMonto: 20,
    ajustePct: 0.2,
    tipoAjuste: 'recharge',
  });
  const sumDisplayed = Number(bd.lines.reduce((s, l) => s + l.displayAmount, 0).toFixed(2));
  assert.equal(sumDisplayed, 120);
  assert.equal(bd.subtotalDisplayed, 120);

  // Manual 10% discount on $650 + $130 ($780) => -$78 + IVA $91.26 = $793.26
  const cotDisc = {
    plan_nombre: 'ILIMITADO',
    costo_plan_anual: 650,
    modulos_adicionales: [],
    descuento_porcentaje: 10,
    iva_porcentaje: 13,
    cuotas: 12,
  };
  const pfDisc = quoteMod.calculateQuoteFinancialsV2(cotDisc, {
    interes_porcentaje: 20,
    tipo_ajuste: 'recharge',
  });
  const bdDisc = quoteMod.buildPlanBreakdownDisplay({
    lines: quoteMod.buildQuoteBreakdownLines(cotDisc, 12),
    plan: { show_breakdown: false, interes_porcentaje: 20, tipo_ajuste: 'recharge' },
    isPagoUnico: false,
    recargoMonto: pfDisc.recargoMonto,
    ajustePct: pfDisc.ajustePct,
    tipoAjuste: pfDisc.tipoAjuste,
  });
  assert.equal(bdDisc.lines[0].displayAmount, 780);
  assert.equal(
    Number((bdDisc.subtotalDisplayed - pfDisc.descuentoManualMonto + pfDisc.ivaLicencia).toFixed(2)),
    Number(pfDisc.totalLicencia.toFixed(2)),
  );
});

test('sanitizeDiscountLabel never leaks Financiamiento onto green PAGO INICIAL discount line', () => {
  assert.equal(quoteMod.sanitizeDiscountLabel('Financiamiento (20%)', 10), 'Descuento (10%)');
  assert.equal(quoteMod.sanitizeDiscountLabel('Recargo 15%', 0), 'Descuento aplicado');
  assert.equal(quoteMod.sanitizeDiscountLabel('Descuento 10%', 0), 'Descuento 10%');
});

// ─── 2. LEADS TABLE `PRÓXIMO SEGUIMIENTO` COLUMN ─────────────────────────────

test('formatNextFollowUpDisplay honors company timezone, 11:59 p.m. full-day rule, and terminal statuses', () => {
  // Now = Dec 4, 2026 at 11:30 PM El Salvador (Dec 5 05:30:00Z)
  const nowSvLateNight = new Date('2026-12-05T05:30:00.000Z');

  // Scheduled Dec 4 9:00 AM SV -> STILL "Hoy" at 11:30 PM SV (NOT overdue!)
  const todayInfo = leadColMod.formatNextFollowUpDisplay(
    { next_followup_date: '2026-12-04T15:00:00.000Z', status: 'En seguimiento' },
    'America/El_Salvador',
    nowSvLateNight,
  );
  assert.equal(todayInfo.hasDate, true);
  assert.equal(todayInfo.dateLabel, '04 DIC 2026');
  assert.equal(todayInfo.tone, 'today');
  assert.ok(todayInfo.badgeLabel.startsWith('Hoy'));

  // Scheduled Dec 3 -> overdue ("Vencido ayer")
  const yesterdayInfo = leadColMod.formatNextFollowUpDisplay(
    { next_followup_date: '2026-12-03T15:00:00.000Z', status: 'Prospecto' },
    'America/El_Salvador',
    nowSvLateNight,
  );
  assert.equal(yesterdayInfo.tone, 'overdue');
  assert.equal(yesterdayInfo.badgeLabel, 'Vencido ayer');

  // Scheduled Dec 5 8:00 AM SV -> "Mañana"
  const tomorrowInfo = leadColMod.formatNextFollowUpDisplay(
    { next_followup_date: '2026-12-05T14:00:00.000Z', status: 'Lead calificado' },
    'America/El_Salvador',
    nowSvLateNight,
  );
  assert.equal(tomorrowInfo.dateLabel, '05 DIC 2026');
  assert.equal(tomorrowInfo.tone, 'tomorrow');
  assert.ok(tomorrowInfo.badgeLabel.startsWith('Mañana'));

  // Scheduled Dec 8 -> "En 4d"
  const futureInfo = leadColMod.formatNextFollowUpDisplay(
    { next_followup_date: '2026-12-08', status: 'Negociación' },
    'America/El_Salvador',
    nowSvLateNight,
  );
  assert.equal(futureInfo.dateLabel, '08 DIC 2026');
  assert.equal(futureInfo.tone, 'upcoming');
  assert.equal(futureInfo.badgeLabel, 'En 4d');

  // Terminal leads (Perdido, Erróneo, Cerrado, Cliente) ALWAYS return "—" with no overdue badge
  for (const status of ['Perdido', 'Erróneo', 'Cerrado', 'Cliente']) {
    const term = leadColMod.formatNextFollowUpDisplay(
      { next_followup_date: '2026-12-01T15:00:00.000Z', status },
      'America/El_Salvador',
      nowSvLateNight,
    );
    assert.equal(term.hasDate, false);
    assert.equal(term.dateLabel, '—');
    assert.equal(term.tone, 'none');
  }
});

test('compareLeadFollowUpDates keeps empty and terminal rows at bottom in BOTH asc and desc sorts', () => {
  const leads = [
    { id: 'empty', next_followup_date: null, status: 'Prospecto' },
    { id: 'closed', next_followup_date: '2026-12-01T15:00:00Z', status: 'Perdido' },
    { id: 'later', next_followup_date: '2026-12-10T15:00:00Z', status: 'En seguimiento' },
    { id: 'soon', next_followup_date: '2026-12-05T14:00:00Z', status: 'En seguimiento' },
  ];

  const asc = [...leads].sort((a, b) => leadColMod.compareLeadFollowUpDates(a, b, 'next_followup_date', 'asc'));
  assert.deepEqual(asc.slice(0, 2).map((l) => l.id), ['soon', 'later']);
  assert.equal(asc[2].id === 'empty' || asc[2].id === 'closed', true);
  assert.equal(asc[3].id === 'empty' || asc[3].id === 'closed', true);

  const desc = [...leads].sort((a, b) => leadColMod.compareLeadFollowUpDates(a, b, 'next_followup_date', 'desc'));
  assert.deepEqual(desc.slice(0, 2).map((l) => l.id), ['later', 'soon']);
  assert.equal(desc[2].id === 'empty' || desc[2].id === 'closed', true);
  assert.equal(desc[3].id === 'empty' || desc[3].id === 'closed', true);
});

test('insertNextFollowUpColumnInOrder places next_followup_date right after last_follow_up_at idempotently', () => {
  const legacy = ['name', 'status', 'assigned_to', 'last_follow_up_at', 'internal_won_date', 'created_at'];
  const migrated = leadColMod.insertNextFollowUpColumnInOrder(legacy);
  assert.deepEqual(migrated, [
    'name',
    'status',
    'assigned_to',
    'last_follow_up_at',
    'next_followup_date',
    'internal_won_date',
    'created_at',
  ]);
  // Idempotent
  assert.deepEqual(leadColMod.insertNextFollowUpColumnInOrder(migrated), migrated);
});

// ─── 3. STATIC FULL-CYCLE REGRESSION GUARDS ─────────────────────────────────

test('All 5 quote rendering surfaces + PDF use centralized buildPlanBreakdownDisplay and Leads table wires next_followup_date', () => {
  for (const rel of [
    'src/pages/CotizadorPro.tsx',
    'src/pages/CotizacionDetalle.tsx',
    'src/pages/PublicQuoteView.tsx',
    'src/pages/CotizacionesMobileView.tsx',
    'src/services/pdfService.ts',
  ]) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(src.includes('buildPlanBreakdownDisplay('), `${rel} must use centralized buildPlanBreakdownDisplay`);
  }

  const leadsSrc = fs.readFileSync(path.resolve('src/pages/Leads.tsx'), 'utf8');
  const tableSrc = fs.readFileSync(path.resolve('src/components/leads/LeadTable.tsx'), 'utf8');
  assert.ok(leadsSrc.includes("id: 'next_followup_date'"), 'Leads.tsx must register next_followup_date column');
  assert.ok(leadsSrc.includes('compareLeadFollowUpDates('), 'Leads.tsx must sort follow-up dates with empty rows last');
  assert.ok(tableSrc.includes('formatNextFollowUpDisplay('), 'LeadTable.tsx must render next_followup_date via formatNextFollowUpDisplay');
});
