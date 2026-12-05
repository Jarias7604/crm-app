import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/cecf294b-6df3-45fc-903c-1310eadc823c/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SHOTS_DIR = path.join(SCRATCH_DIR, 'sop_dedupe_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Proteccion_Anti_Duplicados_y_Fusion_Leads_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_dedupe_v1_0.html');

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

const sRadar = loadShot('dedupe_01_create_radar_block.png');
const sBlindSearch = loadShot('dedupe_02_blind_search_banner.png');
const sAdminMerge = loadShot('dedupe_03_admin_merge_modal.png');

const TOTAL = 4;
const DOC_CODE = 'SOP-COM-2026-13';

const hdr = () => `
  <div class="top-rule">
    <div class="brand">ARIAS GROUP</div>
    <div class="doc-code">${DOC_CODE} | Uso interno</div>
  </div>`;

const ftr = (pageNum, total) => `
  <div class="footer">
    <span>Arias CRM · Protección Anti-Duplicados Global y Fusión de Leads (v1.1)</span>
    <span>${String(pageNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${DOC_CODE} — Protección Anti-Duplicados Global, Radar Ciego de Carteras y Fusión de Prospectos</title>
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
    font-size: 23.5px; font-weight: 800; color: #0f172a; line-height: 1.14; letter-spacing: -0.02em;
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
  .shot-frame.compact-94 { width: 94%; margin: 5px auto 4px auto; }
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
    margin-bottom: 8px;
    text-align: center;
  }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 99px;
    font-size: 7.3px;
    font-weight: 800;
    white-space: nowrap;
  }
  .b-red { background: #fee2e2; color: #991b1b; }
  .b-amber { background: #fef3c7; color: #92400e; }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .rules-list { list-style: none; margin: 4px 0 9px 0; }
  .rules-list li {
    font-size: 8.6px; color: #1f2937; line-height: 1.42; margin-bottom: 4.5px;
    padding-left: 10px; border-left: 2.2px solid #991B2B;
  }
  .privacy-box {
    border: 1px solid #cbd5e1;
    border-left: 3px solid #142136;
    background: #f8fafc;
    padding: 7.5px 10px;
    border-radius: 3px;
    margin-top: 7px;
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

<!-- PAGE 1: PORTADA, CONTROL DOCUMENTAL Y ARQUITECTURA DE 3 PILARES (SVG) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">PROCEDIMIENTO OPERATIVO ESTÁNDAR · GESTIÓN DE CARTERAS &amp; CALIDAD DE DATOS</div>
    <div class="cover-title">Protección Anti-Duplicados Global, Radar Ciego y Fusión Atómica de Leads</div>
    <p class="cover-sub">Estándar operativo de <strong>Arias CRM</strong> para mantener la vista comercial limpia y enfocada por vendedor sin permitir fichas duplicadas entre carteras, habilitando detección ciega en tiempo real (<em>Blind Dedupe</em>), solicitudes de transferencia en 1 clic y fusión atómica con historial íntegro para Administradores.</p>

    <table class="kv-table">
      <tr><td class="kv-key">Código documental</td><td class="kv-val">${DOC_CODE} · Versión 1.1 (Diciembre 2026)</td></tr>
      <tr><td class="kv-key">Módulos cubiertos</td><td class="kv-val">Lead Discovery (<code>/leads</code>), Nuevo Prospecto, Radar Global Ciego y Centro Anti-Duplicados</td></tr>
      <tr><td class="kv-key">Audiencia operativa</td><td class="kv-val">Dirección Comercial, Administradores SaaS y Equipo de Ventas</td></tr>
      <tr><td class="kv-key">Responsable editorial</td><td class="kv-val">Dirección de Producto &amp; Ingeniería · ARIAS GROUP</td></tr>
      <tr><td class="kv-key">Clasificación</td><td class="kv-val">Uso interno corporativo · Multi-tenant SaaS con aislamiento estricto</td></tr>
    </table>

    <h3 class="sub-h">Arquitectura de 3 Pilares ("Vista Limpia + Radar Global Ciego")</h3>
    <div class="diagram-wrap">
      <svg viewBox="0 0 700 186" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;">
        <defs>
          <marker id="arrNavy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#142136"/>
          </marker>
          <marker id="arrCrim" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#991B2B"/>
          </marker>
        </defs>

        <!-- Actor Left -->
        <rect x="8" y="16" width="150" height="62" rx="5" fill="#142136"/>
        <text x="83" y="34" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">ASESOR DE VENTAS</text>
        <text x="83" y="49" text-anchor="middle" fill="#cbd5e1" font-size="8">Vista limpia: solo su cartera</text>
        <text x="83" y="63" text-anchor="middle" fill="#93c5fd" font-size="7.8">Busca o crea un prospecto</text>

        <!-- Arrow to Blind RPCs -->
        <line x1="158" y1="47" x2="196" y2="47" stroke="#142136" stroke-width="1.7" marker-end="url(#arrNavy)"/>

        <!-- Center Security Definer Gate -->
        <rect x="200" y="10" width="236" height="74" rx="5" fill="#ffffff" stroke="#991B2B" stroke-width="1.8"/>
        <text x="318" y="27" text-anchor="middle" fill="#991B2B" font-size="9" font-weight="800">RADAR CIEGO (POSTGRES SECURITY DEFINER)</text>
        <text x="318" y="41" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="700">Escanea toda la empresa dentro del mismo tenant</text>
        <text x="318" y="55" text-anchor="middle" fill="#475569" font-size="7.6">Normaliza teléfono (últimos 8 dígitos), email y nombre</text>
        <text x="318" y="69" text-anchor="middle" fill="#166534" font-size="7.6" font-weight="700">Solo devuelve: Nombre · Estado · Asesor · Última actividad</text>

        <!-- Arrows to Pilar 1 & Pilar 2 -->
        <line x1="436" y1="30" x2="474" y2="30" stroke="#991B2B" stroke-width="1.6" marker-end="url(#arrCrim)"/>
        <line x1="436" y1="64" x2="474" y2="64" stroke="#142136" stroke-width="1.6" marker-end="url(#arrNavy)"/>

        <!-- Pilar 1 -->
        <rect x="478" y="8" width="214" height="44" rx="4" fill="#fef2f2" stroke="#b91c1c" stroke-width="1.3"/>
        <text x="585" y="23" text-anchor="middle" fill="#991b1b" font-size="8.6" font-weight="800">PILAR 1: RADAR AL CREAR PROSPECTO</text>
        <text x="585" y="37" text-anchor="middle" fill="#1f2937" font-size="7.6">Bloquea exactos (Tel/Email) · 1 clic transferencia</text>

        <!-- Pilar 2 -->
        <rect x="478" y="58" width="214" height="44" rx="4" fill="#fffbeb" stroke="#d97706" stroke-width="1.3"/>
        <text x="585" y="73" text-anchor="middle" fill="#92400e" font-size="8.6" font-weight="800">PILAR 2: "EXISTE EN OTRA CARTERA"</text>
        <text x="585" y="87" text-anchor="middle" fill="#1f2937" font-size="7.6">Banner al buscar en /leads · Cero datos privados</text>

        <!-- Divider -->
        <line x1="12" y1="114" x2="688" y2="114" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4 3"/>

        <!-- Admin Pilar 3 -->
        <rect x="8" y="124" width="150" height="54" rx="5" fill="#142136"/>
        <text x="83" y="143" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">ADMINISTRADOR</text>
        <text x="83" y="158" text-anchor="middle" fill="#cbd5e1" font-size="7.9">Botón Duplicados en /leads</text>
        <text x="83" y="170" text-anchor="middle" fill="#86efac" font-size="7.7">Política SaaS + Fusión</text>

        <line x1="158" y1="151" x2="196" y2="151" stroke="#142136" stroke-width="1.7" marker-end="url(#arrNavy)"/>

        <rect x="200" y="124" width="492" height="54" rx="5" fill="#ecfdf5" stroke="#059669" stroke-width="1.5"/>
        <text x="446" y="141" text-anchor="middle" fill="#065f46" font-size="9" font-weight="800">PILAR 3: CENTRO ANTI-DUPLICADOS Y FUSIÓN ATÓMICA (merge_duplicate_leads)</text>
        <text x="446" y="155" text-anchor="middle" fill="#1f2937" font-size="7.9">Agrupa fichas repetidas · El Admin elige Principal vs. Duplicada · Auto-completa campos vacíos</text>
        <text x="446" y="169" text-anchor="middle" fill="#047857" font-size="7.8" font-weight="700">Traslada 100% de llamadas, seguimientos, cotizaciones, facturas, chats y memoria IA · Auditoría automática</text>
      </svg>
    </div>

    <h3 class="sub-h">Resumen de beneficios operativos y blindaje de privacidad</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:22%;">Pilar / Mecanismo</th>
          <th style="width:42%;">Qué resuelve en el día a día</th>
          <th style="width:36%;">Garantía de privacidad y seguridad</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Pilar 1 · Radar al Crear</strong></td>
          <td>Detiene duplicados en tiempo real al escribir teléfono, correo o nombre en <em>Nuevo Prospecto</em>, sin importar qué asesor sea el dueño.</td>
          <td>Nunca muestra notas privadas, precios ni el teléfono/correo de la ficha de otro compañero.</td>
        </tr>
        <tr>
          <td><strong>Pilar 2 · Búsqueda Ciega</strong></td>
          <td>Cuando un asesor busca un cliente que no está en su tabla, el CRM le avisa si existe en otra cartera y quién lo atiende.</td>
          <td>Mantiene la tabla principal limpia por vendedor y habilita solicitud formal de transferencia.</td>
        </tr>
        <tr>
          <td><strong>Pilar 3 · Fusión Atómica</strong></td>
          <td>Detecta y consolida duplicados históricos (ej. dos fichas del mismo cliente en distintas carteras) en 1 clic desde Admin.</td>
          <td>Exclusivo de Administradores del mismo tenant; reasigna dinámicamente todas las llaves foráneas SQL.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: PILAR 1 — RADAR ANTI-DUPLICADOS EN NUEVO PROSPECTO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">PILAR 1 · PREVENCIÓN EN TIEMPO REAL AL CREAR PROSPECTOS</div>
    <h1 class="sec-h1">Radar Anti-Duplicados en "Nuevo Prospecto"</h1>
    <p class="lead-p">Al completar los datos de contacto en <code>Nuevo Prospecto</code>, el CRM consulta en segundo plano (320 ms) toda la base de la empresa mediante el RPC <code>check_lead_duplicates_global</code>. Aunque el vendedor solo vea sus propios leads, el radar detecta coincidencias en la cartera de cualquier compañero.</p>

    <div class="shot-frame compact-94">
      <img src="${sRadar}" alt="Radar Anti-Duplicados bloqueando creación de prospecto duplicado" />
      <div class="callout-box" style="left:19.6%; top:44.5%; width:59.6%; height:20.2%;">
        <div class="callout-tag">1. Alerta global ciega (propietario y motivo)</div>
      </div>
      <div class="callout-box" style="left:64.3%; top:56.1%; width:12.8%; height:4.2%;">
        <div class="callout-tag bottom right">2. Solicitar transferencia (1 clic)</div>
      </div>
      <div class="callout-box" style="left:28.1%; top:89.8%; width:52.1%; height:6.4%;">
        <div class="callout-tag right">3. Botón bloqueado en duplicado exacto</div>
      </div>
    </div>
    <div class="fig-cap">Figura 1. Ejemplo real: Diana intenta registrar a "Ana Daysi Cocar" con formato local "71776953"; el radar normaliza contra "+50371776953" de Grecia, bloquea la creación y ofrece solicitar transferencia.</div>

    <div class="step-hdr"><span class="num">PASO 1.1</span>Normalización inteligente de teléfonos, correos y nombres</div>
    <p class="body-p">El motor elimina prefijos, espacios y guiones para comparar los últimos 8 dígitos del teléfono (<code>+503 7890-1234</code>, <code>50378901234</code> y <code>7890-1234</code> son reconocidos como idénticos), compara correos sin distinción de mayúsculas y normaliza nombres sin tildes.</p>

    <div class="step-hdr"><span class="num">PASO 1.2</span>Comportamiento según tipo de coincidencia y política SaaS</div>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:22%;">Tipo de coincidencia</th>
          <th style="width:20%;">Severidad</th>
          <th style="width:58%;">Acción aplicada en el formulario</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Teléfono o Correo idéntico</strong></td>
          <td><span class="badge-pill b-red">DUPLICADO EXACTO</span></td>
          <td>Con política <code>block_exact</code> (predeterminada), bloquea el botón de creación (también validado antes del <code>INSERT</code>). Permite <strong>Solicitar transferencia</strong> o <strong>Abrir ficha</strong> si pertenece al usuario/Admin.</td>
        </tr>
        <tr>
          <td><strong>Nombre o Empresa similar</strong></td>
          <td><span class="badge-pill b-amber">POSIBLE DUPLICADO</span></td>
          <td>Muestra tarjeta ámbar con el propietario actual y exige marcar la casilla <em>"Confirmo que es una persona/empresa distinta"</em> antes de habilitar el botón de guardado.</td>
        </tr>
        <tr>
          <td><strong>Modo "Solo advertir"</strong></td>
          <td><span class="badge-pill b-indigo">POLÍTICA WARN_ONLY</span></td>
          <td>Si el Administrador cambia la política de la empresa a <code>warn_only</code>, incluso coincidencias exactas permiten creación solo tras confirmación explícita en pantalla.</td>
        </tr>
      </tbody>
    </table>

    <div class="step-hdr"><span class="num">PASO 1.3</span>Solicitud de transferencia en 1 clic</div>
    <p class="body-p">Al presionar <strong>Solicitar transferencia</strong>, el RPC <code>request_lead_transfer</code> envía una notificación inmediata dentro del CRM al <strong>asesor propietario actual</strong> y a todos los <strong>Administradores activos</strong> de la empresa, evitando duplicar esfuerzos comerciales sobre el mismo cliente.</p>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: PILAR 2 — BÚSQUEDA GLOBAL CIEGA ("EXISTE EN OTRA CARTERA") -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">PILAR 2 · VISIBILIDAD LIMPIA SIN CREACIÓN A CIEGAS</div>
    <h1 class="sec-h1">Búsqueda Global Ciega: "Existe en Otra Cartera"</h1>
    <p class="lead-p">Los vendedores con vista restringida a su propia cartera mantienen una tabla limpia y enfocada. Sin embargo, al escribir al menos 3 caracteres en el buscador de <code>/leads</code>, el sistema ejecuta automáticamente el radar ciego <code>search_leads_blind_global</code> sobre las demás carteras de la empresa.</p>

    <div class="shot-frame">
      <img src="${sBlindSearch}" alt="Banner Radar Global Coincidencias en Otra Cartera al buscar en Lead Discovery" />
      <div class="callout-box" style="left:36.8%; top:7.4%; width:17.5%; height:5.8%;">
        <div class="callout-tag bottom">1. Buscador del asesor</div>
      </div>
      <div class="callout-box" style="left:19.8%; top:27.1%; width:78.2%; height:17.2%;">
        <div class="callout-tag">2. Banner "Existe en otra cartera" (metadatos seguros)</div>
      </div>
      <div class="callout-box" style="left:83.4%; top:36.0%; width:12.6%; height:4.3%;">
        <div class="callout-tag bottom right">3. Coordinar en 1 clic</div>
      </div>
    </div>
    <div class="fig-cap">Figura 2. Al buscar "Ana Daysi", la tabla de Diana permanece vacía (0 de 2 prospectos), pero el Radar Global le informa al instante que ya existe en la cartera de Grecia Navarro.</div>

    <div class="step-hdr"><span class="num">PASO 2.1</span>Por qué elimina el problema raíz de los duplicados por rol</div>
    <p class="body-p">Antes de esta arquitectura, cuando un vendedor buscaba un cliente asignado a otro compañero obtenía cero resultados y asumía que no existía en el CRM, creando una segunda ficha. Con el Radar Global Ciego, el asesor recibe confirmación instantánea de existencia sin romper el aislamiento de carteras.</p>

    <div class="step-hdr"><span class="num">PASO 2.2</span>Matriz estricta de datos expuestos vs. protegidos en búsquedas ciegas</div>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:46%;">Información visible en el banner ciego</th>
          <th style="width:54%;">Información estrictamente oculta (protegida en SQL)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Nombre del prospecto y empresa registrada</td>
          <td>Teléfono y correo electrónico completo del prospecto</td>
        </tr>
        <tr>
          <td>Estado comercial actual (ej. <em>En seguimiento</em>, <em>Negociación</em>)</td>
          <td>Notas privadas de seguimiento, llamadas y transcripciones</td>
        </tr>
        <tr>
          <td>Nombre del asesor asignado (ej. <em>Grecia Navarro</em>)</td>
          <td>Valor del negocio, cotizaciones, propuestas y documentos</td>
        </tr>
        <tr>
          <td>Fecha de última actividad comercial registrada</td>
          <td>Mensajes de WhatsApp, tickets y memoria del Calificador IA</td>
        </tr>
      </tbody>
    </table>

    <div class="step-hdr"><span class="num">PASO 2.3</span>Flujo recomendado para el asesor de ventas</div>
    <ul class="rules-list">
      <li><strong>Siempre buscar antes de registrar:</strong> Ingresa nombre, empresa o últimos dígitos del teléfono en el buscador superior de <code>/leads</code>.</li>
      <li><strong>Si aparece en el banner de otra cartera:</strong> Haz clic en <strong>Solicitar transferencia</strong> para alertar al propietario actual y al Administrador; no intentes crear otra ficha con un teléfono alternativo.</li>
    </ul>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: PILAR 3 — CENTRO ANTI-DUPLICADOS, FUSIÓN ATÓMICA Y POLÍTICA SAAS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">PILAR 3 · GOBIERNO ADMINISTRATIVO, POLÍTICA SAAS Y FUSIÓN EN 1 CLIC</div>
    <h1 class="sec-h1">Centro Anti-Duplicados y Fusión Atómica de Prospectos</h1>
    <p class="lead-p">Los Administradores ven el botón <code>Duplicados</code> en la barra superior de <code>/leads</code> con un contador en vivo de grupos detectados por teléfono, correo o nombre completo. Desde un solo panel pueden configurar la política SaaS de la empresa y fusionar fichas repetidas sin perder un solo registro.</p>

    <div class="shot-frame compact-94">
      <img src="${sAdminMerge}" alt="Modal Centro Anti-Duplicados y Fusión mostrando buscador, COTIZADO, próximo seguimiento, responsable final y fusión en 1 clic" />
      <div class="callout-box" style="left:61.3%; top:33.1%; width:22.8%; height:4.4%;">
        <div class="callout-tag right">1. Buscador instantáneo de grupos</div>
      </div>
      <div class="callout-box" style="left:16.8%; top:45.6%; width:66.3%; height:19.8%;">
        <div class="callout-tag">2. Comparativa (COTIZADO + Próx. seguimiento)</div>
      </div>
      <div class="callout-box" style="left:17.3%; top:67.7%; width:65.4%; height:3.8%;">
        <div class="callout-tag right">3. Responsable final + anti doble contacto</div>
      </div>
      <div class="callout-box" style="left:71.2%; top:72.7%; width:11.1%; height:4.4%;">
        <div class="callout-tag bottom right">4. Fusión atómica</div>
      </div>
    </div>
    <div class="fig-cap">Figura 3. El Centro Anti-Duplicados agrupa por estación, permite buscar entre decenas de grupos, muestra COTIZADO y Próximo Seguimiento en cada ficha, elige Responsable final y unifica todo en 1 sola ficha.</div>

    <div class="step-hdr"><span class="num">PASO 3.1</span>Cómo unificar dos fichas en 1 sola sin perder cotizaciones ni demos</div>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:15%;">Paso</th>
          <th style="width:85%;">Acción del Administrador</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>1. Buscar</strong></td>
          <td>En <code>/leads</code> haz clic en <strong>Duplicados</strong> y usa el buscador interno (nombre, teléfono o asesor) para localizar el grupo al instante.</td>
        </tr>
        <tr>
          <td><strong>2. Elegir Principal</strong></td>
          <td>El sistema preselecciona la ficha más completa (<span class="badge-pill b-green">FICHA PRINCIPAL</span>, ej. la que tiene <code>COTIZADO</code> y correo). Puedes hacer clic en cualquier tarjeta para invertirla.</td>
        </tr>
        <tr>
          <td><strong>3. Asignar dueño</strong></td>
          <td>Selecciona el <strong>Responsable final</strong> (ej. quien lleva la demo de mañana) y mantén activa la casilla <em>Reasignar seguimientos pendientes y notificar al otro asesor</em> para evitar doble llamada.</td>
        </tr>
        <tr>
          <td><strong>4. Fusionar</strong></td>
          <td>Haz clic en <strong>Fusionar en 1 clic</strong> → <strong>Confirmar Fusión</strong>. Quedará <strong>1 sola ficha</strong> con cotizaciones, notas, llamadas y el <strong>próximo seguimiento más cercano activo</strong>; la copia duplicada se elimina.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Garantías técnicas e integridad de datos de la fusión atómica (v1.1)</h3>
    <ul class="rules-list">
      <li><strong>Transferencia total + Próximo Seguimiento inteligente:</strong> Reasigna dinámicamente todas las llaves foráneas y tablas núcleo (<code>cotizaciones</code>, <code>follow_ups</code>, <code>call_activities</code>, <code>tickets</code>, <code>contracts</code>, <code>clients</code>, <code>notifications</code>), conserva el enlace <code>cotizacion:</code> y recalcula <code>next_followup_date</code> a la cita activa más próxima entre ambas fichas.</li>
      <li><strong>Aislamiento por estación, anti doble contacto y auditoría:</strong> Agrupa estrictamente dentro del mismo <code>company_id</code> (incluso en <em>Todas las Estaciones</em>), notifica al asesor anterior para evitar doble llamada y registra el evento en <code>audit_logs</code> (<code>lead.merged</code>).</li>
    </ul>

    <div class="privacy-box">
      <div class="privacy-title">CONTROL DE CALIDAD, AUDITORÍA Y USO INTERNO · ARIAS GROUP</div>
      <p class="body-p" style="margin-bottom:0;">Documento oficial de operación interna de <strong>Arias CRM</strong> (${DOC_CODE} v1.1). Verificado mediante 270 pruebas automatizadas, Invariante Crítico #11 y pruebas integrales en Chrome. Cualquier modificación a las reglas de deduplicación o fusión requiere actualizar este SOP.</p>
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
