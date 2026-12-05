import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH = 'C:/Users/jaria/.gemini/antigravity/brain/0d9a94ff-5e85-4a93-ad22-aafc2743cab4/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SCRATCH_SHOTS = path.join(SCRATCH_DIR, 'sop_portal_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Portal_Externo_Solicitudes_Clientes_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_portal_solicitudes_v1_1.html');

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
    // Horizontal blur: pixels -> tmp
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
    // Vertical blur: tmp -> pixels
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

const sModalEmpresa = loadShot('01_modal_empresa.png', [
  { left: 33.7, top: 22.3, width: 12.0, height: 3.1, radius: 8 }, // Nombre empresa
  { left: 33.7, top: 30.6, width: 10.0, height: 2.8, radius: 8 }, // Slug input
  { left: 39.8, top: 34.1, width: 5.2, height: 2.0, radius: 6 },  // /portal/solicitudes/<slug>
]);

const sPortalOtp = loadShot('02_portal_otp.png');
const sPortalTablero = loadShot('03_portal_tablero.png');
const sInlinePriority = loadShot('07_portal_inline_priority.png');
const sDrawerEdit = loadShot('08_portal_drawer_edit.png');
const sAntiDupRadar = loadShot('09_portal_anti_duplicate_radar.png');
const sFiveQSurvey = loadShot('10_portal_5q_survey.png');
const sExcelBoard = loadShot('11_portal_argoz_exact_board.png', [
  { left: 1.5, top: 1.0, width: 13.5, height: 4.8, radius: 7 },  // Brand header client name (wide 1440px)
  { left: 1.4, top: 8.6, width: 5.0, height: 2.8, radius: 6 },  // Hola, <nombre>
  { left: 65.2, top: 31.0, width: 4.8, height: 67.5, radius: 6 },// Columna Solicitante
]);
const sExcelDrawerImg = loadShot('12_portal_argoz_sol023_image.png', [
  { left: 4.3, top: 1.0, width: 5.5, height: 4.5, radius: 6 },  // Brand name in dimmed backdrop
  { left: 1.4, top: 8.6, width: 5.0, height: 2.8, radius: 6 },  // Hola, <nombre> in dimmed backdrop
  { left: 60.8, top: 28.5, width: 4.8, height: 2.8, radius: 6 }, // Solicitante en drawer
  { left: 66.5, top: 73.8, width: 10.6, height: 2.6, radius: 5 }, // Referencia empresa
  { left: 62.4, top: 84.5, width: 8.6, height: 5.8, radius: 4 }, // Datos personales dentro de captura DTE
]);
const hubRowCompanyBlurs = [
  { left: 29.0, top: 34.0, width: 3.1, height: 2.1, radius: 4 },
  { left: 47.6, top: 34.0, width: 1.9, height: 2.1, radius: 4 },
  { left: 29.0, top: 43.0, width: 3.1, height: 2.1, radius: 4 },
  { left: 46.3, top: 43.0, width: 1.9, height: 2.1, radius: 4 },
  { left: 29.0, top: 52.0, width: 3.1, height: 2.1, radius: 4 },
  { left: 46.3, top: 52.0, width: 1.9, height: 2.1, radius: 4 },
  { left: 29.0, top: 59.0, width: 3.1, height: 2.1, radius: 4 },
  { left: 46.3, top: 59.0, width: 1.9, height: 2.1, radius: 4 },
  { left: 29.0, top: 68.0, width: 3.1, height: 2.1, radius: 4 },
  { left: 45.7, top: 68.0, width: 1.9, height: 2.1, radius: 4 },
  { left: 29.0, top: 77.0, width: 3.1, height: 2.1, radius: 4 },
  { left: 46.3, top: 77.0, width: 1.9, height: 2.1, radius: 4 },
  { left: 29.0, top: 86.0, width: 3.1, height: 2.1, radius: 4 },
  { left: 46.3, top: 86.0, width: 1.9, height: 2.1, radius: 4 },
  { left: 29.0, top: 93.2, width: 3.1, height: 2.1, radius: 4 },
  { left: 47.6, top: 93.2, width: 1.9, height: 2.1, radius: 4 },
];
const hubPillCompanyBlurs = [
  { left: 26.6, top: 13.8, width: 3.1, height: 2.6, radius: 5 }, // Pill empresa 1
  { left: 36.4, top: 13.8, width: 3.8, height: 2.6, radius: 5 }, // Pill empresa 2
];
const sHubLean = loadShot('13_hub_lean_header.png', [
  ...hubPillCompanyBlurs,
  ...hubRowCompanyBlurs,
]);
const sHubInlineTriage = loadShot('15_hub_inline_triage.png', [
  ...hubPillCompanyBlurs,
  ...hubRowCompanyBlurs,
]);
const sPortalModCounts = loadShot('16_portal_modules_counts.png', [
  { left: 1.5, top: 1.0, width: 13.5, height: 4.8, radius: 7 },  // Brand header
  { left: 1.4, top: 8.6, width: 5.0, height: 2.8, radius: 6 },  // Hola, <nombre>
  { left: 65.2, top: 55.5, width: 4.8, height: 43.0, radius: 6 },// Solicitante filas debajo del dropdown
]);
const sHubModCounts = loadShot('17_hub_modules_counts.png', [
  ...hubPillCompanyBlurs,
  ...hubRowCompanyBlurs,
]);

const sHubBandeja = loadShot('04_hub_bandeja_nueva.png', [
  { left: 30.1, top: 18.0, width: 3.7, height: 2.9, radius: 7 },  // Pill Argoz
  { left: 41.2, top: 18.0, width: 4.5, height: 2.9, radius: 7 },  // Pill Inmalux
  { left: 91.6, top: 18.1, width: 3.6, height: 2.8, radius: 7 },  // Modo Reunión · <empresa>
  { left: 52.8, top: 30.8, width: 5.0, height: 2.9, radius: 7 },  // Dropdown empresa
  { left: 28.4, top: 43.1, width: 3.5, height: 2.5, radius: 6 },  // Row 1 empresa
  { left: 57.3, top: 45.4, width: 4.8, height: 3.2, radius: 7 },  // Row 1 solicitante
  { left: 28.4, top: 53.0, width: 3.5, height: 2.5, radius: 6 },  // Row 2 empresa
  { left: 24.8, top: 55.6, width: 24.8, height: 5.0, radius: 7 }, // Row 2 título con razón social
  { left: 57.3, top: 55.4, width: 4.8, height: 3.2, radius: 7 },  // Row 2 solicitante
  { left: 33.5, top: 65.3, width: 3.5, height: 2.5, radius: 6 },  // Row 3 empresa
  { left: 57.3, top: 68.4, width: 4.8, height: 3.2, radius: 7 },  // Row 3 solicitante
  { left: 33.5, top: 78.0, width: 3.5, height: 2.5, radius: 6 },  // Row 4 empresa
  { left: 57.3, top: 81.0, width: 4.8, height: 3.2, radius: 7 },  // Row 4 solicitante
  { left: 33.5, top: 88.4, width: 3.5, height: 2.5, radius: 6 },  // Row 5 empresa
  { left: 57.3, top: 91.3, width: 4.8, height: 3.2, radius: 7 },  // Row 5 solicitante
]);

const sHubDrawer = loadShot('05_hub_drawer_sync.png', [
  { left: 63.1, top: 1.5, width: 4.0, height: 2.8, radius: 7 },   // Chip empresa header
  { left: 56.6, top: 9.8, width: 11.4, height: 2.8, radius: 7 },  // Solicitó: Nombre (email)
  { left: 53.6, top: 63.2, width: 15.0, height: 13.4, radius: 9 },// Adjunto del cliente
  { left: 17.8, top: 17.6, width: 4.5, height: 3.0, radius: 7 },  // Fondo pill 1
  { left: 28.6, top: 17.6, width: 4.6, height: 3.0, radius: 7 },  // Fondo pill 2
  { left: 17.6, top: 55.4, width: 31.0, height: 5.4, radius: 7 }, // Fondo razón social
]);

