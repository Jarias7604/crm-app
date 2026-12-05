import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/cecf294b-6df3-45fc-903c-1310eadc823c/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SHOTS_DIR = path.join(SCRATCH_DIR, 'sop_fin_nextfu_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Cotizaciones_Consolidadas_y_Proximo_Seguimiento_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_fin_nextfu_v1_0.html');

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

function loadShot(name) {
  const full = path.join(SHOTS_DIR, name);
  if (!fs.existsSync(full)) throw new Error(`Falta captura requerida: ${full}`);
  return `data:image/png;base64,${fs.readFileSync(full).toString('base64')}`;
}

const sMotor = loadShot('fin_01_motor_precios.png');
const sCotiz = loadShot('fin_02_cotizacion_consolidada.png');
const sLeads = loadShot('fin_03_leads_proximo_seguimiento.png');

const TOTAL = 4;
const DOC_CODE = 'SOP-COM-2026-12';

const hdr = () => `
  <div class="top-rule">
    <div class="brand">ARIAS GROUP</div>
    <div class="doc-code">${DOC_CODE} | Uso interno</div>
  </div>`;

const ftr = (pageNum, total) => `
  <div class="footer">
    <span>Arias CRM · Cotizaciones Consolidadas y Columna Próximo Seguimiento (v1.0)</span>
    <span>${String(pageNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${DOC_CODE} — Cotizaciones Consolidadas sin Desglose de Financiamiento y Columna Próximo Seguimiento</title>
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
    margin-bottom: 14px;
  }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: #111827; }
  .doc-code { font-size: 9.5px; color: #475569; font-weight: 500; }
  .kicker {
    font-size: 8.8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 5px;
  }
  .cover-title {
    font-size: 24.5px; font-weight: 800; color: #0f172a; line-height: 1.14; letter-spacing: -0.02em;
    margin-bottom: 8px;
  }
  .cover-sub { font-size: 10.8px; color: #334155; font-weight: 500; margin-bottom: 16px; line-height: 1.42; }
  h1.sec-h1 { font-size: 18px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.3px; color: #475569; line-height: 1.42; margin-bottom: 8px; }
  p.body-p { font-size: 9px; color: #1f2937; line-height: 1.44; margin-bottom: 6px; }
  h3.sub-h { font-size: 10.4px; font-weight: 800; color: #0f172a; margin: 9px 0 5px 0; }
  .step-hdr { font-size: 9.5px; font-weight: 800; color: #0f172a; margin: 5.5px 0 2px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  code {
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8.1px;
    background: #f1f5f9;
    color: #0f172a;
    padding: 0.5px 3.5px;
    border-radius: 2px;
  }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 8.3px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5.5px 8px;
    font-size: 8px; font-weight: 700;
  }
  table.inst td {
    padding: 5px 8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.34;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 8.9px; }
  .kv-table td { padding: 5.8px 9px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 30%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.35; }
  .diagram-wrap {
    margin: 7px 0 11px 0;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    padding: 9px 10px 6px 10px;
    background: #f8fafc;
  }
  .shot-frame {
    position: relative;
    width: 100%;
    border: 1px solid #cbd5e1;
    border-radius: 3px;
    overflow: hidden;
    line-height: 0;
    margin: 4px 0 3px 0;
    background: #ffffff;
  }
  .shot-frame.compact-76 { width: 76%; margin: 4px auto 3px auto; }
  .shot-frame.compact-94 { width: 94%; margin: 4px auto 3px auto; }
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
    top: -15px;
    left: -2px;
    background: #991B2B;
    color: #ffffff;
    font-size: 6.9px;
    font-weight: 800;
    padding: 2px 5.5px;
    line-height: 1.15;
    border-radius: 2px;
    white-space: nowrap;
  }
  .callout-tag.bottom { top: auto; bottom: -15px; }
  .callout-tag.right { left: auto; right: -2px; }
  .callout-tag.side-left {
    top: 2px;
    right: calc(100% + 6px);
    left: auto;
    width: 122px;
    max-width: 122px;
    white-space: normal;
    text-align: right;
  }
  .callout-tag.side-right {
    top: 2px;
    left: calc(100% + 6px);
    width: 145px;
    max-width: 145px;
    white-space: normal;
  }
  .fig-cap {
    font-size: 7.9px;
    color: #475569;
    line-height: 1.35;
    margin-bottom: 8px;
    text-align: center;
  }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 99px;
    font-size: 7.4px;
    font-weight: 800;
    white-space: nowrap;
  }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .b-red { background: #fee2e2; color: #991b1b; }
  .b-sky { background: #e0f2fe; color: #0369a1; }
  .b-slate { background: #f1f5f9; color: #475569; }
  .rules-list { list-style: none; margin: 4px 0 10px 0; }
  .rules-list li {
    font-size: 8.7px; color: #1f2937; line-height: 1.42; margin-bottom: 4.5px;
    padding-left: 10px; border-left: 2.2px solid #991B2B;
  }
  .privacy-box {
    border: 1px solid #cbd5e1;
    border-left: 3px solid #142136;
    background: #f8fafc;
    padding: 8px 11px;
    border-radius: 3px;
    margin-top: 8px;
  }
  .privacy-title {
    font-size: 8.1px; font-weight: 800; color: #142136; letter-spacing: 0.04em; margin-bottom: 3px;
  }
  .footer {
    border-top: 1px solid #cbd5e1;
    padding-top: 6px;
    display: flex;
    justify-content: space-between;
    font-size: 8px;
    color: #64748b;
  }
</style>
</head>
<body>

<!-- PAGE 1: PORTADA, CONTROL DOCUMENTAL Y FLUJO UNIFICADO SVG -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">PROCEDIMIENTO OPERATIVO ESTÁNDAR · COTIZADOR &amp; PIPELINE DE LEADS</div>
    <div class="cover-title">Cotizaciones Consolidadas sin Desglose de Financiamiento y Columna Próximo Seguimiento</div>
    <p class="cover-sub">Estándar operativo de <strong>Arias CRM</strong> para controlar la visibilidad del porcentaje de financiamiento en todo el ciclo comercial (web, link público, móvil y PDF) con cuadre exacto al centavo, y comparar <strong>Último</strong> vs. <strong>Próximo Seguimiento</strong> directamente desde la tabla de Leads.</p>

    <table class="kv-table">
      <tr><td class="kv-key">Código documental</td><td class="kv-val">${DOC_CODE} · Versión 1.0 (Diciembre 2026)</td></tr>
      <tr><td class="kv-key">Módulos cubiertos</td><td class="kv-val">Motor de Precios (<code>/financial-rules</code>), Cotizador / Propuesta Pública / PDF y Tabla de Leads (<code>/leads</code>)</td></tr>
      <tr><td class="kv-key">Audiencia operativa</td><td class="kv-val">Dirección Comercial, Administradores SaaS y Equipo de Ventas</td></tr>
      <tr><td class="kv-key">Responsable editorial</td><td class="kv-val">Dirección de Producto &amp; Ingeniería · ARIAS GROUP</td></tr>
      <tr><td class="kv-key">Clasificación</td><td class="kv-val">Uso interno corporativo · Multi-tenant SaaS</td></tr>
    </table>

    <h3 class="sub-h">Arquitectura centralizada de visibilidad y consolidación financiera</h3>
    <div class="diagram-wrap">
      <svg viewBox="0 0 680 144" width="100%" height="140" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#142136" />
          </marker>
        </defs>
        <!-- Node 1 -->
        <rect x="6" y="14" width="150" height="66" rx="5" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <rect x="6" y="14" width="150" height="19" rx="5" fill="#142136"/>
        <text x="81" y="27" text-anchor="middle" fill="#ffffff" font-size="8" font-weight="800">1. MOTOR DE PRECIOS</text>
        <text x="81" y="46" text-anchor="middle" fill="#0f172a" font-size="7.6" font-weight="700">2 controles sincronizados</text>
        <text x="81" y="58" text-anchor="middle" fill="#475569" font-size="7.1">• Por plan: show_breakdown</text>
        <text x="81" y="69" text-anchor="middle" fill="#475569" font-size="7.1">• Global: show_financing_breakdown</text>

        <line x1="156" y1="47" x2="182" y2="47" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Node 2 -->
        <rect x="184" y="14" width="166" height="66" rx="5" fill="#ffffff" stroke="#991B2B" stroke-width="1.6"/>
        <rect x="184" y="14" width="166" height="19" rx="5" fill="#991B2B"/>
        <text x="267" y="27" text-anchor="middle" fill="#ffffff" font-size="8" font-weight="800">2. HELPER ÚNICO (quoteUtils)</text>
        <text x="267" y="46" text-anchor="middle" fill="#0f172a" font-size="7.6" font-weight="700">buildPlanBreakdownDisplay()</text>
        <text x="267" y="58" text-anchor="middle" fill="#475569" font-size="7.1">Si oculto: absorbe recargo en base</text>
        <text x="267" y="69" text-anchor="middle" fill="#991B2B" font-size="7.1" font-weight="700">$650 + $130 → $780.00 (cuadre 1¢)</text>

        <line x1="350" y1="47" x2="376" y2="47" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Node 3 -->
        <rect x="378" y="14" width="296" height="66" rx="5" fill="#ffffff" stroke="#166534" stroke-width="1.6"/>
        <rect x="378" y="14" width="296" height="19" rx="5" fill="#166534"/>
        <text x="526" y="27" text-anchor="middle" fill="#ffffff" font-size="8" font-weight="800">3. LAS 5 SUPERFICIES DEL CICLO (PARIDAD 100%)</text>
        <text x="526" y="46" text-anchor="middle" fill="#0f172a" font-size="7.5" font-weight="700">CotizadorPro · CotizacionDetalle · Propuesta Pública · Móvil · PDF</text>
        <text x="526" y="58" text-anchor="middle" fill="#475569" font-size="7.1">• Jamás imprime "+ Financiamiento (X%)" ni oculta módulos adicionales</text>
        <text x="526" y="69" text-anchor="middle" fill="#475569" font-size="7.1">• Respeta ítems de tarifa mensual explícita (cero doble recargo)</text>

        <!-- Bottom note -->
        <rect x="6" y="92" width="668" height="46" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
        <text x="18" y="108" fill="#142136" font-size="7.9" font-weight="800">EXACTITUD CONTABLE GARANTIZADA:</text>
        <text x="18" y="120" fill="#334155" font-size="7.6">Ocultar el financiamiento solo consolida la presentación visual (Base consolidada + IVA = Total exacto).</text>
        <text x="18" y="131" fill="#334155" font-size="7.6">El cálculo interno de cuotas, IVA, descuentos manuales y generación de contratos no se altera ni en un centavo.</text>
      </svg>
    </div>

    <h3 class="sub-h">Ejemplo matemático verificado (Plan 12 Meses +20% oculto)</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:28%;">Concepto</th>
          <th style="width:36%;">Con desglose visible (<code>ON</code>)</th>
          <th style="width:36%;">Con desglose oculto / consolidado (<code>OFF</code>)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Licencia ILIMITADO</strong></td>
          <td>\$650.00</td>
          <td><strong>\$780.00</strong> <em>(absorbe \$130.00 sin mostrar % ni texto)</em></td>
        </tr>
        <tr>
          <td><strong>Línea Financiamiento</strong></td>
          <td><code>+ Financiamiento (20%)</code> → +\$130.00</td>
          <td><em>Oculta en web, móvil, link público y PDF</em></td>
        </tr>
        <tr>
          <td><strong>IVA (13%)</strong></td>
          <td>+\$101.40</td>
          <td>+\$101.40</td>
        </tr>
        <tr>
          <td><strong>Total (12 cuotas) / Cuota</strong></td>
          <td><strong>\$881.40</strong> (\$73.45 /cuota)</td>
          <td><strong>\$881.40</strong> (\$73.45 /cuota) — <em>cuadre 100% exacto</em></td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: PUNTO 1 — MOTOR DE PRECIOS Y COTIZACIÓN CONSOLIDADA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / OCULTAR Y CONSOLIDAR FINANCIAMIENTO EN COTIZACIONES</div>
    <h1 class="sec-h1">Configuración en Motor de Precios y vista consolidada</h1>
    <p class="lead-p">Al apagar <strong>Desglosar %</strong> en un plan (o el switch global en <strong>Variables Globales</strong>), el recargo de financiamiento se consolida automáticamente en todo el ciclo comercial.</p>

    <div class="shot-frame compact-76">
      <img src="${sMotor}" alt="Motor de Precios mostrando tarjetas de planes con insignia Oculto en cotización (consolidado)" />
      <div class="callout-box" style="left:83.2%; top:9.4%; width:14.4%; height:4.6%;">
        <span class="callout-tag right">1. Switch global en Variables Globales</span>
      </div>
      <div class="callout-box" style="left:19.6%; top:54.4%; width:25.2%; height:22.8%;">
        <span class="callout-tag side-right">2. Insignia clara por plan: financiamiento oculto y consolidado</span>
      </div>
    </div>
    <p class="fig-cap">Figura 1. Captura real (1440×900) de <code>/financial-rules</code>: cada tarjeta informa de inmediato cuando el plan opera en modo <strong>Oculto en cotización (consolidado)</strong>.</p>

    <div class="shot-frame compact-76">
      <img src="${sCotiz}" alt="Cotización consolidada mostrando Licencia ILIMITADO $780.00 + IVA $101.40 = Total $881.40 sin línea de financiamiento" />
      <div class="callout-box" style="left:31.0%; top:51.8%; width:27.0%; height:39.2%;">
        <span class="callout-tag side-left">3. Licencia consolidada (\$780.00) sin línea "+ Financiamiento (20%)"</span>
      </div>
      <div class="callout-box" style="left:58.8%; top:51.8%; width:27.0%; height:39.2%;">
        <span class="callout-tag right">4. Alternativa 1 Solo Pago (\$650 + IVA = \$734.50)</span>
      </div>
    </div>
    <p class="fig-cap">Figura 2. Captura real (1440×900) de la cotización (<code>/cotizaciones/:id</code> y <code>/propuesta/:id</code>): la línea de financiamiento desaparece por completo y las cifras suman exacto al centavo (<code>\$780.00 + \$101.40 = \$881.40</code>).</p>

    <div class="step-hdr"><span class="num">PASO 1.</span> Ocultar en un plan específico o de forma global</div>
    <p class="body-p">Para ocultar solo ciertos planes, edite cada tarjeta en <strong>Configuración → Gestión Financiera → Planes &amp; Financiamiento</strong> y apague <strong>Desglosar %</strong>. Para ocultarlo en todos los planes de su empresa a la vez (incluyendo links públicos y PDFs), entre a <strong>Variables Globales</strong>, apague <strong>Mostrar desglose de financiamiento</strong> y pulse <strong>Guardar Cambios</strong>.</p>

    <div class="step-hdr"><span class="num">PASO 2.</span> Verificar en Cotizador, Detalle, Link Público, Móvil y PDF</div>
    <p class="body-p" style="margin-bottom:0;">Las 5 superficies consumen el mismo motor <code>buildPlanBreakdownDisplay</code>. Si la cotización tiene módulos adicionales o suscripciones con tarifa mensual fija, los módulos siempre permanecen visibles y el recargo solo se absorbe en los ítems financiables.</p>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: PUNTO 2 — COLUMNA PRÓXIMO SEGUIMIENTO EN TABLA DE LEADS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / CONTROL VISUAL DE AGENDA EN PIPELINE DE LEADS</div>
    <h1 class="sec-h1">Columna Próximo Seguimiento junto a Último Seguimiento</h1>
    <p class="lead-p">En <strong>Leads</strong> (<code>/leads</code>), ahora puede comparar en la misma fila cuándo fue el último contacto y cuándo toca el próximo seguimiento, sin necesidad de abrir la ficha del prospecto.</p>

    <div class="shot-frame compact-94">
      <img src="${sLeads}" alt="Tabla de Leads mostrando las columnas Último Seguimiento y Próximo Seguimiento lado a lado con badges inteligentes" />
      <div class="callout-box" style="left:55.6%; top:47.8%; width:21.2%; height:39.2%;">
        <span class="callout-tag">1. Comparación directa lado a lado: Último vs. Próximo Seguimiento</span>
      </div>
      <div class="callout-box" style="left:89.9%; top:47.5%; width:7.4%; height:3.5%;">
        <span class="callout-tag bottom right">2. Selector de Columnas</span>
      </div>
    </div>
    <p class="fig-cap">Figura 3. Captura real (1440×900) de <code>/leads</code>: la columna <strong>PRÓXIMO SEGUIMIENTO</strong> aparece automáticamente a la derecha de <strong>ÚLTIMO SEGUIMIENTO</strong> con insignias codificadas por urgencia (<em>Hoy</em>, <em>Mañana</em>, <em>Vencido ayer</em>, <em>En 4d</em>).</p>

    <div class="step-hdr"><span class="num">PASO 3.</span> Comparar historial vs. compromiso futuro sin entrar al lead</div>
    <p class="body-p">Para usuarios existentes, la columna <strong>PRÓXIMO SEGUIMIENTO</strong> se inserta automáticamente a la derecha de <strong>ÚLTIMO SEGUIMIENTO</strong> respetando el resto de su orden personalizado. Puede arrastrar su encabezado para moverla u ocultarla/activarla desde el botón <strong>Columnas</strong>.</p>

    <div class="step-hdr"><span class="num">PASO 4.</span> Ordenar por urgencia en 1 clic</div>
    <p class="body-p">Haga clic en el encabezado <strong>PRÓXIMO SEGUIMIENTO</strong> para ordenar ascendente (<strong>vencidos y citas de hoy primero</strong>) o descendente (compromisos más lejanos primero). Los leads sin fecha agendada o en estado cerrado (<em>Perdido</em>, <em>Erróneo</em>, <em>Cerrado</em>, <em>Cliente</em>) siempre quedan al final de la tabla.</p>

    <h3 class="sub-h">Significado de insignias en Próximo Seguimiento (regla oficial 11:59 p.m. zona de empresa)</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:24%;">Insignia visual</th>
          <th style="width:32%;">Condición temporal</th>
          <th style="width:44%;">Interpretación operativa</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><span class="badge-pill b-red">Vencido ayer / Xd</span></td>
          <td>Día agendado estrictamente anterior a hoy</td>
          <td>Compromiso vencido en lead activo (pasó de las 11:59 p.m.). Requiere acción prioritaria inmediata.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-indigo">Hoy · hh:mm</span></td>
          <td>Agendado para el día actual (hasta 11:59 p.m.)</td>
          <td>Compromiso vigente de la jornada actual; nunca se marca rojo antes de medianoche.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-green">Mañana · hh:mm</span></td>
          <td>Agendado para el día hábil siguiente (+1d)</td>
          <td>Seguimiento próximo preparado para la jornada de mañana.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-sky">En Xd</span></td>
          <td>Agendado a 2 o más días calendario</td>
          <td>Compromiso futuro bajo control dentro del pipeline vivo.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-slate">—</span></td>
          <td>Sin fecha o lead terminal (Ganado/Perdido/Erróneo)</td>
          <td>Sin acción futura pendiente; evita alertas falsas en ciclos ya cerrados.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: MATRIZ DE ESCENARIOS, REGLAS DE ORO Y PRIVACIDAD -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / CONTROL DE CALIDAD, ESCENARIOS Y REGLAS DE ORO</div>
    <h1 class="sec-h1">Matriz de escenarios cubiertos y reglas operativas</h1>
    <p class="lead-p">Referencia rápida para el equipo comercial y de administración sobre casos reales cubiertos por pruebas automatizadas e Invariante 10.</p>

    <h3 class="sub-h">Escenarios verificados de punta a punta</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:40%;">Escenario operativo</th>
          <th style="width:20%;">Comportamiento</th>
          <th style="width:40%;">Garantía en Arias CRM</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Admin apaga <strong>Desglosar %</strong> en plan de 12 Meses (+20%) y abre la cotización o envía link público/PDF.</td>
          <td><span class="badge-pill b-green">Consolidado</span></td>
          <td>Desaparece <code>+ Financiamiento (20%)</code> y la licencia muestra el monto consolidado (\$780.00 + IVA = \$881.40).</td>
        </tr>
        <tr>
          <td>Cotización mixta con Licencia (\$650) + Sucursal (\$150) + Módulo Dual (\$42/mes = \$504) con financiamiento oculto.</td>
          <td><span class="badge-pill b-green">Cuadre exacto</span></td>
          <td>El 20% se absorbe solo en Licencia (\$780) y Sucursal (\$180); el Dual mantiene \$504 y <strong>ningún módulo se oculta</strong>.</td>
        </tr>
        <tr>
          <td>Cotización sin paquete base con descuento manual 10% sobre Pago Inicial y plan de 12 Meses.</td>
          <td><span class="badge-pill b-indigo">Etiqueta limpia</span></td>
          <td><code>sanitizeDiscountLabel()</code> impide que "Financiamiento (20%)" aparezca en la línea verde de descuento.</td>
        </tr>
        <tr>
          <td>Supervisor compara <strong>Último</strong> vs. <strong>Próximo Seguimiento</strong> en <code>/leads</code> y ordena ascendente.</td>
          <td><span class="badge-pill b-indigo">Prioridad real</span></td>
          <td>Los leads vencidos y de hoy suben al inicio; leads sin fecha o <em>Perdidos</em> se ordenan automáticamente al final.</td>
        </tr>
        <tr>
          <td>Asesor opera desde Nueva York (UTC-5) gestionando una empresa configurada en El Salvador (UTC-6).</td>
          <td><span class="badge-pill b-sky">Zona de empresa</span></td>
          <td>La fecha y estado (<em>Hoy</em> / <em>Vencido</em>) se calculan siempre en la zona horaria de la empresa.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Reglas de oro para el equipo comercial</h3>
    <ul class="rules-list">
      <li><strong>1. Consistencia comercial en cotizaciones:</strong> Cuando desee comunicar precios "llave en mano" sin mostrar intereses, apague <strong>Mostrar desglose de financiamiento</strong> en <strong>Variables Globales</strong> (o <strong>Desglosar %</strong> en cada plan). Web, móvil, link público y PDF se actualizarán al instante.</li>
      <li><strong>2. Revisión diaria del pipeline en 10 segundos:</strong> Use el ordenamiento ascendente en <strong>PRÓXIMO SEGUIMIENTO</strong> al iniciar la jornada para detectar primero los leads en rojo (<em>Vencido</em>) e índigo (<em>Hoy</em>), contrastándolos contra <strong>ÚLTIMO SEGUIMIENTO</strong>.</li>
      <li><strong>3. Cero leads huérfanos en pipeline activo:</strong> Todo lead en estado activo que muestre <code>—</code> en <strong>PRÓXIMO SEGUIMIENTO</strong> carece de próxima acción definida; agende su siguiente paso para mantener el ritmo comercial.</li>
    </ul>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO Y PRIVACIDAD DE CLIENTES</div>
      <p class="body-p" style="margin-bottom:0; font-size:8.4px; color:#334155;">
        Documento de uso estrictamente interno para personal autorizado de <strong>Arias Group</strong>. Todas las capturas corresponden a la interfaz real de <strong>Arias CRM</strong> renderizada con datos de demostración sanitizados para proteger la privacidad de clientes, montos comerciales y prospectos. Prohibida su reproducción o distribución externa sin autorización expresa de Dirección General.
      </p>
    </div>
  </div>
  ${ftr(4, TOTAL)}
</section>

</body>
</html>`;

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
  { stdio: 'inherit' },
);

const stat = fs.statSync(OUT_PDF);
console.log(`Generated SOP PDF: ${OUT_PDF} (${(stat.size / 1024).toFixed(1)} KB)`);
