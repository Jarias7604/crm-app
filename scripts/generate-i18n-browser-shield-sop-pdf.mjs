import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/c6ff62e8-608b-487b-a68d-b9a4735fd27e/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SCRATCH_SHOTS = path.join(SCRATCH_DIR, 'sop_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Idioma_ES_EN_y_Blindaje_Navegador_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_i18n_browser_shield_v1_0.html');

function resolveChromePath() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No se encontró Chrome ni Edge para renderizar PDF');
}

function loadShot(filename) {
  const full = path.join(SCRATCH_SHOTS, filename);
  if (!fs.existsSync(full)) {
    throw new Error(`Falta captura real: ${full}`);
  }
  const buf = fs.readFileSync(full);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const sLeadsEs = loadShot('shot_05_leads_es.png');
const sLeadsEn = loadShot('shot_06_leads_en.png');
const sIntegrationsEn = loadShot('shot_07_integrations_en.png');

const commonHead = (title) => `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${title}</title>
<style>
  @page { size: letter; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
    color: #111827;
    background: #ffffff;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .page {
    width: 8.5in;
    height: 11in;
    padding: 0.42in 0.60in 0.40in 0.60in;
    position: relative;
    page-break-after: always;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .page:last-child { page-break-after: auto; }
  .top-rule {
    border-top: 2.2px solid #991B2B;
    padding-top: 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 13px;
  }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: #111827; }
  .doc-code { font-size: 9.5px; color: #475569; font-weight: 500; }
  .kicker {
    font-size: 8.8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 5px;
  }
  .cover-title {
    font-size: 25px; font-weight: 800; color: #0f172a; line-height: 1.13; letter-spacing: -0.02em;
    margin-bottom: 10px;
  }
  .cover-sub { font-size: 11px; color: #334155; font-weight: 500; margin-bottom: 16px; line-height: 1.42; }
  h1.sec-h1 { font-size: 18.2px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.5px; color: #475569; line-height: 1.42; margin-bottom: 8px; }
  p.body-p { font-size: 9.0px; color: #1f2937; line-height: 1.43; margin-bottom: 5.5px; }
  h3.sub-h { font-size: 10.6px; font-weight: 800; color: #0f172a; margin: 8.5px 0 4.5px 0; }
  .step-hdr { font-size: 9.5px; font-weight: 800; color: #0f172a; margin: 6px 0 2.5px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 9.5px; font-size: 8.4px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5.6px 7.8px;
    font-size: 8.1px; font-weight: 700;
  }
  table.inst td {
    padding: 5.3px 7.8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.36;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 13px; font-size: 8.9px; }
  .kv-table td { padding: 6.0px 9.0px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 29%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.36; }
  .diagram-wrap { margin: 6px 0 9px 0; }
  .shot-frame {
    position: relative;
    width: 100%;
    border: 1px solid #cbd5e1;
    border-radius: 3px;
    overflow: hidden;
    line-height: 0;
    margin: 5px 0 3px 0;
    background: #ffffff;
  }
  .shot-frame.compact-84 { width: 84%; margin: 4px auto 3px auto; }
  .shot-frame.compact-68 { width: 68%; margin: 3px auto 2px auto; }
  .shot-frame img { width: 100%; height: auto; display: block; }
  .callout-box {
    position: absolute;
    z-index: 5;
    border: 2.2px solid #B91C1C;
    border-radius: 3px;
    background: rgba(185, 28, 28, 0.05);
    pointer-events: none;
  }
  .callout-tag {
    position: absolute;
    top: -14px;
    left: -2px;
    background: #991B2B;
    color: #ffffff;
    font-size: 7.0px;
    font-weight: 800;
    padding: 2px 5px;
    line-height: 1.1;
    border-radius: 2px;
    white-space: nowrap;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.25);
  }
  .callout-tag.bottom { top: auto; bottom: -14px; }
  .callout-tag.right { left: auto; right: -2px; }
  .callout-tag.side-left {
    top: 2px;
    left: auto;
    right: calc(100% + 5px);
    width: max-content;
    max-width: 170px;
    white-space: normal;
    line-height: 1.2;
    text-align: right;
  }
  .callout-tag.side-right {
    top: 2px;
    left: calc(100% + 5px);
    width: max-content;
    max-width: 165px;
    white-space: normal;
    line-height: 1.2;
  }
  .fig-cap { font-size: 7.7px; color: #64748b; margin-bottom: 6px; line-height: 1.3; }
  .rules-list { list-style: none; margin: 4px 0 8px 0; }
  .rules-list li { font-size: 8.8px; color: #1f2937; margin-bottom: 4px; line-height: 1.4; }
  .rules-list li strong { color: #0f172a; }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 3px;
    font-size: 7.6px;
    font-weight: 700;
    white-space: nowrap;
  }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .b-red { background: #fee2e2; color: #991b1b; }
  .tip-box {
    border-left: 3px solid #142136;
    background: #f8fafc;
    padding: 7px 10px;
    margin-top: 6px;
    border-radius: 2px;
  }
  .tip-title { font-size: 8.6px; font-weight: 800; color: #142136; margin-bottom: 2.5px; }
  .privacy-box {
    border-top: 1.5px solid #991B2B;
    background: #f8fafc;
    padding: 7.5px 10px;
    margin-top: 7px;
    border-radius: 2px;
  }
  .privacy-title { font-size: 8.6px; font-weight: 800; color: #991B2B; margin-bottom: 3px; letter-spacing: 0.02em; }
  .footer-rule {
    border-top: 1px solid #cbd5e1;
    padding-top: 7px;
    display: flex;
    justify-content: space-between;
    font-size: 8.2px;
    color: #64748b;
  }
  code {
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8.0px;
    background: #f1f5f9;
    padding: 1px 4px;
    border-radius: 2px;
    color: #0f172a;
  }
</style>
</head>
<body>`;

const hdr = (code = 'SOP-COM-2026-17 | Uso interno') => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${code}</span>
  </div>`;

const ftr = (page, total) => `
  <div class="footer-rule">
    <span>Experiencia SaaS · Idioma Nativo ES / EN y Blindaje Anti-Traductor / Versión 1.2</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const TOTAL = 5;

const html = `${commonHead('SOP-COM-2026-17 — Selector Nativo de Idioma (ES / EN) y Blindaje Anti-Traductor en Arias CRM')}

<!-- PAGE 1: PORTADA, CONTROL DOCUMENTAL Y CAUSA RAÍZ -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top:12px;">
      <div class="kicker">EXPERIENCIA DE USUARIO Y ESTABILIDAD / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <div class="cover-title">Selector Nativo de Idioma (ES / EN)<br/>y Blindaje Anti-Traductor del Navegador</div>
      <div class="cover-sub">Guía práctica paso a paso para cambiar Arias CRM entre <strong>Español (ES)</strong> e <strong>Inglés (EN)</strong> en 1 clic con cero errores, y explicación clara de cómo quedó erradicado de raíz el fallo de pantalla blanca <code>NotFoundError: removeChild</code> provocado por Google Translate de Chrome.</div>

      <div class="kicker" style="margin-top:12px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-17</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">1.2 · Motor Nativo ES / EN Insensible a Mayúsculas/Tildes + Encabezados Compuestos + Fechas Cortas + Cobertura Global CRM</td></tr>
        <tr><td class="kv-key">Vigencia</td><td class="kv-val">Diciembre 2026 (Validado con 341 pruebas automatizadas, Invariante 17 y auditoría global de módulos)</td></tr>
        <tr><td class="kv-key">Idiomas nativos</td><td class="kv-val"><strong>Español (ES)</strong> por defecto · <strong>Inglés (EN)</strong> instantáneo en 1 clic sin recargar</td></tr>
        <tr><td class="kv-key">Alcance</td><td class="kv-val">Todos los módulos de Arias CRM (Leads, Cotizaciones Pro, Facturación, Integraciones, Roles, Admin y Sidebar)</td></tr>
      </table>

      <h3 class="sub-h">¿Por qué fallaba antes el navegador (caso Cotizaciones) y cómo se solucionó?</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:26%;">Aspecto</th><th style="width:37%;">Antes (Problema detectado)</th><th style="width:37%;">Ahora (Solución de raíz permanente)</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Causa del error</strong></td><td>El documento web decía <code>lang="en"</code> aunque la app estaba en español. Chrome activaba <strong>Google Translate automático</strong> y envolvía textos dentro de etiquetas <code>&lt;font&gt;</code>.</td><td><code>index.html</code> declara <code>lang="es" translate="no" class="notranslate"</code> y <code>meta google=notranslate</code>, impidiendo que Chrome rompa la página.</td></tr>
          <tr><td><strong>Síntoma en pantalla</strong></td><td>Al cambiar de pestaña o abrir Cotizaciones Pro salía <em>«Algo salió mal / removeChild»</em>. En modo Incógnito sí funcionaba porque no activa traductor.</td><td>Escudo <code>domSafety.ts</code> absorbe cualquier alteración externa del DOM (traductores o extensiones) sin tumbar la sesión de trabajo.</td></tr>
          <tr><td><strong>Cambio de idioma</strong></td><td>El selector nativo traducía menos del 10% de las pantallas, obligando a los usuarios a usar el traductor del navegador.</td><td>El botón nativo <strong>ES | EN</strong> traduce toda la interfaz en vivo (menús, columnas, filtros, estados y pantallas) sin alterar un solo registro de la base de datos.</td></tr>
        </tbody>
      </table>

      <div class="tip-box">
        <div class="tip-title">REGLA DE ORO PARA TODO EL EQUIPO Y CLIENTES SAAS</div>
        <p class="body-p" style="margin-bottom:0;">Para usar Arias CRM en Inglés o Español utiliza <strong>siempre</strong> el interruptor oficial <strong>ES | EN</strong> en la barra superior (o al pie del menú izquierdo). <strong>Nunca</strong> actives el traductor automático de Google Chrome sobre <code>ariascrm.com</code>.</p>
      </div>
    </div>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: 01 / ARQUITECTURA DE 4 CAPAS (SVG) E INTEGRIDAD DE DATOS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / ARQUITECTURA DE BLINDAJE Y TRADUCCIÓN NATIVA</div>
    <h1 class="sec-h1">4 capas de protección para cero caídas y 100% integridad en BD</h1>
    <p class="lead-p">A diferencia de los traductores externos que destruyen los nodos internos de React 19, el motor nativo de Arias CRM opera únicamente sobre el texto visible y mantiene intactos los valores internos de PostgreSQL y los datos escritos por tus vendedores.</p>

    <div class="diagram-wrap">
      <svg viewBox="0 0 700 220" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;border:1px solid #cbd5e1;border-radius:3px;background:#f8fafc;">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#142136"/>
          </marker>
          <marker id="arrRed" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#991B2B"/>
          </marker>
          <marker id="arrGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#15803d"/>
          </marker>
        </defs>

        <!-- Layer 1 -->
        <rect x="14" y="22" width="148" height="72" rx="5" fill="#142136"/>
        <text x="88" y="41" text-anchor="middle" fill="#ffffff" font-size="8.5" font-weight="800">CAPA 1 · HTML SHIELD</text>
        <text x="88" y="55" text-anchor="middle" fill="#cbd5e1" font-size="7.4">lang="es" translate="no"</text>
        <text x="88" y="67" text-anchor="middle" fill="#93c5fd" font-size="7.3" font-weight="700">meta google=notranslate</text>
        <text x="88" y="80" text-anchor="middle" fill="#e2e8f0" font-size="7.0">Bloquea auto-traductor Chrome</text>

        <line x1="162" y1="58" x2="188" y2="58" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Layer 2 -->
        <rect x="192" y="22" width="148" height="72" rx="5" fill="#fff1f2" stroke="#991B2B" stroke-width="1.6"/>
        <text x="266" y="41" text-anchor="middle" fill="#991B2B" font-size="8.5" font-weight="800">CAPA 2 · DOM SAFETY</text>
        <text x="266" y="55" text-anchor="middle" fill="#111827" font-size="7.4" font-weight="700">Guard removeChild /</text>
        <text x="266" y="67" text-anchor="middle" fill="#111827" font-size="7.4" font-weight="700">insertBefore (domSafety.ts)</text>
        <text x="266" y="80" text-anchor="middle" fill="#475569" font-size="7.0">0 pantallas blancas por extensiones</text>

        <line x1="340" y1="58" x2="366" y2="58" stroke="#991B2B" stroke-width="1.6" marker-end="url(#arrRed)"/>

        <!-- Layer 3 -->
        <rect x="370" y="22" width="150" height="72" rx="5" fill="#e0e7ff" stroke="#3730a3" stroke-width="1.6"/>
        <text x="445" y="41" text-anchor="middle" fill="#3730a3" font-size="8.5" font-weight="800">CAPA 3 · MOTOR ES | EN</text>
        <text x="445" y="55" text-anchor="middle" fill="#1e1b4b" font-size="7.4">i18next + i18nEnums +</text>
        <text x="445" y="67" text-anchor="middle" fill="#1e1b4b" font-size="7.4">i18nAutoBridge (Text.nodeValue)</text>
        <text x="445" y="80" text-anchor="middle" fill="#3730a3" font-size="7.0" font-weight="700">Cero etiquetas &lt;font&gt; · Reversible</text>

        <line x1="520" y1="58" x2="546" y2="58" stroke="#15803d" stroke-width="1.6" marker-end="url(#arrGreen)"/>

        <!-- Layer 4 -->
        <rect x="550" y="22" width="136" height="72" rx="5" fill="#dcfce7" stroke="#15803d" stroke-width="1.6"/>
        <text x="618" y="41" text-anchor="middle" fill="#166534" font-size="8.5" font-weight="800">CAPA 4 · DATOS INTACTOS</text>
        <text x="618" y="55" text-anchor="middle" fill="#14532d" font-size="7.4">Estados BD inmutables</text>
        <text x="618" y="67" text-anchor="middle" fill="#14532d" font-size="7.4">('Prospecto', 'Cerrado'...)</text>
        <text x="618" y="80" text-anchor="middle" fill="#166534" font-size="7.0" font-weight="700">Nombres y notas intactos</text>

        <!-- Bottom recovery loop -->
        <rect x="74" y="128" width="552" height="58" rx="5" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.4"/>
        <text x="350" y="147" text-anchor="middle" fill="#0f172a" font-size="8.5" font-weight="800">RESPALDO ADICIONAL: ERROR BOUNDARY BILINGÜE + DETECTOR DE NUEVA VERSIÓN</text>
        <text x="350" y="162" text-anchor="middle" fill="#475569" font-size="7.5">Si un usuario tiene una pestaña abierta durante un despliegue nuevo (ChunkLoadError) o una extensión conflictiva,</text>
        <text x="350" y="174" text-anchor="middle" fill="#475569" font-size="7.5">el CRM detecta la causa exacta, le muestra un aviso claro en su idioma y ofrece 1 clic para recargar o limpiar caché.</text>

        <text x="350" y="206" text-anchor="middle" fill="#142136" font-size="7.6" font-weight="700">Memoria sin pérdidas (WeakMap): al volver de EN → ES, cada texto recupera exactamente su texto original en Español.</text>
      </svg>
    </div>

    <h3 class="sub-h">¿Qué traduce el selector ES | EN y qué protege intacto?</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:28%;">Categoría</th><th style="width:18%;">Comportamiento</th><th style="width:54%;">Ejemplos reales en Arias CRM</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Menús, encabezados y filtros</strong></td><td><span class="badge-pill b-indigo">Se traduce 100%</span></td><td><code>ORGANIZACIÓN → ORGANIZATION</code>, <code>PLAN / PRODUCTO → PLAN / PRODUCT</code>, <code>En Proceso (12) → In Progress (12)</code>, <code>Período → Period</code>, <code>DIRECTORIO → DIRECTORY</code>.</td></tr>
        <tr><td><strong>Estados y prioridades</strong></td><td><span class="badge-pill b-indigo">Visual en EN / BD ES</span></td><td>En pantalla muestra <code>PROSPECT</code>, <code>FOLLOW-UP</code>, <code>QUALIFIED LEAD</code>, <code>HIGH</code>, pero guarda <code>Prospecto</code> / <code>En seguimiento</code> en PostgreSQL sin romper filtros ni reportes.</td></tr>
        <tr><td><strong>Fechas del sistema</strong></td><td><span class="badge-pill b-indigo">Formato según idioma</span></td><td><code>LUNES, 7 DE DICIEMBRE DE 2026</code> ↔ <code>MONDAY, DECEMBER 7, 2026</code> y fechas cortas <code>07 DIC 2026</code> → <code>07 DEC 2026</code>.</td></tr>
        <tr><td><strong>Datos del cliente</strong></td><td><span class="badge-pill b-green">Intacto siempre</span></td><td>Nombres de personas y empresas, teléfonos, correos, notas comerciales, mensajes de WhatsApp y números de factura nunca se alteran.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: 02 / GUÍA PASO A PASO: CAMBIAR DE ESPAÑOL A INGLÉS EN 1 CLIC -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / GUÍA DEL USUARIO — CAMBIAR DE IDIOMA EN 1 CLIC</div>
    <h1 class="sec-h1">Cómo pasar de Español (ES) a Inglés (EN) y volver sin recargar</h1>
    <p class="lead-p">Cada usuario elige su idioma preferido de forma independiente. Un gerente en Estados Unidos puede trabajar 100% en <strong>Inglés (EN)</strong> mientras un vendedor en El Salvador trabaja en <strong>Español (ES)</strong> viendo exactamente los mismos prospectos en tiempo real.</p>

    <div class="shot-frame compact-68">
      <img src="${sLeadsEs}" alt="Lead Discovery en Español con selector ES activo" />
      <div class="callout-box" style="left:85.6%; top:1.7%; width:5.1%; height:3.2%;">
        <span class="callout-tag side-left">1. Selector ES | EN en barra superior</span>
      </div>
      <div class="callout-box" style="left:1.0%; top:87.5%; width:15.6%; height:3.5%;">
        <span class="callout-tag">O también aquí en el menú</span>
      </div>
      <div class="callout-box" style="left:58.8%; top:38.8%; width:19.8%; height:55.2%;">
        <span class="callout-tag side-left">2. Estados y columnas en Español</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 1. Vista de <strong>Lead Discovery</strong> en <strong>Español (ES)</strong> antes de pulsar el selector nativo.</div>

    <div class="shot-frame compact-68">
      <img src="${sLeadsEn}" alt="Lead Discovery traducido a Inglés con selector EN activo" />
      <div class="callout-box" style="left:85.6%; top:1.7%; width:5.1%; height:3.2%;">
        <span class="callout-tag side-left">3. Botón EN activo (sin recargar)</span>
      </div>
      <div class="callout-box" style="left:58.8%; top:38.8%; width:19.8%; height:55.2%;">
        <span class="callout-tag side-left">4. Estados y columnas en Inglés</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 2. Exactamente la misma pantalla al instante en <strong>Inglés (EN)</strong>: saludo, fecha, menú lateral, filtros, encabezados y badges traducidos con 0 errores de consola.</div>

    <div class="step-hdr"><span class="num">PASO A PASO (3 SEGUNDOS)</span></div>
    <p class="body-p">1) Ubica el botón blanco/índigo <strong>ES | EN</strong> arriba a la derecha <strong>[1]</strong> (o abajo en el menú azul) → 2) Haz clic en <strong>EN [3]</strong> para pasar a Inglés al instante → 3) Para regresar a Español, simplemente haz clic de nuevo en <strong>ES</strong>. Tu elección queda guardada automáticamente para tus próximos ingresos.</p>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: 03 / CONSISTENCIA EN TODOS LOS MÓDULOS E IDIOMA POR EMPRESA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / COBERTURA GLOBAL E IDIOMA POR EMPRESA SAAS</div>
    <h1 class="sec-h1">Traducción consistente en Integraciones, Admin, Cotizaciones y Menú</h1>
    <p class="lead-p">Al activar <strong>EN</strong>, la traducción te acompaña al navegar por cualquier pantalla del CRM: <em>Integrations &amp; Channels</em>, <em>Quotes</em>, <em>Invoicing</em>, <em>Roles &amp; Permissions</em>, <em>Companies</em> y <em>Social Planning</em>.</p>

    <div class="shot-frame compact-84">
      <img src="${sIntegrationsEn}" alt="Pantalla Integraciones y Canales en Inglés" />
      <div class="callout-box" style="left:85.6%; top:1.7%; width:5.1%; height:3.2%;">
        <span class="callout-tag side-left">1. Preferencia guardada por usuario</span>
      </div>
      <div class="callout-box" style="left:0.5%; top:34.5%; width:16.8%; height:50.0%;">
        <span class="callout-tag">2. Menú lateral en Inglés</span>
      </div>
      <div class="callout-box" style="left:20.0%; top:23.8%; width:76.7%; height:43.3%;">
        <span class="callout-tag bottom right">3. Tarjetas, títulos y botones de WhatsApp &amp; Leads traducidos</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 3. Pantalla <strong>Integrations &amp; Channels</strong> (<code>/company/integrations</code>) operando en <strong>Inglés (EN)</strong> de extremo a extremo.</div>

    <h3 class="sub-h">¿Cómo funciona la prioridad del idioma para empresas SaaS?</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:14%;">Prioridad</th><th style="width:28%;">Origen</th><th style="width:58%;">Comportamiento práctico</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>1° (Mayor)</strong></td><td><strong>Elección personal (<code>ES | EN</code>)</strong></td><td>Si el usuario hace clic en <strong>ES</strong> o <strong>EN</strong>, su navegador recuerda su preferencia personal en cada inicio de sesión.</td></tr>
        <tr><td><strong>2°</strong></td><td><strong>Idioma de la Empresa (<code>companies.language</code>)</strong></td><td>Cuando una nueva empresa cliente es de habla inglesa, su idioma predeterminado en base de datos puede configurarse en <code>'en'</code> para que todo su equipo entre directo en Inglés el primer día.</td></tr>
        <tr><td><strong>3° (Base)</strong></td><td><strong>Respaldo seguro (<code>es</code>)</strong></td><td>Si no existe preferencia previa, Arias CRM inicia limpiamente en Español (<code>es</code>) sin consultar el idioma del sistema operativo que antes confundía a Chrome.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(4, TOTAL)}
</section>

<!-- PAGE 5: 04 / GUÍA RÁPIDA CHROME TRANSLATE + RECUPERACIÓN Y CIERRE -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">04 / SOPORTE RÁPIDO PARA USUARIOS — QUITAR GOOGLE TRANSLATE EN CHROME</div>
    <h1 class="sec-h1">Qué hacer si un usuario tenía Google Translate guardado en Chrome</h1>
    <p class="lead-p">Aunque Arias CRM ahora incluye el escudo <code>notranslate</code> y <code>domSafety.ts</code> para evitar caídas, si un usuario había guardado manualmente la regla <em>«Traducir siempre ariascrm.com»</em> en su perfil personal de Chrome antes de esta actualización, conviene desactivarla en 10 segundos:</p>

    <table class="inst">
      <thead>
        <tr><th style="width:14%;">Paso</th><th style="width:30%;">Dónde hacer clic en Chrome</th><th style="width:56%;">Acción exacta</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Paso 1</strong></td><td><strong>Barra de direcciones (arriba derecha)</strong></td><td>Busca el pequeño ícono de <strong>Google Translate</strong> junto a la estrella de favoritos cuando estés dentro de <code>ariascrm.com</code>.</td></tr>
        <tr><td><strong>Paso 2</strong></td><td><strong>Menú de 3 puntos (⋮) del traductor</strong></td><td>Haz clic en <strong>⋮</strong> y marca la opción <strong>«No traducir nunca este sitio»</strong> (<em>Never translate this site</em>).</td></tr>
        <tr><td><strong>Paso 3</strong></td><td><strong>Recargar y usar ES | EN</strong></td><td>Presiona <strong>F5</strong> (o <code>Ctrl + R</code>). A partir de ahora usa exclusivamente el interruptor <strong>ES | EN</strong> nativo de Arias CRM.</td></tr>
      </tbody>
    </table>

    <h3 class="sub-h">Guía rápida de recuperación si aparece la tarjeta «Algo salió mal»</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:32%;">Botón en pantalla</th><th style="width:68%;">Cuándo presionarlo y qué hace</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Recargar ahora / Reload now</strong></td><td>Úsalo como primera opción. Si Arias Group acaba de publicar una actualización del CRM mientras tenías la pestaña abierta, esto descarga la versión nueva en 2 segundos sin cerrar tu sesión.</td></tr>
        <tr><td><strong>Limpiar caché y forzar actualización</strong></td><td>Úsalo solo si el aviso vuelve a salir después de recargar. Limpia archivos temporales del navegador y reinicia la pantalla en limpio.</td></tr>
        <tr><td><strong>Prueba en ventana Incógnito</strong></td><td>Si un problema solo ocurre en ventana normal y <strong>no</strong> en Incógnito, la causa es casi siempre una extensión instalada en Chrome (traductor, bloqueador o gestor de contraseñas antiguo).</td></tr>
      </tbody>
    </table>

    <h3 class="sub-h">Checklist de calidad verificado</h3>
    <ul class="rules-list">
      <li>• <strong>Invariante Crítico 17 activo:</strong> Cada despliegue verifica automáticamente que <code>index.html</code> mantenga <code>translate="no" class="notranslate"</code>, que <code>domSafety.ts</code> esté montado antes de React y que <code>es.json</code> / <code>en.json</code> tengan 100% paridad de claves.</li>
      <li>• <strong>Cero regresiones en módulos estables:</strong> No se modificó WhatsApp Evolution (<code>+503 7971-8911</code>), Calificador IA, Facturación ni los cálculos de Cotizaciones Pro.</li>
      <li>• <strong>Cero errores en consola:</strong> Validado cambiando múltiples veces entre <strong>ES ↔ EN</strong> en <code>/leads</code> y <code>/company/integrations</code> con 0 excepciones <code>NotFoundError</code>.</li>
    </ul>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO Y CONTROL DE CALIDAD</div>
      <p class="body-p" style="margin-bottom:0;">Documento oficial de uso interno de <strong>Arias Group</strong>. Distribución autorizada para todo el personal operativo, soporte técnico y empresas cliente de Arias CRM. Validado mediante <code>npm run verify:all</code> (341 pruebas automatizadas y 18 invariantes críticos con 0 fallos).</p>
    </div>
  </div>
  ${ftr(5, TOTAL)}
</section>

</body>
</html>`;

fs.mkdirSync(SCRATCH_DIR, { recursive: true });
fs.mkdirSync(path.dirname(OUT_PDF), { recursive: true });
fs.writeFileSync(TMP_HTML, html, 'utf8');

const chrome = resolveChromePath();
execFileSync(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--print-to-pdf-no-header',
    `--print-to-pdf=${OUT_PDF}`,
    pathToFileURL(TMP_HTML).href,
  ],
  { stdio: 'pipe' },
);

const stat = fs.statSync(OUT_PDF);
console.log(`✅ SOP PDF generado: ${OUT_PDF} (${(stat.size / 1024).toFixed(1)} KB)`);
