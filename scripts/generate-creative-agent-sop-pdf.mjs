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
const SHOTS_V60_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/7776f754-127c-465c-b48c-d4c7b972287b/scratch/shots_v60';
const SCRATCH_DIR = 'C:/Users/jaria/.gemini/antigravity/brain/0b4b2698-02cd-4427-bd6f-ff0e308a71bf/scratch';
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_CRM_Creative_Agent_SaaS_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_creative_agent_v61.html');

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
const sV60VoiceStudio = loadShot(SHOTS_V60_DIR, 'shot_v60_01_voice_mic_studio.png');
const sV60ChecklistQa = loadShot(SHOTS_V60_DIR, 'shot_v60_03_qa_phrase_table.png');
const sV60BrandUrl = loadShot(SHOTS_V60_DIR, 'shot_v60_04_brandkit_url_autofill.png');
const sV60BrandAssets = loadShot(SHOTS_V60_DIR, 'shot_v60_05_brandkit_isolated_assets.png');
const s4 = loadShot(SHOTS_V44_DIR, 'shot_04_piloto_automatico.png');
const s5 = loadShot(SHOTS_V44_DIR, 'shot_05_consumo_accesos_rbac.png');
const s6 = loadShot(SHOTS_V44_DIR, 'shot_06_super_admin_saas_console.png');

const TOTAL_PAGES = 15;
const DOC_CODE = 'SOP-COM-2026-20 | Uso interno';

