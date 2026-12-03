import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH = 'C:/Users/jaria/.gemini/antigravity/brain/0d9a94ff-5e85-4a93-ad22-aafc2743cab4/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SCRATCH_SHOTS = path.join(SCRATCH_DIR, 'sop_cal_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Calendario_Seguimientos_Dia_Completo_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_calendario_dia_completo_v1_2.html');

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

// ─── Minimal zero-dependency PNG RGB/RGBA decoder + 3-pass Gaussian pixel blur + encoder ───
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buf) {
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 2;
  const idatParts = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: depth=${bitDepth} colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatParts));
  const pixels = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[srcRow + x];
      const a = x >= bpp ? pixels[dstRow + x - bpp] : 0;
      const b = y > 0 ? pixels[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? pixels[dstRow - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paethPredictor(a, b, c)) & 0xff;
      pixels[dstRow + x] = out;
    }
  }
  return { width, height, bpp, colorType, pixels };
}

function encodePng({ width, height, bpp, colorType, pixels }) {
  const stride = width * bpp;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  const makeChunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blurRectInPlace(img, pctRect, radius = 7, passes = 3) {
  const { width, height, bpp, pixels } = img;
  const x0 = Math.max(0, Math.floor((pctRect.left / 100) * width));
  const y0 = Math.max(0, Math.floor((pctRect.top / 100) * height));
  const x1 = Math.min(width - 1, Math.ceil(((pctRect.left + pctRect.width) / 100) * width));
  const y1 = Math.min(height - 1, Math.ceil(((pctRect.top + pctRect.height) / 100) * height));
  const rw = x1 - x0 + 1;
  const rh = y1 - y0 + 1;
  if (rw <= 1 || rh <= 1) return;

  const tmp = Buffer.alloc(rw * rh * bpp);
  const stride = width * bpp;

  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < rh; y++) {
      const py = y0 + y;
      for (let x = 0; x < rw; x++) {
        const rx0 = Math.max(0, x - radius);
        const rx1 = Math.min(rw - 1, x + radius);
        const count = rx1 - rx0 + 1;
        for (let ch = 0; ch < bpp; ch++) {
          let sum = 0;
          for (let kx = rx0; kx <= rx1; kx++) {
            sum += pixels[py * stride + (x0 + kx) * bpp + ch];
          }
          tmp[(y * rw + x) * bpp + ch] = Math.round(sum / count);
        }
      }
    }
    for (let y = 0; y < rh; y++) {
      const ry0 = Math.max(0, y - radius);
      const ry1 = Math.min(rh - 1, y + radius);
      const count = ry1 - ry0 + 1;
      const py = y0 + y;
      for (let x = 0; x < rw; x++) {
        for (let ch = 0; ch < bpp; ch++) {
          let sum = 0;
          for (let ky = ry0; ky <= ry1; ky++) {
            sum += tmp[(ky * rw + x) * bpp + ch];
          }
          pixels[py * stride + (x0 + x) * bpp + ch] = Math.round(sum / count);
        }
      }
    }
  }
}

function loadShot(name, privacyRects = []) {
  const full = path.join(SCRATCH_SHOTS, name);
  if (!fs.existsSync(full)) {
    throw new Error(`Falta captura requerida: ${full}`);
  }
  const buf = fs.readFileSync(full);
  if (!privacyRects.length) {
    return `data:image/png;base64,${buf.toString('base64')}`;
  }
  const img = decodePng(buf);
  for (const r of privacyRects) {
    blurRectInPlace(img, r, r.radius || 7, 3);
  }
  return `data:image/png;base64,${encodePng(img).toString('base64')}`;
}

const sMes = loadShot('cal_01_mes.png');
const sVigente = loadShot('cal_02_evento_vigente.png');
const sVencido = loadShot('cal_03_evento_vencido.png');
const sReporte = loadShot('cal_04_reporte.png');

const sLoggerPerdido = loadShot('cal_05_logger_perdido_validacion.png', [
  { left: 35.5, top: 6.9, width: 12.0, height: 2.3, radius: 7 }, // Nombre + empresa prospecto en header
]);

const sModalWon = loadShot('cal_06_modal_won_cierre.png');

