import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/cecf294b-6df3-45fc-903c-1310eadc823c/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SHOTS_DIR = path.join(SCRATCH_DIR, 'sop_lean_toolbar_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Vista_Lean_Lead_Discovery_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_lean_toolbar_v1_0.html');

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

const sClean = loadShot('lean_01_clean_default.png');
const sTools = loadShot('lean_02_tools_menu.png');
const sMoreFilters = loadShot('lean_03_more_filters.png');
const sCalendar = loadShot('lean_04_calendar_no_overlap.png');

const TOTAL = 4;
const DOC_CODE = 'SOP-COM-2026-14';

const hdr = () => `
  <div class="top-rule">
    <div class="brand">ARIAS GROUP</div>
    <div class="doc-code">${DOC_CODE} | Uso interno</div>
  </div>`;

const ftr = (pageNum, total) => `
  <div class="footer">
    <span>Arias CRM · Vista Lean de Lead Discovery — Comandos, Filtros y Rendimiento (v1.1)</span>
    <span>${String(pageNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${DOC_CODE} — Vista Lean de Lead Discovery: Barra de Comandos y Filtros Inteligentes</title>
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
    font-size: 24px; font-weight: 800; color: #0f172a; line-height: 1.14; letter-spacing: -0.02em;
    margin-bottom: 8px;
  }
  .cover-sub { font-size: 10.4px; color: #334155; font-weight: 500; margin-bottom: 14px; line-height: 1.42; }
  h1.sec-h1 { font-size: 17.5px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.2px; color: #475569; line-height: 1.42; margin-bottom: 8px; }
  p.body-p { font-size: 8.9px; color: #1f2937; line-height: 1.44; margin-bottom: 6px; }
  h3.sub-h { font-size: 10.2px; font-weight: 800; color: #0f172a; margin: 9px 0 5px 0; }
  .step-hdr { font-size: 9.4px; font-weight: 800; color: #0f172a; margin: 5.5px 0 2px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  code {
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8px;
    background: #f1f5f9;
    color: #0f172a;
    padding: 0.5px 3.5px;
    border-radius: 2px;
  }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 9px; font-size: 8.2px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5.5px 8px;
    font-size: 7.9px; font-weight: 700;
  }
  table.inst td {
    padding: 5px 8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.34;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 13px; font-size: 8.8px; }
  .kv-table td { padding: 5.5px 9px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 30%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.35; }
  .diagram-wrap {
    margin: 7px 0 10px 0;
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
    margin: 5px 0 4px 0;
    background: #ffffff;
  }
  .shot-frame.compact-88 { width: 88%; margin: 4px auto 3px auto; }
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
  .fig-cap {
    font-size: 7.8px;
    color: #475569;
    line-height: 1.35;
    margin-bottom: 7px;
    text-align: center;
  }
  .rules-list { list-style: none; margin: 4px 0 8px 0; }
  .rules-list li {
    font-size: 8.6px; color: #1f2937; line-height: 1.42; margin-bottom: 4px;
    padding-left: 10px; border-left: 2.2px solid #991B2B;
  }
  .privacy-box {
    border: 1px solid #cbd5e1;
    border-left: 3px solid #142136;
    background: #f8fafc;
    padding: 7.5px 10px;
    border-radius: 3px;
    margin-top: 6px;
  }
  .privacy-title {
    font-size: 8px; font-weight: 800; color: #142136; letter-spacing: 0.04em; margin-bottom: 2.5px;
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

<!-- PAGE 1: PORTADA, CONTROL DOCUMENTAL Y JERARQUÍA VISUAL LEAN (SVG) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">PROCEDIMIENTO OPERATIVO ESTÁNDAR · EXPERIENCIA DE USUARIO &amp; PRODUCTIVIDAD COMERCIAL</div>
    <div class="cover-title">Vista Lean de Lead Discovery: Comandos y Filtros Inteligentes</div>
    <p class="cover-sub">Estándar de interfaz limpia (<em>Lean UI</em>) en <strong>Arias CRM</strong> (<code>/leads</code>): prioriza las acciones de uso diario en dos barras horizontales sin saltos de línea y agrupa herramientas administrativas y filtros ocasionales en menús contextuales ordenados, sin eliminar ninguna funcionalidad.</p>

    <table class="kv-table">
      <tr><td class="kv-key">Código documental</td><td class="kv-val">${DOC_CODE} · Versión 1.1 (Diciembre 2026)</td></tr>
      <tr><td class="kv-key">Módulo cubierto</td><td class="kv-val">Lead Discovery (<code>/leads</code>) — Barra de Comandos y Barra de Filtros</td></tr>
      <tr><td class="kv-key">Audiencia operativa</td><td class="kv-val">Dirección Comercial, Administradores y Equipo de Ventas</td></tr>
      <tr><td class="kv-key">Responsable editorial</td><td class="kv-val">Dirección de Producto &amp; Ingeniería · ARIAS GROUP</td></tr>
      <tr><td class="kv-key">Clasificación</td><td class="kv-val">Uso interno corporativo · Estándar Lean UX</td></tr>
    </table>

    <h3 class="sub-h">Jerarquía Lean de 2 Niveles (Uso Diario vs. Ocasional)</h3>
    <div class="diagram-wrap">
      <svg viewBox="0 0 700 176" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;">
        <!-- Row 1 Box -->
        <rect x="8" y="10" width="684" height="68" rx="5" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <rect x="8" y="10" width="132" height="68" rx="5" fill="#142136"/>
        <text x="74" y="39" text-anchor="middle" fill="#ffffff" font-size="9.2" font-weight="800">FILA 1 · COMANDOS</text>
        <text x="74" y="54" text-anchor="middle" fill="#cbd5e1" font-size="7.6">1 sola línea (cero wrap)</text>

        <rect x="152" y="22" width="136" height="44" rx="4" fill="#eef2ff" stroke="#4449AA" stroke-width="1.2"/>
        <text x="220" y="40" text-anchor="middle" fill="#1e1b4b" font-size="8.2" font-weight="800">Buscador amplio</text>
        <text x="220" y="54" text-anchor="middle" fill="#475569" font-size="7.3">Nombre, tel, email, empresa</text>

        <rect x="298" y="22" width="84" height="44" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="340" y="40" text-anchor="middle" fill="#0f172a" font-size="8.2" font-weight="800">Vistas</text>
        <text x="340" y="54" text-anchor="middle" fill="#475569" font-size="7.3">Lista · Cards · Kanban</text>

        <rect x="392" y="22" width="90" height="44" rx="4" fill="#fef2f2" stroke="#b91c1c" stroke-width="1.2"/>
        <text x="437" y="40" text-anchor="middle" fill="#991b1b" font-size="8.2" font-weight="800">Duplicados</text>
        <text x="437" y="54" text-anchor="middle" fill="#991b1b" font-size="7.1">Solo si contador &gt; 0</text>

        <rect x="492" y="22" width="92" height="44" rx="4" fill="#f8fafc" stroke="#64748b" stroke-width="1.2"/>
        <text x="538" y="40" text-anchor="middle" fill="#0f172a" font-size="8.2" font-weight="800">Herramientas ▾</text>
        <text x="538" y="54" text-anchor="middle" fill="#475569" font-size="7.1">Excel, Import, IA</text>

        <rect x="594" y="22" width="88" height="44" rx="4" fill="#4449AA"/>
        <text x="638" y="40" text-anchor="middle" fill="#ffffff" font-size="8.2" font-weight="800">+ Nuevo</text>
        <text x="638" y="54" text-anchor="middle" fill="#e0e7ff" font-size="7.3">CTA Principal</text>

        <!-- Row 2 Box -->
        <rect x="8" y="96" width="684" height="68" rx="5" fill="#ffffff" stroke="#991B2B" stroke-width="1.5"/>
        <rect x="8" y="96" width="132" height="68" rx="5" fill="#991B2B"/>
        <text x="74" y="125" text-anchor="middle" fill="#ffffff" font-size="9.2" font-weight="800">FILA 2 · FILTROS</text>
        <text x="74" y="140" text-anchor="middle" fill="#fecdd3" font-size="7.6">80% uso diario visible</text>

        <rect x="152" y="108" width="290" height="44" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="297" y="126" text-anchor="middle" fill="#0f172a" font-size="8.4" font-weight="800">4 Filtros Diarios: Estado · Responsable · Prioridad · Producto</text>
        <text x="297" y="140" text-anchor="middle" fill="#475569" font-size="7.3">Siempre a 1 clic de distancia sobre una sola línea horizontal</text>

        <rect x="454" y="108" width="132" height="44" rx="4" fill="#eef2ff" stroke="#4449AA" stroke-width="1.2"/>
        <text x="520" y="126" text-anchor="middle" fill="#3730a3" font-size="8.2" font-weight="800">+ Más filtros</text>
        <text x="520" y="140" text-anchor="middle" fill="#475569" font-size="7.2">Rubro, Fuente, Urgencia, Pérdida</text>

        <rect x="598" y="108" width="84" height="44" rx="4" fill="#f0fdfa" stroke="#0d9488" stroke-width="1.2"/>
        <text x="640" y="126" text-anchor="middle" fill="#115e59" font-size="8.2" font-weight="800">Período</text>
        <text x="640" y="140" text-anchor="middle" fill="#0f766e" font-size="7.2">Alineado derecha</text>
      </svg>
    </div>

    <h3 class="sub-h">Mapa de reubicación (cero funcionalidades eliminadas)</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:28%;">Control / Acción</th>
          <th style="width:24%;">Frecuencia de uso</th>
          <th style="width:48%;">Ubicación en la Vista Lean</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Buscar, Vistas, + Nuevo Prospecto</strong></td>
          <td>Constante (cada minuto)</td>
          <td><strong>Fila 1 principal</strong> con buscador amplio y CTA protagonista siempre a la derecha.</td>
        </tr>
        <tr>
          <td><strong>Duplicados (contador rojo)</strong></td>
          <td>Alerta condicional</td>
          <td>Visible en <strong>Fila 1</strong> solo cuando existen duplicados (&gt;0); al limpiar pasa silenciosamente a <em>Herramientas</em>.</td>
        </tr>
        <tr>
          <td><strong>Exportar, Importar, Plantilla, Campos Excel, Calificador IA</strong></td>
          <td>Ocasional / Admin</td>
          <td>Organizados en el menú <strong>Herramientas ▾</strong> bajo dos secciones: <em>Datos</em> y <em>Configuración &amp; IA</em>.</td>
        </tr>
        <tr>
          <td><strong>Estado, Responsable, Prioridad, Producto, Período</strong></td>
          <td>Diario (80% del equipo)</td>
          <td><strong>Fila 2 de filtros</strong> en una sola línea limpia, sin saltos huérfanos.</td>
        </tr>
        <tr>
          <td><strong>Rubro, Fuente, Urgencia, Punto de Mejora, Motivo/Etapa pérdida</strong></td>
          <td>Análisis puntual</td>
          <td>Agrupados en <strong>Más filtros</strong> con contador activo y chips removibles al aplicarse.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: VISTA LIMPIA POR DEFECTO (1 SOLA LÍNEA POR BARRA) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">NIVEL 1 · BARRA DE COMANDOS Y FILTROS DIARIOS</div>
    <h1 class="sec-h1">Vista Limpia en Dos Líneas sin Sobrecarga Visual</h1>
    <p class="lead-p">Al abrir <code>/leads</code> en escritorio (1280px y 1440px), el usuario lee inmediatamente el pulso del pipeline, busca sin cortes de texto, cambia de vista o crea un nuevo prospecto sin distracciones ni botones huérfanos en segundas líneas.</p>

    <div class="shot-frame">
      <img src="${sClean}" alt="Vista Lean de Lead Discovery en 1440x900 con encabezado y filtros en una sola línea" />
      <div class="callout-box" style="left:44.8%; top:7.4%; width:13.0%; height:4.8%;">
        <div class="callout-tag">1. Buscador limpio</div>
      </div>
      <div class="callout-box" style="left:66.1%; top:7.4%; width:19.7%; height:4.8%;">
        <div class="callout-tag">2. Duplicados + Herramientas</div>
      </div>
      <div class="callout-box" style="left:86.2%; top:7.4%; width:11.0%; height:4.8%;">
        <div class="callout-tag right">3. CTA Principal</div>
      </div>
      <div class="callout-box" style="left:19.6%; top:14.0%; width:78.4%; height:5.8%;">
        <div class="callout-tag bottom">4. 4 filtros diarios + Más filtros + Período en 1 sola línea</div>
      </div>
    </div>
    <div class="fig-cap">Figura 1. Vista Lean real en 1440×900: encabezado y filtros ocupan únicamente 2 franjas horizontales ordenadas; la tabla de leads gana mayor espacio útil visible desde el primer segundo.</div>

    <div class="step-hdr"><span class="num">PRINCIPIO 1</span>Jerarquía visual intuitiva ("habla con la vista")</div>
    <p class="body-p">Solo existen dos acentos de color fuertes en el encabezado: el botón primario <strong>+ Nuevo Prospecto</strong> en índigo (acción comercial principal) y la alerta condicional <strong>Duplicados</strong> en rojo cuando existen fichas repetidas por resolver. El resto de controles mantiene tonos neutros para reducir fatiga visual.</p>

    <div class="step-hdr"><span class="num">PRINCIPIO 2</span>Regla de 1 sola línea, capas Z-Index blindadas y cambio de vista instantáneo</div>
    <p class="body-p">Verificado con geometría de caja en <code>1440×900</code> y <code>1280×800</code> (diferencia vertical ≤ 4 px) y móvil <code>390×844</code> (<code>0px</code> overflow). Todos los menús del encabezado y el calendario <strong>Período</strong> operan en capa superior (<code>z-80</code>) sobre <strong>Columnas</strong> (<code>z-20</code>) y tarjetas KPI. El cambio entre <strong>Lista · Cards · Kanban</strong> usa memoización <code>React.memo</code>, índices O(1), renderizado por viewport y columnas Kanban paginadas (25 iniciales + <em>Mostrar más</em>) para responder al instante incluso con +2,300 leads.</p>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: MENÚ HERRAMIENTAS Y POPOVER + MÁS FILTROS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">NIVEL 2 · ACCIONES SECUNDARIAS Y FILTROS AVANZADOS BAJO DEMANDA</div>
    <h1 class="sec-h1">Menú "Herramientas" y Panel "+ Más filtros"</h1>
    <p class="lead-p">Todo lo que se usa de forma ocasional permanece a 1 clic de distancia, organizado por categorías claras que evitan memorizar ubicaciones.</p>

    <div class="shot-frame compact-88">
      <img src="${sTools}" alt="Menú Herramientas abierto mostrando Excel, CSV, Importar, Anti-Duplicados, Campos Excel y Calificador IA" />
      <div class="callout-box" style="left:65.5%; top:12.6%; width:20.3%; height:45.2%;">
        <div class="callout-tag right">1. Herramientas organizadas</div>
      </div>
    </div>
    <div class="fig-cap">Figura 2. Menú Herramientas: separa Datos (Exportar Excel/CSV, Importar, Plantilla) de Configuración &amp; IA (Centro Anti-Duplicados, Campos Excel y Calificador IA).</div>

    <div class="shot-frame compact-88">
      <img src="${sMoreFilters}" alt="Panel Más filtros abierto con Perfilamiento y Análisis de Pérdida" />
      <div class="callout-box" style="left:60.5%; top:19.5%; width:32.0%; height:43.0%;">
        <div class="callout-tag right">2. Filtros ocasionales por grupo</div>
      </div>
    </div>
    <div class="fig-cap">Figura 3. Panel Más filtros: agrupa Rubro, Fuente, Urgencia, Punto de Mejora, Motivo y Etapa de pérdida; cuando hay alguno activo, aparece un contador en el botón y chips removibles debajo.</div>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: BLINDAJE Z-INDEX DE CALENDARIO Y RENDIMIENTO SUB-150MS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">NIVEL 3 · CALIDAD VISUAL (Z-INDEX) Y VELOCIDAD OPERATIVA</div>
    <h1 class="sec-h1">Calendario sin Solapamiento y Cambio de Vista Instantáneo</h1>
    <p class="lead-p">Todos los popovers del encabezado y el calendario <strong>Período</strong> operan en capa superior (<code>z-[80]</code>) por encima de controles flotantes de tabla y tarjetas KPI, mientras la vista optimizada elimina pausas al cambiar entre Lista, Cards y Kanban.</p>

    <div class="shot-frame compact-88">
      <img src="${sCalendar}" alt="Calendario Rango de fechas en Período superpuesto limpiamente sobre Columnas sin solapamiento" />
      <div class="callout-box" style="left:73.2%; top:19.8%; width:22.8%; height:25.6%;">
        <div class="callout-tag right">1. Rango de fechas limpio (z-80 sobre Columnas z-20)</div>
      </div>
    </div>
    <div class="fig-cap">Figura 4. Captura real en Chrome (1440×900, 1,204 leads): el panel Rango de fechas y el botón Aplicar flotan limpios sobre la tabla y sobre el botón Columnas.</div>

    <h3 class="sub-h">Arquitectura de Capas Z-Index y Rendimiento Verificado</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:26%;">Área / Métrica</th>
          <th style="width:30%;">Estándar Aplicado</th>
          <th style="width:44%;">Resultado Medido (Chrome 1440×900 · 1,204 Leads)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Popovers /leads y /cotizaciones</strong></td>
          <td>Encabezado <code>z-[45]/z-[40]</code> · menús y calendario <code>z-[80]</code></td>
          <td><code>Rango de fechas</code> siempre encima de <strong>Columnas</strong> (<code>z-20</code>) y tarjetas KPI (<code>z-10/z-20</code>); cero solapamientos.</td>
        </tr>
        <tr>
          <td><strong>Cambio Lista → Cards → Kanban → Lista</strong></td>
          <td><code>React.memo</code>, índices O(1), Kanban paginado (25/col) y render por viewport</td>
          <td><strong>Cards: 84 ms · Kanban: 79 ms · Lista: 133 ms</strong> (reducción desde ~1,000 ms; sin animaciones bloqueantes de 500 ms).</td>
        </tr>
        <tr>
          <td><strong>Modales cerrados y móvil</strong></td>
          <td>Montaje condicional de modales y separación desktop/mobile con <code>matchMedia</code></td>
          <td>Cero nodos ocultos redundantes en escritorio y <code>0px</code> de desborde horizontal en móvil <code>390×844</code>.</td>
        </tr>
      </tbody>
    </table>

    <div class="privacy-box">
      <div class="privacy-title">CONTROL DE CALIDAD Y ESTÁNDAR EDITORIAL · ARIAS GROUP</div>
      <p class="body-p" style="margin-bottom:0;">Documento oficial de Arias CRM (${DOC_CODE} v1.1). Protegido por los Invariantes Críticos #12 y #13 en <code>verify-critical-invariants.mjs</code> y verificado con 272 pruebas automatizadas y 9/9 aserciones QA en Chrome con +1,200 leads (1440×900, 1280×800 y móvil 390×844).</p>
    </div>
  </div>
  ${ftr(4, TOTAL)}
</section>

</body>
</html>
`;

fs.mkdirSync(path.dirname(TMP_HTML), { recursive: true });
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

const stats = fs.statSync(OUT_PDF);
console.log(`PDF generado exitosamente: ${OUT_PDF} (${(stats.size / 1024).toFixed(1)} KB)`);
