import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const SHOTS_V44_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/ffdaa383-adef-4878-abdf-12e9e3e536cf/scratch/shots_v44';
const SHOTS_V5_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/e14a74bb-7f9c-424f-9eab-2b247f41cd51/scratch/shots_v5';
const SHOTS_V52_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/e14a74bb-7f9c-424f-9eab-2b247f41cd51/scratch/shots_v52';
const SHOTS_V53_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/e14a74bb-7f9c-424f-9eab-2b247f41cd51/scratch/shots_v53';
const SHOTS_V54_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/e14a74bb-7f9c-424f-9eab-2b247f41cd51/scratch/shots_v54';
const SCRATCH_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/e14a74bb-7f9c-424f-9eab-2b247f41cd51/scratch';
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_CRM_Creative_Agent_SaaS_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_creative_agent_v54.html');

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

function loadShot(dir, name) {
  const full = path.join(dir, name);
  return `data:image/png;base64,${fs.readFileSync(full).toString('base64')}`;
}

const s1 = loadShot(SHOTS_V44_DIR, 'shot_01_radar_cola.png');
const sV5Studio = loadShot(SHOTS_V5_DIR, 'shot_v5_01_studio_brief_preview.png');
const sV5Modal = loadShot(SHOTS_V5_DIR, 'shot_v5_02_gallery_modal.png');
const sV52Audio = loadShot(SHOTS_V52_DIR, 'shot_v52_02_voice_styles_opening_audio.png');
const sV52SceneEditor = loadShot(SHOTS_V52_DIR, 'shot_v52_03_per_scene_sfx_editor.png');
const sV53FocusEditor = loadShot(SHOTS_V53_DIR, 'shot_v53_focus_border_scene_editor.png');
const sV54ManualSearch = loadShot(SHOTS_V54_DIR, '01_manual_gallery_contadores.png');
const sV54PreExportMissing = loadShot(SHOTS_V54_DIR, '02_preexport_missing_capture.png');
const s4 = loadShot(SHOTS_V44_DIR, 'shot_04_piloto_automatico.png');
const s5 = loadShot(SHOTS_V44_DIR, 'shot_05_consumo_accesos_rbac.png');
const s6 = loadShot(SHOTS_V44_DIR, 'shot_06_super_admin_saas_console.png');

const TOTAL_PAGES = 12;
const DOC_CODE = 'SOP-COM-2026-20 | Uso interno';