const hdr = () => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${DOC_CODE}</span>
  </div>`;

const ftr = (page) => `
  <div class="footer-rule">
    <span>Arias CRM SaaS / Versión 6.1 · CRM Creative Agent (Tomas-Primero · Dictado por Voz · Celular 3D Dinámico · QA Blindado + Reintento Quirúrgico)</span>
    <span>${String(page).padStart(2, '0')} / ${String(TOTAL_PAGES).padStart(2, '0')}</span>
  </div>`;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>SOP Operativo — CRM Creative Agent SaaS v6.1 (Arias CRM)</title>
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
    <div class="cover-title">CRM Creative Agent v6.1<br/>Tomas-Primero, Dictado por Voz, Celular 3D Dinámico y QA Blindado</div>
    <div class="cover-sub">
      Manual institucional de operación multiempresa para Reels 9:16 Full HD (1080 × 1920) y Flyers/Carruseles 4:5 (1080 × 1350): Brand Kits aislados con autocompletado desde URL y pronunciación, dictado por voz (micrófono y lápiz azul), motor Tomas-Primero, checklist al 100%, celular 3D con zoom/resaltado dinámico por escena, karaoke 68 px, blindaje anti-fuga de dirección escénica en CTA/voz, exención explícita de UI propia del cliente en Vision QA y reintento quirúrgico por escena.
    </div>

    <table class="kv-table">
      <tr><td class="kv-key">Código documental</td><td class="kv-val">SOP-COM-2026-20</td></tr>
      <tr><td class="kv-key">Versión y vigencia</td><td class="kv-val">Versión 6.1 (v6.0 completo + blindaje QA/CTA v6.1: las indicaciones visuales bajo «Cierre:» jamás reemplazan el botón CTA ni se filtran en voz/copy; exención sincronizada Edge+Worker en Vision QA para textos o slogans propios dentro de capturas reales de la app/web del cliente; reconocimiento de tomas con celular/dispositivo táctil para frases de WhatsApp/turnos; prioridad a capturas internas de app sobre portadas web; y reintento quirúrgico que conserva escenas ya aprobadas) · 11 dic 2026</td></tr>
      <tr><td class="kv-key">Propietario del proceso</td><td class="kv-val">Jimmy Arias · Super Admin (Arias Group)</td></tr>
      <tr><td class="kv-key">Worker de Video (Fase 2)</td><td class="kv-val">Google Cloud Run arias-creative-worker / Studio v6.1 (us-central1 · Full HD 1080×1920 · Celular 3D Dinámico + Visión QA Blindado)</td></tr>
      <tr><td class="kv-key">Ruta en Arias CRM</td><td class="kv-val">Sidebar independiente → Creative Agent (/creative-agent)</td></tr>
      <tr><td class="kv-key">Alcance de seguridad</td><td class="kv-val">Apagado por defecto para todas las empresas y colaboradores (solo Super Admin)</td></tr>
      <tr><td class="kv-key">Compatibilidad modular</td><td class="kv-val">Opera 100% independiente (sin Planning), con Planning, con Meta Ads ($0 extra) o Suite Completa</td></tr>
    </table>

    <h3 class="sub-h">Propósito y Alcance Operativo</h3>
    <p class="body-p">
      El módulo <strong>CRM Creative Agent v6.1</strong> produce <strong>Flyers 4:5 HD</strong>, <strong>Carruseles (4 láminas)</strong> y <strong>Reels 9:16 Full HD reales (1080 × 1920 px, 15 s a 120 s)</strong> para <strong>cualquier empresa o agencia multi-marca</strong> sin datos fijos en el código: cada Brand Kit mantiene aislamiento total por <code>(company_id, brand_kit_id)</code>, autocompleta su identidad desde su sitio web, permite <strong>dictar el brief por voz</strong>, blinda el CTA frente a instrucciones escénicas y entrega video con <strong>zoom y resaltado activo dentro del celular</strong> y <strong>auditoría QA Frase vs. Imagen sin falsos positivos</strong>.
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
    <div class="kicker">Sección 01 · Arquitectura SaaS e Integridad de Producción v6.1</div>
    <h1 class="sec-h1">Flujo Tomas-Primero, Dictado por Voz, Checklist 100% y Celular 3D</h1>
    <p class="lead-p">
      Cada pieza recorre una cadena 100% multimarca y verificada: aislamiento por Brand Kit (<code>RLS</code>), autocompletado web, <strong>dictado por voz</strong> en brief, selección <strong>Tomas-Primero</strong> (Pexels/Pixabay + Visión antes del guion), <strong>Checklist guiado al 100%</strong>, <strong>celular 3D con cambio de pantalla y zoom/borde dinámico</strong>, karaoke <code>68 px</code> y compuerta QA <code>Frase | Qué se ve | ¿Coincide?</code>.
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
        <text x="258" y="44" text-anchor="middle" fill="#ffffff" font-size="9.0" font-weight="800" font-family="Segoe UI">CREATIVE AGENT v6.1</text>
        <text x="258" y="68" text-anchor="middle" fill="#0f172a" font-size="7.8" font-weight="700" font-family="Segoe UI">1. Brand Kit URL + RLS + Dictado Voz</text>
        <text x="258" y="84" text-anchor="middle" fill="#0f172a" font-size="7.8" font-weight="700" font-family="Segoe UI">2. Tomas-Primero (Visión → Guion)</text>
        <text x="258" y="100" text-anchor="middle" fill="#334155" font-size="7.6" font-family="Segoe UI">3. Checklist 100% + Cambiar Verif.</text>
        <text x="258" y="116" text-anchor="middle" fill="#334155" font-size="7.6" font-family="Segoe UI">4. Celular 3D + Zoom/Borde + 68px</text>
        <text x="258" y="132" text-anchor="middle" fill="#059669" font-size="7.6" font-weight="700" font-family="Segoe UI">5. QA Frase vs. Imagen + -14 LUFS</text>
        <text x="258" y="148" text-anchor="middle" fill="#475569" font-size="7.3" font-family="Segoe UI">Reembolso auto si QA &lt; 90 o error</text>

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

    <h3 class="sub-h">Evolución Comercial Verificada hasta Versión 6.1</h3>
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
          <td><strong>v5.0–v5.3 · HD + Borde</strong></td>
          <td>Salía 720×1280, CTA cortado, capturas duplicadas y tarjetas ilegibles en celular.</td>
          <td>Exportación <strong>1080×1920</strong>, 3 acabados, 3 estilos vocales, 4 SFX, realce con <strong>borde animado</strong> sobre <strong>copia única</strong> y modo Manual (0 cr.).</td>
        </tr>
        <tr>
          <td><strong>v5.4 · Brief→MP4</strong></td>
          <td>Clips fuera de rubro, carreras en búsqueda manual y desfase entre vista previa y MP4.</td>
          <td>Clasificación por brief primero, búsqueda manual aislada con guarda monótona y bloqueo exacto Vista previa→MP4.</td>
        </tr>
        <tr>
          <td><strong>v6.0 · Tomas-Primero</strong></td>
          <td>Datos fijos en código, escenas vacías, celular estático y formularios largos.</td>
          <td><strong>RLS por Brand Kit + URL + Pronunciación</strong>, <strong>Dictado por voz</strong>, motor <strong>Tomas-Primero</strong>, <strong>Checklist 100%</strong>, <strong>Celular 3D dinámico</strong> y karaoke <code>68 px</code>.</td>
        </tr>
        <tr>
          <td><strong>v6.1 · QA &amp; CTA Blindado</strong></td>
          <td>Falsos bloqueos QA sobre capturas propias de la app/web, fuga de dirección escénica al CTA/voz, reintentos que borraban tomas aprobadas y vista previa atrapada en errores viejos al cambiar de Brand Kit.</td>
          <td><strong>Filtro anti-dirección escénica</strong>, <strong>exención Edge+Worker</strong> para capturas del cliente, <strong>cero duplicación de capturas</strong> (degradando escenas extra a video/foto real), <strong>match celular/táctil</strong>, <strong>reintento quirúrgico</strong> y <strong>vista previa limpia</strong> al cambiar de marca.</td>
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

<!-- ════════════════════ PAGE 10: PASO 2G — BRAND KIT URL AUTO-FILL, PRONUNCIACIÓN Y ACTIVOS AISLADOS (v6.0) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v6.0</div>
    <h1 class="sec-h1">Paso 2G — Brand Kit Multiempresa: Autocompletado URL, Pronunciación y Activos</h1>
    <p class="lead-p">
      Una cuenta empresarial o agencia puede administrar <strong>múltiples Brand Kits aislados</strong> (<code>RLS</code> por <code>company_id</code> y <code>brand_kit_id</code>). Con <strong>«Llenar desde URL»</strong>, el sistema extrae automáticamente logo, colores oficiales y capturas reales de pantallas principales con Chromium, y guarda fotos/videos propios y reglas de <strong>Pronunciación</strong> por marca.
    </p>

    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin:4px 0 3px 0;">
      <div>
        <div class="shot-frame" style="margin:0;">
          <img src="${sV60BrandUrl}" alt="Modal Brand Kit v6.0 con autocompletado desde URL, paleta oficial, rubro, dominio y firma gráfica" />
          <div class="callout-box" style="left:31.0%; top:15.2%; width:35.6%; height:13.8%;">
            <span class="callout-tag">1. Autocompletar desde URL</span>
          </div>
          <div class="callout-box" style="left:31.0%; top:45.6%; width:35.6%; height:19.0%;">
            <span class="callout-tag">2. Paleta oficial de marca</span>
          </div>
          <div class="callout-box" style="left:31.0%; top:66.6%; width:35.6%; height:23.2%;">
            <span class="callout-tag bottom">3. Rubro · Dominio · Firma PNG</span>
          </div>
        </div>
        <div class="fig-cap" style="margin-top:3px;">
          <strong>Figura 8A.</strong> Parte superior del modal <code>Brand Kit</code>: botón <strong>Llenar desde URL</strong> (extrae logo, paleta y capturas reales), industria, dominio web y firma gráfica opcional.
        </div>
      </div>
      <div>
        <div class="shot-frame" style="margin:0;">
          <img src="${sV60BrandAssets}" alt="Modal Brand Kit v6.0 con biblioteca aislada de capturas/fotos/videos propios y diccionario de pronunciación" />
          <div class="callout-box" style="left:31.0%; top:43.4%; width:35.6%; height:21.4%;">
            <span class="callout-tag">4. Capturas y medios propios aislados</span>
          </div>
          <div class="callout-box" style="left:31.0%; top:66.6%; width:35.6%; height:20.4%;">
            <span class="callout-tag bottom">5. Pronunciación (palabra → cómo se dice)</span>
          </div>
        </div>
        <div class="fig-cap" style="margin-top:3px;">
          <strong>Figura 8B.</strong> Parte inferior del modal: biblioteca de <strong>capturas, fotos y videos aislados</strong> por <code>brand_kit_id</code>, reglas de <strong>Pronunciación</strong> y candado <em>Cero PII</em>.
        </div>
      </div>
    </div>

    <table class="inst tight" style="margin-top:4px;">
      <thead>
        <tr>
          <th style="width:24%">Capacidad Brand Kit v6.0</th>
          <th style="width:38%">Regla Operativa Multiempresa</th>
          <th style="width:38%">Aislamiento y Seguridad (PostgreSQL + Storage)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Llenar desde URL (1)</strong></td>
          <td>Pega <code>https://tuempresa.com</code> y presiona <strong>Llenar desde URL</strong>: detecta nombre, logo, colores CSS/SPA y toma capturas reales de las pantallas principales.</td>
          <td>Acción <code>analyze_brand_url</code> protegida por permiso <code>creative_agent.admin</code>; guarda cada captura exclusivamente bajo <code>{company_id}/creative-agent/brand-kits/{brand_kit_id}/</code>.</td>
        </tr>
        <tr>
          <td><strong>Medios propios (4)</strong></td>
          <td>Permite subir capturas de producto, fotos o clips propios sin límite de marca; las capturas del producto entran automáticamente al celular 3D del Reel.</td>
          <td>Tabla <code>creative_agent_brand_assets</code> con clave foránea compuesta <code>(brand_kit_id, company_id)</code> y políticas RLS: cero mezcla entre clientes de una agencia.</td>
        </tr>
        <tr>
          <td><strong>Pronunciación (5)</strong></td>
          <td>Mapea siglas o marcas (ej. <code>DTE → de te e</code>, <code>Iclesia → Íklesia</code>) para locución natural conservando la escritura exacta en subtítulos karaoke y cierre.</td>
          <td>Cero diccionarios fijos en código: 100% configurable desde cada Brand Kit junto con idioma (ES/EN/PT), trato (tú/usted/vos), país y música predeterminada.</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(10)}
</section>

<!-- ════════════════════ PAGE 11: PASO 2H — DICTADO POR VOZ (MICRÓFONO + LÁPIZ AZUL) Y TOMAS-PRIMERO (v6.0) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v6.0</div>
    <h1 class="sec-h1">Paso 2H — Dictado por Voz (Micrófono y Lápiz Azul) y Motor Tomas-Primero</h1>
    <p class="lead-p">
      Para agilizar briefs extensos sin teclear, <strong>Tema, oferta o producto</strong> y <strong>Dirección creativa / Qué evitar</strong> incorporan un distintivo de <strong>lápiz azul (#0176D3)</strong> y el botón <strong>«Dictar» (micrófono)</strong> en español. Al previsualizar, el motor opera <strong>Tomas-Primero</strong>: busca tomas reales y las valida con Visión antes de redactar cada frase del guion.
    </p>

    <div class="shot-frame">
      <img src="${sV60VoiceStudio}" alt="Estudio Creativo v6.0 con botones de dictado por voz (micrófono y lápiz azul) en Tema y Dirección creativa junto al Reel aprobado QA 98/100" />
      <div class="callout-box" style="left:23.0%; top:48.4%; width:33.8%; height:14.8%;">
        <span class="callout-tag">1. Lápiz azul + botón Dictar (Micrófono) en Tema</span>
      </div>
      <div class="callout-box" style="left:23.0%; top:82.4%; width:33.8%; height:15.4%;">
        <span class="callout-tag">2. Lápiz azul + botón Dictar en Dirección creativa / Qué evitar</span>
      </div>
      <div class="callout-box" style="left:59.6%; top:21.6%; width:34.2%; height:57.8%;">
        <span class="callout-tag right">3. Reel 9:16 aprobado QA 98/100 · 100% Foto real</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 9.</strong> Captura real 1440×900 del <code>Estudio Creativo v6.0</code> mostrando el <strong>lápiz azul</strong> y botón <strong>Dictar</strong> (micrófono) en <em>Tema</em> y <em>Dirección creativa</em> junto a un Reel aprobado con <strong>QA 98/100</strong>.
    </div>

    <div class="step-hdr"><span class="num">02H.</span> Operación del dictado por voz y flujo Tomas-Primero</div>
    <ul class="rules-list">
      <li><strong>Dictado continuo en español (1 y 2):</strong> Presiona <strong>Dictar</strong> (azul <code>#0176D3</code>), habla con naturalidad tu oferta o instrucciones creativas y el texto se anexa respetando lo escrito previamente y el límite de caracteres; presiona <strong>Detener voz</strong> al terminar (compatible con Chrome y Edge).</li>
      <li><strong>Primero las tomas, después el guion:</strong> Al presionar <strong>Previsualizar guion y escenas (0 cr.)</strong>, el motor consulta Pexels/Pixabay, filtra con Visión (personas hispanas si se pidió, cero términos evitados, sin clips repetidos) y redacta cada frase alineada exactamente a lo que muestra su toma.</li>
      <li><strong>Botón «Cambiar» inteligente:</strong> En cualquier escena de la vista previa, <strong>Cambiar</strong> abre la pestaña <strong>Tomas verificadas</strong> ya aprobadas por Visión y reescribe automáticamente la frase (<code>rewrite_scene_for_shot</code>) para conservar coincidencia 100% voz↔imagen.</li>
    </ul>
  </div>
  ${ftr(11)}
</section>

<!-- ════════════════════ PAGE 12: PASO 2I — CHECKLIST 100%, CELULAR 3D ZOOM DINÁMICO Y TABLA QA FRASE VS. IMAGEN (v6.0) ════════════════════ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">Sección 02 · Operación Paso a Paso · Novedad v6.0</div>
    <h1 class="sec-h1">Paso 2I — Checklist 100%, Celular 3D Dinámico y Tabla QA Frase vs. Imagen</h1>
    <p class="lead-p">
      Antes de renderizar, un <strong>checklist guiado</strong> valida en verde o rojo los 4 pilares (Brand Kit, Servicios conectados, Formulario y Vista previa) con botón de corrección en sitio. Al exportar, cada escena de app cambia a su propia captura dentro del <strong>celular 3D</strong> con <strong>zoom y borde animado dinámico</strong>, karaoke <code>68 px</code> y tabla auditable <strong>Frase | Qué se ve | ¿Coincide?</strong>.
    </p>

    <div class="shot-frame">
      <img src="${sV60ChecklistQa}" alt="Checklist guiado de validación al 100% y tabla Auditoría Voz vs. Imagen Frase | Qué se ve | ¿Coincide?" />
      <div class="callout-box" style="left:24.2%; top:10.6%; width:30.6%; height:19.2%;">
        <span class="callout-tag">1. Servicios conectados (OpenAI / Pexels / Pixabay)</span>
      </div>
      <div class="callout-box" style="left:24.2%; top:56.4%; width:30.6%; height:22.2%;">
        <span class="callout-tag">2. Vista previa verificada + Aceptación explícita</span>
      </div>
      <div class="callout-box" style="left:23.2%; top:80.8%; width:33.2%; height:10.4%;">
        <span class="callout-tag bottom">3. Previsualizar (0 cr.) + Candado Generar reel</span>
      </div>
      <div class="callout-box" style="left:80.4%; top:13.2%; width:12.6%; height:57.6%;">
        <span class="callout-tag right">4. Tabla QA: Frase | Qué se ve</span>
      </div>
    </div>
    <div class="fig-cap">
      <strong>Figura 10.</strong> Captura real 1440×900 del panel inferior del Estudio v6.0: checklist de <strong>Validación al 100%</strong> con estado en vivo de APIs, candado del botón <strong>Generar reel</strong> y tabla <strong>Auditoría Voz vs. Imagen (6/6 frases coinciden)</strong> + enlace a la hoja de contacto QA de 8 fotogramas reales.
    </div>

    <table class="inst tight">
      <thead>
        <tr>
          <th style="width:24%">Garantía v6.0 / v6.1</th>
          <th style="width:38%">Comportamiento en Render y UI</th>
          <th style="width:38%">Beneficio Operativo Directo</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Checklist 100% (1–3)</strong></td>
          <td>Verifica Brand Kit, salud real de OpenAI/Pixabay/Pexels (Pexels opcional en ámbar si Pixabay está activo), formulario y vista previa. Bloquea <strong>Generar reel</strong> salvo aceptación explícita.</td>
          <td>Elimina pruebas a ciegas y evita consumir créditos si falta logo, captura del producto, CTA o vista previa aprobada.</td>
        </tr>
        <tr>
          <td><strong>Celular 3D dinámico</strong></td>
          <td>Particiona las escenas de captura en bloques contiguos (<code>resolveRealScreenWindowsForTimeline</code>), cambia a la captura propia de cada escena (<code>real_screen_by_scene</code>) y aplica zoom <code>1.5×–1.58×</code> + borde animado + píldora activa.</td>
          <td>Las escenas intermedias de personas nunca quedan ocultas y el teléfono jamás se congela estático: resalta y acerca cada función mientras la voz la explica.</td>
        </tr>
        <tr>
          <td><strong>Karaoke 68 px + QA v6.1 (4)</strong></td>
          <td>Subtítulos <code>68 px</code>, compuerta post-render de 8 fotogramas + tabla <strong>Frase | Qué se ve | ¿Coincide?</strong> con exención explícita para textos propios dentro de capturas del cliente, reconocimiento de celular/táctil para frases de WhatsApp/turnos y <strong>reintento quirúrgico</strong>.</td>
          <td>Elimina falsos bloqueos sobre capturas reales del Brand Kit y evita descartar escenas aprobadas; si un criterio real falla, reembolsa créditos y al cambiar de Brand Kit el Estudio siempre abre tu última pieza aprobada o el lienzo limpio (con botón <em>Limpiar / Nueva pieza</em>).</td>
        </tr>
      </tbody>
    </table>
  </div>
  ${ftr(12)}
</section>

<!-- ════════════════════ PAGE 13: PASO 3 — PILOTO AUTOMÁTICO & CANDADO $0 EXTRA ════════════════════ -->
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
      <strong>Figura 11.</strong> Pestaña <code>Piloto Automático</code> con escudo vectorial de protección de presupuesto, selectores modernos <strong>ModernSelect</strong> y controles granulares para operar de forma segura.
    </div>

    <div class="step-hdr"><span class="num">03.</span> Reglas obligatorias de operación autónoma</div>
    <ul class="rules-list">
      <li><strong>Fase recomendada (Copiloto 1 clic):</strong> Deja que el agente genere las piezas en estado <strong>Pausado</strong> hasta validar las primeras 10–15 piezas.</li>
      <li><strong>Prohibición financiera dura:</strong> El Creative Agent <strong>nunca</strong> crea campañas con presupuesto nuevo ni incrementa el presupuesto diario existente; solo propone creativos dentro de conjuntos activos (<em>$0 extra</em>).</li>
      <li><strong>Freno por cuota y QA:</strong> Si la empresa alcanza el <strong>90%</strong> de su cuota o un puntaje QA menor a <strong>80/100</strong>, la automatización se detiene y exige revisión humana.</li>
    </ul>
  </div>
  ${ftr(13)}
</section>

<!-- ════════════════════ PAGE 14: PASO 4 — RBAC EQUIPO ════════════════════ -->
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
      <strong>Figura 12.</strong> Panel <code>Consumo &amp; Accesos</code>: control mensual de créditos creativos y matriz RBAC sincronizada con <code>profiles.permissions</code>.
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
  ${ftr(14)}
</section>

<!-- ════════════════════ PAGE 15: CONSOLA PRIVADA SUPER ADMIN ════════════════════ -->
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
      <strong>Figura 13.</strong> <code>Consola Privada SaaS [SOLO SUPER ADMIN]</code> con Control Financiero de Nube dinámico, selectores <strong>ModernSelect</strong> y tabla multi-empresa.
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
      <strong>Puerta de Verificación Cero Regresiones (v6.1):</strong> Todas las reglas de Fase 1 a v6.1 — <strong>aislamiento multiempresa RLS sin datos fijos</strong>, <strong>autocompletado URL</strong>, <strong>dictado por voz</strong>, <strong>motor Tomas-Primero</strong>, <strong>checklist 100%</strong>, <strong>celular 3D dinámico</strong>, <strong>karaoke 68 px</strong>, <strong>blindaje anti-fuga de dirección escénica en CTA/voz</strong>, <strong>exención Edge+Worker para capturas reales del cliente</strong>, <strong>cero duplicación de capturas</strong> y <strong>reintento quirúrgico</strong> — están blindadas en <code>scripts/test-creative-agent.mjs</code> (62 pruebas) y el <strong>Invariant 19</strong> dentro de <code>npm run verify:all</code> (<strong>410 pruebas + TypeScript + Vite build con 0 fallos</strong>).
    </div>
  </div>
  ${ftr(15)}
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