const sNextTriggerCerrado = loadShot('cal_07_next_trigger_cerrado.png', [
  { left: 50.6, top: 5.8, width: 11.5, height: 2.8, radius: 7 }, // Nombre prospecto en ficha
  { left: 55.1, top: 78.2, width: 6.1, height: 2.2, radius: 6 }, // Nombre agente en nota de llamada
]);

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
    margin-bottom: 15px;
  }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: #111827; }
  .doc-code { font-size: 9.5px; color: #475569; font-weight: 500; }
  .kicker {
    font-size: 8.8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 5px;
  }
  .cover-title {
    font-size: 27px; font-weight: 800; color: #0f172a; line-height: 1.13; letter-spacing: -0.02em;
    margin-bottom: 10px;
  }
  .cover-sub { font-size: 11.8px; color: #334155; font-weight: 500; margin-bottom: 22px; line-height: 1.42; }
  h1.sec-h1 { font-size: 19.5px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.8px; color: #475569; line-height: 1.42; margin-bottom: 9px; }
  p.body-p { font-size: 9.3px; color: #1f2937; line-height: 1.44; margin-bottom: 6.5px; }
  h3.sub-h { font-size: 11px; font-weight: 800; color: #0f172a; margin: 10px 0 6px 0; }
  .step-hdr { font-size: 9.9px; font-weight: 800; color: #0f172a; margin: 6px 0 2.5px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 11px; font-size: 8.7px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 6px 8.5px;
    font-size: 8.4px; font-weight: 700;
  }
  table.inst td {
    padding: 5.8px 8.5px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.35;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 9.4px; }
  .kv-table td { padding: 7px 10px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 31%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.38; }
  .diagram-wrap { margin: 8px 0 9px 0; }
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
  .shot-frame.compact {
    width: 78%;
    margin: 4px auto 3px auto;
  }
  .shot-frame.compact-72 {
    width: 71%;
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
    top: -14px;
    left: -2px;
    background: #991B2B;
    color: #ffffff;
    font-size: 7.1px;
    font-weight: 800;
    padding: 2px 5px;
    line-height: 1.1;
    border-radius: 2px;
    white-space: nowrap;
  }
  .callout-tag.bottom {
    top: auto;
    bottom: -14px;
  }
  .callout-tag.right {
    left: auto;
    right: -2px;
  }
  .callout-tag.side-right {
    top: 2px;
    left: calc(100% + 5px);
    width: max-content;
    max-width: 156px;
    white-space: normal;
    line-height: 1.22;
    padding: 2.5px 5.5px;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.28);
  }
  .callout-tag.side-left {
    top: 8px;
    left: auto;
    right: calc(100% + 6px);
    width: max-content;
    max-width: 245px;
    white-space: normal;
    line-height: 1.22;
    padding: 2.5px 6px;
    text-align: right;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.28);
  }
  .fig-cap { font-size: 7.9px; color: #64748b; margin-bottom: 6px; line-height: 1.3; }
  .rules-list { list-style: none; margin: 4px 0 9px 0; }
  .rules-list li { font-size: 9.0px; color: #1f2937; margin-bottom: 4.5px; line-height: 1.4; }
  .rules-list li strong { color: #0f172a; }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 3px;
    font-size: 7.9px;
    font-weight: 700;
    white-space: nowrap;
  }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .b-red { background: #fee2e2; color: #991b1b; }
  .b-slate { background: #f1f5f9; color: #334155; }
  .privacy-box {
    border-top: 1.5px solid #991B2B;
    background: #f8fafc;
    padding: 8.5px 11px;
    margin-top: 6px;
    border-radius: 2px;
  }
  .privacy-title { font-size: 9.0px; font-weight: 800; color: #991B2B; margin-bottom: 3px; letter-spacing: 0.02em; }
  .footer-rule {
    border-top: 1px solid #cbd5e1;
    padding-top: 7px;
    display: flex;
    justify-content: space-between;
    font-size: 8.4px;
    color: #64748b;
  }
  code {
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8.3px;
    background: #f1f5f9;
    padding: 1px 4px;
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
    <span>Gestión comercial · Calendario, Seguimientos y Ciclo de Vida / Versión 1.2</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const TOTAL = 8;

const html = `${commonHead('SOP-COM-2026-08 — Calendario Comercial, Seguimientos y Ciclo de Vida por Estado (v1.2)')}

<!-- PAGE 1: PORTADA Y CONTROL DOCUMENTAL -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top:20px;">
      <div class="kicker">GESTIÓN COMERCIAL / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <div class="cover-title">Calendario comercial, regla de día<br/>completo y ciclo de vida de leads</div>
      <div class="cover-sub">Ventana operativa 00:00 → 11:59 p.m., crédito retroactivo justo, cierre validado por tipo de estado (Perdido, Erróneo, Cerrado/Cliente) y limpieza automática de agenda en Arias CRM</div>

      <div class="kicker" style="margin-top:18px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-08</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">1.2 · Ciclo de Vida por Tipo de Estado + Validación Intuitiva de Cierre + Agenda Limpia</td></tr>
        <tr><td class="kv-key">Vigencia</td><td class="kv-val">Diciembre 2026 (Actualización operativa 02 dic 2026)</td></tr>
        <tr><td class="kv-key">Alcance</td><td class="kv-val">SaaS Multi-Empresa (Zona horaria configurada por empresa, base El Salvador)</td></tr>
        <tr><td class="kv-key">Módulos cubiertos</td><td class="kv-val">Calendario (<code>/calendar</code>), Lead Discovery (<code>/leads</code>), Registro Rápido de Gestión, Reporte Ejecutivo y Rendimiento</td></tr>
      </table>

      <h3 class="sub-h">Responsables de control documental</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:40%;">Función</th><th style="width:60%;">Responsable / estado</th></tr>
        </thead>
        <tbody>
          <tr><td>Aprobación de regla de negocio</td><td>Jimmy Arias · Dirección General (Arias Group)</td></tr>
          <tr><td>Implementación y validación técnica</td><td>Verificado en producción con 214 pruebas de regresión (0 fallos) y QA visual en vivo</td></tr>
          <tr><td>Uso operativo diario</td><td>Asesores comerciales, Supervisión de ventas y Gerencia</td></tr>
        </tbody>
      </table>

      <h3 class="sub-h">Control de versiones</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:14%;">Versión</th><th style="width:18%;">Fecha</th><th style="width:68%;">Cambios implementados en producción</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>1.1</strong></td><td>01 dic 2026</td><td>Regla de seguimiento por día completo (00:00 → 11:59 p.m.) y crédito retroactivo por gestión del mismo día.</td></tr>
          <tr><td><strong>1.2</strong></td><td>02 dic 2026</td><td>Regla única de ciclo de vida (<code>leadLifecycle.ts</code>): validación obligatoria e intuitiva de motivo/notas al cerrar como <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong>; cancelación administrativa de seguimientos pendientes (<code>cancelled_at</code>) sin alterar KPIs; barra <code>⚡ Next Trigger</code> consciente del estado.</td></tr>
        </tbody>
      </table>

      <p class="body-p" style="color:#475569;">Distribución prevista: Equipo Comercial, Supervisión y Gerencia. Datos personales de clientes y prospectos protegidos con difuminado visual.</p>
    </div>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: 01 / MARCO OPERATIVO Y FLUJO VECTORIAL -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / MARCO OPERATIVO</div>
    <h1 class="sec-h1">Regla de día completo (00:00 → 11:59 p.m.)</h1>
    <p class="lead-p">La hora agendada sirve como referencia de trabajo; el cumplimiento se evalúa sobre el día calendario completo en la zona horaria de la empresa.</p>

    <p class="body-p"><strong>Objetivo.</strong> Eliminar el problema operativo que obligaba a agendar todos los seguimientos a las 9:00 a.m. Ahora cada asesor puede agendar a la hora real que acuerde con el cliente (9:00 a.m., 2:00 p.m., 4:00 p.m.) y ejecutarlo más temprano o más tarde ese mismo día hasta las <strong>11:59 p.m.</strong> sin penalización ni alertas rojas falsas.</p>
    <p class="body-p"><strong>Cierre estricto, crédito retroactivo y limpieza de ciclos cerrados.</strong> Si un seguimiento activo no tuvo gestión antes de las <strong>11:59:59 p.m.</strong>, pasa a <strong>Vencido sin hacer (rojo)</strong>. En sentido inverso, toda gestión real registrada ese <strong>mismo día</strong> otorga crédito en <strong>verde</strong>. Además, al cerrar un lead como <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong>, sus seguimientos comerciales pendientes se cancelan administrativamente (<code>cancelled_at</code>) para limpiar el Calendario sin borrar auditoría ni distorsionar métricas.</p>

    <div class="diagram-wrap">
      <svg viewBox="0 0 680 232" width="100%" height="216" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>
        <rect x="12" y="10" width="194" height="50" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="109" y="30" text-anchor="middle" font-size="10.0" font-weight="700" fill="#0f172a">1. Seguimiento agendado</text>
        <text x="109" y="45" text-anchor="middle" font-size="8.4" fill="#475569">Cualquier hora (ej. 9:00 a.m. o 4:00 p.m.)</text>

        <line x1="207" y1="35" x2="245" y2="35" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <rect x="249" y="10" width="186" height="50" rx="5" fill="#eef2ff" stroke="#818cf8" stroke-width="1.3"/>
        <text x="342" y="30" text-anchor="middle" font-size="10.0" font-weight="700" fill="#1e1b4b">2. Ventana del día</text>
        <text x="342" y="45" text-anchor="middle" font-size="8.4" fill="#3730a3">Vigente 00:00 → 11:59 p.m. (TZ empresa)</text>

        <line x1="436" y1="35" x2="474" y2="35" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <rect x="478" y="10" width="190" height="50" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="573" y="30" text-anchor="middle" font-size="10.0" font-weight="700" fill="#0f172a">3. Gestión o cierre ciclo</text>
        <text x="573" y="45" text-anchor="middle" font-size="8.4" fill="#475569">Llamada / WA / Cierre validado</text>

        <path d="M 573 61 L 573 84 L 340 84 L 340 98" fill="none" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <polygon points="340,100 434,132 340,164 246,132" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <text x="340" y="129" text-anchor="middle" font-size="9.1" font-weight="700" fill="#0f172a">¿Realizado antes</text>
        <text x="340" y="142" text-anchor="middle" font-size="9.1" font-weight="700" fill="#0f172a">de las 11:59 p.m.?</text>

        <path d="M 246 132 L 122 132 L 122 174" fill="none" stroke="#15803d" stroke-width="1.5" marker-end="url(#arr)"/>
        <path d="M 434 132 L 558 132 L 558 174" fill="none" stroke="#991B2B" stroke-width="1.5" marker-end="url(#arr)"/>
        <text x="130" y="126" font-size="8.4" font-weight="800" fill="#15803d">SÍ (MISMO DÍA)</text>
        <text x="444" y="126" font-size="8.4" font-weight="800" fill="#991B2B">NO (DÍA SIGUIENTE)</text>

        <rect x="12" y="178" width="212" height="46" rx="5" fill="#ecfdf5" stroke="#10b981" stroke-width="1.4"/>
        <text x="118" y="196" text-anchor="middle" font-size="9.4" font-weight="800" fill="#065f46">COMPLETADO A TIEMPO (VERDE)</text>
        <text x="118" y="211" text-anchor="middle" font-size="8.0" fill="#047857">Auto-completa sin importar hora · Suma a KPIs</text>

        <rect x="236" y="178" width="208" height="46" rx="5" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.3"/>
        <text x="340" y="196" text-anchor="middle" font-size="9.4" font-weight="800" fill="#334155">CICLO CERRADO (CANCELADO)</text>
        <text x="340" y="211" text-anchor="middle" font-size="8.0" fill="#475569">Perdido / Erróneo / Ganado → limpia agenda</text>

        <rect x="456" y="178" width="212" height="46" rx="5" fill="#fef2f2" stroke="#dc2626" stroke-width="1.4"/>
        <text x="562" y="196" text-anchor="middle" font-size="9.4" font-weight="800" fill="#991b1b">VENCIDO SIN HACER (ROJO)</text>
        <text x="562" y="211" text-anchor="middle" font-size="8.0" fill="#b91c1c">Bloquea cierre retroactivo · Reagendar hoy</text>
      </svg>
    </div>

    <h3 class="sub-h">Matriz institucional de estados en Calendario y Reportes</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:24%;">Estado visual</th>
          <th style="width:36%;">Cuándo aplica</th>
          <th style="width:40%;">Efecto en métricas y acciones</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><span class="badge-pill b-indigo">Pendiente (hasta 11:59 p.m.)</span></td>
          <td>Compromiso activo agendado para hoy o una fecha futura, aún no gestionado.</td>
          <td>Nunca se muestra rojo durante el mismo día. Progreso en azul/índigo mientras el día sigue abierto.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-green">Completado</span></td>
          <td>Gestionado antes o a las 11:59:59 p.m. del día agendado (incluye crédito retroactivo por gestión real ese mismo día).</td>
          <td>Cuenta como cumplido en Calendario, Reporte Ejecutivo y Rendimiento de Equipo (+30 pts puntualidad).</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-slate">Cancelado por cierre de ciclo</span></td>
          <td>Compromiso pendiente futuro/de hoy cuyo lead pasó a <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong> (<code>cancelled_at</code>).</td>
          <td>Sale automáticamente del Calendario y alertas sin contar como cumplido ni vencido; protege integridad de KPIs.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-red">Vencido sin hacer</span></td>
          <td>Lead activo cuyas 11:59:59 p.m. del día agendado pasaron sin gestión.</td>
          <td>Queda en rojo permanente para ese día. No se auto-completa al día siguiente; ofrece <strong>Reagendar para hoy</strong>.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: 02 / OPERACIÓN EN CALENDARIO (MES Y BARRA LATERAL) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / OPERACIÓN EN CALENDARIO</div>
    <h1 class="sec-h1">Vista mensual y lectura de barra lateral</h1>
    <p class="lead-p">Durante todo el día en curso el calendario mantiene activos los seguimientos sin marcarlos vencidos por la hora y excluye leads de ciclos cerrados.</p>

    <div class="shot-frame">
      <img src="${sMes}" alt="Vista mensual del Calendario en Arias CRM" />
      <div class="callout-box" style="left:20.6%; top:52.0%; width:12.0%; height:4.7%;">
        <span class="callout-tag">1. Agenda hoy (en curso)</span>
      </div>
      <div class="callout-box" style="left:20.6%; top:82.4%; width:12.0%; height:11.6%;">
        <span class="callout-tag">2. Regla 11:59 p.m.</span>
      </div>
      <div class="callout-box" style="left:52.4%; top:24.0%; width:9.1%; height:17.5%;">
        <span class="callout-tag">3. Día actual sin rojos</span>
      </div>
      <div class="callout-box" style="left:90.1%; top:7.0%; width:7.0%; height:4.4%;">
        <span class="callout-tag right">4. Reporte</span>
      </div>
    </div>
    <p class="fig-cap">Figura 1. Vista mensual de <code>/calendar</code> en producción (nombres de prospectos difuminados por privacidad). La hora aparece solo como guía; ningún compromiso de hoy se vuelve rojo antes de las 11:59 p.m.</p>

    <div class="step-hdr"><span class="num">PASO 1.</span> Revisión de avance diario (AGENDA HOY)</div>
    <p class="body-p">En la barra izquierda, la barra de <strong>AGENDA HOY</strong> se muestra en tono índigo mientras el día sigue en curso (y verde al llegar al 100%). Solo cambia a rojo/ámbar si seleccionas un día pasado que cerró incompleto después de las 11:59 p.m.</p>

    <div class="step-hdr"><span class="num">PASO 2.</span> Identificación de estados en la leyenda</div>
    <p class="body-p">El bloque <strong>ESTADOS</strong> confirma la política vigente: <strong>Completado</strong> (verde), <strong>Vencido sin hacer</strong> (rojo, únicamente al concluir el día) y <strong>Pendiente (hasta 11:59 p.m.)</strong> (índigo).</p>

    <div class="step-hdr"><span class="num">PASO 3.</span> Agenda libre de horarios reales y libre de ruido</div>
    <p class="body-p">Ya no es necesario programar todo a las 9:00 a.m. El equipo puede agendar a la hora real acordada (ej. 10:30 a.m. o 4:00 p.m.) y los prospectos ya marcados como <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong> desaparecen automáticamente de los pendientes.</p>

    <div class="step-hdr"><span class="num">PASO 4.</span> Acceso directo al Reporte Ejecutivo</div>
    <p class="body-p">Desde el botón <strong>Reporte</strong> (arriba a la derecha) o <strong>Ver reporte y tiempos</strong> (barra lateral) se audita el cumplimiento real de agenda por asesor y por período.</p>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: 03 / COMPARATIVA DE MODALES (VIGENTE HOY vs VENCIDO) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / COMPORTAMIENTO EN FICHA DEL COMPROMISO</div>
    <h1 class="sec-h1">Seguimiento vigente hoy vs. seguimiento vencido</h1>
    <p class="lead-p">Al hacer clic en cualquier evento del calendario, el sistema distingue automáticamente si el día sigue abierto o si ya venció tras las 11:59 p.m.</p>

    <div class="step-hdr"><span class="num">PASO 5.</span> Compromiso del día en curso — cierre habilitado todo el día</div>
    <div class="shot-frame compact">
      <img src="${sVigente}" alt="Modal de seguimiento vigente hoy hasta 11:59 p.m." />
      <div class="callout-box" style="left:38.2%; top:24.1%; width:12.6%; height:3.1%;">
        <span class="callout-tag">1. Vigente hasta 11:59 p.m.</span>
      </div>
      <div class="callout-box" style="left:32.9%; top:71.3%; width:16.6%; height:5.5%;">
        <span class="callout-tag bottom">2. Completar hoy (verde)</span>
      </div>
    </div>
    <p class="fig-cap">Figura 2. Compromiso programado para hoy. Muestra el indicador <strong>VIGENTE HOY HASTA 11:59 P.M.</strong> y permite completar manualmente o mediante auto-completado al registrar gestión en el lead.</p>

    <div class="step-hdr"><span class="num">PASO 6.</span> Compromiso de día anterior — bloqueo retroactivo y reagendamiento</div>
    <div class="shot-frame compact">
      <img src="${sVencido}" alt="Modal de seguimiento vencido de día anterior con botón Reagendar para hoy" />
      <div class="callout-box" style="left:33.3%; top:12.9%; width:15.8%; height:4.1%;">
        <span class="callout-tag">3. No cumplido en su día</span>
      </div>
      <div class="callout-box" style="left:25.7%; top:80.0%; width:23.5%; height:7.2%;">
        <span class="callout-tag bottom">4. Reagendar para hoy</span>
      </div>
    </div>
    <p class="fig-cap">Figura 3. Compromiso de un día anterior que no se cerró antes de las 11:59 p.m. El sistema bloquea marcarlo como cumplido retroactivamente y ofrece <strong>Reagendar para hoy</strong> con el prospecto precargado.</p>
  </div>
  ${ftr(4, TOTAL)}
</section>

<!-- PAGE 5: 04 / REPORTE EJECUTIVO Y AUDITORÍA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">04 / REPORTE EJECUTIVO Y RENDIMIENTO</div>
    <h1 class="sec-h1">Auditoría real de agenda, gestiones y equipo</h1>
    <p class="lead-p">Los indicadores de Agenda Cumplida solo suman compromisos completados dentro de su día programado (≤ 11:59 p.m.) y excluyen pendientes cancelados por cierre de ciclo.</p>

    <div class="shot-frame">
      <img src="${sReporte}" alt="Reporte Ejecutivo de Agenda, Demos, Cierres y Tiempo" />
      <div class="callout-box" style="left:11.0%; top:18.8%; width:14.7%; height:12.0%;">
        <span class="callout-tag">1. Agenda cumplida</span>
      </div>
      <div class="callout-box" style="left:26.3%; top:18.8%; width:14.7%; height:12.0%;">
        <span class="callout-tag">2. Gestiones hechas</span>
      </div>
      <div class="callout-box" style="left:11.0%; top:57.6%; width:76.0%; height:36.2%;">
        <span class="callout-tag">3. Rendimiento y auditoría por asesor</span>
      </div>
    </div>
    <p class="fig-cap">Figura 4. Modal <strong>Reporte Ejecutivo</strong> en <code>/calendar</code>. Cruza los compromisos cumplidos en fecha contra las gestiones ejecutadas en <code>call_activities</code> y el tiempo activo de jornada.</p>

    <h3 class="sub-h">Sincronización automática entre módulos del CRM</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:27%;">Módulo / Servicio</th>
          <th style="width:73%;">Regla aplicada en producción</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Registro Rápido de Gestión</strong><br/><code>QuickCallLogger</code> + <code>callActivity.ts</code></td>
          <td>Al registrar llamada, WhatsApp, correo o reunión, auto-completa los seguimientos pendientes de <strong>HOY</strong> (≤ 11:59 p.m., ignorando cancelados) y suma tiempo/duración incluso cuando esa gestión define un cierre como <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado</strong>.</td>
        </tr>
        <tr>
          <td><strong>Ciclo de Vida de Estados</strong><br/><code>leadLifecycle.ts</code> + <code>leads.ts</code></td>
          <td>Al pasar un lead a estado terminal (<code>Perdido</code>, <code>Erróneo</code>, <code>Cerrado</code>, <code>Cliente</code>), limpia <code>next_followup_date = NULL</code> y marca los <code>follow_ups</code> pendientes de hoy/futuro con <code>cancelled_at</code> y <code>cancelled_reason</code> sin borrar el historial previo.</td>
        </tr>
        <tr>
          <td><strong>Reporte, Calendario y Equipo</strong><br/><code>buildSameDayCreditIndex</code> + <code>filterActiveCalendarFollowUps</code></td>
          <td>Excluyen registros cancelados (<code>cancelled_at</code>) para no inflar ni castigar el % de agenda cumplida, preservando el crédito retroactivo del mismo día y la auditoría histórica intacta.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(5, TOTAL)}
</section>

<!-- PAGE 6: 05 / CIERRE DE CICLO VALIDADO (PERDIDO, ERRÓNEO Y GANADO) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">05 / CICLO DE VIDA Y VALIDACIÓN INTUITIVA DE CIERRE</div>
    <h1 class="sec-h1">Cierre guiado sin datos vacíos ni seguimientos residuales</h1>
    <p class="lead-p">Al cerrar un ciclo como <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong>, el CRM guía paso a paso al asesor y limpia la agenda automáticamente.</p>

    <div class="shot-frame compact-72">
      <img src="${sLoggerPerdido}" alt="Validación intuitiva en Registro Rápido al marcar Perdido" />
      <div class="callout-box" style="left:32.6%; top:28.0%; width:32.8%; height:12.6%;">
        <span class="callout-tag side-right">1. Motivo obligatorio + cierre auto.</span>
      </div>
      <div class="callout-box" style="left:32.6%; top:53.0%; width:32.8%; height:21.3%;">
        <span class="callout-tag side-right">2. Nota final + sin cita pendiente</span>
      </div>
      <div class="callout-box" style="left:32.6%; top:81.0%; width:32.8%; height:8.2%;">
        <span class="callout-tag side-right">3. Guía paso a paso antes de cerrar</span>
      </div>
    </div>
    <p class="fig-cap">Figura 5. Captura real (1440×900) de <strong>Registrar Seguimiento</strong> al cambiar estado a <strong>Perdido</strong>: oculta el selector de próxima cita, exige motivo + nota (mín. 8 car.) y muestra guía clara si falta información.</p>

    <div class="shot-frame compact-72">
      <img src="${sModalWon}" alt="Modal de Cierre de Venta Exitoso con nota obligatoria y post-venta opcional" />
      <div class="callout-box" style="left:30.4%; top:53.3%; width:36.1%; height:14.5%;">
        <span class="callout-tag side-right">4. Nota obligatoria + duración</span>
      </div>
      <div class="callout-box" style="left:30.4%; top:69.0%; width:36.1%; height:11.4%;">
        <span class="callout-tag side-right">5. Agenda limpia + post-venta opc.</span>
      </div>
      <div class="callout-box" style="left:30.4%; top:81.6%; width:36.1%; height:7.7%;">
        <span class="callout-tag side-right">6. Validación antes de confirmar</span>
      </div>
    </div>
    <p class="fig-cap">Figura 6. Modal <strong>¡Cierre de Venta Exitoso!</strong> (<code>Cerrado</code> / <code>Cliente</code>): exige resumen del acuerdo (mín. 5 car.), limpia agenda comercial y deja el seguimiento post-venta/onboarding opcional apagado por defecto.</p>

    <div class="step-hdr"><span class="num">PASO 7.</span> Validación guiada obligatoria antes de cerrar un ciclo</div>
    <p class="body-p">Si el asesor pulsa guardar sin motivo o sin nota, el sistema bloquea el cierre, resalta en rojo los campos faltantes y muestra un aviso en ámbar explicando exactamente qué completar. Además, el tiempo y canal de la gestión quedan registrados en <code>call_activities</code> sin penalizar el <em>Quality Score</em> por no agendar cita futura.</p>

    <div class="step-hdr"><span class="num">PASO 8.</span> Descarte rápido en 1 clic para contactos Erróneos</div>
    <p class="body-p" style="margin-bottom:0;">Al seleccionar <strong>Erróneo</strong> (en Registro Rápido, Ficha o Kanban), aparecen chips de causa rápida (<em>Número equivocado, Sin WhatsApp, Spam, Duplicado, Fuera de mercado, Otro motivo</em>), se limpia la agenda y el contacto queda excluido de campañas de WhatsApp.</p>
  </div>
  ${ftr(6, TOTAL)}
</section>

<!-- PAGE 7: 06 / NEXT TRIGGER CONSCIENTE DEL ESTADO Y MATRIZ DE CICLO DE VIDA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">06 / INTERFAZ ENFOCADA EN PIPELINE VIVO</div>
    <h1 class="sec-h1">Barra Next Trigger consciente del estado terminal</h1>
    <p class="lead-p">Los prospectos ya perdidos, descartados o ganados dejan de mostrar alertas rojas falsas de “Seguimiento vencido” y muestran su contexto real de cierre.</p>

    <div class="shot-frame compact-92">
      <img src="${sNextTriggerCerrado}" alt="Ficha de lead Perdido mostrando barra y tarjeta de ciclo cerrado sin alertas vencidas" />
      <div class="callout-box" style="left:48.4%; top:9.2%; width:49.0%; height:4.4%;">
        <span class="callout-tag">1. Barra de ciclo cerrado (motivo visible + botón Reactivar)</span>
      </div>
      <div class="callout-box" style="left:48.4%; top:21.5%; width:49.0%; height:16.5%;">
        <span class="callout-tag side-left">2. Tarjeta limpia sin alertas rojas de seguimiento vencido</span>
      </div>
    </div>
    <p class="fig-cap">Figura 7. Captura real (1440×900) de una ficha en estado <strong>Perdido</strong> (<code>/leads</code>): tanto la barra superior como la pestaña <strong>Seguimientos</strong> confirman <em>Sin Seguimiento Requerido</em> y muestran el motivo de cierre con opción de reactivación controlada.</p>

    <h3 class="sub-h">Política oficial de ciclo de vida por familia de estado (<code>src/utils/leadLifecycle.ts</code>)</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:17%;">Familia</th>
          <th style="width:23%;">Estados incluidos</th>
          <th style="width:28%;">Requisitos al cambiar estado</th>
          <th style="width:32%;">Efecto en agenda, Next Trigger y KPIs</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><span class="badge-pill b-indigo">Activo</span></td>
          <td>Prospecto, Llamada fría, Lead calificado, En seguimiento, En Nutrición, Sin respuesta, Negociación</td>
          <td>Flujo normal; se recomienda agendar fecha y hora real de próximo contacto.</td>
          <td>Muestra <code>⚡ Next Trigger</code> activo, alertas de vencimiento después de 11:59 p.m. y presencia completa en Calendario.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-green">Ganado</span></td>
          <td>Cerrado, Cliente</td>
          <td>Fecha oficial + monto/cobro + <strong>nota de acuerdo obligatoria</strong> (mín. 5 car.). Switch post-venta <em>apagado por defecto</em>.</td>
          <td>Limpia <code>next_followup_date</code> y cancela pendientes comerciales. Barra verde <em>✓ Ciclo Ganado</em>. Automatización financiera intacta.</td>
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
    <p class="lead-p">Referencia rápida para asesores y supervisores sobre el comportamiento exacto en cada escenario diario.</p>

    <table class="inst">
      <thead>
        <tr>
          <th style="width:43%;">Escenario del asesor</th>
          <th style="width:21%;">Estado / resultado</th>
          <th style="width:36%;">Comportamiento automático en Arias CRM</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Agendó a las <strong>9:00 a.m.</strong> y gestionó el lead a las <strong>4:00 p.m.</strong> (o 11:30 p.m.) del mismo día.</td>
          <td><span class="badge-pill b-green">Completado</span></td>
          <td>Se cierra automáticamente en verde. Cuenta 100% cumplido a tiempo.</td>
        </tr>
        <tr>
          <td>Tiene una <strong>Demo / Reunión</strong> a las 4:00 p.m. y registra una llamada de confirmación a las 9:00 a.m.</td>
          <td><span class="badge-pill b-indigo">Pendiente hoy</span></td>
          <td>La Demo de la tarde se protege y no se marca "Realizada" hasta su hora o al registrar <em>Demo Realizada</em>.</td>
        </tr>
        <tr>
          <td>Cambia estado a <strong>Perdido</strong> o <strong>Cerrado</strong> desde Registro Rápido o Ficha sin escribir nota.</td>
          <td><span class="badge-pill b-red">Bloqueado + Guía</span></td>
          <td>Muestra aviso claro en ámbar indicando exactamente qué campo completar antes de permitir el cierre.</td>
        </tr>
        <tr>
          <td>Llama hoy al cliente, el cliente dice que no avanzará, y marca <strong>Perdido</strong> con motivo y nota.</td>
          <td><span class="badge-pill b-slate">Ciclo cerrado</span></td>
          <td>El seguimiento de hoy cuenta como gestionado, futuros pendientes se cancelan (<code>cancelled_at</code>) y suma tiempo en KPIs.</td>
        </tr>
        <tr>
          <td>Cierra una venta como <strong>Cliente</strong> o <strong>Cerrado</strong> (con nota y términos de pago).</td>
          <td><span class="badge-pill b-green">Ganado · Limpio</span></td>
          <td>Registra Finanzas/Cotización, limpia agenda comercial y solo agenda entrega/onboarding si activa el switch opcional.</td>
        </tr>
        <tr>
          <td>Marca un contacto como <strong>Erróneo</strong> (ej. número equivocado o spam).</td>
          <td><span class="badge-pill b-slate">Descartado</span></td>
          <td>Cancela seguimientos pendientes, detiene al Calificador IA y bloquea envíos futuros de campañas WhatsApp.</td>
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
      <li><strong>1. Agendar horas reales de contacto:</strong> Utilizar la hora real acordada con el prospecto; ya no es necesario concentrar toda la agenda a las 9:00 a.m.</li>
      <li><strong>2. Registrar toda gestión antes de las 11:59 p.m.:</strong> Cada llamada, WhatsApp o correo debe quedar registrado el mismo día para contar en el porcentaje de agenda cumplida.</li>
      <li><strong>3. Cero cierres en blanco:</strong> Todo cambio a <strong>Perdido</strong>, <strong>Erróneo</strong> o <strong>Cerrado/Cliente</strong> debe llevar su motivo y nota de contexto para retroalimentar a Dirección y Marketing.</li>
      <li><strong>4. Enfoque 100% en pipeline vivo:</strong> Al cerrar un ciclo no hace falta borrar manualmente citas futuras; el sistema limpia la agenda preservando el historial de auditoría.</li>
      <li><strong>5. Recuperar vencidos con "Reagendar para hoy":</strong> Si un compromiso de un lead activo venció ayer, abrir el evento rojo, pulsar <strong>Reagendar para hoy</strong> y ejecutarlo en la jornada actual.</li>
    </ul>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO Y PRIVACIDAD DE CLIENTES</div>
      <p class="body-p" style="margin-bottom:0; font-size:8.7px; color:#334155;">
        Documento de uso estrictamente interno para personal autorizado de <strong>Arias Group</strong>. Todas las capturas reflejan el entorno real de producción (<code>www.ariascrm.com</code>) con nombres de prospectos, razones sociales y montos sensibles protegidos mediante difuminado visual. Prohibida su reproducción o distribución externa sin autorización expresa de Dirección General.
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
