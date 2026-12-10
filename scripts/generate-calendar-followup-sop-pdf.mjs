import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/e14a74bb-7f9c-424f-9eab-2b247f41cd51/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SCRATCH_SHOTS = path.join(SCRATCH_DIR, 'shots_v13');
const OUT_PDF = path.join(
  WORKSPACE,
  'docs',
  'SOP_Calendario_Seguimientos_Dia_Completo_Arias_CRM.pdf'
);
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_calendario_dia_completo_v1_3.html');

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
  const full = path.join(SCRATCH_SHOTS, name);
  if (!fs.existsSync(full)) {
    throw new Error(`Falta captura requerida: ${full}`);
  }
  const buf = fs.readFileSync(full);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const sLeadsTz = loadShot('v13_01_leads_table_tz.png');
const sDrawerTrigger = loadShot('v13_02_drawer_next_trigger.png');
const sReprogramarModal = loadShot('v13_03_reprogramar_modal.png');
const sCalMes = loadShot('v13_05_calendario_mes.png');
const sEventoVencido = loadShot('v13_06_evento_vencido_reagendar.png');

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
    margin-bottom: 14px;
  }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: #111827; }
  .doc-code { font-size: 9.5px; color: #475569; font-weight: 500; }
  .kicker {
    font-size: 8.8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 4.5px;
  }
  .cover-title {
    font-size: 26px; font-weight: 800; color: #0f172a; line-height: 1.13; letter-spacing: -0.02em;
    margin-bottom: 9px;
  }
  .cover-sub { font-size: 11.4px; color: #334155; font-weight: 500; margin-bottom: 18px; line-height: 1.4; }
  h1.sec-h1 { font-size: 19px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.6px; color: #475569; line-height: 1.4; margin-bottom: 8px; }
  p.body-p { font-size: 9.1px; color: #1f2937; line-height: 1.42; margin-bottom: 6px; }
  h3.sub-h { font-size: 10.6px; font-weight: 800; color: #0f172a; margin: 9px 0 5.5px 0; }
  .step-hdr { font-size: 9.6px; font-weight: 800; color: #0f172a; margin: 6px 0 2.5px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 9.5px; font-size: 8.4px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5.5px 8px;
    font-size: 8.2px; font-weight: 700;
  }
  table.inst td {
    padding: 5.2px 8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.33;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 9.2px; }
  .kv-table td { padding: 6.2px 9.5px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 29%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.35; }
  .diagram-wrap { margin: 7px 0 8px 0; }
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
  .shot-frame.compact-76 {
    width: 76%;
    margin: 3px auto 2px auto;
  }
  .shot-frame.compact-70 {
    width: 70%;
    margin: 3px auto 2px auto;
  }
  .shot-frame.compact-92 {
    width: 92%;
    margin: 4px auto 3px auto;
  }
  .shot-frame img {
    width: 100%;
    height: auto;
    display: block;
  }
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
    font-size: 7.0px;
    font-weight: 800;
    padding: 2px 5px;
    line-height: 1.15;
    border-radius: 2px;
    white-space: nowrap;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.25);
  }
  .callout-tag.bottom {
    top: auto;
    bottom: -15px;
  }
  .callout-tag.right {
    left: auto;
    right: -2px;
  }
  .callout-tag.side-right {
    top: 1px;
    left: calc(100% + 6px);
    width: max-content;
    max-width: 182px;
    white-space: normal;
    line-height: 1.2;
    padding: 2.5px 5.5px;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.28);
  }
  .callout-tag.side-left {
    top: 1px;
    left: auto;
    right: calc(100% + 6px);
    width: max-content;
    max-width: 195px;
    white-space: normal;
    line-height: 1.2;
    padding: 2.5px 6px;
    text-align: right;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.28);
  }
  .fig-cap { font-size: 7.8px; color: #64748b; margin-bottom: 6px; line-height: 1.3; }
  .rules-list { list-style: none; margin: 4px 0 8px 0; }
  .rules-list li { font-size: 8.8px; color: #1f2937; margin-bottom: 4.2px; line-height: 1.38; }
  .rules-list li strong { color: #0f172a; }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 5.5px;
    border-radius: 3px;
    font-size: 7.7px;
    font-weight: 700;
    white-space: nowrap;
  }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .b-red { background: #fee2e2; color: #991b1b; }
  .b-amber { background: #fef3c7; color: #92400e; }
  .b-slate { background: #f1f5f9; color: #334155; }
  .privacy-box {
    border-top: 1.5px solid #991B2B;
    background: #f8fafc;
    padding: 8px 10.5px;
    margin-top: 6px;
    border-radius: 2px;
  }
  .privacy-title { font-size: 8.8px; font-weight: 800; color: #991B2B; margin-bottom: 2.5px; letter-spacing: 0.02em; }
  .footer-rule {
    border-top: 1px solid #cbd5e1;
    padding-top: 7px;
    display: flex;
    justify-content: space-between;
    font-size: 8.3px;
    color: #64748b;
  }
  code {
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8.0px;
    background: #f1f5f9;
    padding: 1px 3.5px;
    border-radius: 2px;
    color: #0f172a;
  }
</style>
</head>
<body>`;

const hdr = (code = 'SOP-COM-2026-08 | Uso interno') => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${code}</span>
  </div>`;

const ftr = (page, total) => `
  <div class="footer-rule">
    <span>Gestión comercial · Calendario, Seguimientos, Zona Horaria y Ciclo de Vida / Versión 1.3</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const TOTAL = 8;

const html = `${commonHead('SOP-COM-2026-08 — Calendario Comercial, Seguimientos, Zona Horaria y Reprogramación (v1.3)')}

<!-- PAGE 1: PORTADA Y CONTROL DOCUMENTAL -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top:14px;">
      <div class="kicker">GESTIÓN COMERCIAL / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <div class="cover-title">Calendario comercial, seguimientos en<br/>zona horaria de empresa y reprogramación</div>
      <div class="cover-sub">Fuente única de fecha/hora empresarial (sin desfase UTC nocturno), ventana 00:00 → 11:59 p.m., reprogramación sin duplicados con refresco inmediato en Leads, Calendario y Dashboard</div>

      <div class="kicker" style="margin-top:14px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-08</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">1.3 · Auditoría Integral de Zona Horaria Empresarial + Reprogramación Sin Duplicados + Refresco Inmediato</td></tr>
        <tr><td class="kv-key">Vigencia</td><td class="kv-val">Diciembre 2026 (Actualización operativa 09 dic 2026)</td></tr>
        <tr><td class="kv-key">Alcance</td><td class="kv-val">SaaS Multi-Empresa (Zona horaria configurada por empresa, base <code>America/El_Salvador</code> UTC-6)</td></tr>
        <tr><td class="kv-key">Módulos cubiertos</td><td class="kv-val">Leads (<code>/leads</code>), Ficha del Lead (<code>Next Trigger</code>), Registro Rápido, Calendario (<code>/calendar</code>), Dashboard, Actividad y Rendimiento</td></tr>
      </table>

      <h3 class="sub-h">Responsables de control documental</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:38%;">Función</th><th style="width:62%;">Responsable / estado</th></tr>
        </thead>
        <tbody>
          <tr><td>Aprobación de regla de negocio</td><td>Jimmy Arias · Dirección General (Arias Group)</td></tr>
          <tr><td>Validación técnica y QA integral</td><td>Verificado con <strong>379 pruebas de regresión</strong> (0 fallos), verificación de invariantes críticos y compilación limpia</td></tr>
          <tr><td>Uso operativo diario</td><td>Asesores comerciales, Supervisión de ventas y Gerencia (incluidos equipos remotos en otras zonas horarias)</td></tr>
        </tbody>
      </table>

      <h3 class="sub-h">Control de versiones</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:12%;">Versión</th><th style="width:17%;">Fecha</th><th style="width:71%;">Cambios implementados en producción</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>1.1</strong></td><td>01 dic 2026</td><td>Regla de seguimiento por día completo (00:00 → 11:59 p.m.) y crédito retroactivo por gestión del mismo día.</td></tr>
          <tr><td><strong>1.2</strong></td><td>02 dic 2026</td><td>Ciclo de vida único (<code>leadLifecycle.ts</code>): validación guiada al cerrar como <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong> y limpieza administrativa (<code>cancelled_at</code>) sin alterar KPIs.</td></tr>
          <tr><td><strong>1.3</strong></td><td>09 dic 2026</td><td><strong>Auditoría y blindaje de fechas/zona horaria:</strong> eliminación del salto UTC nocturno (después de 6:00 p.m. SV) en Tabla Leads, Grid, Velocidad, Filtros, Dashboard, Actividad y Rendimiento; alineación exacta <code>Next Trigger ↔ Tabla</code> (sin desfase de 1h ni rechazo de <code>+00:00</code>); modo <strong>Reprogramar sin duplicados</strong> con accesos rápidos; actualización inmediata de <code>last_follow_up_at</code> y refresco instantáneo de <code>/leads</code> aunque no cambie el estado.</td></tr>
        </tbody>
      </table>

      <p class="body-p" style="color:#475569; margin-bottom:0;">Distribución prevista: Equipo Comercial, Supervisión y Gerencia. Las capturas utilizan datos demostrativos de prueba sobre la interfaz real de Arias CRM (<code>1440×900</code>), sin exponer información confidencial de clientes reales.</p>
    </div>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: 01 / MARCO OPERATIVO Y FLUJO VECTORIAL -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / MARCO OPERATIVO Y ZONA HORARIA EMPRESARIAL</div>
    <h1 class="sec-h1">Fuente única de fecha/hora y regla de día completo</h1>
    <p class="lead-p">Todas las fechas, horas, conteos diarios y vencimientos se calculan exclusivamente en la zona horaria de la empresa (<code>America/El_Salvador</code>), sin importar desde qué país o zona horaria opere el navegador del asesor.</p>

    <p class="body-p"><strong>Cero desfase UTC nocturno ni desfase entre PC y empresa.</strong> Antes de la versión 1.3, operar después de las <strong>6:00 p.m. hora El Salvador</strong> (7:00 p.m. EST = 00:00 UTC del día siguiente) desplazaba fechas hacia mañana o mostraba 1 hora de diferencia entre <em>Next Trigger</em> y la tabla. Ahora todos los módulos usan <code>getLocalDayKey</code>, <code>formatDateInCompanyZone</code> y <code>computeNextTriggerDisplay</code> como única fuente de verdad.</p>
    <p class="body-p"><strong>Reprogramación limpia y ventana 00:00 → 11:59 p.m.</strong> Todo seguimiento agendado para hoy permanece vigente hasta las <strong>11:59:59 p.m.</strong> Si se reprograma una cita futura desde <code>REPROGRAMAR</code>, el sistema cancela administrativamente el pendiente futuro anterior (<code>cancelled_reason: 'rescheduled'</code>) sin tocar registros vencidos de días previos y refresca la tabla <code>/leads</code> al instante.</p>

    <div class="diagram-wrap">
      <svg viewBox="0 0 680 238" width="100%" height="222" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>
        <rect x="12" y="10" width="198" height="52" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="111" y="29" text-anchor="middle" font-size="9.8" font-weight="700" fill="#0f172a">1. Registro / Reprogramación</text>
        <text x="111" y="44" text-anchor="middle" font-size="8.2" fill="#475569">Fecha y hora convertidas en TZ empresa</text>
        <text x="111" y="55" text-anchor="middle" font-size="7.8" fill="#64748b">(localToUtcISO · nunca .toISOString UTC)</text>

        <line x1="211" y1="36" x2="245" y2="36" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <rect x="249" y="10" width="186" height="52" rx="5" fill="#eef2ff" stroke="#818cf8" stroke-width="1.3"/>
        <text x="342" y="29" text-anchor="middle" font-size="9.8" font-weight="700" fill="#1e1b4b">2. Sincronización Atómica</text>
        <text x="342" y="44" text-anchor="middle" font-size="8.2" fill="#3730a3">Sella last_follow_up_at + cancela cita</text>
        <text x="342" y="55" text-anchor="middle" font-size="7.8" fill="#3730a3">futura reemplazada (sin duplicar)</text>

        <line x1="436" y1="36" x2="470" y2="36" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <rect x="474" y="10" width="194" height="52" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="571" y="29" text-anchor="middle" font-size="9.8" font-weight="700" fill="#0f172a">3. Refresco en 4 Vistas</text>
        <text x="571" y="44" text-anchor="middle" font-size="8.2" fill="#475569">Tabla Leads · Next Trigger · Calendario</text>
        <text x="571" y="55" text-anchor="middle" font-size="7.8" fill="#64748b">y Dashboard (sin cambiar estado)</text>

        <path d="M 571 63 L 571 86 L 340 86 L 340 100" fill="none" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <polygon points="340,102 440,134 340,166 240,134" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <text x="340" y="131" text-anchor="middle" font-size="9.0" font-weight="700" fill="#0f172a">¿Gestionado antes</text>
        <text x="340" y="144" text-anchor="middle" font-size="9.0" font-weight="700" fill="#0f172a">de 11:59 p.m. (TZ)?</text>

        <path d="M 240 134 L 118 134 L 118 178" fill="none" stroke="#15803d" stroke-width="1.5" marker-end="url(#arr)"/>
        <path d="M 440 134 L 562 134 L 562 178" fill="none" stroke="#991B2B" stroke-width="1.5" marker-end="url(#arr)"/>
        <text x="128" y="128" font-size="8.2" font-weight="800" fill="#15803d">SÍ (MISMO DÍA)</text>
        <text x="448" y="128" font-size="8.2" font-weight="800" fill="#991B2B">NO (PASÓ 11:59 P.M.)</text>

        <rect x="12" y="182" width="212" height="48" rx="5" fill="#ecfdf5" stroke="#10b981" stroke-width="1.4"/>
        <text x="118" y="200" text-anchor="middle" font-size="9.2" font-weight="800" fill="#065f46">COMPLETADO A TIEMPO (VERDE)</text>
        <text x="118" y="215" text-anchor="middle" font-size="7.9" fill="#047857">Auto-completa hoy · Suma a KPIs y Agenda</text>

        <rect x="236" y="182" width="208" height="48" rx="5" fill="#fefce8" stroke="#eab308" stroke-width="1.3"/>
        <text x="340" y="200" text-anchor="middle" font-size="9.2" font-weight="800" fill="#854d0e">REPROGRAMADO / CERRADO</text>
        <text x="340" y="215" text-anchor="middle" font-size="7.9" fill="#713f12">cancelled_at sin duplicar ni alterar KPIs</text>

        <rect x="456" y="182" width="212" height="48" rx="5" fill="#fef2f2" stroke="#dc2626" stroke-width="1.4"/>
        <text x="562" y="200" text-anchor="middle" font-size="9.2" font-weight="800" fill="#991b1b">VENCIDO SIN HACER (ROJO)</text>
        <text x="562" y="215" text-anchor="middle" font-size="7.9" fill="#b91c1c">Historial protegido · Botón Reagendar hoy</text>
      </svg>
    </div>

    <h3 class="sub-h">Matriz institucional de estados en Leads, Next Trigger y Calendario</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:24%;">Estado visual</th>
          <th style="width:36%;">Cuándo aplica (en zona horaria de empresa)</th>
          <th style="width:40%;">Efecto en métricas, tabla Leads y acciones</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><span class="badge-pill b-indigo">Pendiente (hasta 11:59 p.m.)</span></td>
          <td>Compromiso activo agendado para hoy o una fecha futura, aún sin gestión cerrada.</td>
          <td>Muestra hora exacta en zona horaria de empresa en Tabla, Ficha y Calendario. Nunca marca rojo antes de 11:59 p.m.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-green">Completado</span></td>
          <td>Gestionado antes o a las 11:59:59 p.m. del día agendado (incluye crédito retroactivo del mismo día).</td>
          <td>Actualiza <code>last_follow_up_at</code>, suma a Agenda Cumplida (+30 pts puntualidad) y recalcula siguiente cita en Leads.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-amber">Reprogramado (sin duplicar)</span></td>
          <td>Cita futura sustituida desde <code>REPROGRAMAR</code> o <code>Reprogramar / Agendar</code> por una nueva fecha/hora.</td>
          <td>Cancela el pendiente futuro previo (<code>cancelled_reason: 'rescheduled'</code>) y muestra de inmediato la nueva cita única.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-slate">Cancelado por cierre de ciclo</span></td>
          <td>Pendientes futuros/de hoy cuando el lead pasa a <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong>.</td>
          <td>Limpia <code>next_followup_date = NULL</code> y oculta alertas rojas falsas sin borrar auditoría histórica.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-red">Vencido sin hacer</span></td>
          <td>Lead activo cuyas 11:59:59 p.m. (TZ empresa) transcurrieron sin gestión registrada.</td>
          <td>Permanece rojo inalterable en su día (protegido contra borrado al reprogramar). Ofrece <strong>Reagendar para hoy</strong>.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: 02 / TABLA DE LEADS SIN DESFASE UTC -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / TABLA DE LEADS — FECHAS EXACTAS EN ZONA HORARIA DE EMPRESA</div>
    <h1 class="sec-h1">Último Seguimiento, Próximo Seguimiento y Creado el</h1>
    <p class="lead-p">Incluso trabajando de noche (después de las 6:00 p.m. hora El Salvador / 7:00 p.m. EST), la tabla <code>/leads</code> siempre refleja el día calendario exacto de la empresa y refresca cada cambio al instante.</p>

    <div class="shot-frame">
      <img src="${sLeadsTz}" alt="Tabla de Leads mostrando fechas exactas en zona horaria de empresa el 09 dic 2026 de noche" />
      <div class="callout-box" style="left:57.1%; top:45.4%; width:9.4%; height:5.7%;">
        <span class="callout-tag right">1. 09 DIC exacto (sin salto UTC)</span>
      </div>
      <div class="callout-box" style="left:67.4%; top:45.4%; width:9.2%; height:5.7%;">
        <span class="callout-tag">2. Mañana · 9:00 a. m.</span>
      </div>
      <div class="callout-box" style="left:78.0%; top:46.3%; width:7.5%; height:3.8%;">
        <span class="callout-tag bottom">3. Creado 09 DIC</span>
      </div>
      <div class="callout-box" style="left:67.4%; top:70.0%; width:8.8%; height:5.6%;">
        <span class="callout-tag bottom">4. Vencido ayer (08 DIC)</span>
      </div>
    </div>
    <p class="fig-cap">Figura 1. Captura real (<code>1440×900</code>) de <code>/leads</code> operando la noche del 09 de diciembre de 2026 (21:35 EST / 20:35 SV = 02:35 UTC del 10 dic). Ninguna fecha salta erróneamente a 10 DIC.</p>

    <div class="step-hdr"><span class="num">PASO 1.</span> Verificación de <strong>ÚLTIMO SEGUIMIENTO</strong> sin salto nocturno</div>
    <p class="body-p">Cuando un asesor registra una llamada, WhatsApp o correo a las 8:35 p.m. hora El Salvador (ya es el día siguiente en UTC), la columna <strong>ÚLTIMO SEGUIMIENTO</strong> formatea <code>last_follow_up_at</code> con <code>formatLastActivityDisplay</code> en la zona horaria empresarial: muestra <strong>09 DIC 2026 · Hace menos de 1h</strong> y se actualiza incluso cuando el registro no agenda una nueva cita.</p>

    <div class="step-hdr"><span class="num">PASO 2.</span> Lectura inmediata de <strong>PRÓXIMO SEGUIMIENTO</strong></div>
    <p class="body-p">Al agendar o reprogramar un compromiso para el día siguiente a las 9:00 a.m. hora El Salvador, la tabla actualiza automáticamente la fila sin necesidad de recargar la página ni cambiar el estado del prospecto, desplegando <strong>10 DIC 2026 · Mañana · 9:00 a. m.</strong></p>

    <div class="step-hdr"><span class="num">PASO 3.</span> Consistencia en <strong>CREADO EL</strong>, filtros de Período y Velocidad de Respuesta</div>
    <p class="body-p">Las columnas <code>Creado el</code>, <code>Fecha de cierre</code>, el badge de velocidad de respuesta y el filtro <strong>Período</strong> (<em>Hoy, Ayer, Últimos 7 días</em>) convierten todos los timestamps al día local de la empresa (<code>getLocalDayKey</code>) en lugar de cortar la cadena UTC.</p>

    <div class="step-hdr"><span class="num">PASO 4.</span> Priorización visual de compromisos vencidos vs. vigentes hoy</div>
    <p class="body-p" style="margin-bottom:0;">Los compromisos de hoy aparecen en azul/índigo (ej. <em>Hoy · 4:00 p. m.</em>) durante toda la jornada hasta las 11:59 p.m., mientras que únicamente los compromisos de días anteriores sin gestión pasan a rojo (ej. <em>08 DIC 2026 · Vencido ayer</em>).</p>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: 03 / FICHA DEL LEAD Y NEXT TRIGGER -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / FICHA DEL LEAD — NEXT TRIGGER Y LÍNEA DE TIEMPO</div>
    <h1 class="sec-h1">Alineación exacta 1:1 entre Ficha, Tabla y Calendario</h1>
    <p class="lead-p">La barra y tarjeta <code>⚡ NEXT TRIGGER</code> utilizan el mismo motor de zona horaria empresarial (<code>computeNextTriggerDisplay</code>) que la tabla de Leads, eliminando desfases de 1 hora por zona horaria del navegador.</p>

    <div class="shot-frame">
      <img src="${sDrawerTrigger}" alt="Ficha del Lead mostrando NEXT TRIGGER a las 9:00 a. m. alineado con la tabla y bitácora en hora El Salvador" />
      <div class="callout-box" style="left:49.9%; top:9.6%; width:39.3%; height:3.5%;">
        <span class="callout-tag side-left">1. Hora exacta TZ empresa (9:00 a. m. = Tabla)</span>
      </div>
      <div class="callout-box" style="left:90.0%; top:9.6%; width:7.9%; height:3.5%;">
        <span class="callout-tag bottom right">2. Modo Reprogramar</span>
      </div>
      <div class="callout-box" style="left:50.6%; top:27.5%; width:23.6%; height:9.3%;">
        <span class="callout-tag side-left">3. Días calendario exactos (Mañana) + soporte +00:00</span>
      </div>
      <div class="callout-box" style="left:51.4%; top:58.6%; width:46.8%; height:12.1%;">
        <span class="callout-tag side-left">4. Bitácora en hora de empresa (09 dic · 8:47 p. m.)</span>
      </div>
    </div>
    <p class="fig-cap">Figura 2. Captura real (<code>1440×900</code>) de la ficha <code>LeadDetailPanel</code>: <strong>Next Trigger</strong> muestra <strong>Jue 10 de dic, 2026 · 9:00 a. m. (Mañana)</strong> con exactitud idéntica a la tabla <code>/leads</code> aunque la computadora esté en EST (UTC-5).</p>

    <div class="step-hdr"><span class="num">PASO 5.</span> Cero desfase de 1 hora entre navegador remoto y empresa</div>
    <p class="body-p">Si Dirección o un asesor opera desde Estados Unidos (EST, UTC-5) o cualquier otro país mientras la empresa opera en <code>America/El_Salvador</code> (UTC-6), tanto la barra verde superior como la tarjeta central de <code>Seguimientos</code> presentan siempre <strong>9:00 a. m.</strong> en hora de la empresa, evitando confusiones (antes mostraba 10:00 AM en ficha vs. 9:00 a. m. en tabla).</p>

    <div class="step-hdr"><span class="num">PASO 6.</span> Soporte nativo de timestamps PostgreSQL (<code>+00:00</code>) y días calendario exactos</div>
    <p class="body-p">El cálculo relativo (<em>Hoy, Mañana, En 2 días, Vencido ayer</em>) compara días calendario de empresa (<code>dayKeyToUtcDayIndex</code>) en lugar de dividir milisegundos con <code>Math.round</code> (que etiquetaba citas de mañana por la tarde como <em>“En 2 días”</em>), y reconoce correctamente las fechas con sufijo <code>+00:00</code> o <code>Z</code> guardadas por Supabase.</p>

    <div class="step-hdr"><span class="num">PASO 7.</span> Acceso directo a reprogramación y refresco sin cambiar estado</div>
    <p class="body-p" style="margin-bottom:0;">Tanto el botón <strong>REPROGRAMAR</strong> (barra superior) como <strong>Reprogramar / Agendar</strong> (tarjeta central) abren el modal directamente en modo reprogramación. Al guardar un seguimiento o agendar Google Meet, la ficha notifica siempre a la tabla <code>/leads</code> y al Calendario aunque el estado del prospecto permanezca igual.</p>
  </div>
  ${ftr(4, TOTAL)}
</section>

<!-- PAGE 5: 04 / FLUJO DE REPROGRAMACIÓN SIN DUPLICADOS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">04 / REGISTRO RÁPIDO — REPROGRAMACIÓN SIN DUPLICADOS</div>
    <h1 class="sec-h1">Reagendar citas futuras en 2 clics sin dejar duplicados</h1>
    <p class="lead-p">Al entrar por <code>REPROGRAMAR</code>, el modal abre expandido, identifica la cita vigente que será reemplazada y ofrece accesos rápidos alineados a la fecha actual de la empresa.</p>

    <div class="shot-frame compact-92">
      <img src="${sReprogramarModal}" alt="Modal Registrar Seguimiento en modo Reprogramar con aviso SIN DUPLICAR y accesos rápidos en zona horaria El Salvador" />
      <div class="callout-box" style="left:33.5%; top:24.4%; width:32.2%; height:4.4%;">
        <span class="callout-tag side-left">1. Activado automático al pulsar Reprogramar</span>
      </div>
      <div class="callout-box" style="left:34.0%; top:30.0%; width:31.2%; height:4.0%;">
        <span class="callout-tag side-right">2. Reemplaza cita previa (SIN DUPLICAR)</span>
      </div>
      <div class="callout-box" style="left:34.0%; top:34.7%; width:31.2%; height:7.9%;">
        <span class="callout-tag side-left">3. Accesos rápidos + referencia TZ empresa</span>
      </div>
      <div class="callout-box" style="left:34.0%; top:50.0%; width:31.2%; height:7.1%;">
        <span class="callout-tag side-right">4. Fecha y hora en TZ empresarial</span>
      </div>
      <div class="callout-box" style="left:39.4%; top:89.7%; width:27.4%; height:5.1%;">
        <span class="callout-tag side-right">5. Guarda y refresca /leads al instante</span>
      </div>
    </div>
    <p class="fig-cap">Figura 3. Captura real (<code>1440×900</code>) de <strong>Registrar Seguimiento</strong> abierto desde <code>REPROGRAMAR</code>: muestra la cita actual que se sustituirá, la referencia <strong>Hoy: 09 dic · El Salvador (UTC-6)</strong> y botones rápidos de fecha.</p>

    <div class="step-hdr"><span class="num">PASO 8.</span> Sustitución limpia de citas futuras pendientes (<code>SIN DUPLICAR</code>)</div>
    <p class="body-p">Cuando existe un seguimiento futuro pendiente y el asesor lo reprograma para una fecha u hora distinta, <code>leadsService.createFollowUp</code> marca la cita futura reemplazada con <code>cancelled_at</code> y <code>cancelled_reason = 'rescheduled'</code> antes de registrar la nueva. Así el Calendario nunca acumula dos citas para el mismo prospecto ni el <code>NEXT TRIGGER</code> queda congelado en la fecha antigua.</p>

    <div class="step-hdr"><span class="num">PASO 9.</span> Selección rápida en 1 clic con verificación de fecha de empresa</div>
    <p class="body-p">Los botones <strong>Hoy (09 dic)</strong>, <strong>Mañana (10 dic)</strong>, <strong>+2 días (11 dic)</strong> y <strong>+1 sem (16 dic)</strong> junto al indicador <strong>Hoy: 09 dic · El Salvador (UTC-6)</strong> y el calendario <code>CustomDatePicker</code> sincronizado impiden elegir por error un día desplazado cuando se trabaja de noche.</p>

    <div class="step-hdr"><span class="num">PASO 10.</span> Protección de historial vencido de días anteriores</div>
    <p class="body-p" style="margin-bottom:0;">Reprogramar para una nueva fecha <strong>nunca borra ni oculta</strong> un seguimiento que ya venció en días pasados (<code>&lt; todayStartIso</code>). Únicamente auto-completa los seguimientos pendientes de <strong>HOY</strong> (cumplidos a tiempo) y cancela los futuros reemplazados.</p>
  </div>
  ${ftr(5, TOTAL)}
</section>

<!-- PAGE 6: 05 / CALENDARIO MENSUAL Y RECUPERACIÓN DE VENCIDOS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">05 / CALENDARIO MENSUAL Y RECUPERACIÓN DE VENCIDOS</div>
    <h1 class="sec-h1">Sincronización bidireccional Calendario ↔ Leads</h1>
    <p class="lead-p">Completar, eliminar o reagendar un evento desde <code>/calendar</code> recalcula automáticamente <code>leads.next_followup_date</code> y refresca el caché de <code>/leads</code> sin recarga manual.</p>

    <div class="step-hdr"><span class="num">PASO 11.</span> Lectura mensual en tiempo real con regla de día completo</div>
    <div class="shot-frame compact-76">
      <img src="${sCalMes}" alt="Vista mensual del Calendario mostrando 08 dic vencido, 09 dic 2/2 verde y 10 dic reprogramado a las 9:00 a. m." />
      <div class="callout-box" style="left:20.7%; top:52.0%; width:11.9%; height:4.8%;">
        <span class="callout-tag">1. Agenda hoy 2/2</span>
      </div>
      <div class="callout-box" style="left:20.7%; top:72.0%; width:11.9%; height:12.6%;">
        <span class="callout-tag">2. Regla 11:59 p.m.</span>
      </div>
      <div class="callout-box" style="left:52.2%; top:38.5%; width:9.1%; height:14.5%;">
        <span class="callout-tag right">3. Vencido (08 dic)</span>
      </div>
      <div class="callout-box" style="left:61.3%; top:38.5%; width:17.9%; height:14.5%;">
        <span class="callout-tag bottom">4. Hoy verde + Mañana 9:00 a. m.</span>
      </div>
    </div>
    <p class="fig-cap">Figura 4. Captura real (<code>1440×900</code>) de <code>/calendar</code>: el 08 dic permanece en rojo (vencido sin hacer), el 09 dic cerró 2/2 (100% verde) y el 10 dic muestra los seguimientos reprogramados en hora exacta de empresa.</p>

    <div class="step-hdr"><span class="num">PASO 12.</span> Recuperación de vencidos con <strong>Reagendar para hoy</strong> y limpieza al eliminar</div>
    <div class="shot-frame compact-70">
      <img src="${sEventoVencido}" alt="Modal de compromiso vencido del 08 de diciembre con botones Reagendar para hoy y Eliminar" />
      <div class="callout-box" style="left:38.1%; top:23.8%; width:9.1%; height:3.5%;">
        <span class="callout-tag">5. Vencido tras 11:59 p.m.</span>
      </div>
      <div class="callout-box" style="left:32.9%; top:71.3%; width:16.5%; height:5.4%;">
        <span class="callout-tag side-left" style="max-width:142px;">6. Reagendar hoy (TZ empresa)</span>
      </div>
      <div class="callout-box" style="left:49.7%; top:71.3%; width:16.3%; height:5.4%;">
        <span class="callout-tag side-right" style="max-width:142px;">7. Eliminar + sincronizar Leads</span>
      </div>
    </div>
    <p class="fig-cap">Figura 5. Modal de evento vencido: bloquea cierre retroactivo del día anterior, permite <strong>Reagendar para hoy</strong> precargando la fecha local de la empresa y al pulsar <strong>Eliminar</strong> actualiza <code>leads.next_followup_date</code> inmediatamente.</p>
  </div>
  ${ftr(6, TOTAL)}
</section>

<!-- PAGE 7: 06 / SINCRONIZACIÓN MULTI-MÓDULO Y CICLO DE VIDA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">06 / ARQUITECTURA DE SINCRONIZACIÓN Y CICLO DE VIDA</div>
    <h1 class="sec-h1">Blindaje multi-módulo de fechas y política de cierre</h1>
    <p class="lead-p">Todos los módulos comerciales comparten las mismas utilidades de zona horaria empresarial y las reglas únicas de ciclo de vida, garantizando cero divergencias entre pantallas y reportes.</p>

    <h3 class="sub-h">Mapa de módulos sincronizados en Arias CRM (v1.3)</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:28%;">Módulo / Archivo clave</th>
          <th style="width:72%;">Garantía operativa implementada</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Tabla, Grid y Filtros de Leads</strong><br/><code>LeadTable.tsx</code> · <code>LeadGrid.tsx</code> · <code>Leads.tsx</code></td>
          <td>Formatea <code>last_follow_up_at</code>, <code>next_followup_date</code>, <code>created_at</code>, <code>internal_won_date</code>, <code>ResponseVelocityBadge</code> y el filtro <strong>Período</strong> con <code>companyTimezone</code> (resuelto sobre <code>activeCompanyId</code>).</td>
        </tr>
        <tr>
          <td><strong>Ficha del Lead y Next Trigger</strong><br/><code>LeadDetailPanel.tsx</code> · <code>leadFollowUpColumn.ts</code></td>
          <td><code>computeNextTriggerDisplay</code> unifica hora, día relativo (<code>dayKeyToUtcDayIndex</code>) y soporte de timestamps <code>+00:00</code>. Todo registro de seguimiento o Google Meet dispara <code>onLeadMutated()</code> aun sin cambio de estado.</td>
        </tr>
        <tr>
          <td><strong>Registro Rápido y Calendario</strong><br/><code>QuickCallLogger.tsx</code> · <code>leads.ts</code> · <code>Calendar.tsx</code></td>
          <td><code>logCall</code> sella siempre <code>last_follow_up_at</code>; <code>createFollowUp</code> sustituye citas futuras pendientes sin duplicar; <code>markFollowUpCompleted</code> y <code>deleteFollowUp</code> invocan <code>syncLeadNextFollowUp</code> e invalidan caché <code>['leads']</code>.</td>
        </tr>
        <tr>
          <td><strong>Dashboard y Auditoría IA</strong><br/><code>Dashboard.tsx</code> · <code>GeminiAuditModal.tsx</code></td>
          <td><em>Mi Enfoque de Hoy</em> usa <code>formatNextFollowUpDisplay</code> (sin falsos vencidos en fechas bare). <strong>Posponer +24h (Snooze)</strong> calcula mañana en TZ empresa y crea el compromiso en <code>follow_ups</code> para reflejarlo en Calendario.</td>
        </tr>
        <tr>
          <td><strong>Actividad y Rendimiento</strong><br/><code>ActivityDashboard.tsx</code> · <code>callActivity.ts</code> · <code>teamPerformance.ts</code></td>
          <td>Las consultas de <em>Hoy</em>, desgloses diarios y líneas de tiempo agrupan estrictamente por día calendario empresarial (<code>getLocalDayKey</code> y <code>getDayBoundsUtc</code>), eliminando caídas a cero después de las 6:00 p.m. SV.</td>
        </tr>
        <tr>
          <td><strong>Selectores y Chat WhatsApp</strong><br/><code>CustomDatePicker.tsx</code> · <code>NewFollowUpModal.tsx</code> · <code>SupportChatCircles.tsx</code></td>
          <td>Botón <strong>Hoy</strong>, fechas por defecto y seguimientos post-cotización desde Chat WhatsApp usan <code>localToUtcISO</code> (10:00 a.m. TZ empresa) vía <code>leadsService.createFollowUp</code> sin duplicar e invalidan caché de Leads/Calendario.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Política oficial de ciclo de vida por familia de estado (<code>src/utils/leadLifecycle.ts</code>)</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:16%;">Familia</th>
          <th style="width:24%;">Estados incluidos</th>
          <th style="width:29%;">Requisitos al cambiar estado</th>
          <th style="width:31%;">Efecto en agenda, Next Trigger y KPIs</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><span class="badge-pill b-indigo">Activo</span></td>
          <td>Prospecto, Llamada fría, Lead calificado, En seguimiento, En Nutrición, Sin respuesta, Negociación</td>
          <td>Flujo normal; se recomienda agendar fecha y hora real de próximo contacto en TZ empresa.</td>
          <td>Muestra <code>⚡ Next Trigger</code> activo, alertas de vencimiento después de 11:59 p.m. y presencia completa en Calendario.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-green">Ganado</span></td>
          <td>Cerrado, Cliente</td>
          <td>Fecha oficial (TZ empresa) + monto/cobro + <strong>nota de acuerdo obligatoria</strong> (mín. 5 car.). Post-venta opcional apagado por defecto.</td>
          <td>Limpia <code>next_followup_date</code> y cancela pendientes comerciales (<code>cancelled_at</code>). Barra verde <em>✓ Ciclo Ganado</em>.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-red">Perdido</span></td>
          <td>Perdido</td>
          <td><strong>Motivo de pérdida</strong> + <strong>nota final obligatoria</strong> (mín. 8 car.) + canal/duración opcional.</td>
          <td>Limpia agenda comercial, pausa Calificador IA y muestra barra neutra <em>✕ Perdido</em> con botón <strong>Reactivar</strong>.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-slate">Descarte</span></td>
          <td>Erróneo</td>
          <td><strong>Causa rápida 1 clic</strong> (nota obligatoria si elige <em>Otro motivo</em>) + duración opcional.</td>
          <td>Limpia agenda, pausa Calificador IA, excluye de campañas WhatsApp y muestra barra <em>⚠ Descartado</em>.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(7, TOTAL)}
</section>

<!-- PAGE 8: 07 / MATRIZ DE ESCENARIOS, REGLAS Y PRIVACIDAD -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">07 / ESCENARIOS PRÁCTICOS Y CONTROL OPERATIVO</div>
    <h1 class="sec-h1">Casos reales del equipo y reglas de oro</h1>
    <p class="lead-p">Referencia rápida para asesores, supervisores y dirección sobre el comportamiento garantizado en cada escenario operativo diario y nocturno.</p>

    <table class="inst">
      <thead>
        <tr>
          <th style="width:42%;">Escenario del asesor / dirección</th>
          <th style="width:21%;">Estado / resultado</th>
          <th style="width:37%;">Comportamiento automático garantizado en Arias CRM</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Registra una llamada o reprograma seguimientos el <strong>09 dic a las 8:35 p.m. SV</strong> (9:35 p.m. EST = 02:35 UTC del 10 dic).</td>
          <td><span class="badge-pill b-green">09 DIC exacto</span></td>
          <td><code>Último Seguimiento</code> muestra <strong>09 DIC 2026 · Hace menos de 1h</strong> y el botón rápido <strong>Mañana</strong> selecciona exactamente <strong>10 dic</strong>.</td>
        </tr>
        <tr>
          <td>Dirección opera desde <strong>EST (UTC-5)</strong> y agenda un seguimiento para mañana <strong>9:00 a.m. El Salvador</strong>.</td>
          <td><span class="badge-pill b-indigo">9:00 a. m. = 9:00 a. m.</span></td>
          <td>Tanto la tabla <code>/leads</code> como <code>⚡ NEXT TRIGGER</code> y <code>/calendar</code> muestran exactamente <strong>9:00 a. m. (Mañana)</strong> sin desfase de 1 hora.</td>
        </tr>
        <tr>
          <td>Reprograma una cita existente manteniendo el estado <em>“Sin cambio — Mantener (Prospecto)”</em>.</td>
          <td><span class="badge-pill b-amber">Actualizado · Único</span></td>
          <td>Cancela la cita futura previa (<code>SIN DUPLICAR</code>), crea la nueva cita y refresca inmediatamente la tabla <code>/leads</code> sin recargar.</td>
        </tr>
        <tr>
          <td>Registra una llamada o WhatsApp rápido hoy sin programar todavía una cita futura.</td>
          <td><span class="badge-pill b-green">Bitácora al día</span></td>
          <td>Sella <code>last_follow_up_at = ahora</code> (evita falsos <em>“En riesgo”</em>) y auto-completa los seguimientos pendientes de hoy.</td>
        </tr>
        <tr>
          <td>Pulsa <strong>Posponer +24h (Snooze)</strong> en <em>Mi Enfoque de Hoy</em> del Dashboard a las 8:00 p.m. SV.</td>
          <td><span class="badge-pill b-indigo">Mañana + Calendario</span></td>
          <td>Agenda exactamente para mañana en zona horaria de empresa (nunca +2 días) y crea la fila en <code>follow_ups</code> visible en <code>/calendar</code>.</td>
        </tr>
        <tr>
          <td>Completa o elimina un seguimiento directamente desde la vista de <code>/calendar</code>.</td>
          <td><span class="badge-pill b-green">Sincronizado</span></td>
          <td>Recalcula <code>leads.next_followup_date</code> a la siguiente cita activa (o <code>NULL</code> si no queda ninguna) y actualiza la tabla de Leads.</td>
        </tr>
        <tr>
          <td>Agendó para ayer en lead activo, no gestionó antes de las <strong>11:59 p.m.</strong> y llama hoy.</td>
          <td><span class="badge-pill b-red">Vencido sin hacer</span></td>
          <td>Ayer queda en rojo sin crédito retroactivo. La llamada de hoy suma en <em>Gestiones Hechas</em> y ofrece <strong>Reagendar para hoy</strong>.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Reglas de oro para el equipo comercial</h3>
    <ul class="rules-list">
      <li><strong>1. Confirmar la referencia horaria empresarial:</strong> Todas las citas se acuerdan y registran en la hora oficial de la empresa (visible en el badge <em>Hoy · El Salvador (UTC-6)</em> dentro del modal).</li>
      <li><strong>2. Usar siempre el botón REPROGRAMAR para mover citas:</strong> Evita duplicidades en el Calendario y asegura que <code>NEXT TRIGGER</code> y <code>/leads</code> reflejen la nueva fecha de forma instantánea.</li>
      <li><strong>3. Registrar toda gestión antes de las 11:59 p.m.:</strong> Cada llamada, WhatsApp o correo debe quedar registrado el mismo día para contar en Agenda Cumplida y mantener actualizado <code>Último Seguimiento</code>.</li>
      <li><strong>4. Cero cierres en blanco:</strong> Todo cambio a <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong> debe llevar su motivo y nota de contexto; el sistema limpia la agenda futura automáticamente.</li>
      <li><strong>5. Recuperar vencidos con “Reagendar para hoy”:</strong> Si un compromiso de un lead activo venció ayer, abrir el evento rojo en <code>/calendar</code>, pulsar <strong>Reagendar para hoy</strong> y ejecutarlo en la jornada actual.</li>
    </ul>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO Y PRIVACIDAD DE CLIENTES</div>
      <p class="body-p" style="margin-bottom:0; font-size:8.6px; color:#334155;">
        Documento de uso estrictamente interno para personal autorizado de <strong>Arias Group</strong>. Todas las pantallas corresponden a la interfaz real de Arias CRM (<code>www.ariascrm.com</code>) renderizada con registros demostrativos ficticios para resguardar la confidencialidad total de prospectos, clientes y montos comerciales. Prohibida su distribución externa sin autorización expresa de Dirección General.
      </p>
    </div>
  </div>
  ${ftr(8, TOTAL)}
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
  { stdio: 'inherit' }
);

const stat = fs.statSync(OUT_PDF);
console.log(`Generated SOP PDF: ${OUT_PDF} (${(stat.size / 1024).toFixed(1)} KB)`);