const hdr = () => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${DOC_CODE}</span>
  </div>`;

const ftr = (page) => `
  <div class="footer-rule">
    <span>Arias CRM SaaS / Versión 5.4 · CRM Creative Agent (Coherencia Brief→MP4 Multi-Industria · Búsqueda Manual Segura · Previsualización Pre-Exportación 0 cr.)</span>
    <span>${String(page).padStart(2, '0')} / ${String(TOTAL_PAGES).padStart(2, '0')}</span>
  </div>`;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>SOP Operativo — CRM Creative Agent SaaS v5.4 (Arias CRM)</title>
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
    font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 5px;
  }
  .cover-title {
    font-size: 26px; font-weight: 800; color: #0f172a; line-height: 1.13; letter-spacing: -0.02em;
    margin-bottom: 8px;
  }
  .cover-sub { font-size: 11.8px; color: #334155; font-weight: 500; margin-bottom: 16px; line-height: 1.4; }
  h1.sec-h1 { font-size: 18.5px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.4px; color: #475569; line-height: 1.42; margin-bottom: 8px; }
  p.body-p { font-size: 9.1px; color: #1f2937; line-height: 1.44; margin-bottom: 7px; }
  h3.sub-h { font-size: 10.8px; font-weight: 800; color: #0f172a; margin: 8px 0 4px 0; }
  .step-hdr { font-size: 10.2px; font-weight: 800; color: #0f172a; margin: 7px 0 3px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 9px; font-size: 8.5px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5px 8px;
    font-size: 8.2px; font-weight: 700;
  }
  table.inst td {
    padding: 4.5px 8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.34;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  table.inst.tight { margin-bottom: 6px; font-size: 8.0px; }
  table.inst.tight th { padding: 4px 7px; font-size: 7.8px; }
  table.inst.tight td { padding: 3.5px 7px; line-height: 1.28; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 9.1px; }
  .kv-table td { padding: 5.5px 10px; border-bottom: 1px solid #cbd5e1; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 32%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; }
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
    border: 2.2px solid #B91C1C;
    border-radius: 3px;
    background: rgba(185, 28, 28, 0.05);
    pointer-events: none;
  }
  .callout-tag {
    position: absolute;
    top: -13px;
    left: -1px;
    background: #991B2B;
    color: #ffffff;
    font-size: 7.2px;
    font-weight: 800;
    padding: 2px 5px;
    line-height: 1.1;
    border-radius: 2px;
    white-space: nowrap;
  }
  .callout-tag.bottom { top: auto; bottom: -13px; }
  .callout-tag.right { left: auto; right: -1px; }
  .fig-cap { font-size: 7.9px; color: #64748b; margin-bottom: 6px; line-height: 1.32; }
  .rules-list { list-style: none; margin: 4px 0 8px 0; }
  .rules-list li { font-size: 8.8px; color: #1f2937; margin-bottom: 3.5px; line-height: 1.38; }
  .rules-list li strong { color: #0f172a; }
  .alert-sample {
    border: 1px solid #cbd5e1;
    border-left: 3px solid #142136;
    background: #f8fafc;
    padding: 7px 10px;
    font-size: 8.4px;
    color: #1f2937;
    line-height: 1.38;
    margin-bottom: 7px;
  }
  .privacy-title { font-size: 9.4px; font-weight: 800; color: #991B2B; margin: 6px 0 3px 0; }
  .footer-rule {
    border-top: 1px solid #cbd5e1;
    padding-top: 7px;
    display: flex;
    justify-content: space-between;
    font-size: 8.0px;
    color: #64748b;
  }
  .svg-wrap {
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    background: #f8fafc;
    padding: 8px 10px;
    margin: 5px 0 9px 0;
  }
</style>
</head>
<body>

<!-- ════════════════════ PAGE 1: PORTADA & CONTROL DOCUMENTAL ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Procedimiento Operativo Estándar · Módulo SaaS Independiente</div>
    <div class="cover-title">CRM Creative Agent v5.4<br/>Coherencia Brief→MP4 Multi-Industria, Búsqueda Manual y Previsualización</div>
    <div class="cover-sub">
      Manual institucional de operación para Reels 9:16 Full HD (1080 × 1920) y Flyers/Carruseles 4:5 (1080 × 1350) con coherencia generalizada de acción por escena para cualquier industria, búsqueda manual aislada de Auto Real y protegida contra condiciones de carrera, previsualización pre-exportación (0 cr.) con alerta de captura faltante y realce secuencial con borde animado.
    </div>

    <table class="kv-table">
      <tr><td class="kv-key">Código documental</td><td class="kv-val">SOP-COM-2026-20</td></tr>
      <tr><td class="kv-key">Versión y vigencia</td><td class="kv-val">Versión 5.4 (Coherencia universal brief→escena→MP4 sin excepciones por cliente · Clasificación de rubro por brief antes que tagline · Rechazo cruzado de escenarios erróneos · Búsqueda manual aislada con guarda de secuencia ante respuestas invertidas · Previsualización pre-exportación en «Guion y escenas» a 0 cr. con miniaturas reales, aviso «Falta captura o grabación del producto», bloqueo exacto Vista previa→MP4 y reporte de duración objetivo vs. real · Realce secuencial con borde animado v5.3) · 10 dic 2026</td></tr>
      <tr><td class="kv-key">Propietario del proceso</td><td class="kv-val">Jimmy Arias · Super Admin (Arias Group)</td></tr>
      <tr><td class="kv-key">Worker de Video (Fase 2)</td><td class="kv-val">Google Cloud Run v4.8.0 / Studio v5.4 (us-central1 · Full HD 1080×1920 · Preview→MP4 Lock + Coherencia Universal de Acción)</td></tr>
      <tr><td class="kv-key">Ruta en Arias CRM</td><td class="kv-val">Sidebar independiente → Creative Agent (/creative-agent)</td></tr>
      <tr><td class="kv-key">Alcance de seguridad</td><td class="kv-val">Apagado por defecto para todas las empresas y colaboradores (solo Super Admin)</td></tr>
      <tr><td class="kv-key">Compatibilidad modular</td><td class="kv-val">Opera 100% independiente (sin Planning), con Planning, con Meta Ads ($0 extra) o Suite Completa</td></tr>
    </table>

    <h3 class="sub-h">Propósito y Alcance Operativo</h3>
    <p class="body-p">
      El módulo <strong>CRM Creative Agent v5.4</strong> produce <strong>Flyers 4:5 HD</strong>, <strong>Carruseles (4 láminas)</strong> y <strong>Reels 9:16 Full HD reales (1080 × 1920 px, 15 s a 120 s)</strong> adaptables a cualquier marca o industria del SaaS (<strong>ARIAS ERP</strong>, <strong>SIPLE</strong>, <strong>Iclesia</strong>, clínicas dentales, talleres automotrices y clientes externos): cada empresa conserva su logo oficial, su paleta, sus recursos, su CTA exacto, valida sus escenas en <strong>Guion y escenas antes de exportar (0 cr.)</strong> con aviso explícito si falta una captura real del producto, y garantiza que los mismos clips revisados lleguen íntegros al MP4.
    </p>

    <table class="inst">
      <thead>
        <tr>
          <th style="width:24%">Capa de Protección</th>
          <th style="width:26%">Responsable</th>
          <th style="width:50%">Regla Operativa Blindada</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Capa 1 · Licencia SaaS</strong></td>
          <td>Solo Super Admin</td>
          <td>Módulo <code>creative_agent</code> en <code>Admin → Empresas</code>. Nace apagado en todos los planes; ningún Admin cliente puede auto-activarlo.</td>
        </tr>
        <tr>
          <td><strong>Capa 2 · RBAC Usuario</strong></td>
          <td>Super Admin / Admin autorizado</td>
          <td>4 permisos (<code>view</code>, <code>generate</code>, <code>publish</code>, <code>admin</code>) en <code>false</code> por defecto. Switch 1-clic respetando <code>PROTECTION_PROTOCOL.md</code>.</td>
        </tr>
        <tr>
          <td><strong>Capa 3 · Cuota Atómica</strong></td>
          <td>Servidor SQL PostgreSQL</td>
          <td>RPC <code>consume_creative_agent_credits</code> con bloqueo <code>FOR UPDATE</code>. Audicionar voz/música/mezcla cuesta <strong>0 créditos</strong> y jamás dispara exportaciones.</td>
        </tr>
      </tbody>
    </table>

    <div class="privacy-title">Cláusula de Uso Interno y Confidencialidad</div>
    <p class="body-p">
      Este manual es propiedad exclusiva de <strong>ARIAS GROUP</strong>. La consola de precios sugeridos SaaS y márgenes de rentabilidad es estrictamente confidencial y visible únicamente para el rol <strong>Super Admin</strong> dentro del CRM.
    </p>
  </div>
  ${ftr(1)}
</section>

<!-- ════════════════════ PAGE 2: ARQUITECTURA SVG & FLUJOS INDEPENDIENTES ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 01 · Arquitectura SaaS e Integridad de Producción v5.4</div>
    <h1 class="sec-h1">Flujo de Seguridad, Coherencia Brief→MP4 y Borde Animado</h1>
    <p class="lead-p">
      Cada pieza recorre una cadena determinista multimarca: validación RBAC/cuota, clasificación de rubro por brief, <strong>previsualización pre-exportación (0 cr.)</strong> con bloqueo exacto hacia el MP4, búsqueda manual aislada, <strong>borde animado secuencial</strong>, render nativo <code>1080 × 1920</code> / <code>1080 × 1350</code> y auditoría <code>ffprobe</code> + <code>sfx_audit</code>.
    </p>

    <div class="svg-wrap">
      <svg viewBox="0 0 680 188" width="100%" height="176" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#142136" />
          </marker>
        </defs>
        <!-- Layer 1 -->
        <rect x="8" y="14" width="132" height="58" rx="6" fill="#142136" />
        <text x="74" y="34" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800" font-family="Segoe UI">CAPA 1 · LICENCIA</text>
        <text x="74" y="48" text-anchor="middle" fill="#cbd5e1" font-size="8" font-family="Segoe UI">companies.allowed_permissions</text>
        <text x="74" y="60" text-anchor="middle" fill="#fca5a5" font-size="7.8" font-weight="700" font-family="Segoe UI">OFF por defecto · Solo Super Admin</text>

        <!-- Layer 2 -->
        <rect x="8" y="114" width="132" height="58" rx="6" fill="#ffffff" stroke="#991B2B" stroke-width="1.8" />
        <text x="74" y="133" text-anchor="middle" fill="#991B2B" font-size="9.5" font-weight="800" font-family="Segoe UI">CAPA 2 · RBAC</text>
        <text x="74" y="147" text-anchor="middle" fill="#1f2937" font-size="8" font-family="Segoe UI">profiles.permissions snapshot</text>
        <text x="74" y="159" text-anchor="middle" fill="#475569" font-size="7.8" font-family="Segoe UI">Preview Plan/Audio 0 cr.</text>

        <line x1="74" y1="72" x2="74" y2="110" stroke="#142136" stroke-width="1.5" marker-end="url(#arr)" />

        <!-- Layer 3 / Core Engine -->
        <rect x="176" y="28" width="164" height="130" rx="8" fill="#ffffff" stroke="#142136" stroke-width="1.8" />
        <rect x="176" y="28" width="164" height="24" rx="7" fill="#991B2B" />
        <text x="258" y="44" text-anchor="middle" fill="#ffffff" font-size="9.0" font-weight="800" font-family="Segoe UI">CREATIVE AGENT v5.4</text>
        <text x="258" y="68" text-anchor="middle" fill="#0f172a" font-size="8.0" font-weight="700" font-family="Segoe UI">1. Rubro por Brief + Paleta/CTA</text>
        <text x="258" y="84" text-anchor="middle" fill="#0f172a" font-size="8.0" font-weight="700" font-family="Segoe UI">2. Plan 0 cr. + Lock Preview→MP4</text>
        <text x="258" y="100" text-anchor="middle" fill="#334155" font-size="7.7" font-family="Segoe UI">3. Búsqueda Manual + Alerta Captura</text>
        <text x="258" y="116" text-anchor="middle" fill="#334155" font-size="7.7" font-family="Segoe UI">4. Borde Animado + Voz + SFX</text>
        <text x="258" y="132" text-anchor="middle" fill="#059669" font-size="7.7" font-weight="700" font-family="Segoe UI">5. 1080×1920 + ffprobe Objetivo/Real</text>
        <text x="258" y="148" text-anchor="middle" fill="#475569" font-size="7.3" font-family="Segoe UI">Reembolso auto si falla render</text>

        <line x1="140" y1="44" x2="172" y2="66" stroke="#142136" stroke-width="1.5" marker-end="url(#arr)" />
        <line x1="140" y1="142" x2="172" y2="120" stroke="#142136" stroke-width="1.5" marker-end="url(#arr)" />

        <!-- Formats -->
        <rect x="374" y="20" width="118" height="44" rx="6" fill="#eef5fc" stroke="#0176d3" stroke-width="1.4" />
        <text x="433" y="38" text-anchor="middle" fill="#032d60" font-size="8.7" font-weight="800" font-family="Segoe UI">Flyer 4:5 HD (2 cr.)</text>
        <text x="433" y="52" text-anchor="middle" fill="#475569" font-size="7.5" font-family="Segoe UI">1080×1350 · Foto Real</text>

        <rect x="374" y="72" width="118" height="44" rx="6" fill="#eef5fc" stroke="#0176d3" stroke-width="1.4" />
        <text x="433" y="90" text-anchor="middle" fill="#032d60" font-size="8.7" font-weight="800" font-family="Segoe UI">Carrusel 4x (5 cr.)</text>
        <text x="433" y="104" text-anchor="middle" fill="#475569" font-size="7.5" font-family="Segoe UI">4 láminas coherentes</text>

        <rect x="374" y="124" width="118" height="44" rx="6" fill="#eef5fc" stroke="#0176d3" stroke-width="1.4" />
        <text x="433" y="141" text-anchor="middle" fill="#032d60" font-size="8.3" font-weight="800" font-family="Segoe UI">Reel Full HD (10–32 cr.)</text>
        <text x="433" y="155" text-anchor="middle" fill="#059669" font-size="7.3" font-weight="700" font-family="Segoe UI">1080×1920 · 15–120 s · 9:16</text>

        <line x1="340" y1="78" x2="370" y2="42" stroke="#142136" stroke-width="1.4" marker-end="url(#arr)" />
        <line x1="340" y1="93" x2="370" y2="94" stroke="#142136" stroke-width="1.4" marker-end="url(#arr)" />
        <line x1="340" y1="110" x2="370" y2="146" stroke="#142136" stroke-width="1.4" marker-end="url(#arr)" />

        <!-- Destinations -->
        <rect x="526" y="20" width="146" height="44" rx="6" fill="#ecfdf5" stroke="#059669" stroke-width="1.4" />
        <text x="599" y="38" text-anchor="middle" fill="#065f46" font-size="8.5" font-weight="800" font-family="Segoe UI">Descarga Full HD MP4</text>
        <text x="599" y="52" text-anchor="middle" fill="#047857" font-size="7.4" font-family="Segoe UI">SIEMPRE activo (1080×1920)</text>

        <rect x="526" y="72" width="146" height="44" rx="6" fill="#ffffff" stroke="#142136" stroke-width="1.3" />
        <text x="599" y="90" text-anchor="middle" fill="#142136" font-size="8.5" font-weight="800" font-family="Segoe UI">Social Planning (FB + IG)</text>
        <text x="599" y="104" text-anchor="middle" fill="#475569" font-size="7.4" font-family="Segoe UI">Solo si tiene social_planning</text>

        <rect x="526" y="124" width="146" height="44" rx="6" fill="#ffffff" stroke="#991B2B" stroke-width="1.3" />
        <text x="599" y="142" text-anchor="middle" fill="#991B2B" font-size="8.5" font-weight="800" font-family="Segoe UI">Meta Ads ($0 extra)</text>
        <text x="599" y="156" text-anchor="middle" fill="#475569" font-size="7.4" font-family="Segoe UI">Solo en conjunto existente</text>

        <line x1="492" y1="42" x2="522" y2="42" stroke="#142136" stroke-width="1.3" marker-end="url(#arr)" />
        <line x1="492" y1="94" x2="522" y2="94" stroke="#142136" stroke-width="1.3" marker-end="url(#arr)" />
        <line x1="492" y1="146" x2="522" y2="146" stroke="#142136" stroke-width="1.3" marker-end="url(#arr)" />
      </svg>
    </div>

    <h3 class="sub-h">Mejoras Comerciales Incorporadas hasta Versión 5.4</h3>
    <table class="inst tight">
      <thead>
        <tr>
          <th style="width:20%">Versión / Bloque</th>
          <th style="width:32%">Problema Resuelto</th>
          <th style="width:48%">Solución Auditada y Verificada</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>v5.0 · Base Full HD</strong></td>
          <td>Salía 720×1280, CTA cortado a 26 chars, fugas de «30 días gratis» y clips irrelevantes.</td>
          <td>Exportación real <strong>1080×1920</strong> (<code>ffprobe</code>), galería modal amplia, escucha previa voz/música a 0 cr. y <code>scene_media_audit</code>.</td>
        </tr>
        <tr>
          <td><strong>v5.1 · 3 Actos + Logos</strong></td>
          <td>Inicios genéricos, cifras inventadas e iniciales «I/A» en vez de logos oficiales.</td>
          <td>Apertura directa del brief en 3 s, demo operativa sin cifras inventadas, Auto Real por acción y logos oficiales con alerta si falta logo.</td>
        </tr>
        <tr>
          <td><strong>v5.2 · Acabados + SFX</strong></td>
          <td>Metraje apagado, elementos visuales sin sincronía vocal y sin control manual por escena.</td>
          <td>3 acabados (<strong>Limpio</strong>, <strong>Dinámico comercial</strong>, <strong>Sobrio</strong>) en Reels y Flyers, 4 SFX con ducking, 3 estilos vocales y fidelidad del CTA.</td>
        </tr>
        <tr>
          <td><strong>v5.3 · Borde Animado</strong></td>
          <td>Capturas reales duplicadas en fondo/tableta y tarjetas ilegibles en celular.</td>
          <td><strong>Realce secuencial con borde animado</strong> en color de marca sobre <strong>copia única con zoom/paneo</strong>; Vision + <code>/snap-ui-zones</code> en <em>Automático</em> y editor visual/coordenadas en <em>Manual</em> (0 cr.).</td>
        </tr>
        <tr>
          <td><strong>v5.4 · Brief→MP4</strong></td>
          <td>Montacargas/peluquería en briefs contables, bodegas al buscar «contadores», paneles ilustrados no pedidos y desfase 15 s vs. 30 s.</td>
          <td>Clasificación por brief primero (16 rubros sin listas por cliente), búsqueda manual aislada con guarda de secuencia, <strong>previsualización en «Guion y escenas» (0 cr.)</strong> con aviso <strong>«Falta captura o grabación del producto»</strong>, bloqueo Preview→MP4 y reporte <strong>Objetivo vs. Real</strong>.</td>
        </tr>
      </tbody>
    </table>

    <div class="alert-sample">
      <strong>Aislamiento Multimarca Verificado:</strong> Cada empresa conserva su logo, paleta, recursos, CTA y borrador en Planning: <strong>SIPLE</strong> (carmesí <code>#BE0429</code>, mapa de lotes conservando <em>Disponible</em> verde / <em>Reservado</em> ámbar / <em>Vendido</em> rojo, <em>«Escríbenos LOTES»</em>), <strong>Iclesia</strong> (cian/azul/violeta, <em>«Escríbanos EQUIPO para una demo»</em>) y <strong>ARIAS ERP</strong> (carmesí <code>#BE0429</code> oficial, <em>«Solicite su demostración»</em>).
    </div>
  </div>
  ${ftr(2)}
</section>

<!-- ════════════════════ PAGE 3: PASO 1 — RADAR & COLA ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso en la Interfaz Real</div>
    <h1 class="sec-h1">Paso 1 — Navegación Principal y Radar de Oportunidades</h1>
    <p class="lead-p">
      Al ingresar a <strong>Creative Agent</strong> (<code>/creative-agent</code>), la barra superior muestra el modo de licencia activo, el saldo de créditos disponibles y las 4 pestañas operativas con íconos de ayuda contextual <code>?</code>.
    </p>

    <div class="shot-frame">
      <img src="${s1}" alt="Radar y Cola CRM Creative Agent" />
      <div class="callout-box" style="left:64.2%; top:7.4%; width:31.4%; height:5.2%;">
        <span class="callout-tag">1. Modo SaaS y saldo de créditos</span>
      </div>
      <div class="callout-box" style="left:21.6%; top:13.4%; width:44.6%; height:4.8%;">
        <span class="callout-tag bottom">2. Pestañas limpias (Radar · Estudio · Piloto · Accesos)</span>
      </div>
      <div class="callout-box" style="left:21.6%; top:51.0%; width:73.6%; height:19.6%;">
        <span class="callout-tag">3. Oportunidades Meta (9:16 / Carrusel) con botón 1-clic</span>
      </div>
      <div class="callout-box" style="left:22.4%; top:73.4%; width:72.4%; height:5.4%;">
        <span class="callout-tag right">4. 100% Gente Real + Reparar portadas con foto real (0 cr.)</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 1.</strong> Vista real 1440×900 de <code>Radar &amp; Cola</code> mostrando modo Suite Completa, oportunidades de Meta Ads, distintivo <strong>100% Gente Real · Cero caras IA</strong> y reparación por lote a 0 créditos.
    </div>

    <div class="step-hdr"><span class="num">01.</span> Verificar contexto, Radar y biblioteca de piezas</div>
    <ul class="rules-list">
      <li><strong>Indicador de modo (1):</strong> Confirma si la empresa opera en <em>Suite Completa</em>, <em>Creative + Planning</em>, <em>Creative + Meta Ads</em> o <em>Modo Independiente</em>.</li>
      <li><strong>Radar inteligente (3):</strong> Cada tarjeta precarga formato, tema e impacto en el <em>Estudio</em> al presionar <strong>Generar solución</strong>.</li>
      <li><strong>Reparación 1-clic a 0 créditos (4):</strong> Actualiza portadas de piezas previas con fotograma real del video o fotografía real verificada y sincroniza <em>Social Planning</em>.</li>
    </ul>
  </div>
  ${ftr(3)}
</section>

<!-- ════════════════════ PAGE 4: PASO 2A — ESTUDIO v5.0 (BRIEF 6 LÍNEAS + STORYBOARD) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v5.0 (Entrega 2)</div>
    <h1 class="sec-h1">Paso 2A — Estudio Comercial 2 Columnas, Brief de 6 Líneas y Guion</h1>
    <p class="lead-p">
      En laptop, la configuración vive a la izquierda y la <strong>vista previa vertical fija (9:16)</strong> a la derecha (en móvil se apila en 1 columna sin desborde). <strong>Tema</strong>, <strong>Objetivo comercial</strong> y <strong>Dirección creativa</strong> ocupan todo el ancho para redactar la historia completa con saltos de línea.
    </p>

    <div class="shot-frame">
      <img src="${sV5Studio}" alt="Estudio Creativo v5.0 — Brief 6 líneas, botón Elegir foto o clip y Guion Estructurado" />
      <div class="callout-box" style="left:23.0%; top:20.0%; width:17.2%; height:7.8%;">
        <span class="callout-tag">1. Reel 9:16 Full HD (dinámico)</span>
      </div>
      <div class="callout-box" style="left:22.8%; top:45.2%; width:34.2%; height:27.0%;">
        <span class="callout-tag">2. Objetivo + Dirección creativa (6 líneas · Ampliar · saltos de línea)</span>
      </div>
      <div class="callout-box" style="left:22.8%; top:88.0%; width:34.2%; height:11.4%;">
        <span class="callout-tag">3. Botón «Elegir foto o clip» + miniatura y ubicación</span>
      </div>
      <div class="callout-box" style="left:80.2%; top:43.8%; width:13.8%; height:54.6%;">
        <span class="callout-tag right">4. 1080×1920 + Guion Apertura/Escenas/Cierre</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 2.</strong> Captura real 1440×900 del <code>Estudio Creativo v5.0</code> con el brief completo de <strong>Iclesia</strong>: formato <code>Reel 9:16 Full HD (30 s)</code>, 6 líneas visibles con saltos de línea conservados, recurso asignado a <em>Apertura (Escena 1 + Portada)</em> y storyboard estructurado con cierre exacto <strong>«Escríbanos EQUIPO para una demo»</strong>.
    </div>

    <div class="step-hdr"><span class="num">02.</span> Reglas de redacción del brief y revisión previa</div>
    <ul class="rules-list">
      <li><strong>Cierre explícito respetado:</strong> Al indicar un cierre en <em>Dirección creativa</em> (ej. <code>Cierre: Escríbanos EQUIPO para una demo</code>), el motor alinea portada, última escena narrada, subtítulos y tarjeta final. «30 días gratis» solo aparece si el brief lo pide explícitamente.</li>
      <li><strong>Storyboarding transparente (4):</strong> Antes de publicar o descargar, la columna derecha muestra <strong>Apertura / Gancho</strong>, cada escena con <strong>Se verá</strong> (plano visual + fuente auditada) y <strong>Se dirá</strong> (locución), y el bloque destacado de <strong>Cierre / Llamado a la acción</strong>.</li>
      <li><strong>Verificación Full HD real:</strong> La etiqueta verde confirma resolución <code>1080 × 1920 Full HD · 9:16</code> y duración exacta medida con <code>ffprobe</code>.</li>
    </ul>
  </div>
  ${ftr(4)}
</section>

<!-- ════════════════════ PAGE 5: PASO 2B — MODAL AMPLIO «ELEGIR FOTO O CLIP» ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v5.0 (Entregas 1 y 2)</div>
    <h1 class="sec-h1">Paso 2B — Galería Modal «Elegir foto o clip» y Diagnóstico Pixabay</h1>
    <p class="lead-p">
      La antigua tira de miniaturas fue reemplazada por el botón <strong>«Elegir foto o clip»</strong>, que abre una ventana amplia con buscador en vivo, catálogo aprobado, archivos propios, subida directa, vista ampliada/reproductor HD y asignación exacta de escena.
    </p>

    <div class="shot-frame">
      <img src="${sV5Modal}" alt="Modal amplio Elegir foto o clip real con reproductor HD y ubicación por escena" />
      <div class="callout-box" style="left:15.2%; top:14.2%; width:69.4%; height:10.0%;">
        <span class="callout-tag">1. Buscador en vivo · Catálogo aprobado · Mis archivos propios · Subir foto o clip</span>
      </div>
      <div class="callout-box" style="left:55.8%; top:29.0%; width:27.8%; height:26.0%;">
        <span class="callout-tag right">2. Reproductor HD de clips / Ampliar fotos</span>
      </div>
      <div class="callout-box" style="left:55.8%; top:64.8%; width:27.8%; height:22.4%;">
        <span class="callout-tag right">3. Ubicación exacta en el Reel (Apertura / Portada / Desarrollo / Cierre)</span>
      </div>
      <div class="callout-box" style="left:65.2%; top:88.4%; width:19.0%; height:5.4%;">
        <span class="callout-tag bottom right">4. Cancelar conserva brief · Confirmar fija escena</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 3.</strong> Captura real 1440×900 del modal <code>Elegir foto o clip real</code> mostrando reproducción en vivo del clip nocturno con celular y asignación directa a <strong>Apertura (Escena 1 + Portada)</strong>.
    </div>

    <table class="inst tight">
      <thead>
        <tr>
          <th style="width:24%">Prioridad de Selección</th>
          <th style="width:36%">Comportamiento del Motor</th>
          <th style="width:40%">Protección y Diagnóstico (<code>scene_media_audit</code>)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>1. Recurso elegido</strong></td>
          <td>Respeta la foto o clip asignado en su ubicación exacta (<em>Apertura</em>, <em>Portada</em>, <em>Desarrollo</em>, <em>Cierre</em> o <em>Escena N</em>).</td>
          <td>Registrado como <code>user_assigned_media</code>; nunca es sobreescrito por búsquedas automáticas. Cancelar el modal conserva selección y texto previos.</td>
        </tr>
        <tr>
          <td><strong>2. Pixabay por escena</strong></td>
          <td>Traduce cada escena a búsquedas concretas (ej. <code>pastor checking phone</code>, <code>church volunteer team meeting</code>).</td>
          <td>Rechaza automáticamente perros/ovejas/animales (<code>off_topic_animal</code>), tazas de café (<code>off_topic_coffee_or_food</code>), arte IA/3D y términos en <em>Qué evitar</em>.</td>
        </tr>
        <tr>
          <td><strong>3. Respaldo aprobado</strong></td>
          <td>Si Pixabay no devuelve material pertinente, usa exclusivamente recursos auditados de la marca/rubro.</td>
          <td>Aislamiento estricto por industria: <strong>Iclesia</strong> jamás recibe escritorios corporativos ni vasos de café; <strong>ARIAS ERP</strong> conserva su banco empresarial.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(5)}
</section>

<!-- ════════════════════ PAGE 6: PASO 2C — AUDIO PREVIO, ESTILOS DE LOCUCIÓN Y APERTURA DEL GUION (v5.2) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Actualización v5.2</div>
    <h1 class="sec-h1">Paso 2C — Acabado, Estilos de Locución y Escucha Previa (0 cr.)</h1>
    <p class="lead-p">
      El Estudio permite elegir el acabado comercial (<strong>Limpio</strong>, <strong>Dinámico comercial</strong> o <strong>Sobrio</strong>), el estilo vocal (<strong>Conversacional</strong>, <strong>Comercial</strong> o <strong>Sobria</strong>) y escuchar la <strong>apertura de tu propio guion</strong>, la música de fondo y la mezcla con ducking antes de exportar (<strong>0 créditos</strong>).
    </p>

    <div class="shot-frame compact">
      <img src="${sV52Audio}" alt="Acabados profesionales, estilos de locución, escucha de apertura del guion y mezcla voz con música" />
      <div class="callout-box" style="left:23.0%; top:22.4%; width:33.8%; height:9.2%;">
        <span class="callout-tag" style="top:8px; left:calc(100% + 6px);">1. Acabado: Limpio · Dinámico · Sobrio</span>
      </div>
      <div class="callout-box" style="left:23.0%; top:46.2%; width:33.8%; height:7.8%;">
        <span class="callout-tag" style="top:6px; left:calc(100% + 6px);">2. Estilo vocal + Escuchar apertura del guion</span>
      </div>
      <div class="callout-box" style="left:23.0%; top:71.8%; width:33.8%; height:11.6%;">
        <span class="callout-tag" style="top:12px; left:calc(100% + 6px);">3. Música + «Escuchar voz + música» (0 cr.)</span>
      </div>
      <div class="callout-box" style="left:23.0%; top:85.2%; width:33.8%; height:12.6%;">
        <span class="callout-tag" style="top:14px; left:calc(100% + 6px);">4. Resumen de marca + «Generar reel»</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 4.</strong> Captura real 1440×900 del estudio v5.2 mostrando los 3 acabados profesionales, 3 estilos de locución, el botón <strong>Escuchar apertura del guion</strong>, <strong>Escuchar voz</strong>, <strong>Escuchar música</strong> y la mezcla con control de volumen (<code>22%</code>) a <strong>0 créditos</strong>.
    </div>

    <table class="inst tight">
      <thead>
        <tr>
          <th style="width:18%">Duración Reel</th>
          <th style="width:14%">Escenas</th>
          <th style="width:22%">Consumo (Edge / 11Labs)</th>
          <th style="width:18%">Resolución Final</th>
          <th style="width:28%">Control de Audio y Tiempo</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><strong>15 s (Rec.)</strong></td><td>4 escenas</td><td>10 cr. / 14 cr.</td><td>1080 × 1920 (9:16)</td><td>Anuncio ágil Meta/IG con ducking automático.</td></tr>
        <tr><td><strong>30 s (Comercial)</strong></td><td>7 escenas</td><td>10 cr. / 14 cr.</td><td>1080 × 1920 (9:16)</td><td>Historia completa (~29–31 s) + cierre legible.</td></tr>
        <tr><td><strong>60 s (1 min)</strong></td><td>10 escenas</td><td>16 cr. / 22 cr.</td><td>1080 × 1920 (9:16)</td><td>Explicación profunda (tope <code>Root.tsx</code> 140 s).</td></tr>
        <tr><td><strong>120 s (2 min)</strong></td><td>14 escenas</td><td>24 cr. / 32 cr.</td><td>1080 × 1920 (9:16)</td><td>Mini-demo completa sin recorte a 60 s.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(6)}
</section>

<!-- ════════════════════ PAGE 7: PASO 2D — EDITOR POR ESCENA, SINCRONIZACIÓN VOZ-SFX Y CTA EXACTO (v5.2) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v5.2</div>
    <h1 class="sec-h1">Paso 2D — Modo Automático, Editor por Escena y Fidelidad de CTA</h1>
    <p class="lead-p">
      En modo <strong>Automático</strong>, el motor sincroniza tarjetas, calendario y efectos sonoros con palabras clave de la voz (por ejemplo, calendario + clic suave en <em>«cierre»</em>; tarjetas de <em>Ventas</em> y <em>Administración</em> en ese orden). Con <strong>«Ajustar escenas»</strong>, el usuario puede editar cualquier clip, texto, entrada visual o SFX y regenerar el MP4 a <strong>0 créditos extra</strong>.
    </p>

    <div class="shot-frame">
      <img src="${sV52SceneEditor}" alt="Editor por escena v5.2 con pistas sincronizadas a voz, entradas, SFX, volumen y campo exacto de CTA" />
      <div class="callout-box" style="left:23.0%; top:15.4%; width:33.6%; height:9.8%;">
        <span class="callout-tag">1. Campo CTA exacto (no reescribe la voz)</span>
      </div>
      <div class="callout-box" style="left:23.0%; top:72.8%; width:33.6%; height:10.0%;">
        <span class="callout-tag">2. Acabado profesional (Limpio · Dinámico · Sobrio)</span>
      </div>
      <div class="callout-box" style="left:80.5%; top:2.0%; width:12.6%; height:72.8%;">
        <span class="callout-tag right">3. Cues a voz + Editor SFX/clip</span>
      </div>
      <div class="callout-box" style="left:80.5%; top:76.6%; width:12.6%; height:22.4%;">
        <span class="callout-tag" style="top:14px; right:calc(100% + 6px); left:auto;">4. SFX CTA + Aplicar (0 cr.)</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 5.</strong> Captura real 1440×900 del modo <strong>Ajuste por escena</strong> sobre el Reel de <strong>SIPLE</strong>: etiquetas <em>Sincronizado a voz</em> (<code>Cierre del mes → «cierre»</code>, <code>Ventas → «ventas»</code>, <code>Administración → «administracion»</code>), selector de entrada, efecto comercial audicionable (<code>Clic suave</code>, <code>Notificación</code>, <code>Transición</code>, <code>Confirmación</code>), desfase en ms, volumen y botón <strong>Aplicar ajustes al MP4 (0 cr.)</strong>.
    </div>

    <table class="inst tight">
      <thead>
        <tr>
          <th style="width:24%">Control v5.2</th>
          <th style="width:36%">Comportamiento Automático</th>
          <th style="width:40%">Ajuste Manual Permitido (0 créditos)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Campo de CTA (1)</strong></td>
          <td>Precargado desde el Brand Kit de cada marca (ej. <em>«Escríbenos LOTES»</em> en SIPLE; <em>«Escríbanos EQUIPO para una demo»</em> en Iclesia).</td>
          <td>El botón de cierre muestra ese texto exacto (en Reels y Flyers hasta 46 chars sin cortar). La voz <strong>solo</strong> lo pronuncia si forma parte del guion aprobado.</td>
        </tr>
        <tr>
          <td><strong>Escenas y SFX (3)</strong></td>
          <td>Propone entradas (<em>Aparición suave</em>, <em>Deslizamiento</em>, <em>Realce</em>) y efectos sincronizados a palabras clave con sidechain ducking.</td>
          <td>Cambiar clip/foto de escena, editar locución, elegir entrada, agregar/cambiar/mover (ms), bajar volumen o quitar cualquier SFX; todo queda trazado en <code>sfx_audit</code>.</td>
        </tr>
        <tr>
          <td><strong>Botón CTA + SFX (4)</strong></td>
          <td>Efecto <em>Confirmación</em> sincronizado al fotograma exacto en que entra el botón de cierre (<code>+0.80 s</code>).</td>
          <td>Cambiar a <em>Clic suave</em>, <em>Notificación</em> o <em>Sin efecto</em> y aplicarlo al MP4 descargado sin consumir créditos adicionales.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(7)}
</section>

<!-- ════════════════════ PAGE 8: PASO 2E — REALCE SECUENCIAL CON BORDE ANIMADO & CAPTURA REAL (v5.3) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v5.3</div>
    <h1 class="sec-h1">Paso 2E — Realce Secuencial con Borde Animado y Captura Real (0 cr.)</h1>
    <p class="lead-p">
      Cualquier Reel puede resaltar zonas clave con un <strong>borde animado en el color del Brand Kit seleccionado</strong> sobre <strong>capturas reales subidas</strong> (mostrando <strong>una sola copia</strong> del tablero con acercamiento legible en celular) o sobre los <strong>paneles ilustrados</strong>, controlable desde el mismo editor por escena.
    </p>

    <div class="shot-frame">
      <img src="${sV53FocusEditor}" alt="Editor por escena v5.3 con Realce con borde animado (Automático / Manual / Apagado), selector visual sobre captura real y Zoom/desplazamiento" />
      <div class="callout-box" style="left:60.8%; top:0.6%; width:17.8%; height:40.4%;">
        <span class="callout-tag" style="top:14px; right:calc(100% + 6px); left:auto;">1. Vista previa 1080×1920 · Captura única</span>
      </div>
      <div class="callout-box" style="left:80.5%; top:41.5%; width:12.6%; height:31.8%;">
        <span class="callout-tag" style="top:34px; right:calc(100% + 6px); left:auto;">2. Auto / Manual / Apagado + zonas 1-2-3</span>
      </div>
      <div class="callout-box" style="left:80.5%; top:74.4%; width:12.6%; height:24.6%;">
        <span class="callout-tag" style="top:18px; right:calc(100% + 6px); left:auto;">3. CTA exacto + Aplicar al MP4 (0 cr.)</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 6.</strong> Captura real 1440×900 del editor v5.3 mostrando el bloque <strong>Realce con borde animado</strong> dentro de <code>Ajuste por escena</code>: selector de modo (<code>Automático</code> · <code>Manual</code> · <code>Apagado</code>), vista previa clickeable de la captura real de <strong>SIPLE</strong> con los marcos <code>1</code>, <code>2</code> y <code>3</code> en carmesí <code>#BE0429</code>, palabra disparadora / desfase <code>ms</code>, coordenadas <code>X% / Y% / An% / Al%</code> y opción <strong>Zoom y desplazamiento</strong>.
    </div>

    <table class="inst tight">
      <thead>
        <tr>
          <th style="width:20%">Modo / Caso</th>
          <th style="width:40%">Comportamiento Técnico Verificado</th>
          <th style="width:40%">Ejemplos por Rubro (100% Reutilizable)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Automático</strong></td>
          <td>Detecta elementos visibles en la captura real (cuadrícula 5%/10% + Vision + <code>/snap-ui-zones</code> al píxel), dispara el borde y un clic suave exactamente al decir la palabra/frase (ej. <em>«por cobrar»</em>) y acerca cada tarjeta para lectura nítida en móvil.</td>
          <td><strong>SIPLE:</strong> recorre <em>Cobrado</em> → <em>Por Cobrar</em> → <em>Vencido</em> en carmesí <code>#BE0429</code>.<br/><strong>ARIAS ERP:</strong> marca existencia o botón de facturación DTE.<br/><strong>Iclesia:</strong> resalta un turno confirmado en azul/cian.</td>
        </tr>
        <tr>
          <td><strong>Manual (0 cr.)</strong></td>
          <td>Permite hacer clic directo sobre la captura o elegir presets (<code>T1–T4</code>, <code>Centro</code>), ajustar <code>X%/Y%/An%/Al%</code>, definir <strong>palabra disparadora</strong> o tiempo manual en <strong>ms</strong>, y activar o desactivar <strong>Zoom y desplazamiento</strong> (escala <code>1.2×–3.8×</code>).</td>
          <td>Preserva exactamente las coordenadas manuales sin sobreescribirlas; aplica los cambios al MP4 descargado mediante <code>Aplicar ajustes al MP4 (0 cr.)</code> y mantiene el borrador en Planning bajo la marca correcta.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(8)}
</section>

<!-- ════════════════════ PAGE 9: PASO 2F — COHERENCIA BRIEF→MP4, BÚSQUEDA MANUAL Y PREVISUALIZACIÓN PRE-EXPORTACIÓN (v5.4) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v5.4</div>
    <h1 class="sec-h1">Paso 2F — Coherencia Brief→MP4, Búsqueda Manual y Previsualización (0 cr.)</h1>
    <p class="lead-p">
      En <strong>v5.4</strong> cada escena conserva sujeto, acción visible, frase narrada y tipo de recurso requerido para <strong>cualquier rubro</strong> sin listas de excepciones por cliente. Antes de gastar créditos, <strong>«Previsualizar guion y escenas (0 cr.)»</strong> muestra miniaturas reales y advierte <strong>«Falta captura o grabación del producto»</strong> cuando falta material de interfaz real.
    </p>

    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin:4px 0 3px 0;">
      <div>
        <div class="shot-frame" style="margin:0;">
          <img src="${sV54ManualSearch}" alt="Búsqueda manual aislada para contadores protegida contra condiciones de carrera" />
          <div class="callout-box" style="left:14.8%; top:14.2%; width:69.4%; height:5.6%;">
            <span class="callout-tag">1. Consulta «contadores» + botón siempre activo</span>
          </div>
          <div class="callout-box" style="left:14.8%; top:33.5%; width:38.2%; height:4.8%;">
            <span class="callout-tag bottom">2. Resultados manuales verificados (0 bodegas)</span>
          </div>
        </div>
        <div class="fig-cap" style="margin-top:3px;">
          <strong>Figura 7A.</strong> Búsqueda manual desacoplada de Auto Real: incluso si <em>«almacén»</em> responde después de <em>«contadores»</em>, la guarda de secuencia descarta la respuesta vieja y muestra contadores reales.
        </div>
      </div>
      <div>
        <div class="shot-frame" style="margin:0;">
          <img src="${sV54PreExportMissing}" alt="Previsualización pre-exportación Guion y escenas con aviso Falta captura o grabación del producto" />
          <div class="callout-box" style="left:60.6%; top:13.2%; width:32.2%; height:16.4%;">
            <span class="callout-tag right">3. Alerta: Falta captura del producto</span>
          </div>
          <div class="callout-box" style="left:60.6%; top:30.6%; width:32.2%; height:42.2%;">
            <span class="callout-tag bottom right">4. Miniaturas reales + Escena 3 por asignar</span>
          </div>
        </div>
        <div class="fig-cap" style="margin-top:3px;">
          <strong>Figura 7B.</strong> Previsualización pre-exportación (<strong>0 cr.</strong>) en <strong>ERP CONTA (30 s)</strong>: muestra miniaturas reales por escena, alerta explícita en Escena 3 y CTA confirmado <em>«Escríbanos CONTABILIDAD»</em>.
        </div>
      </div>
    </div>

    <table class="inst tight" style="margin-top:4px;">
      <thead>
        <tr>
          <th style="width:23%">Mejora v5.4</th>
          <th style="width:41%">Regla Técnica Generalizada (Cualquier Industria)</th>
          <th style="width:36%">Resultado Verificado en Preview</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Coherencia de acción</strong></td>
          <td>Clasifica el rubro por el <strong>brief primero</strong> (el tagline del Brand Kit nunca secuestra la búsqueda). Evalúa sujeto + acción + escenario con rechazo cruzado universal (bloquea montacargas, salones de belleza y discos de vinilo fuera de su rubro).</td>
          <td><strong>ERP CONTA (30 s):</strong> 6/6 clips de contadores/oficina + captura real en Escena 3.<br/><strong>Clínica Dental y Taller Mecánico (Auto Real):</strong> 100% clips pertinentes sin selección manual.</td>
        </tr>
        <tr>
          <td><strong>Búsqueda manual segura</strong></td>
          <td>Desacoplada de Auto Real; guarda monótona (<code>createLatestSearchGuard</code>) + botón <code>Buscar en vivo</code> siempre clickeable. Traduce términos en español (singular/plural) y muestra estado vacío explícito si no hay resultados pertinentes.</td>
          <td>Prueba real en navegador con <em>«almacén»</em> retrasado y <em>«contadores»</em> inmediato: la pantalla mantiene <strong>«Resultados manuales para contadores»</strong> con 12 clips contables y 0 bodegas.</td>
        </tr>
        <tr>
          <td><strong>Previsualización y bloqueo MP4</strong></td>
          <td>Acción <code>plan_reel_preview</code> (<strong>0 cr.</strong>) resuelve y fija <code>planned_media</code> por escena antes de exportar. Si el brief pide interfaz real sin archivo, marca <code>Falta captura o grabación del producto</code> y suprime paneles ilustrados si el brief lo indica.</td>
          <td>Al asignar la captura real a Escena 3, el plan cambia a <strong>✓ Todas las escenas verificadas</strong>; el worker <strong>v4.8.0</strong> consume esos mismos clips (<code>locked_from_scene_plan_preview</code>) y reporta <strong>Objetivo vs. Duración real</strong>.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(9)}
</section>

<!-- ════════════════════ PAGE 10: PASO 3 — PILOTO AUTOMÁTICO & CANDADO $0 EXTRA ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso</div>
    <h1 class="sec-h1">Paso 3 — Piloto Automático y Candado Financiero ($0 Extra)</h1>
    <p class="lead-p">
      Toda empresa nueva nace en modo <strong>Apagado</strong>. Antes de activar automatización, el sistema impone candados de presupuesto, cuota mensual y aprobación mínima de QA Visual.
    </p>

    <div class="shot-frame">
      <img src="${s4}" alt="Piloto Automático Creative Agent" />
      <div class="callout-box" style="left:21.6%; top:19.8%; width:73.6%; height:13.2%;">
        <span class="callout-tag">1. Candado financiero inviolable ($0 extra en pauta)</span>
      </div>
      <div class="callout-box" style="left:21.6%; top:34.6%; width:73.6%; height:11.6%;">
        <span class="callout-tag">2. Selector progresivo: Apagado · Copiloto · Autónomo</span>
      </div>
      <div class="callout-box" style="left:21.6%; top:47.6%; width:73.6%; height:26.8%;">
        <span class="callout-tag bottom">3. Tope semanal, pausa al 90%, QA ≥ 80 y ModernSelect «Pausado [Recomendada]»</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 8.</strong> Pestaña <code>Piloto Automático</code> con escudo vectorial de protección de presupuesto, selectores modernos <strong>ModernSelect</strong> y controles granulares para operar de forma segura.
    </div>

    <div class="step-hdr"><span class="num">03.</span> Reglas obligatorias de operación autónoma</div>
    <ul class="rules-list">
      <li><strong>Fase recomendada (Copiloto 1 clic):</strong> Deja que el agente genere las piezas en estado <strong>Pausado</strong> hasta validar las primeras 10–15 piezas.</li>
      <li><strong>Prohibición financiera dura:</strong> El Creative Agent <strong>nunca</strong> crea campañas con presupuesto nuevo ni incrementa el presupuesto diario existente; solo propone creativos dentro de conjuntos activos (<em>$0 extra</em>).</li>
      <li><strong>Freno por cuota y QA:</strong> Si la empresa alcanza el <strong>90%</strong> de su cuota o un puntaje QA menor a <strong>80/100</strong>, la automatización se detiene y exige revisión humana.</li>
    </ul>
  </div>
  ${ftr(10)}
</section>

<!-- ════════════════════ PAGE 11: PASO 4 — RBAC EQUIPO ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 03 · Seguridad, Roles y Control de Accesos</div>
    <h1 class="sec-h1">Paso 4 — Consumo de Créditos y Accesos por Colaborador</h1>
    <p class="lead-p">
      Por política de seguridad de Arias Group, <strong>ningún colaborador tiene acceso por defecto</strong> a Creative Agent (solo Super Admin). Cuando desee delegar permisos, puede activarlos o revocarlos en 1 clic sin salir del módulo.
    </p>

    <div class="shot-frame">
      <img src="${s5}" alt="Consumo y Control de Accesos RBAC" />
      <div class="callout-box" style="left:21.6%; top:20.0%; width:73.6%; height:25.8%;">
        <span class="callout-tag">1. Saldo mensual de créditos y bitácora auditable</span>
      </div>
      <div class="callout-box" style="left:74.8%; top:50.6%; width:19.8%; height:4.4%;">
        <span class="callout-tag right">2. Estado: Solo Super Admin</span>
      </div>
      <div class="callout-box" style="left:58.0%; top:67.4%; width:36.2%; height:11.8%;">
        <span class="callout-tag bottom">3. Switches 1-clic (Ver · Generar · Publicar · Admin)</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 9.</strong> Panel <code>Consumo &amp; Accesos</code>: control mensual de créditos creativos y matriz RBAC sincronizada con <code>profiles.permissions</code>.
    </div>

    <table class="inst">
      <thead>
        <tr>
          <th style="width:24%">Permiso Granular</th>
          <th style="width:16%">Default</th>
          <th style="width:60%">Alcance Exacto y Comportamiento de Seguridad</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>creative_agent.view</code></td>
          <td><strong>Apagado</strong></td>
          <td>Permite ver el módulo, el Radar, abrir la galería, previsualizar guion y escenas, y probar voz/música/mezcla (<strong>0 cr.</strong>). Al apagarse, revoca en cascada los permisos inferiores.</td>
        </tr>
        <tr>
          <td><code>creative_agent.generate</code></td>
          <td><strong>Apagado</strong></td>
          <td>Autoriza generar Flyers, Carruseles o Reels Full HD (15 s–120 s) descontando créditos de la cuota mensual de la empresa.</td>
        </tr>
        <tr>
          <td><code>creative_agent.publish</code></td>
          <td><strong>Apagado</strong></td>
          <td>Autoriza enviar piezas aprobadas a <em>Social Planning</em> (<strong>borrador o programado bajo la marca exacta</strong>, nunca publicación inmediata) o abrir flujo <em>Meta Ads ($0 extra)</em>.</td>
        </tr>
        <tr>
          <td><code>creative_agent.admin</code></td>
          <td><strong>Apagado</strong></td>
          <td>Permite editar Brand Kits, reglas de Piloto Automático y gestionar accesos dentro de su propia empresa (nunca ve consola Super Admin).</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(11)}
</section>

<!-- ════════════════════ PAGE 12: CONSOLA PRIVADA SUPER ADMIN ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 04 · Gobierno SaaS Exclusivo Super Admin</div>
    <h1 class="sec-h1">Consola Privada de Precios SaaS, Cuotas y Puerta de Calidad</h1>
    <p class="lead-p">
      Esta consola se renderiza <strong>exclusivamente para Super Admin (Jimmy Arias)</strong> y es completamente invisible tanto en UI como en API para cualquier administrador de empresa cliente.
    </p>

    <div class="shot-frame">
      <img src="${s6}" alt="Consola Privada Super Admin FinOps Precios y Cuotas" />
      <div class="callout-box" style="left:22.8%; top:9.2%; width:71.2%; height:30.2%;">
        <span class="callout-tag">1. Control Financiero Nube dinámico ($5 / $10 / $20+) + Alarma y Candado 100%</span>
      </div>
      <div class="callout-box" style="left:22.8%; top:41.0%; width:71.2%; height:22.8%;">
        <span class="callout-tag">2. Guía privada de precios LATAM/SV (-20%) y margen bruto</span>
      </div>
      <div class="callout-box" style="left:22.8%; top:71.2%; width:71.2%; height:27.8%;">
        <span class="callout-tag">3. Control por empresa: Switch · ModernSelect Plan · Tope créditos · USD</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 10.</strong> <code>Consola Privada SaaS [SOLO SUPER ADMIN]</code> con Control Financiero de Nube dinámico, selectores <strong>ModernSelect</strong> y tabla multi-empresa.
    </div>

    <table class="inst tight">
      <thead>
        <tr>
          <th style="width:20%">Plan Creative Agent</th>
          <th style="width:14%">Precio SV</th>
          <th style="width:15%">Créditos / mes</th>
          <th style="width:33%">Equivalencia Real en Piezas</th>
          <th style="width:18%">Margen Estimado</th>
        </tr>
      </thead>
      <tbody>
        <tr><td><strong>Starter PYME</strong></td><td><strong>$39 / mes</strong></td><td>60 créditos</td><td>20 Flyers + 2 Reels Full HD (o 30 Flyers)</td><td>~94% (~$2.20 costo)</td></tr>
        <tr><td><strong>Pro / Growth</strong></td><td><strong>$79 / mes</strong></td><td>200 créditos</td><td>40 Flyers + 10 Reels Full HD + 4 Carruseles</td><td>~92% (~$6.50 costo)</td></tr>
        <tr><td><strong>Enterprise</strong></td><td><strong>$159 / mes</strong></td><td>500 créditos</td><td>80 Flyers + 25 Reels Full HD + 18 Carruseles</td><td>~90% (~$16.00 costo)</td></tr>
        <tr><td><strong>Recarga Extra</strong></td><td><strong>$23 único</strong></td><td>+80 créditos</td><td>+40 Flyers o +8 Reels adicionales</td><td>~91% (~$2.50 costo)</td></tr>
      </tbody>
    </table>

    <div class="alert-sample">
      <strong>Puerta de Verificación Cero Regresiones (v5.4):</strong> Todas las reglas de Fase 1 a v5.4 — <strong>coherencia universal brief→escena→MP4 sin listas de excepciones</strong>, <strong>búsqueda manual desacoplada con guarda contra respuestas fuera de orden</strong>, <strong>previsualización pre-exportación en «Guion y escenas» (0 cr.) con alerta «Falta captura o grabación del producto»</strong>, <strong>bloqueo Vista previa→MP4 y duración objetivo vs. real (<code>ffprobe</code>)</strong>, <strong>exportación Full HD 1080×1920</strong> y <strong>realce secuencial con borde animado (v5.3)</strong> — están blindadas en <code>scripts/test-creative-agent.mjs</code> (46 pruebas) y el <strong>Invariant 19</strong> dentro de <code>npm run verify:all</code> (<strong>394 pruebas + TypeScript + Vite build con 0 fallos</strong>).
    </div>
  </div>
  ${ftr(12)}
</section>

</body>
</html>`;

fs.mkdirSync(SCRATCH_DIR, { recursive: true });
fs.writeFileSync(TMP_HTML, html, 'utf8');

const chrome = resolveChromePath();
execFileSync(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--print-to-pdf-no-header',
  `--print-to-pdf=${OUT_PDF}`,
  pathToFileURL(TMP_HTML).href,
], { stdio: 'inherit' });

const stat = fs.statSync(OUT_PDF);
console.log(`SOP_PDF_OK: ${OUT_PDF} (${Math.round(stat.size / 1024)} KB)`);