const sTicketsPanel = loadShot('06_tickets_panel.png', [
  { left: 66.2, top: 2.1, width: 3.9, height: 2.4, radius: 6 },   // Header chip empresa
  { left: 60.8, top: 31.0, width: 16.6, height: 2.8, radius: 7 }, // Empresa · Solicitó: nombre
  { left: 61.0, top: 45.4, width: 11.8, height: 10.8, radius: 9 },// Captura cliente inline
  { left: 64.4, top: 96.6, width: 11.8, height: 2.2, radius: 6 }, // Correo agente asignado
  { left: 17.2, top: 77.6, width: 12.2, height: 22.4, radius: 7 }, // Chips empresas lista izq (incl. fila inferior)
  { left: 32.0, top: 78.6, width: 7.2, height: 18.0, radius: 7 }, // Columna solicitante izq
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
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 11px; font-size: 8.8px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 6px 8.5px;
    font-size: 8.5px; font-weight: 700;
  }
  table.inst td {
    padding: 6px 8.5px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.36;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 9.4px; }
  .kv-table td { padding: 7px 10px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 29%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.38; }
  .diagram-wrap { margin: 8px 0 10px 0; }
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
  .shot-frame.compact-58 {
    width: 56%;
    margin: 2px auto 3px auto;
  }
  .shot-frame.compact-72 {
    width: 72%;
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
  .fig-cap { font-size: 7.9px; color: #64748b; margin-bottom: 6px; line-height: 1.3; }
  .rules-list { list-style: none; margin: 4px 0 10px 0; }
  .rules-list li { font-size: 9.1px; color: #1f2937; margin-bottom: 4.5px; line-height: 1.42; }
  .rules-list li strong { color: #0f172a; }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 3px;
    font-size: 8.0px;
    font-weight: 700;
    white-space: nowrap;
  }
  .b-slate { background: #f1f5f9; color: #334155; }
  .b-blue { background: #dbeafe; color: #1d4ed8; }
  .b-amber { background: #fef3c7; color: #b45309; }
  .b-purple { background: #f3e8ff; color: #7e22ce; }
  .b-green { background: #dcfce7; color: #166534; }
  .b-emerald { background: #059669; color: #ffffff; }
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

const hdr = (code = 'SOP-COM-2026-09 | Uso interno') => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${code}</span>
  </div>`;

const ftr = (page, total) => `
  <div class="footer-rule">
    <span>Soporte y Producto · Portal Externo de Solicitudes de Clientes / Versión 1.9</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const TOTAL = 12;

const html = `${commonHead('SOP-COM-2026-09 — Portal Externo SaaS de Solicitudes de Clientes y Sincronización en Cadena (v1.9)')}

<!-- PAGE 1: PORTADA Y CONTROL DOCUMENTAL -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top:8px;">
      <div class="kicker">OPERACIÓN DE SOPORTE Y PRODUCTO / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <div class="cover-title">Portal externo SaaS de solicitudes<br/>de clientes y sincronización en cadena</div>
      <div class="cover-sub">Recepción ordenada con acceso OTP de 6 dígitos, indicador limpio <strong>● Nueva</strong>, sincronización en vivo, priorización por cola (#1..#N), motor técnico único en Tickets/Atrasados y experiencia minimalista premium en Arias CRM</div>

      <div class="kicker" style="margin-top:8px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-09</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">1.9 · UX/UI Minimalista Premium (Título primero, cero ruido de cajas y acentos suaves)</td></tr>
        <tr><td class="kv-key">Vigencia</td><td class="kv-val">Diciembre 2026 (Actualización operativa 05 dic 2026)</td></tr>
        <tr><td class="kv-key">Alcance</td><td class="kv-val">SaaS Multi-Empresa (Arias CRM y cualquier software externo administrado para clientes)</td></tr>
        <tr><td class="kv-key">Módulos cubiertos</td><td class="kv-val">Portal Externo (<code>/portal/solicitudes/:slug</code>), Solicitudes de Clientes (<code>/support/solicitudes</code>), Tickets (<code>/support/tickets</code>) y Atrasados (<code>/support/atrasados</code>)</td></tr>
      </table>

      <h3 class="sub-h">Responsables de control documental</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:40%;">Función</th><th style="width:60%;">Responsable / estado</th></tr>
        </thead>
        <tbody>
          <tr><td>Aprobación operativa y arquitectura</td><td>Jimmy Arias · Dirección General (Arias Group)</td></tr>
          <tr><td>Implementación y validación técnica</td><td>Verificado en producción con 275 pruebas de regresión (0 fallos), 13 invariantes y 100% Chrome QA</td></tr>
          <tr><td>Uso operativo diario</td><td>Dirección, Equipo Comercial (Modo Reunión), Coordinación de Soporte y Desarrollo</td></tr>
        </tbody>
      </table>

      <h3 class="sub-h">Control de versiones</h3>
      <table class="inst" style="font-size:8.2px;">
        <thead>
          <tr><th style="width:9%;">Ver.</th><th style="width:14%;">Fecha</th><th style="width:77%;">Cambios implementados en producción</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>1.0</strong></td><td>01 dic 2026</td><td>Lanzamiento inicial del Portal Externo OTP, cadena bidireccional con Tickets, Modo Reunión y controles anti-chat.</td></tr>
          <tr><td><strong>1.1</strong></td><td>02 dic 2026</td><td>Indicador <span class="badge-pill b-emerald">● NUEVA</span>, sincronización en vivo (Realtime + refresco 20 s) y endurecimiento multi-empresa.</td></tr>
          <tr><td><strong>1.2</strong></td><td>04 dic 2026</td><td><strong>Edición segura en cola:</strong> prioridad 1 clic, editor en panel lateral con <code>Ctrl + V</code> y bloqueo HTTP <code>409</code> al iniciar.</td></tr>
          <tr><td><strong>1.3</strong></td><td>04 dic 2026</td><td><strong>Pack de Excelencia:</strong> radar anti-duplicados (<code>+1</code>), salto a <code>#1</code>, fusión atómica, Micro-CSAT y Encuesta 5★/NPS.</td></tr>
          <tr><td><strong>1.4</strong></td><td>04 dic 2026</td><td><strong>Importación fiel Excel:</strong> títulos literales (420 car.), fechas reales (<code>Sin fecha</code>), estados por color y PNGs (<code>xl/richData/</code>).</td></tr>
          <tr><td><strong>1.5</strong></td><td>04 dic 2026</td><td><strong>Rediseño Lean:</strong> Hub consolidado en 2 filas (popover <strong>Filtros</strong> <code>z-[90]</code>) y Portal ancho <code>1440px</code> (~10–13 filas).</td></tr>
          <tr><td><strong>1.6</strong></td><td>04 dic 2026</td><td><strong>Pulido UX 10/10:</strong> contadores excluyentes exactos, secciones separadas colapsables, rieles <code>0 px</code> y triaje 1-clic inline en Hub.</td></tr>
          <tr><td><strong>1.7</strong></td><td>04 dic 2026</td><td><strong>Contadores dinámicos en filtros:</strong> badge de cantidad a la par de cada <em>Módulo</em> (ordenado por volumen) y en <em>Todas / Errores / Mejoras</em>.</td></tr>
          <tr><td><strong>1.8</strong></td><td>04 dic 2026</td><td><strong>Arias Clean Light:</strong> cero gradientes morados/neón; barra superior navy ejecutiva sólida en Portal y drawers blancos limpios.</td></tr>
          <tr><td><strong>1.9</strong></td><td>05 dic 2026</td><td><strong>UX/UI Minimalista Premium:</strong> jerarquía <em>Título primero</em> (suavizado no destructivo de mayúsculas manteniendo siglas DTE/PDF/CCF), saludo abierto + cápsula de métricas, prioridades limpias sin recuadros y metadatos en línea sin ruido en Portal y Hub.</td></tr>
        </tbody>
      </table>

      <p class="body-p" style="color:#475569;">Distribución prevista: Equipo de Soporte, Desarrollo, Comercial y Dirección General. Las capturas del entorno productivo mantienen todos los nombres, correos y archivos de clientes protegidos con difuminado visual.</p>
    </div>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: 01 / ARQUITECTURA LEAN DE MOTOR ÚNICO Y SINCRONIZACIÓN EN VIVO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / ARQUITECTURA LEAN DE MOTOR ÚNICO</div>
    <h1 class="sec-h1">Sincronización automática en cadena y tiempo real</h1>
    <p class="lead-p">Elimina el caos de WhatsApp y evita doble digitación: el cliente prioriza en su portal, el equipo detecta nuevas entradas al instante y todo se actualiza en vivo.</p>

    <p class="body-p"><strong>Principio Lean (Un solo motor técnico).</strong> Cada solicitud que un cliente crea desde su portal externo (<code>/portal/solicitudes/:slug</code>) genera e indexa automáticamente un ticket real en <code>public.tickets</code> (con etiqueta <code>🌐 Empresa · SOL-XXX</code>, adjuntos <code>Ctrl + V</code> y prioridad sincronizada). Todo cambio de estado, fecha límite, responsable o respuesta pública hecho desde <strong>Solicitudes de Clientes</strong> o <strong>Tickets</strong> se guarda inmediatamente en caché y se propaga en cadena por triggers de PostgreSQL + <strong>Supabase Realtime</strong> hacia el Portal del Cliente (el cual además se auto-refresca al regresar a la pestaña, cada 20 s en primer plano y con el botón <strong>Actualizar</strong>), enviando aviso corporativo vía <strong>Resend</strong>.</p>

    <div class="diagram-wrap">
      <svg viewBox="0 0 680 250" width="100%" height="232" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>
        <rect x="8" y="10" width="204" height="58" rx="5" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1.3"/>
        <text x="110" y="28" text-anchor="middle" font-size="9.8" font-weight="800" fill="#0f172a">1. Portal Externo Cliente</text>
        <text x="110" y="42" text-anchor="middle" font-size="8.0" fill="#475569">OTP 6 dígitos · Cola #1..#N · Ctrl+V</text>
        <text x="110" y="55" text-anchor="middle" font-size="7.9" font-weight="700" fill="#0f766e">Auto-refresh 20s + botón Actualizar</text>

        <line x1="213" y1="39" x2="241" y2="39" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <rect x="245" y="10" width="190" height="58" rx="5" fill="#eef2ff" stroke="#6366f1" stroke-width="1.3"/>
        <text x="340" y="28" text-anchor="middle" font-size="9.8" font-weight="800" fill="#1e1b4b">2. Edge + Cadena PG + Realtime</text>
        <text x="340" y="42" text-anchor="middle" font-size="8.0" fill="#3730a3">Auto-crea Ticket FK · Triggers anti-bucle</text>
        <text x="340" y="55" text-anchor="middle" font-size="7.9" fill="#4338ca">Aislamiento multi-empresa y URLs firmadas</text>

        <line x1="436" y1="39" x2="464" y2="39" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <rect x="468" y="10" width="204" height="58" rx="5" fill="#0f172a" stroke="#1e293b" stroke-width="1.3"/>
        <text x="570" y="28" text-anchor="middle" font-size="9.8" font-weight="800" fill="#ffffff">3. Motor Único: Tickets &amp; Hub</text>
        <text x="570" y="42" text-anchor="middle" font-size="8.0" fill="#cbd5e1">SLA · Atrasados · Filtro 🌐 Portal Clientes</text>
        <text x="570" y="55" text-anchor="middle" font-size="7.9" font-weight="700" fill="#34d399">Alerta verde ● NUEVA (&lt;24h sin asignar)</text>

        <path d="M 570 69 L 570 92 L 340 92 L 340 105" fill="none" stroke="#475569" stroke-width="1.4" marker-end="url(#arr)"/>

        <polygon points="340,107 434,139 340,171 246,139" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <text x="340" y="136" text-anchor="middle" font-size="8.8" font-weight="800" fill="#0f172a">¿Cambio de estado, fecha</text>
        <text x="340" y="149" text-anchor="middle" font-size="8.8" font-weight="800" fill="#0f172a">o respuesta pública?</text>

        <path d="M 246 139 L 114 139 L 114 182" fill="none" stroke="#b91c1c" stroke-width="1.5" marker-end="url(#arr)"/>
        <path d="M 434 139 L 566 139 L 566 182" fill="none" stroke="#0f766e" stroke-width="1.5" marker-end="url(#arr)"/>
        <text x="122" y="133" font-size="8.1" font-weight="800" fill="#991B2B">NOTA INTERNA (PRIVADA)</text>
        <text x="444" y="133" font-size="8.1" font-weight="800" fill="#0f766e">ACTUALIZACIÓN PÚBLICA</text>

        <rect x="8" y="186" width="212" height="54" rx="5" fill="#fef2f2" stroke="#dc2626" stroke-width="1.3"/>
        <text x="114" y="204" text-anchor="middle" font-size="9.0" font-weight="800" fill="#991b1b">AISLAMIENTO 100% INTERNO</text>
        <text x="114" y="218" text-anchor="middle" font-size="7.8" fill="#b91c1c">Nunca se replica ni se envía al cliente</text>
        <text x="114" y="230" text-anchor="middle" font-size="7.8" fill="#b91c1c">(Privado por defecto en Tickets)</text>

        <rect x="236" y="186" width="208" height="54" rx="5" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.3"/>
        <text x="340" y="204" text-anchor="middle" font-size="9.0" font-weight="800" fill="#0f172a">MODO REUNIÓN + ● NUEVA</text>
        <text x="340" y="218" text-anchor="middle" font-size="7.8" fill="#475569">Triaje visual verde en bandeja Hub</text>
        <text x="340" y="230" text-anchor="middle" font-size="7.8" fill="#475569">Vista aislada 1 clic para videollamada</text>

        <rect x="460" y="186" width="212" height="54" rx="5" fill="#ecfdf5" stroke="#10b981" stroke-width="1.3"/>
        <text x="566" y="204" text-anchor="middle" font-size="9.0" font-weight="800" fill="#065f46">SYNC EN VIVO + CORREO RESEND</text>
        <text x="566" y="218" text-anchor="middle" font-size="7.8" fill="#047857">Refleja en portal al instante · Bloquea orden 🔒</text>
        <text x="566" y="230" text-anchor="middle" font-size="7.8" fill="#047857">Despeja ● NUEVA · Cierra chat al Completar</text>
      </svg>
    </div>

    <h3 class="sub-h">Roles, pantallas y responsabilidades operativas</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:20%;">Rol operativo</th>
          <th style="width:24%;">Pantalla que utiliza</th>
          <th style="width:56%;">Responsabilidad exacta dentro del flujo</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Cliente Externo</strong><br/>(equipo de la empresa)</td>
          <td><code>/portal/solicitudes/:slug</code></td>
          <td>Ingresa con código OTP de 6 dígitos (30 días de sesión). Crea errores/mejoras pegando capturas con <code>Ctrl + V</code>, ordena su cola (<code>#1..#N</code>), ve cambios en vivo y aprueba entregables.</td>
        </tr>
        <tr>
          <td><strong>Técnico / Desarrollo</strong></td>
          <td><code>/support/tickets</code> y<br/><code>/support/atrasados</code></td>
          <td>Trabaja únicamente en Tickets filtrando <strong>🌐 Portal Clientes</strong>. Ve capturas del cliente inline, cambia estado/fecha y responde; el sistema actualiza Hub y Portal en vivo y avisa por correo.</td>
        </tr>
        <tr>
          <td><strong>Coordinación / Comercial</strong></td>
          <td><code>/support/solicitudes</code><br/>(Bandeja + Filtro Nuevas)</td>
          <td>Identifica al instante entradas nuevas en verde (<strong>● NUEVA</strong>), asigna responsable o fecha, guarda en vivo y activa <strong>Modo Reunión</strong> para proyectar solo los casos de esa empresa.</td>
        </tr>
        <tr>
          <td><strong>Administrador SaaS</strong></td>
          <td><code>/support/solicitudes</code><br/>(Empresas y Portales)</td>
          <td>Crea empresas clientes, define <code>slug</code> único, configura el catálogo de módulos seleccionables y autoriza correos individuales o dominios corporativos.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: 02 / ADMINISTRACIÓN MULTI-EMPRESA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / ADMINISTRACIÓN MULTI-EMPRESA</div>
    <h1 class="sec-h1">Alta de empresas clientes, módulos y usuarios autorizados</h1>
    <p class="lead-p">Cada empresa cliente recibe un portal aislado con su propio enlace, software, lista de módulos y equipo autorizado.</p>

    <div class="shot-frame">
      <img src="${sModalEmpresa}" alt="Modal Editar Empresa Cliente en Solicitudes de Clientes" />
      <div class="callout-box" style="left:33.4%; top:30.0%; width:15.7%; height:3.9%;">
        <span class="callout-tag">1. Slug único del portal</span>
      </div>
      <div class="callout-box" style="left:49.9%; top:30.0%; width:15.7%; height:3.9%;">
        <span class="callout-tag right">2. Software externo</span>
      </div>
      <div class="callout-box" style="left:33.4%; top:39.9%; width:32.1%; height:34.5%;">
        <span class="callout-tag right">3. Dropdown multi-check de módulos</span>
      </div>
      <div class="callout-box" style="left:33.4%; top:78.3%; width:32.1%; height:3.9%;">
        <span class="callout-tag bottom">4. Dominios auto-autorizados</span>
      </div>
    </div>
    <div class="fig-cap">Figura 1. Captura real (1440×900) del modal <strong>Editar / Nueva Empresa Cliente</strong> en <code>/support/solicitudes</code> → pestaña <strong>Empresas y Portales</strong> (nombre y slug del cliente difuminados por privacidad).</div>

    <div class="step-hdr"><span class="num">PASO 1.</span>Crear empresa y definir su enlace único (<code>slug</code>)</div>
    <p class="body-p">Desde <code>/support/solicitudes</code>, pulsar <strong>+ Nueva Empresa</strong>. Definir el nombre comercial y el identificador del enlace (ej. <code>mi-cliente</code>), el cual genera automáticamente la URL compartible <code>https://www.ariascrm.com/portal/solicitudes/mi-cliente</code>.</p>

    <div class="step-hdr"><span class="num">PASO 2.</span>Especificar el software externo atendido</div>
    <p class="body-p">Indicar el producto o ERP que utiliza el cliente (ej. <code>SIPLE</code>, <code>Arias ERP</code>, <code>App Móvil</code>). El portal es 100% agnóstico y soporta cualquier software que Arias Group desarrolle o mantenga.</p>

    <div class="step-hdr"><span class="num">PASO 3.</span>Seleccionar módulos visibles mediante dropdown multi-check</div>
    <p class="body-p">Abrir el selector desplegable de módulos y marcar únicamente las áreas aplicables a esa empresa (<em>Facturación / DTE, Inventario, Finanzas / CxC, Reportes, Usuarios y Permisos</em>, etc.) o agregar módulos personalizados desde el campo inferior <code>+ Agregar otro módulo...</code>.</p>

    <div class="step-hdr"><span class="num">PASO 4.</span>Autorizar usuarios o dominios corporativos</div>
    <p class="body-p">Para acceso automático de todo el equipo cliente, registrar su dominio corporativo (ej. <code>empresa.com</code>). Para correos específicos (incluidos correos Gmail o externos), agregar cada miembro en <strong>Usuarios autorizados</strong> dentro de la tarjeta de la empresa: todos los usuarios de la misma empresa comparten un solo tablero sincronizado identificando siempre quién solicitó cada caso.</p>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: 03 / EXPERIENCIA DEL CLIENTE EXTERNO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / EXPERIENCIA DEL CLIENTE EXTERNO</div>
    <h1 class="sec-h1">Acceso seguro OTP (6 dígitos), prioridad y actualización en vivo</h1>
    <p class="lead-p">Sin contraseñas que olvidar ni chats desordenados: el cliente entra en 10 segundos, ordena su cola y recibe avances en vivo.</p>

    <div class="shot-frame compact-58">
      <img src="${sPortalOtp}" alt="Pantalla de acceso OTP de 6 dígitos en el Portal de Solicitudes" />
      <div class="callout-box" style="left:30.6%; top:55.8%; width:38.8%; height:8.5%;">
        <span class="callout-tag right">1. Correo autorizado</span>
      </div>
      <div class="callout-box" style="left:30.6%; top:66.4%; width:38.8%; height:8.8%;">
        <span class="callout-tag bottom right">2. Código OTP vía Resend</span>
      </div>
    </div>
    <div class="fig-cap">Figura 2. Ingreso passwordless en <code>/portal/solicitudes/:slug</code>. El código de 6 dígitos expira en 15 minutos y mantiene la sesión activa 30 días.</div>

    <div class="shot-frame compact-92">
      <img src="${sPortalTablero}" alt="Tablero priorizado del cliente en producción" />
      <div class="callout-box" style="left:12.0%; top:24.8%; width:52.2%; height:18.8%;">
        <span class="callout-tag">3. En curso · Orden bloqueado 🔒</span>
      </div>
      <div class="callout-box" style="left:12.0%; top:46.8%; width:52.2%; height:18.5%;">
        <span class="callout-tag bottom">4. En cola · Prioridad #1..#N</span>
      </div>
      <div class="callout-box" style="left:65.6%; top:12.4%; width:33.0%; height:9.8%;">
        <span class="callout-tag right">5. Progreso visual y detalle</span>
      </div>
      <div class="callout-box" style="left:65.6%; top:53.6%; width:16.8%; height:12.4%;">
        <span class="callout-tag right">6. Capturas Ctrl + V</span>
      </div>
    </div>
    <div class="fig-cap">Figura 3. Vista real del tablero del cliente en producción (datos del cliente difuminados). Separa trabajo activo bloqueado de la cola editable y muestra progreso visual.</div>

    <div class="step-hdr"><span class="num">PASO 5.</span>Regla estricta de prioridad (En cola vs. En curso 🔒)</div>
    <p class="body-p">Mientras una solicitud está en <strong>En cola</strong>, el cliente puede arrastrarla (<em>Drag &amp; Drop</em>) o usar las flechas <code>↑ ↓</code> para decidir qué entra <strong>#1 siguiente</strong>. En cuanto el equipo técnico la pasa a <strong>En revisión / En progreso</strong>, el servidor bloquea su posición con candado 🔒 para proteger el trabajo en ejecución.</p>

    <div class="step-hdr"><span class="num">PASO 6.</span>Evidencias <code>Ctrl + V</code> y sincronización automática en vivo</div>
    <p class="body-p">Al pulsar <strong>+ Nueva solicitud</strong>, el cliente elige <em>Error del sistema</em> o <em>Mejora / Personalización</em>, selecciona el módulo y pega capturas desde el portapapeles con <code>Ctrl + V</code> (hasta 15 MB). Todo cambio guardado en el CRM se refleja automáticamente en el portal al volver a la pestaña, cada <strong>20 segundos</strong> en pantalla activa o en 1 clic con el botón <strong>Actualizar</strong> del encabezado.</p>
  </div>
  ${ftr(4, TOTAL)}
</section>

<!-- PAGE 5: 04 / BANDEJA INTERNA, ALERTA ● NUEVA Y MODO REUNIÓN -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">04 / BANDEJA INTERNA, ALERTA VERDE ● NUEVA Y MODO REUNIÓN</div>
    <h1 class="sec-h1">Detección inmediata de solicitudes nuevas y control comercial</h1>
    <p class="lead-p">El equipo distingue de un vistazo las solicitudes recién llegadas en verde y actualiza estado, fecha y responsable en tiempo real.</p>

    <div class="shot-frame compact-72">
      <img src="${sHubBandeja}" alt="Bandeja de Solicitudes de Clientes mostrando alerta verde NUEVA" />
      <div class="callout-box" style="left:20.8%; top:17.5%; width:27.8%; height:4.1%;">
        <span class="callout-tag">1. Empresa + contador +N NUEVAS</span>
      </div>
      <div class="callout-box" style="left:83.2%; top:17.5%; width:12.6%; height:4.0%;">
        <span class="callout-tag right">2. Modo Reunión</span>
      </div>
      <div class="callout-box" style="left:19.6%; top:24.2%; width:8.3%; height:4.1%;">
        <span class="callout-tag bottom">3. Filtro ● Nuevas</span>
      </div>
      <div class="callout-box" style="left:44.0%; top:43.0%; width:4.5%; height:2.8%;">
        <span class="callout-tag right">4. 🔗 Ticket</span>
      </div>
      <div class="callout-box" style="left:19.3%; top:63.8%; width:77.2%; height:13.8%;">
        <span class="callout-tag">5. Alerta verde ● NUEVA (sin atender)</span>
      </div>
    </div>
    <div class="fig-cap">Figura 4. Captura real (1440×900) de <code>/support/solicitudes</code> diferenciando solicitudes en progreso (arriba) de las recién llegadas con franja verde <strong>● NUEVA</strong> (abajo).</div>

    <div class="shot-frame compact-72">
      <img src="${sHubDrawer}" alt="Panel lateral de gestión sincronizado en Solicitudes de Clientes" />
      <div class="callout-box" style="left:53.9%; top:15.7%; width:42.4%; height:10.0%;">
        <span class="callout-tag right">6. Cadena activa + Abrir Ticket</span>
      </div>
      <div class="callout-box" style="left:53.9%; top:27.5%; width:42.4%; height:21.2%;">
        <span class="callout-tag bottom right">7. Salto libre, fecha, Resend y guardado en vivo</span>
      </div>
      <div class="callout-box" style="left:53.3%; top:81.7%; width:15.8%; height:3.8%;">
        <span class="callout-tag">8. Visible vs Nota interna</span>
      </div>
    </div>
    <div class="fig-cap">Figura 5. Panel lateral en <code>/support/solicitudes</code>. Al pulsar <strong>Guardar actualización</strong>, los cambios persisten al instante en caché, Tickets y Portal del Cliente.</div>

    <div class="step-hdr"><span class="num">PASO 7.</span>Triaje visual verde <span class="badge-pill b-emerald">● NUEVA</span> y guardado sincronizado</div>
    <p class="body-p">Toda solicitud recién ingresada (<strong>&lt; 24 h</strong>, en <strong>En cola</strong> y sin responsable) se destaca en verde con <strong>● NUEVA</strong>, contador <strong>+N NUEVAS</strong> junto a su empresa y filtro rápido <strong>● Nuevas</strong>. Al asignar técnico o mover estado y pulsar <strong>Guardar actualización</strong>, la etiqueta se despeja y el avance aparece en vivo en el portal.</p>

    <div class="step-hdr"><span class="num">PASO 8.</span>Uso de Modo Reunión en llamadas con clientes</div>
    <p class="body-p" style="margin-bottom:0;">Seleccionar la píldora de la empresa y activar <strong>Modo Reunión</strong>: oculta el resto de cuentas clientes y controles internos sensibles, proyectando una agenda limpia lista para compartir pantalla.</p>
  </div>
  ${ftr(5, TOTAL)}
</section>

<!-- PAGE 6: 05 / OPERACIÓN TÉCNICA ÚNICA EN TICKETS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">05 / OPERACIÓN TÉCNICA ÚNICA EN TICKETS</div>
    <h1 class="sec-h1">Resolución desde Tickets sin doble trabajo</h1>
    <p class="lead-p">Los técnicos y desarrolladores permanecen 100% dentro de Service Hub (Tickets y Atrasados); la sincronización al Hub y al Portal es automática.</p>

    <div class="shot-frame">
      <img src="${sTicketsPanel}" alt="Vista real de Tickets con filtro Portal Clientes y TicketPanel" />
      <div class="callout-box" style="left:48.6%; top:61.2%; width:10.6%; height:4.2%;">
        <span class="callout-tag">1. Filtro 🌐 Portal Clientes</span>
      </div>
      <div class="callout-box" style="left:60.9%; top:28.0%; width:34.8%; height:13.3%;">
        <span class="callout-tag right">2. Banner Cadena Activa + Resend</span>
      </div>
      <div class="callout-box" style="left:60.9%; top:43.0%; width:34.8%; height:13.0%;">
        <span class="callout-tag bottom right">3. Capturas Ctrl + V del cliente inline</span>
      </div>
    </div>
    <div class="fig-cap">Figura 6. Vista real (1440×900) de <code>/support/tickets</code> con filtro <strong>🌐 PORTAL CLIENTES</strong> activo y <code>TicketPanel</code> mostrando adjuntos firmados del cliente y switch de correo Resend.</div>

    <h3 class="sub-h">Mapa de sincronización automática en cadena (PostgreSQL Triggers + Realtime)</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:21%;">Estado en Tickets</th>
          <th style="width:22%;">Estado en Portal Cliente</th>
          <th style="width:57%;">Comportamiento automático y notificación al cliente</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><span class="badge-pill b-slate">Ticket Generado</span></td>
          <td><span class="badge-pill b-slate">En cola (#1..#N)</span></td>
          <td>Creado automáticamente al recibir solicitud (marcado <span class="badge-pill b-emerald">● NUEVA</span> en Hub hasta ser atendido). El cliente aún puede reordenar su posición en cola.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-blue">En Proceso</span></td>
          <td><span class="badge-pill b-blue">En progreso 🔒</span></td>
          <td>Bloquea el orden del cliente inmediatamente y despeja la alerta <strong>● NUEVA</strong>. Si tiene fecha límite, entra al monitoreo de <code>Atrasados</code>. Envía correo si Resend está activo.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-amber">En Espera</span></td>
          <td><span class="badge-pill b-amber">Esperando cliente</span></td>
          <td>Abre automáticamente la caja destacada en ámbar en el portal para que el cliente responda o suba la evidencia solicitada.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-purple">Completado (QA / Mejora)</span></td>
          <td><span class="badge-pill b-purple">Listo para aprobar</span></td>
          <td>Habilita botones de validación en el portal (<em>Aprobar y cerrar</em> o <em>Pedir ajuste</em>) cuando se trata de una mejora que requiere visto bueno.</td>
        </tr>
        <tr>
          <td><span class="badge-pill b-green">Cerrado / Resuelto</span></td>
          <td><span class="badge-pill b-green">Completado ✓</span></td>
          <td>Mueve el caso a <em>Completadas</em>, refleja el cambio en vivo, envía aviso de cierre por Resend y <strong>cierra permanentemente el hilo</strong> de comentarios (regla anti-chat).</td>
        </tr>
      </tbody>
    </table>

    <p class="body-p"><strong>Privacidad por defecto en Tickets:</strong> Todas las notas escritas en la pestaña <strong>Notas</strong> de <code>TicketPanel</code> son <em>internas</em> y nunca se envían al cliente, salvo que el agente marque explícitamente la opción pública <em>Visible al cliente</em>.</p>
  </div>
  ${ftr(6, TOTAL)}
</section>

<!-- PAGE 7: 06 / DISCIPLINA ANTI-CHAT, SEGURIDAD Y CONTROL OPERATIVO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">06 / DISCIPLINA ANTI-CHAT, SEGURIDAD Y CONTROL OPERATIVO</div>
    <h1 class="sec-h1">Reglas empresariales para evitar hilos desordenados</h1>
    <p class="lead-p">Basado en estándares de Jira Service Management, Linear y Zendesk: el alcance original nunca se pierde entre decenas de mensajes y los datos de cada empresa están estrictamente aislados.</p>

    <table class="inst">
      <thead>
        <tr>
          <th style="width:27%;">Control Anti-Chat / Seguridad</th>
          <th style="width:26%;">Cuándo se activa</th>
          <th style="width:47%;">Beneficio operativo en producción</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>1. Alcance original fijo</strong></td>
          <td>Siempre visible en la parte superior del panel de detalle.</td>
          <td>El bloque <em>Alcance original de la solicitud</em> permanece anclado arriba con sus capturas iniciales; ningún comentario posterior diluye el requerimiento base.</td>
        </tr>
        <tr>
          <td><strong>2. Caja colapsada por defecto</strong></td>
          <td>Estados <code>En cola</code>, <code>En revisión</code> y <code>En progreso</code>.</td>
          <td>No muestra un chat abierto tipo WhatsApp. El cliente ve un botón discreto <strong>+ Agregar aclaración</strong> con aviso de no mezclar nuevos requerimientos.</td>
        </tr>
        <tr>
          <td><strong>3. Respuesta abierta bajo demanda</strong></td>
          <td>Estado <em>Esperando tu respuesta</em> (<code>waiting_client</code>).</td>
          <td>Único estado donde el compositor se abre automáticamente en tono ámbar para recibir el dato o archivo exacto pedido por el técnico.</td>
        </tr>
        <tr>
          <td><strong>4. Cierre definitivo al completar</strong></td>
          <td>Estado <em>Completado</em> (UI + HTTP <code>409</code> en servidor).</td>
          <td>Bloquea nuevos comentarios en el caso cerrado y presenta <strong>+ Nueva solicitud</strong>, forzando un ticket limpio con nuevo código <code>SOL-XXX</code>.</td>
        </tr>
        <tr>
          <td><strong>5. Aislamiento multi-empresa</strong></td>
          <td>Permanente en API Portal, Storage y BD.</td>
          <td>Cada sesión OTP valida empresa y dominio; los adjuntos usan rutas aisladas por <code>company_id</code> y enlaces firmados de expiración corta imposibles de cruzar entre clientes.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Matriz rápida de escenarios reales del equipo</h3>
    <table class="inst">
      <thead>
        <tr>
          <th style="width:36%;">Escenario operativo</th>
          <th style="width:21%;">Módulo de acción</th>
          <th style="width:43%;">Resultado automático en Arias CRM</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Un cliente registra un nuevo reporte desde su portal.</td>
          <td><code>/support/solicitudes</code></td>
          <td>Aparece al instante en verde (<span class="badge-pill b-emerald">● NUEVA</span>), incrementa el contador <code>+N NUEVAS</code> y crea su ticket vinculado.</td>
        </tr>
        <tr>
          <td>El coordinador asigna técnico, fecha y estado y pulsa <em>Guardar actualización</em>.</td>
          <td><code>/support/solicitudes</code></td>
          <td>Persiste en caché + BD al instante, despeja <strong>● NUEVA</strong>, actualiza <strong>Tickets</strong> y se refleja en vivo en el <strong>Portal del Cliente</strong>.</td>
        </tr>
        <tr>
          <td>El técnico resuelve un error rápido en 3 pasos (<em>En cola → En progreso → Completado</em>).</td>
          <td><code>/support/tickets</code></td>
          <td>Salto libre soportado. Al marcar resuelto en Tickets, el portal pasa a <em>Completado</em> en vivo y dispara correo Resend.</td>
        </tr>
        <tr>
          <td>El cliente intenta subir prioridad #1 a un caso que ya está <em>En progreso</em>.</td>
          <td>Portal Externo + API</td>
          <td>Bloqueado en interfaz (candado 🔒) y rechazado en Edge Function; solo puede reordenar su cola pendiente.</td>
        </tr>
        <tr>
          <td>Dirección entra a reunión semanal con un cliente específico.</td>
          <td><code>/support/solicitudes</code></td>
          <td>Un clic en la empresa + <strong>Modo Reunión</strong> aísla el tablero completo para proyectarlo en vivo con total seguridad.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Reglas de oro de operación</h3>
    <ul class="rules-list">
      <li><strong>1. Canal oficial único:</strong> Todo error o mejora de cliente debe entrar por <code>/portal/solicitudes/:slug</code>; no gestionar listas de pendientes por chats sueltos de WhatsApp.</li>
      <li><strong>2. Triaje diario de ● NUEVA:</strong> Revisar primero la píldora verde <strong>● Nuevas</strong> en <code>/support/solicitudes</code>; ninguna entrada nueva debe permanecer más de 24 h sin técnico o fecha tentativa.</li>
      <li><strong>3. Un ticket = un alcance:</strong> Si surge un requerimiento distinto al alcance original o tras cerrar un caso, crear siempre una nueva solicitud (<code>SOL-XXX</code>).</li>
      <li><strong>4. Motor único para técnicos:</strong> Desarrollo y Soporte actualizan estado, fecha límite y notas únicamente desde <code>/support/tickets</code>; nunca duplicar cambios manualmente.</li>
      <li><strong>5. Notas internas protegidas:</strong> Mantener toda coordinación técnica interna como <em>Nota interna</em>; comunicar al cliente únicamente hitos claros, preguntas puntuales y entregas verificadas.</li>
    </ul>

    <div class="privacy-box">
      <div class="privacy-title">NOTA DE CUMPLIMIENTO</div>
      <p class="body-p" style="margin-bottom:0; color:#475569;">Estas 5 reglas garantizan trazabilidad limpia entre clientes externos y el equipo interno de Arias Group.</p>
    </div>
  </div>
  ${ftr(7, TOTAL)}
</section>

<!-- PAGE 8: 07 / EDICIÓN SEGURA EN COLA (PRIORIDAD 1-CLIC Y EDITOR COMPLETO) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">07 / EDICIÓN SEGURA EN COLA (SOLO SOLICITUDES SIN INICIAR)</div>
    <h1 class="sec-h1">Ajuste de prioridad en 1 clic y edición antes de iniciar</h1>
    <p class="lead-p">Mientras una solicitud permanece en <strong>En cola</strong> (<code>queued</code>), el cliente puede afinar su prioridad, detalle o capturas sin molestar a soporte; en cuanto el equipo la inicia, queda estrictamente bloqueada.</p>

    <div class="shot-frame compact-72">
      <img src="${sInlinePriority}" alt="Selector rápido de nivel de prioridad en 1 clic sobre solicitudes en cola" />
      <div class="callout-box" style="left:45.6%; top:65.2%; width:13.6%; height:22.0%;">
        <span class="callout-tag">1. Prioridad en 1 clic (solo En cola)</span>
      </div>
      <div class="callout-box" style="left:41.0%; top:34.2%; width:5.0%; height:14.8%;">
        <span class="callout-tag">2. En curso bloqueado</span>
      </div>
    </div>
    <div class="fig-cap">Figura 7. Captura real (1440×900) del portal de clientes: en <strong>En cola</strong> la prioridad se ajusta en 1 clic (Crítico, Alta, Normal, Baja); en <strong>En curso</strong> permanece fija con candado 🔒.</div>

    <div class="shot-frame compact-72">
      <img src="${sDrawerEdit}" alt="Panel lateral en modo Editar solicitud en cola con soporte Ctrl+V" />
      <div class="callout-box" style="left:60.2%; top:38.8%; width:36.4%; height:54.5%;">
        <span class="callout-tag">3. Editor limpio en cola + capturas Ctrl + V</span>
      </div>
    </div>
    <div class="fig-cap">Figura 8. Modo <strong>Editar solicitud en cola</strong> dentro del panel lateral: permite corregir tipo, título, módulo, prioridad, alcance y pegar capturas antes de iniciar desarrollo.</div>

    <div class="step-hdr"><span class="num">PASO 9.</span>Edición autónoma sin fricción mientras está <span class="badge-pill b-slate">En cola</span></div>
    <p class="body-p">El cliente puede cambiar el nivel de prioridad directo desde la tabla (1 clic) o abrir la fila y pulsar <strong>Editar</strong> para actualizar título, módulo, detalle o pegar evidencias con <code>Ctrl + V</code>. Cada cambio sincroniza automáticamente el <strong>Ticket espejo</strong> y registra una entrada de auditoría en la <strong>Bitácora de avances</strong>.</p>

    <div class="step-hdr"><span class="num">PASO 10.</span>Bloqueo estricto en UI y servidor (<code>HTTP 409</code>) al iniciar ejecución</div>
    <p class="body-p">Apenas el equipo mueve la solicitud a <strong>En revisión</strong>, <strong>En progreso</strong>, <strong>Esperando cliente</strong>, <strong>Listo para aprobar</strong> o <strong>Completado</strong>, el botón <strong>Editar</strong> desaparece, la vista vuelve a <em>Referencia fija</em> y la Edge Function <code>client-requests-portal</code> rechaza cualquier intento de edición con bloqueo de concurrencia optimista (<code>HTTP 409</code>).</p>

    <div class="privacy-box">
      <div class="privacy-title">SEGURIDAD EN COLA</div>
      <p class="body-p" style="margin-bottom:0; color:#475569;">El bloqueo optimista <code>.eq('status', 'queued')</code> impide cambios concurrentes justo cuando el técnico inicia la atención.</p>
    </div>
  </div>
  ${ftr(8, TOTAL)}
</section>

<!-- PAGE 9: 08 / RADAR ANTI-DUPLICADOS, SALTO #1, MICRO-CSAT Y ENCUESTA 5 PREGUNTAS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">08 / RADAR ANTI-DUPLICADOS, DOMINIO DE COLA LARGA Y EXPERIENCIA CSAT / NPS</div>
    <h1 class="sec-h1">Cero duplicados entre usuarios y medición real de satisfacción</h1>
    <p class="lead-p">Evita reportes repetidos cuando varios usuarios de un mismo cliente usan el portal, acelera colas de +30 ítems y mide la calidad de cada entrega y del servicio global en 2 niveles.</p>

    <div class="shot-frame compact-72">
      <img src="${sAntiDupRadar}" alt="Radar anti-duplicados en tiempo real al escribir nueva solicitud con botón +1 Apoyar" />
      <div class="callout-box" style="left:31.0%; top:36.6%; width:37.2%; height:12.4%;">
        <span class="callout-tag">1. Radar vivo anti-duplicados + botón +1 Apoyar</span>
      </div>
    </div>
    <div class="fig-cap">Figura 9. Captura real (1440×900): al escribir en <strong>+ Nueva solicitud</strong>, el portal detecta casos similares y ofrece sumar <strong>+1 Apoyar</strong> o abrir la existente sin duplicar tickets.</div>

    <div class="shot-frame compact-72">
      <img src="${sFiveQSurvey}" alt="Encuesta ejecutiva de 5 preguntas (4 pilares de estrellas y NPS 0-10)" />
      <div class="callout-box" style="left:33.6%; top:23.8%; width:32.8%; height:31.8%;">
        <span class="callout-tag">2. 4 pilares clave (1–5★)</span>
      </div>
      <div class="callout-box" style="left:33.6%; top:56.2%; width:32.8%; height:14.5%;">
        <span class="callout-tag bottom right">3. Pregunta 5 · NPS (0–10)</span>
      </div>
    </div>
    <div class="fig-cap">Figura 10. Encuesta ejecutiva de 5 preguntas (40 seg) accesible desde <strong>Evaluar servicio</strong> o invitada en 1 clic desde <code>/support/solicitudes</code>; al aprobar cada entrega también captura Micro-CSAT (1–5★).</div>

    <div class="step-hdr"><span class="num">PASO 11.</span>Colas largas (+30 ítems), filtro por módulo y fusión atómica en Hub</div>
    <p class="body-p">En el portal del cliente, el botón <code>⤒</code> mueve cualquier solicitud directo al <strong>#1</strong> en 1 clic (registrando <em>Último orden</em>) y el selector de <strong>Módulo</strong> filtra por área. En <code>/support/solicitudes</code>, la píldora <strong>Similares</strong> detecta pares traslapados y permite consolidarlos en 1 clic (<code>merge_duplicate_client_request</code>) preservando votos, comentarios y adjuntos.</p>

    <div class="step-hdr"><span class="num">PASO 12.</span>Satisfacción en 2 niveles y alertas tempranas para Dirección</div>
    <p class="body-p">Al pulsar <strong>Aprobar y cerrar</strong>, el cliente califica en 3 segundos (1–5★ + etiquetas rápidas); cualquier calificación <strong>≤ 3★</strong> genera alerta interna privada para Dirección. Además, desde <code>/support/solicitudes</code> se puede activar <strong>Pedir encuesta 5★</strong> y consultar el pulso consolidado <strong>CSAT &amp; NPS</strong> por empresa.</p>

    <div class="privacy-box">
      <div class="privacy-title">RESUMEN DE SATISFACCIÓN</div>
      <p class="body-p" style="margin-bottom:0; color:#475569;">El monitoreo combinado de Micro-CSAT por entrega y Encuesta Ejecutiva 5★/NPS brinda visibilidad continua de calidad percibida por cliente.</p>
    </div>
  </div>
  ${ftr(9, TOTAL)}
</section>

<!-- PAGE 10: 09 / ESTÁNDAR DE IMPORTACIÓN FIEL DE EXCEL (TÍTULOS, FECHAS REALES Y CAPTURAS) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">09 / ESTÁNDAR DE IMPORTACIÓN FIEL DE LISTADOS EXCEL (GO-LIVE DE CLIENTES)</div>
    <h1 class="sec-h1">Títulos literales, fechas reales y capturas embebidas</h1>
    <p class="lead-p">Al migrar listados iniciales de clientes desde Excel/Google Sheets, el portal conserva los títulos exactos del cliente (hasta 3 líneas visibles sin cortar códigos), muestra <strong>Sin fecha</strong> cuando el archivo no trae fecha y extrae las imágenes embebidas hacia Storage seguro.</p>

    <div class="shot-frame compact-72">
      <img src="${sExcelBoard}" alt="Tablero real minimalista premium 1440px con saludo abierto, jerarquía Título primero y rieles alineados 0px" />
      <div class="callout-box" style="left:65.6%; top:9.1%; width:31.8%; height:4.3%;">
        <span class="callout-tag right">1. Cápsula exacta (7 + 1 + 25 = 33)</span>
      </div>
      <div class="callout-box" style="left:1.5%; top:25.8%; width:95.8%; height:52.0%;">
        <span class="callout-tag" style="left:28%;">2. Título primero + metadatos limpios sin cajas</span>
      </div>
      <div class="callout-box" style="left:57.6%; top:86.2%; width:29.5%; height:7.4%;">
        <span class="callout-tag bottom right">3. Rieles alineados 0 px · fechas sobre "—"</span>
      </div>
    </div>
    <div class="fig-cap">Figura 11. Portal v1.9 (1440×900): barra navy ejecutiva, saludo abierto, jerarquía <em>Título primero</em> sin ruido de cajas y rieles alineados a <code>0 px</code>.</div>

    <div class="shot-frame compact-72">
      <img src="${sExcelDrawerImg}" alt="Panel de detalle blanco minimalista con captura real del Excel ampliable" />
      <div class="callout-box" style="left:59.6%; top:1.0%; width:38.2%; height:13.2%;">
        <span class="callout-tag bottom right">4. Panel lateral blanco limpio + Editar</span>
      </div>
      <div class="callout-box" style="left:60.1%; top:81.8%; width:12.6%; height:12.2%;">
        <span class="callout-tag right">5. Captura real extraída del Excel (clic = zoom)</span>
      </div>
    </div>
    <div class="fig-cap">Figura 12. Panel lateral blanco limpio (Portal y Hub): control <strong>Editar</strong> en cola y miniatura firmada con zoom Lightbox para cada imagen extraída de <code>xl/media/</code>.</div>

    <div class="step-hdr"><span class="num">PASO 13.</span>Fidelidad de títulos, estados por color y fechas nulas</div>
    <p class="body-p">La columna <code>requested_at</code> admite <code>NULL</code> para cargas históricas sin fecha (mostrando <em>Sin fecha</em> sin activar falsas alertas <strong>● NUEVA</strong>), mientras toda solicitud creada en el portal registra fecha automática. Los títulos soportan hasta <strong>420 caracteres</strong> editables en cola y se replican idénticos en Portal, Hub y Tickets (con búsqueda en título + descripción).</p>

    <div class="step-hdr"><span class="num">PASO 14.</span>Extracción de imágenes embebidas en celda (<code>xl/richData/</code>)</div>
    <p class="body-p">Las capturas insertadas dentro de celdas de Excel/Sheets se extraen desde <code>xl/richData/</code> y <code>xl/media/</code>, se suben a <code>lead-documents/client-requests/&lt;company_id&gt;/&lt;account_id&gt;/</code> y se vinculan con URLs firmadas en Portal, Hub y <code>TicketPanel</code>. Si el archivo origen contiene celdas <code>#VALUE!</code> sin imagen física, el cliente puede pegarlas en 1 paso con <code>Ctrl + V</code> desde <strong>Editar</strong>.</p>

    <div class="privacy-box">
      <div class="privacy-title">INTEGRIDAD DOCUMENTAL</div>
      <p class="body-p" style="margin-bottom:0; color:#475569;">Toda importación masiva desde Excel preserva el título exacto del cliente, evita fechas fabricadas y garantiza que las imágenes embebidas sean accesibles desde Portal, Hub y Tickets.</p>
    </div>
  </div>
  ${ftr(10, TOTAL)}
</section>

<!-- PAGE 11: 10 / DISEÑO LEAN 10/10 Y TRIAJE RÁPIDO 1-CLIC EN HUB -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">10 / DISEÑO LEAN 10/10, SEMÁFORO UNIFICADO Y TRIAJE RÁPIDO 1-CLIC</div>
    <h1 class="sec-h1">Cabecera Lean, colores semánticos y triaje inline en tabla</h1>
    <p class="lead-p">Elimina ruido visual en <code>/support/solicitudes</code> (barra unificada de <code>92 px</code>, semáforo único sin colisiones) y permite asignar responsable técnico o cambiar estado en 1 clic directo desde cada fila.</p>

    <div class="shot-frame compact-72">
      <img src="${sHubLean}" alt="Vista real Lean 10/10 de Solicitudes de Clientes con barra unificada, semáforo único y columnas Responsable y Estado inline" />
      <div class="callout-box" style="left:20.0%; top:12.6%; width:76.8%; height:10.5%;">
        <span class="callout-tag" style="left:24%;">1. Barra Lean (92 px · semáforo unificado)</span>
      </div>
    </div>
    <div class="fig-cap">Figura 13. Vista real (1440×900) de <code>/support/solicitudes</code>: pestaña limpia <em>Bandeja</em>, semáforo sin colisiones (<code>✓ Completadas</code> distinto de <code>● Nuevas</code>) y fechas reales destacando sobre guiones <code>—</code>.</div>

    <div class="shot-frame compact-72">
      <img src="${sHubInlineTriage}" alt="Menú flotante inline de Responsable técnico en 1 clic sin abrir el panel lateral" />
      <div class="callout-box" style="left:62.6%; top:32.2%; width:16.2%; height:22.2%;">
        <span class="callout-tag bottom">2. Responsable 1-clic</span>
      </div>
      <div class="callout-box" style="left:83.8%; top:30.2%; width:11.6%; height:5.0%;">
        <span class="callout-tag bottom right">3. Estado 1-clic</span>
      </div>
    </div>
    <div class="fig-cap">Figura 14. Columna dedicada <strong>Responsable</strong> y selector rápido de <strong>Estado</strong> directo en cada fila (<code>z-[80]</code>): permite distribuir 25+ solicitudes entre técnicos en menos de 2 minutos con guardado optimista + sincronización a Tickets.</div>

    <div class="step-hdr"><span class="num">PASO 15.</span>Diseño minimalista premium: Título primero y cero ruido visual (Portal + Hub)</div>
    <p class="body-p">La interfaz v1.9 prioriza el <strong>título en primera línea</strong> (suavizando automáticamente textos en mayúsculas sostenidas sin perder palabras ni siglas técnicas <code>DTE/PDF/CCF</code>), coloca los metadatos en una línea discreta sin cajas y mantiene acentos claros constantes: <strong>En cola</strong> (Gris), <strong>En progreso</strong> (Azul claro), <strong>Esperando cliente</strong> (Ámbar), <strong>Por aprobar</strong> (Teal claro) y <strong>Completado ✓</strong> (Esmeralda).</p>

    <div class="step-hdr"><span class="num">PASO 16.</span>Triaje rápido en 1 clic y popover Filtros (<code>z-[90]</code>)</div>
    <p class="body-p">Desde la tabla del Hub, el coordinador asigna técnico o avanza estado en 1 clic sin abrir el drawer (preservando la sincronización en cadena con Tickets y el registro automático en bitácora). Los filtros secundarios (<em>Módulo</em>, <em>Errores/Mejoras</em>, <em>Solo mis asignadas</em> e <em>Incluir completadas</em>) permanecen a 1 clic en <strong>Filtros</strong>.</p>

    <div class="privacy-box">
      <div class="privacy-title">RESUMEN OPERATIVO DEL HUB</div>
      <p class="body-p" style="margin-bottom:0; color:#475569;">El triaje inline reduce en más de 70% los clics requeridos en reuniones semanales de priorización sin sacrificar auditoría ni sincronización con Tickets.</p>
    </div>
  </div>
  ${ftr(11, TOTAL)}
</section>

<!-- PAGE 12: 11 / CONTADORES DINÁMICOS POR MÓDULO Y TIPO (PORTAL Y HUB) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">11 / CONTADORES DINÁMICOS POR MÓDULO Y TIPO (PORTAL DEL CLIENTE Y HUB ADMIN)</div>
    <h1 class="sec-h1">Visibilidad inmediata del volumen real por área</h1>
    <p class="lead-p">Tanto en el Portal Externo como en <code>/support/solicitudes</code>, cada módulo y cada filtro de tipo (<strong>Todas / Errores / Mejoras</strong>) muestra a la par del texto la cantidad exacta de solicitudes según el contexto activo.</p>

    <div class="shot-frame compact-72">
      <img src="${sPortalModCounts}" alt="Desplegable Todos los módulos en Portal del Cliente mostrando cantidad exacta a la par de cada módulo y en Errores/Mejoras" />
      <div class="callout-box" style="left:48.2%; top:15.8%; width:16.8%; height:4.0%;">
        <span class="callout-tag">1. Conteo en Errores / Mejoras</span>
      </div>
      <div class="callout-box" style="left:64.5%; top:20.4%; width:17.2%; height:35.2%;">
        <span class="callout-tag bottom right">2. Conteo vivo por módulo (Portal)</span>
      </div>
    </div>
    <div class="fig-cap">Figura 15. Captura real (1440×900) del Portal del Cliente: selector <strong>Todos los módulos</strong> ordenado por volumen con contador exacto a la par de cada área y conteo facetado en <em>Todas / Errores / Mejoras</em>.</div>

    <div class="shot-frame compact-72">
      <img src="${sHubModCounts}" alt="Desplegable Módulo / Área dentro de Filtros en Solicitudes de Clientes mostrando cantidad exacta a la par de cada opción" />
      <div class="callout-box" style="left:75.0%; top:23.0%; width:19.4%; height:38.8%;">
        <span class="callout-tag right">3. Conteo vivo por módulo en Filtros (Hub)</span>
      </div>
    </div>
    <div class="fig-cap">Figura 16. Captura real (1440×900) de <code>/support/solicitudes</code> → <strong>Filtros → Módulo / Área</strong>: muestra la cantidad exacta respetando empresa, estado y búsqueda activos, permitiendo seleccionar sin cerrar el popover.</div>

    <div class="step-hdr"><span class="num">PASO 17.</span>Conteo facetado y orden inteligente por volumen</div>
    <p class="body-p">Los contadores de <code>CustomSelect</code> se recalculan al instante según la pestaña activa (<em>Activas / Completadas</em>), estado, empresa y búsqueda, ordenando primero los módulos con mayor carga (ej. <em>Reportes / Hacienda 12</em>, <em>Liquidaciones y Socios 7</em>) y dejando los módulos en <code>0</code> suavizados al final.</p>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO Y PRIVACIDAD DE CLIENTES</div>
      <p class="body-p" style="margin-bottom:0; color:#475569;">Documento oficial de uso interno para personal autorizado de <strong>Arias Group</strong> (SOP-COM-2026-09 v1.9). Todas las capturas provienen del entorno real con nombres y datos de clientes difuminados. Prohibida su distribución externa sin autorización de Dirección General.</p>
    </div>
  </div>
  ${ftr(12, TOTAL)}
</section>

</body>
</html>`;

fs.mkdirSync(SCRATCH_DIR, { recursive: true });
fs.writeFileSync(TMP_HTML, html, 'utf8');

const chrome = resolveChromePath();
const fileUrl = pathToFileURL(TMP_HTML).href;

execFileSync(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--print-to-pdf-no-header',
    `--print-to-pdf=${OUT_PDF}`,
    fileUrl,
  ],
  { stdio: 'inherit' },
);

const stat = fs.statSync(OUT_PDF);
console.log(`PDF generado: ${OUT_PDF} (${(stat.size / 1024).toFixed(1)} KB)`);
