import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/cecf294b-6df3-45fc-903c-1310eadc823c/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SHOTS_DIR = path.join(SCRATCH_DIR, 'sop_gcal_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Google_Calendar_Edicion_Equipo_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_gcal_team_edit_v1_0.html');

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
  if (!fs.existsSync(full)) {
    throw new Error(`Falta captura requerida: ${full}`);
  }
  const buf = fs.readFileSync(full);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const sDayView = loadShot('gcal_01_calendar_day_team.png');
const sEventDetail = loadShot('gcal_02_event_detail_modal.png');
const sEditModal = loadShot('gcal_03_edit_modal_team_tz.png');

const TOTAL = 4;
const DOC_CODE = 'SOP-COM-2026-11';

const hdr = () => `
  <div class="top-rule">
    <div class="brand">ARIAS GROUP</div>
    <div class="doc-code">${DOC_CODE} | Uso interno</div>
  </div>`;

const ftr = (pageNum, total) => `
  <div class="footer">
    <span>Arias CRM · Manual Operativo: Google Calendar de Equipo y Zonas Horarias (v1.0)</span>
    <span>${String(pageNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${DOC_CODE} — Google Calendar de Equipo: Edición Multi-Asesor y Zonas Horarias</title>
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
    font-size: 25.5px; font-weight: 800; color: #0f172a; line-height: 1.14; letter-spacing: -0.02em;
    margin-bottom: 8px;
  }
  .cover-sub { font-size: 11px; color: #334155; font-weight: 500; margin-bottom: 16px; line-height: 1.42; }
  h1.sec-h1 { font-size: 18.5px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.5px; color: #475569; line-height: 1.42; margin-bottom: 8px; }
  p.body-p { font-size: 9.1px; color: #1f2937; line-height: 1.44; margin-bottom: 6px; }
  h3.sub-h { font-size: 10.6px; font-weight: 800; color: #0f172a; margin: 10px 0 5px 0; }
  .step-hdr { font-size: 9.6px; font-weight: 800; color: #0f172a; margin: 6px 0 2px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  code {
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8.2px;
    background: #f1f5f9;
    color: #0f172a;
    padding: 0.5px 3.5px;
    border-radius: 2px;
  }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 8.4px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5.8px 8px;
    font-size: 8.1px; font-weight: 700;
  }
  table.inst td {
    padding: 5.3px 8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.34;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 9px; }
  .kv-table td { padding: 6px 9px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 30%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.35; }
  .diagram-wrap {
    margin: 8px 0 12px 0;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    padding: 10px 10px 6px 10px;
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
  .shot-frame.compact-84 { width: 84%; margin: 4px auto 3px auto; }
  .shot-frame.compact-92 { width: 92%; margin: 4px auto 3px auto; }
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
    font-size: 7px;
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
    right: calc(100% + 5px);
    left: auto;
    max-width: 158px;
    white-space: normal;
    text-align: right;
  }
  .callout-tag.side-right {
    top: 2px;
    left: calc(100% + 6px);
    width: 136px;
    max-width: 136px;
    white-space: normal;
  }
  .fig-cap {
    font-size: 8px;
    color: #475569;
    line-height: 1.36;
    margin-bottom: 8px;
    text-align: center;
  }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 99px;
    font-size: 7.5px;
    font-weight: 800;
    white-space: nowrap;
  }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .b-red { background: #fee2e2; color: #991b1b; }
  .b-amber { background: #fef3c7; color: #92400e; }
  .rules-list { list-style: none; margin: 4px 0 10px 0; }
  .rules-list li {
    font-size: 8.8px; color: #1f2937; line-height: 1.42; margin-bottom: 4.5px;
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
    font-size: 8.2px; font-weight: 800; color: #142136; letter-spacing: 0.04em; margin-bottom: 3px;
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

<!-- PAGE 1: PORTADA, CONTROL DOCUMENTAL Y ARQUITECTURA SVG -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">PROCEDIMIENTO OPERATIVO ESTÁNDAR · MÓDULO CALENDARIO GOOGLE</div>
    <div class="cover-title">Google Calendar de Equipo:<br/>Edición Multi-Asesor y Zonas Horarias</div>
    <p class="cover-sub">Guía oficial para editar reuniones de cualquier asesor desde el calendario de equipo en <strong>Arias CRM</strong> (agregar asistentes, cubrir demos y ajustar horarios), preservando enlaces de Google Meet y eliminando desfases entre zonas horarias (p. ej. Nueva York UTC-5 vs. El Salvador UTC-6).</p>

    <table class="kv-table">
      <tr><td class="kv-key">Código documental</td><td class="kv-val">${DOC_CODE} · Versión 1.0 (Diciembre 2026)</td></tr>
      <tr><td class="kv-key">Sistema / Módulo</td><td class="kv-val">Arias CRM (<code>www.ariascrm.com/calendar</code>) · Integración <code>google-calendar-sync</code></td></tr>
      <tr><td class="kv-key">Alcance operativo</td><td class="kv-val">Administradores, Supervisores con calendario de equipo y Asesores comerciales multi-país</td></tr>
      <tr><td class="kv-key">Responsable editorial</td><td class="kv-val">Dirección de Producto &amp; Ingeniería · ARIAS GROUP</td></tr>
      <tr><td class="kv-key">Clasificación</td><td class="kv-val">Uso interno corporativo · Multi-tenant SaaS</td></tr>
    </table>

    <h3 class="sub-h">Arquitectura punta a punta de edición segura en calendarios de equipo</h3>
    <div class="diagram-wrap">
      <svg viewBox="0 0 680 154" width="100%" height="148" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#142136" />
          </marker>
        </defs>
        <!-- Node 1 -->
        <rect x="6" y="16" width="144" height="66" rx="5" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <rect x="6" y="16" width="144" height="19" rx="5" fill="#142136"/>
        <text x="78" y="29" text-anchor="middle" fill="#ffffff" font-size="8.2" font-weight="800">1. SYNC MULTI-CALENDARIO</text>
        <text x="78" y="49" text-anchor="middle" fill="#0f172a" font-size="7.8" font-weight="700">fetch_events_multi</text>
        <text x="78" y="61" text-anchor="middle" fill="#475569" font-size="7.2">Etiqueta _integrationId,</text>
        <text x="78" y="72" text-anchor="middle" fill="#475569" font-size="7.2">_integrationEmail y _calendarId</text>

        <line x1="150" y1="49" x2="176" y2="49" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Node 2 -->
        <rect x="178" y="16" width="150" height="66" rx="5" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <rect x="178" y="16" width="150" height="19" rx="5" fill="#142136"/>
        <text x="253" y="29" text-anchor="middle" fill="#ffffff" font-size="8.2" font-weight="800">2. DEDUPLICACIÓN + UI</text>
        <text x="253" y="49" text-anchor="middle" fill="#0f172a" font-size="7.8" font-weight="700">Prioriza copia Organizador</text>
        <text x="253" y="61" text-anchor="middle" fill="#475569" font-size="7.2">Proyecta hora en zona del evento</text>
        <text x="253" y="72" text-anchor="middle" fill="#991B2B" font-size="7.2" font-weight="700">+ Píldora hora local del usuario</text>

        <line x1="328" y1="49" x2="354" y2="49" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Node 3 -->
        <rect x="356" y="16" width="152" height="66" rx="5" fill="#ffffff" stroke="#991B2B" stroke-width="1.6"/>
        <rect x="356" y="16" width="152" height="19" rx="5" fill="#991B2B"/>
        <text x="432" y="29" text-anchor="middle" fill="#ffffff" font-size="8.2" font-weight="800">3. GUARDIA RBAC + FALLBACK</text>
        <text x="432" y="49" text-anchor="middle" fill="#0f172a" font-size="7.8" font-weight="700">JWT + Misma Empresa</text>
        <text x="432" y="61" text-anchor="middle" fill="#475569" font-size="7.2">Dueño o Admin de la empresa</text>
        <text x="432" y="72" text-anchor="middle" fill="#475569" font-size="7.2">GET previo localiza organizador</text>

        <line x1="508" y1="49" x2="534" y2="49" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Node 4 -->
        <rect x="536" y="16" width="138" height="66" rx="5" fill="#ffffff" stroke="#166534" stroke-width="1.6"/>
        <rect x="536" y="16" width="138" height="19" rx="5" fill="#166534"/>
        <text x="605" y="29" text-anchor="middle" fill="#ffffff" font-size="8.2" font-weight="800">4. GOOGLE PATCH SEGURO</text>
        <text x="605" y="49" text-anchor="middle" fill="#0f172a" font-size="7.8" font-weight="700">PATCH (nunca PUT)</text>
        <text x="605" y="61" text-anchor="middle" fill="#475569" font-size="7.2">Conserva Google Meet y RSVPs</text>
        <text x="605" y="72" text-anchor="middle" fill="#475569" font-size="7.2">Notifica invitados y CRM</text>

        <!-- Bottom note bar -->
        <rect x="6" y="98" width="668" height="44" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
        <text x="18" y="114" fill="#991B2B" font-size="8" font-weight="800">POR QUÉ EXISTÍA EL ERROR [404] NOT FOUND:</text>
        <text x="18" y="127" fill="#334155" font-size="7.7">Antes, al editar una demo creada por otro asesor, el CRM enviaba el token del usuario conectado (p. ej. Admin) buscando el evento en su calendario primary.</text>
        <text x="18" y="137" fill="#334155" font-size="7.7">Ahora cada evento recuerda su calendario dueño (_integrationId + _calendarId), valida RBAC de empresa y actualiza vía PATCH preservando el Meet.</text>
      </svg>
    </div>

    <h3 class="sub-h">Garantías técnicas incorporadas en esta versión</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:26%;">Capacidad</th>
          <th style="width:37%;">Comportamiento anterior (riesgo)</th>
          <th style="width:37%;">Solución de raíz implementada</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Calendario destino</strong></td>
          <td>Usaba siempre el Google Calendar del usuario actual (error <code>[404] Not Found</code> en eventos de colegas).</td>
          <td>Identifica y actualiza el calendario dueño real (<code>_integrationId</code> + <code>_calendarId</code>) con fallback en la misma empresa.</td>
        </tr>
        <tr>
          <td><strong>Zonas horarias multi-país</strong></td>
          <td>Cargaba la hora local de la PC (p. ej. 09:00 NY) bajo etiqueta El Salvador (UTC-6), moviendo la cita +1h al guardar.</td>
          <td>Proyecta fecha/hora en la zona del evento (08:00 SV) y muestra píldora automática con la hora local del usuario (09:00 NY).</td>
        </tr>
        <tr>
          <td><strong>Enlace de Google Meet</strong></td>
          <td>Usaba <code>PUT</code> sin <code>conferenceData</code>, arriesgando eliminar el link de videollamada o los RSVPs previos.</td>
          <td>Usa <code>PATCH</code> con fusión de asistentes (preserva <code>responseStatus</code>, <code>displayName</code>, Meet y recordatorios).</td>
        </tr>
        <tr>
          <td><strong>Aislamiento SaaS</strong></td>
          <td>Sin validación explícita de pertenencia de empresa y rol en servidor en <code>update_event</code>.</td>
          <td>Valida JWT vía <code>auth.getUser()</code> + RBAC estricto por <code>company_id</code> (bloqueo fail-closed anti-IDOR).</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: PASO 1 Y PASO 2 — CALENDARIO DE EQUIPO Y DETALLE DE REUNIÓN -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / LOCALIZAR Y VERIFICAR LA REUNIÓN DEL EQUIPO</div>
    <h1 class="sec-h1">Agenda unificada y lectura clara de zonas horarias</h1>
    <p class="lead-p">Los Administradores y supervisores con permiso de equipo visualizan todas las demos agendadas por los asesores o el Calificador IA en una sola vista, con referencia horaria inequívoca.</p>

    <div class="shot-frame compact-76">
      <img src="${sDayView}" alt="Vista Día del Calendario con reuniones Google del equipo" />
      <div class="callout-box" style="left:33.5%; top:7.0%; width:51.0%; height:4.8%;">
        <span class="callout-tag">1. Activar filtro Google y vista Día para revisar demos de la jornada</span>
      </div>
      <div class="callout-box" style="left:41.0%; top:47.0%; width:53.8%; height:13.2%;">
        <span class="callout-tag bottom">2. Clic sobre la demo del asesor (p. ej. 8:00 a. m. hora El Salvador)</span>
      </div>
    </div>
    <p class="fig-cap">Figura 1. Captura real (1440×900) de <code>/calendar</code> en vista Día con el filtro <strong>Google</strong> activo: las demos de todo el equipo se consolidan y deduplican priorizando siempre la copia del organizador.</p>

    <div class="shot-frame compact-76">
      <img src="${sEventDetail}" alt="Modal de detalle de evento Google mostrando agenda dueña y hora dual" />
      <div class="callout-box" style="left:43.5%; top:14.7%; width:13.2%; height:3.1%;">
        <span class="callout-tag">3. Agenda dueña del evento</span>
      </div>
      <div class="callout-box" style="left:32.8%; top:26.5%; width:32.2%; height:11.6%;">
        <span class="callout-tag side-right">4. Hora del evento (El Salvador) + equivalencia local (NY)</span>
      </div>
      <div class="callout-box" style="left:49.6%; top:80.2%; width:16.7%; height:5.4%;">
        <span class="callout-tag bottom right">5. Botón Editar Reunión</span>
      </div>
    </div>
    <p class="fig-cap">Figura 2. Captura real (1440×900) de la ficha del evento: antes de editar, el sistema identifica claramente el correo dueño de la agenda, la hora en zona de empresa (<code>8:00 a. m.</code>) y la equivalencia local del operador (<code>9:00 a. m.</code> en Nueva York).</p>

    <div class="step-hdr"><span class="num">PASO 1.</span> Abrir la reunión del equipo desde Calendario</div>
    <p class="body-p">En <strong>Calendario</strong>, encienda el botón <strong>Google</strong> y seleccione la reunión que desea revisar o cubrir. Si varios miembros del equipo están invitados al mismo evento, Arias CRM selecciona automáticamente la copia del <strong>organizador real</strong> para habilitar permisos completos de edición.</p>

    <div class="step-hdr"><span class="num">PASO 2.</span> Confirmar horario dual y pulsar "Editar Reunión"</div>
    <p class="body-p" style="margin-bottom:0;">Verifique en la tarjeta <strong>Fecha &amp; Hora</strong> tanto la hora oficial de la reunión como su equivalente local (cuando opera desde otro país) y haga clic en <strong>Editar Reunión</strong>.</p>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: PASO 3 Y PASO 4 — EDICIÓN MULTI-ASESOR SIN DESFASE HORARIO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / EDITAR REUNIÓN DE OTRO ASESOR Y AGREGAR ASISTENTES</div>
    <h1 class="sec-h1">Modal de edición consciente del organizador y del huso horario</h1>
    <p class="lead-p">Al abrir una reunión perteneciente a otro asesor, el editor se conecta de forma transparente al calendario dueño del evento, conserva el enlace de Google Meet y protege el horario exacto.</p>

    <div class="shot-frame compact-92">
      <img src="${sEditModal}" alt="Modal Editar Reunión mostrando calendario dueño, hora 08:00 AM, equivalencia NY y asistente agregado" />
      <div class="callout-box" style="left:26.5%; top:6.2%; width:45.6%; height:22.4%;">
        <span class="callout-tag">1. Encabezado + tarjeta confirman el calendario dueño (Edición de Equipo)</span>
      </div>
      <div class="callout-box" style="left:27.4%; top:40.2%; width:43.2%; height:22.6%;">
        <span class="callout-tag side-right">2. Hora exacta en El Salvador (08:00 AM) + píldora en tu hora local (9:00 a. m. NY)</span>
      </div>
      <div class="callout-box" style="left:27.4%; top:74.4%; width:44.0%; height:19.6%;">
        <span class="callout-tag bottom">3. Agregar tu correo en Asistentes y confirmar con Guardar y Notificar</span>
      </div>
    </div>
    <p class="fig-cap">Figura 3. Captura real (1440×900) ejecutada en navegador configurado en <code>America/New_York</code> editando una demo de <code>America/El_Salvador</code>: la hora permanece exacta en <strong>08:00 AM</strong> (El Salvador), se informa <strong>9:00 a. m. – 9:30 a. m.</strong> en hora local y el correo del administrador queda agregado sin generar error 404.</p>

    <div class="step-hdr"><span class="num">PASO 3.</span> Verificar el calendario dueño y agregar tu correo (u otro asesor)</div>
    <p class="body-p">Confirme en la parte superior la etiqueta <strong>Editando en calendario de &lt;correo-asesor&gt;</strong> y la insignia <strong>Edición de Equipo</strong>. En el campo <strong>Asistentes</strong>, escriba su correo (o pulse un chip rápido del equipo) y presione <code>Enter</code> o el botón <strong>+</strong>. Los asistentes existentes conservan intacto su estado de confirmación (RSVP).</p>

    <div class="step-hdr"><span class="num">PASO 4.</span> Confirmar horario (opcional) y guardar con notificación</div>
    <p class="body-p">La hora mostrada corresponde siempre a la <strong>Zona Horaria seleccionada</strong>. Si cambia el selector de Zona Horaria en modo edición (por ejemplo, de El Salvador a US Eastern Time), el CRM convierte automáticamente el reloj (<code>08:00</code> → <code>09:00</code>) para no mover la reunión por accidente. Al final del formulario verá el bloque verde <strong>Google Meet activo</strong> confirmando que el enlace de videollamada se conservará sin cambios.</p>
    <p class="body-p" style="margin-bottom:0;">Pulse <strong>Guardar y Notificar</strong> para enviar la invitación oficial de Google Calendar (con el mismo enlace de Meet) al nuevo asistente, o <strong>Solo Guardar</strong> si no desea emitir correos de actualización.</p>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: MATRIZ RBAC, ESCENARIOS PRÁCTICOS, REGLAS Y PRIVACIDAD -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / SEGURIDAD MULTI-TENANT, ESCENARIOS Y REGLAS DE ORO</div>
    <h1 class="sec-h1">Matriz de permisos y control operativo</h1>
    <p class="lead-p">Reglas estrictas aplicadas en el servidor (<code>supabase/functions/google-calendar-sync</code>) para equilibrar agilidad comercial y aislamiento total entre empresas SaaS.</p>

    <h3 class="sub-h">Matriz de autorización RBAC en edición de eventos Google</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:26%;">Perfil del usuario</th>
          <th style="width:18%;">Calendario propio</th>
          <th style="width:22%;">Calendario de colega (misma empresa)</th>
          <th style="width:34%;">Calendario de otra empresa (SaaS)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Super Admin / Owner</strong></td>
          <td><span class="badge-pill b-green">Permitido</span></td>
          <td><span class="badge-pill b-green">Permitido + Fallback</span></td>
          <td><span class="badge-pill b-indigo">Permitido en modo gestión / simulación</span></td>
        </tr>
        <tr>
          <td><strong>Company Admin / Manager</strong></td>
          <td><span class="badge-pill b-green">Permitido</span></td>
          <td><span class="badge-pill b-green">Permitido + Fallback</span></td>
          <td><span class="badge-pill b-red">Bloqueado (Anti-IDOR)</span></td>
        </tr>
        <tr>
          <td><strong>Rol con <code>calendar_view_team</code></strong></td>
          <td><span class="badge-pill b-green">Permitido</span></td>
          <td><span class="badge-pill b-green">Permitido</span></td>
          <td><span class="badge-pill b-red">Bloqueado (Anti-IDOR)</span></td>
        </tr>
        <tr>
          <td><strong>Colaborador estándar</strong></td>
          <td><span class="badge-pill b-green">Permitido</span></td>
          <td><span class="badge-pill b-red">Bloqueado (solo lectura)</span></td>
          <td><span class="badge-pill b-red">Bloqueado (Anti-IDOR)</span></td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Escenarios prácticos resueltos de raíz</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:42%;">Escenario operativo</th>
          <th style="width:19%;">Resultado esperado</th>
          <th style="width:39%;">Cómo responde Arias CRM</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Un asesor no puede cubrir su demo de las <strong>8:00 a. m. SV</strong> y el Admin (desde NY) se agrega como asistente.</td>
          <td><span class="badge-pill b-green">Invitación enviada</span></td>
          <td>Actualiza vía <code>PATCH</code> en el calendario del asesor, mantiene el mismo Google Meet y envía invitación al Admin sin alterar la hora.</td>
        </tr>
        <tr>
          <td>El Admin ya estaba invitado a la reunión de un asesor y edita título, hora o participantes.</td>
          <td><span class="badge-pill b-green">Edición autorizada</span></td>
          <td>La deduplicación elige la copia del organizador (<code>organizer.self = true</code>) en vez de la copia de invitado.</td>
        </tr>
        <tr>
          <td>El Admin no tiene su Google Calendar personal conectado, pero necesita editar la demo de un asesor que sí lo tiene.</td>
          <td><span class="badge-pill b-green">Operativo</span></td>
          <td>El modal resuelve la integración del asesor dueño del evento sin exigir conexión personal del Admin.</td>
        </tr>
        <tr>
          <td>Un usuario cambia el selector de <strong>Zona Horaria</strong> en modo edición para verificar la hora en su país.</td>
          <td><span class="badge-pill b-indigo">Conversión exacta</span></td>
          <td>Convierte fecha y hora al instante UTC equivalente (ej. <code>08:00 SV</code> ↔ <code>09:00 NY</code>) evitando desplazar la cita.</td>
        </tr>
        <tr>
          <td>Un evento fue eliminado directamente en Google Calendar antes de abrir el editor en CRM.</td>
          <td><span class="badge-pill b-amber">Aviso claro</span></td>
          <td>El <code>GET</code> previo detecta la ausencia y devuelve mensaje claro en español en lugar de un <code>[404]</code> críptico.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Reglas de oro para el equipo</h3>
    <ul class="rules-list">
      <li><strong>1. Reasignar el lead vs. sumarse al Meet:</strong> Reasignar un prospecto en <code>/leads</code> actualiza el dueño comercial en el CRM; para recibir el enlace e invitación en su correo, agregue su email desde <strong>Calendario → Editar Reunión → Guardar y Notificar</strong>.</li>
      <li><strong>2. Verificar la píldora de hora local:</strong> Al coordinar entre países (p. ej. Nueva York y El Salvador), use la píldora <em>Tu hora local</em> para confirmar de un vistazo la equivalencia exacta antes de guardar.</li>
      <li><strong>3. Nunca compartir contraseñas de Google:</strong> Con la edición de equipo basada en RBAC, los administradores cubren reuniones de asesores directamente desde su propia sesión en Arias CRM con trazabilidad completa.</li>
    </ul>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO Y PRIVACIDAD DE CLIENTES</div>
      <p class="body-p" style="margin-bottom:0; font-size:8.4px; color:#334155;">
        Documento de uso estrictamente interno para personal autorizado de <strong>Arias Group</strong>. Las capturas corresponden a la interfaz real de <strong>Arias CRM</strong> con datos de demostración sanitizados para proteger la privacidad de clientes y prospectos. Prohibida su distribución externa sin autorización expresa de Dirección General.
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
