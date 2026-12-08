import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  translateLeadStatusLabel,
  translateLeadPriorityLabel,
  translateLeadSourceLabel,
  translateFollowUpActionLabel,
} from '../src/utils/i18nEnums.ts';
import { ES_TO_EN_EXACT, translateSpanishUiPhrase } from '../src/locales/uiGlossaryEn.ts';

function flattenKeys(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenKeys(v, key, out);
    } else {
      out[key] = String(v ?? '');
    }
  }
  return out;
}

function extractVars(str) {
  return [...String(str).matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1].trim()).sort();
}

test('es.json and en.json maintain 100% key parity, non-empty values, and matching interpolations', () => {
  const esJson = JSON.parse(fs.readFileSync(path.resolve('src/locales/es.json'), 'utf8'));
  const enJson = JSON.parse(fs.readFileSync(path.resolve('src/locales/en.json'), 'utf8'));

  const esFlat = flattenKeys(esJson);
  const enFlat = flattenKeys(enJson);

  const esKeys = Object.keys(esFlat).sort();
  const enKeys = Object.keys(enFlat).sort();

  const missingInEn = esKeys.filter((k) => !(k in enFlat));
  const missingInEs = enKeys.filter((k) => !(k in esFlat));

  assert.deepEqual(missingInEn, [], `Keys missing in en.json: ${missingInEn.join(', ')}`);
  assert.deepEqual(missingInEs, [], `Keys missing in es.json: ${missingInEs.join(', ')}`);

  for (const k of esKeys) {
    assert.ok(esFlat[k].trim().length > 0, `Empty value in es.json for ${k}`);
    assert.ok(enFlat[k].trim().length > 0, `Empty value in en.json for ${k}`);
    assert.deepEqual(
      extractVars(esFlat[k]),
      extractVars(enFlat[k]),
      `Interpolation mismatch for key ${k}: ES="${esFlat[k]}" vs EN="${enFlat[k]}"`
    );
  }
});

test('i18nEnums translates UI labels cleanly without altering underlying DB enum values', () => {
  assert.equal(translateLeadStatusLabel('Prospecto', 'en'), 'Prospect');
  assert.equal(translateLeadStatusLabel('En seguimiento', 'en'), 'Follow-up');
  assert.equal(translateLeadStatusLabel('Cerrado', 'en'), 'Closed Won');
  assert.equal(translateLeadStatusLabel('Prospecto', 'es'), 'Prospecto');

  assert.equal(translateLeadPriorityLabel('very_high', 'en'), 'Very High');
  assert.equal(translateLeadPriorityLabel('high', 'es'), 'Alta');

  assert.equal(translateLeadSourceLabel('referidos', 'en'), 'Referrals');
  assert.equal(translateFollowUpActionLabel('meeting', 'en'), 'Meeting');
  assert.equal(translateFollowUpActionLabel('meeting', 'es'), 'Reunión');
});

test('UI Glossary translates exact CRM phrases, colon/asterisk variants, and dynamic counts while preserving user data', () => {
  assert.ok(Object.keys(ES_TO_EN_EXACT).length >= 250, 'Glossary should cover at least 250 core CRM UI phrases');
  assert.equal(translateSpanishUiPhrase('Guardar cambios'), 'Save changes');
  assert.equal(translateSpanishUiPhrase('  Estado: '), '  Status: ');
  assert.equal(translateSpanishUiPhrase('Teléfono *'), 'Phone *');
  assert.equal(translateSpanishUiPhrase('hace 5 min'), '5 min ago');
  assert.equal(translateSpanishUiPhrase('12 pagos'), '12 payments');
  assert.equal(translateSpanishUiPhrase('Últimos 30 días'), 'Last 30 days');
  // Customer names & arbitrary free text MUST NOT be mangled
  assert.equal(translateSpanishUiPhrase('Distribuidora San Miguel S.A.'), 'Distribuidora San Miguel S.A.');
  assert.equal(translateSpanishUiPhrase('maria@empresa.com'), 'maria@empresa.com');
});

test('UI Glossary handles ALL-CAPS headers, accents, leading emojis, split JSX parens, slash compounds, and short dates', () => {
  // Companies (/admin/companies)
  assert.equal(translateSpanishUiPhrase('ORGANIZACIÓN'), 'ORGANIZATION');
  assert.equal(translateSpanishUiPhrase('SUSCRIPCIÓN'), 'SUBSCRIPTION');
  assert.equal(translateSpanishUiPhrase(' organizaciones registradas'), ' registered organizations');
  assert.equal(translateSpanishUiPhrase('+ Nueva empresa'), '+ New Company');

  // Quotes (/cotizaciones)
  assert.equal(translateSpanishUiPhrase('💰 Cotizaciones'), '💰 Quotes');
  assert.equal(translateSpanishUiPhrase('TOTAL COTIZ.'), 'TOTAL QUOTES');
  assert.equal(translateSpanishUiPhrase('ACEPTADAS'), 'ACCEPTED');
  assert.equal(translateSpanishUiPhrase('VALOR PIPELINE'), 'PIPELINE VALUE');
  assert.equal(translateSpanishUiPhrase('VALOR CERRADO'), 'CLOSED VALUE');
  assert.equal(translateSpanishUiPhrase('PLAN / PRODUCTO'), 'PLAN / PRODUCT');
  assert.equal(translateSpanishUiPhrase('VOLUMEN'), 'VOLUME');
  assert.equal(translateSpanishUiPhrase('TOTAL ANUAL'), 'ANNUAL TOTAL');
  assert.equal(translateSpanishUiPhrase('Período'), 'Period');
  assert.equal(translateSpanishUiPhrase('Periodo'), 'Period');
  assert.equal(translateSpanishUiPhrase('🌐 Todas las Estaciones ('), '🌐 All Stations (');
  assert.equal(translateSpanishUiPhrase('07 DIC 2026'), '07 DEC 2026');
  assert.equal(translateSpanishUiPhrase('15 ENE 2026'), '15 JAN 2026');

  // Clients (/clientes)
  assert.equal(translateSpanishUiPhrase('Pipeline de Onboarding'), 'Onboarding Pipeline');
  assert.equal(translateSpanishUiPhrase('EN PIPELINE'), 'IN PIPELINE');
  assert.equal(translateSpanishUiPhrase('GO-LIVE SEMANA'), 'WEEKLY GO-LIVE');
  assert.equal(translateSpanishUiPhrase('En Proceso (12)'), 'In Progress (12)');
  assert.equal(translateSpanishUiPhrase('Activos (200)'), 'Active (200)');
  assert.equal(translateSpanishUiPhrase('CXC PENDIENTE'), 'PENDING A/R');
  assert.equal(translateSpanishUiPhrase('Falta Contrato Go-Live'), 'Missing Go-Live Contract');

  // Team (/company/team)
  assert.equal(translateSpanishUiPhrase('DIRECTORIO'), 'DIRECTORY');
  assert.equal(translateSpanishUiPhrase('PERFILES DE ACCESO'), 'ACCESS PROFILES');
  assert.equal(translateSpanishUiPhrase('SEGURIDAD 2FA'), '2FA SECURITY');
  assert.equal(translateSpanishUiPhrase('NUEVO COLABORADOR'), 'NEW MEMBER');
  assert.equal(translateSpanishUiPhrase('WORKSPACE / DEPARTAMENTO'), 'WORKSPACE / DEPARTMENT');
  assert.equal(translateSpanishUiPhrase('👑 Principal (Empresa Raíz)'), '👑 Main (Root Company)');
  assert.equal(translateSpanishUiPhrase('ENVIAR POR CORREO (RECOMENDADO)'), 'SEND BY EMAIL (RECOMMENDED)');
  assert.equal(translateSpanishUiPhrase('(Recomendado)'), '(Recommended)');
  assert.equal(translateSpanishUiPhrase('BUSCAR MIEMBRO...'), 'SEARCH MEMBER...');
  assert.equal(translateSpanishUiPhrase('TODOS ('), 'ALL (');
  assert.equal(translateSpanishUiPhrase('ACTIVOS ('), 'ACTIVE (');
  assert.equal(translateSpanishUiPhrase('PAUSADOS ('), 'PAUSED (');
  assert.equal(translateSpanishUiPhrase('PAUSADO'), 'PAUSED');
});
