import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const SOCIAL_SHOTS = 'C:/Users/jaria/.gemini/antigravity/brain/8b7808c6-16c1-443e-9d7d-f734d3bb8937/scratch/screenshots_sop';
const V25_SHOTS = 'C:/Users/jaria/.gemini/antigravity/brain/18d31319-6008-443a-b629-920f8269d595/scratch/sop_v25_shots';
const V26_SHOTS = 'C:/Users/jaria/.gemini/antigravity/brain/18d31319-6008-443a-b629-920f8269d595/scratch/sop_v26_shots';
const V27_SHOTS = 'C:/Users/jaria/.gemini/antigravity/brain/18d31319-6008-443a-b629-920f8269d595/scratch/sop_v27_shots';
const V28_SHOTS = 'C:/Users/jaria/.gemini/antigravity/brain/c88ff3e7-61d0-4f8b-bfe3-c864a6420729/scratch/sop_v28_shots';
const V29_SHOTS = 'C:/Users/jaria/.gemini/antigravity/brain/af9ce7ed-61a1-468f-9324-a66c6a5e9279/scratch/sop_v29_shots';
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Social_Planning_Conector_ChatGPT_CRM.pdf');
const TMP_HTML = 'C:/Users/jaria/.gemini/antigravity/brain/af9ce7ed-61a1-468f-9324-a66c6a5e9279/scratch/scratch_sop_social_planning.html';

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
  if (!fs.existsSync(full)) {
    throw new Error(`Falta captura real: ${full}`);
  }
  return `data:image/png;base64,${fs.readFileSync(full).toString('base64')}`;
}

const pHourly = loadShot(SOCIAL_SHOTS, 'p_01_planning_hourly.png');
const pList = loadShot(SOCIAL_SHOTS, 'p_02_planning_lista.png');
const pComposer = loadShot(SOCIAL_SHOTS, 'p_03_post_composer_preview.png');
const pConn = loadShot(SOCIAL_SHOTS, 'p_04_connections_grid_v14.png');
const pDel = loadShot(SOCIAL_SHOTS, 'p_05_planning_eliminados.png');
const pModal = loadShot(SOCIAL_SHOTS, 'p_06_modal_conectar_chatgpt.png');
const pAnalytics = loadShot(SOCIAL_SHOTS, 'p_07_planning_estadisticas_ads.png');
const pReportsMtd = loadShot(SOCIAL_SHOTS, 'p_08_reports_mtd.png');
const pRoiCierres = loadShot(SOCIAL_SHOTS, 'p_09_planning_roi_cierres.png');
const pCampDesktop = loadShot(SOCIAL_SHOTS, 'p_10_campanas_meta_desktop.png');
const pCampDetalle = loadShot(SOCIAL_SHOTS, 'p_11_campanas_meta_detalle.png');
const pCampMovil = loadShot(SOCIAL_SHOTS, 'p_12_campanas_meta_movil.png');

const cAddMcp = loadShot(SOCIAL_SHOTS, 'c_01_chatgpt_plugins_add_mcp.png');
const cOauth = loadShot(SOCIAL_SHOTS, 'c_02_crm_oauth_autorizar.png');
const cConnected = loadShot(SOCIAL_SHOTS, 'c_03_chatgpt_plugin_conectado.png');
const cLive = loadShot(SOCIAL_SHOTS, 'c_04_chatgpt_prueba_vivo.png');
const v25ResumenTop = loadShot(V25_SHOTS, 'v25_01_resumen_top.png');
const v25Desglose = loadShot(V25_SHOTS, 'v25_02_resumen_desglose.png');
const v25Adsets = loadShot(V25_SHOTS, 'v25_04_detalle_adsets.png');
const v25Monitor = loadShot(V25_SHOTS, 'v25_06_monitor_whatsapp.png');
const v25Launcher = loadShot(V25_SHOTS, 'v25_07_launcher_5usd.png');
const v26Conjuntos = loadShot(V26_SHOTS, 'v26_01_conjuntos_metricas.png');
const v26Anuncios = loadShot(V26_SHOTS, 'v26_02_anuncios_ganadores.png');
const v27ResumenRecs = loadShot(V27_SHOTS, 'v27_01_resumen_recs_strip.png');
const v27CentroRecs = loadShot(V27_SHOTS, 'v27_02_recs_centro_full.png');
const v27Bitacora = loadShot(V27_SHOTS, 'v27_03_recs_bitacora_descartada.png');
const v27Relevo = loadShot(V27_SHOTS, 'v27_04_crear_relevo_prefill.png');
const v28Campanas = loadShot(V28_SHOTS, 'v28_01_campanas_meta_capi.png');
const v28Recs = loadShot(V28_SHOTS, 'v28_02_recomendaciones_score.png');
const v28CapiConfig = loadShot(V28_SHOTS, 'v28_03_capi_modal_config.png');
const v28CapiLogs = loadShot(V28_SHOTS, 'v28_04_capi_modal_logs.png');
const v29TarjetasReels = loadShot(V29_SHOTS, 'v29_01_planning_tarjetas_reels.png');
const v29ModalVideoThumb = loadShot(V29_SHOTS, 'v29_02_modal_video_thumbnail_studio.png');
const v29ModalMultiIa = loadShot(V29_SHOTS, 'v29_03_modal_conectar_ia_mcp.png');
const v29ListaReels = loadShot(V29_SHOTS, 'v29_04_planning_lista_reels.png');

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
    margin-bottom: 24px;
  }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: #111827; }
  .doc-code { font-size: 9.5px; color: #475569; font-weight: 500; }
  .kicker {
    font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 6px;
  }
  .cover-title {
    font-size: 30px; font-weight: 800; color: #0f172a; line-height: 1.12; letter-spacing: -0.02em;
    margin-bottom: 10px;
  }
  .cover-sub { font-size: 13px; color: #334155; font-weight: 500; margin-bottom: 28px; }
  h1.sec-h1 { font-size: 22px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 6px; }
  p.lead-p { font-size: 10.5px; color: #475569; line-height: 1.5; margin-bottom: 14px; }
  p.body-p { font-size: 10px; color: #1f2937; line-height: 1.5; margin-bottom: 9px; }
  h3.sub-h { font-size: 12px; font-weight: 800; color: #0f172a; margin: 12px 0 6px 0; }
  .step-hdr { font-size: 11px; font-weight: 800; color: #0f172a; margin: 8px 0 4px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 9.5px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 7px 10px;
    font-size: 9px; font-weight: 700;
  }
  table.inst td {
    padding: 7px 10px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.4;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 22px; font-size: 10px; }
  .kv-table td { padding: 8px 10px; border-bottom: 1px solid #cbd5e1; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 34%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; }
  .diagram-wrap { margin: 14px 0 12px 0; }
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
  .shot-frame.compact {
    width: 80%;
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
    top: -15px;
    left: -1px;
    background: #991B2B;
    color: #ffffff;
    font-size: 7.5px;
    font-weight: 800;
    padding: 2px 5px;
    line-height: 1.1;
    border-radius: 2px;
    white-space: nowrap;
  }
  .callout-tag.bottom { top: auto; bottom: -15px; }
  .callout-tag.right { left: auto; right: -1px; }
  .fig-cap { font-size: 8.5px; color: #64748b; margin-bottom: 8px; line-height: 1.35; }
  .rules-list { list-style: none; margin: 6px 0 14px 0; }
  .rules-list li { font-size: 9.8px; color: #1f2937; margin-bottom: 5px; line-height: 1.45; }
  .rules-list li strong { color: #0f172a; }
  .privacy-title { font-size: 10px; font-weight: 800; color: #991B2B; margin: 8px 0 3px 0; }
  .footer-rule {
    border-top: 1px solid #cbd5e1;
    padding-top: 7px;
    display: flex;
    justify-content: space-between;
    font-size: 8.5px;
    color: #64748b;
  }
</style>
</head>
<body>`;

const hdr = (code = 'SOP-COM-2026-04 | Uso interno') => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${code}</span>
  </div>`;

const ftr = (page, total = 22) => `
  <div class="footer-rule">
    <span>Marketing y Redes Sociales / Versión 2.9 · Portadas Automáticas Reels, Modal YouTube Studio y Conector Multi-IA (ChatGPT · Claude · MCP)</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const html = `${commonHead('SOP-COM-2026-04 — Social Planning, Meta Ads ROI Estilo Metricool, YouTube y ChatGPT Plus')}

<!-- PAGE 1: COVER -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top:34px;">
      <div class="kicker">MARKETING Y REDES SOCIALES / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <div class="cover-title">Social Planning, Meta Ads ROI,<br/>YouTube y ChatGPT Plus</div>
      <div class="cover-sub">Suite editorial y analítica estilo Metricool con ROI (Ads/IA vs Ventas Cerrado/Cliente), Cohorte de Ingreso CRM y Servidor MCP</div>

      <div class="kicker" style="margin-top:24px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-04</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">2.9 · Portadas Automáticas de Reels, Modal Reproductor estilo YouTube Studio y Conector SaaS Multi-IA (ChatGPT · Claude · MCP)</td></tr>
        <tr><td class="kv-key">Vigencia</td><td class="kv-val">6 de diciembre de 2026</td></tr>
        <tr><td class="kv-key">URL Servidor MCP</td><td class="kv-val"><code>https://www.ariascrm.com/mcp</code> (Streamable HTTP + PKCE S256)</td></tr>
        <tr><td class="kv-key">Alcance</td><td class="kv-val">Arias Defense Components LLC (flag <code>ai_content_studio_enabled</code>)</td></tr>
        <tr><td class="kv-key">Relación operativa</td><td class="kv-val">Extiende Social Media Hub y Reportes BI sin alterar conexiones actuales</td></tr>
      </table>

      <h3 class="sub-h">Responsables de control documental</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:48%;">Función</th><th style="width:52%;">Responsable / estado</th></tr>
        </thead>
        <tbody>
          <tr><td>Elaboración · UI Comercial, Meta Ads, MCP, OAuth 2.1 y CRM</td><td>Implementado y verificado en producción</td></tr>
          <tr><td>Revisión · Dirección y Supervisión</td><td>Jimmy Arias (Super Admin · Arias Group)</td></tr>
          <tr><td>Uso operativo</td><td>Dirección, Equipo de Marketing (Patricia Morales) y Administración SaaS</td></tr>
        </tbody>
      </table>
      <p class="body-p" style="color:#475569;">Distribución prevista: Dirección, Marketing y Administración SaaS.</p>
    </div>
  </div>
  ${ftr(1, 22)}
</section>

<!-- PAGE 2: 01 / MARCO OPERATIVO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / MARCO OPERATIVO</div>
    <h1 class="sec-h1">Objetivo, alcance y flujo</h1>
    <p class="lead-p">Operación unificada estilo comercial para planificar flyers de ChatGPT Plus (\$0 extra API) sin depender de herramientas externas.</p>

    <p class="body-p"><strong>Objetivo.</strong> Centralizar la planificación semanal en una interfaz comercial limpia (Calendario por Horas, Lista con acciones en lote, Editor con vista previa real Facebook/Instagram/YouTube y Hub de Conexiones multi-canal), conectada directo al ChatGPT Plus de cada usuario vía <code>https://www.ariascrm.com/mcp</code>.</p>
    <p class="body-p"><strong>Alcance.</strong> Módulo <code>/marketing/planning</code>, gestión de redes y canales YouTube (<code>Iclesia</code>, <code>Arias Defense Components</code> o clientes SaaS) vía <code>youtube-oauth</code> + <code>publish-youtube</code>, callback unificado <code>/integrations/google/callback</code>, Edge Function <code>arias-social-bridge</code> y cron cada 5 min en zona El Salvador (<code>-06:00</code>).</p>

    <div class="diagram-wrap">
      <svg viewBox="0 0 680 265" width="100%" height="248" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arr1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>
        <rect x="20" y="14" width="175" height="54" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="107" y="36" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a">1. ChatGPT Plugins / MCP</text>
        <text x="107" y="52" text-anchor="middle" font-size="9" fill="#475569">OAuth 1 clic + image_file</text>

        <line x1="196" y1="41" x2="246" y2="41" stroke="#475569" stroke-width="1.4" marker-end="url(#arr1)"/>

        <rect x="250" y="14" width="185" height="54" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="342" y="36" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a">2. ariascrm.com/mcp</text>
        <text x="342" y="52" text-anchor="middle" font-size="9" fill="#475569">Valida PKCE + Feature Flag SaaS</text>

        <line x1="436" y1="41" x2="484" y2="41" stroke="#475569" stroke-width="1.4" marker-end="url(#arr1)"/>

        <rect x="488" y="14" width="172" height="54" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="574" y="36" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0f172a">3. Storage + Memoria BD</text>
        <text x="574" y="52" text-anchor="middle" font-size="9" fill="#475569">Bucket público + episodios previos</text>

        <path d="M 574 68 L 574 96 L 340 96 L 340 114" fill="none" stroke="#475569" stroke-width="1.4" marker-end="url(#arr1)"/>

        <polygon points="340,116 426,150 340,184 254,150" fill="#ffffff" stroke="#1e293b" stroke-width="1.4"/>
        <text x="340" y="147" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">¿Publicar ahora</text>
        <text x="340" y="160" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">o Planning?</text>

        <path d="M 254 150 L 145 150 L 145 196" fill="none" stroke="#475569" stroke-width="1.4" marker-end="url(#arr1)"/>
        <path d="M 426 150 L 535 150 L 535 196" fill="none" stroke="#475569" stroke-width="1.4" marker-end="url(#arr1)"/>
        <text x="195" y="144" font-size="9" font-weight="700" fill="#991B2B">PUBLICAR YA</text>
        <text x="448" y="144" font-size="9" font-weight="700" fill="#991B2B">PLANNING</text>

        <rect x="28" y="200" width="234" height="54" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="145" y="218" text-anchor="middle" font-size="10" font-weight="700" fill="#0f172a">Publicación inmediata</text>
        <text x="145" y="233" text-anchor="middle" font-size="8.8" fill="#475569">Invoca publish-facebook / ig / youtube</text>
        <text x="145" y="246" text-anchor="middle" font-size="8.8" fill="#475569">Registra ID de publicación Meta</text>

        <rect x="418" y="200" width="234" height="54" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.3"/>
        <text x="535" y="218" text-anchor="middle" font-size="10" font-weight="700" fill="#0f172a">Grilla Horaria + Cron 5 min</text>
        <text x="535" y="233" text-anchor="middle" font-size="8.8" fill="#475569">Visible en Horas, Tarjetas y Lista (-06:00)</text>
        <text x="535" y="246" text-anchor="middle" font-size="8.8" fill="#475569">pg_cron publica automáticamente al vencer</text>
      </svg>
    </div>

    <p class="body-p"><strong>Resultado esperado:</strong> flujo completo desde la creación en ChatGPT hasta publicación o programación visual en Calendario por Horas, con vista previa real antes de publicar.</p>
    <p class="body-p"><strong>Aislamiento SaaS:</strong> cualquier empresa con <code>ai_content_studio_enabled = false</code> no visualiza el módulo ni puede autorizar ChatGPT (HTTP 403 en servidor).</p>
  </div>
  ${ftr(2, 22)}
</section>

<!-- PAGE 3: 02 / CONFIGURACIÓN -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / CONFIGURACIÓN</div>
    <h1 class="sec-h1">Componentes UI, herramientas MCP y OAuth 2.1</h1>
    <p class="lead-p">Todos los tokens, flyers, cuentas conectadas y memoria editorial quedan aislados por <code>company_id</code>.</p>

    <table class="inst">
      <thead>
        <tr>
          <th style="width:28%;">Componente / Tool MCP</th>
          <th style="width:28%;">Mecanismo técnico</th>
          <th style="width:44%;">Regla operativa y seguridad</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Calendario Horas / Tarjetas</strong></td>
          <td>Grilla 24h con <em>Mejores horarios</em></td>
          <td>Muestra la semana en zona El Salvador (<code>-06:00</code>), línea de hora actual y clic en cualquier celda horaria para programar al instante.</td>
        </tr>
        <tr>
          <td><strong>Editor + Vista Previa</strong></td>
          <td>Modal 2 col. + <code>PostLivePreview</code></td>
          <td>Selector visual con avatar de página o canal, título para YouTube, carga MP4/MOV y simulación real Facebook / Instagram / YouTube.</td>
        </tr>
        <tr>
          <td><strong>YouTube Multi-Canal (2 clics)</strong></td>
          <td><code>youtube-oauth</code> + <code>publish-youtube</code></td>
          <td>Permite vincular múltiples canales (<em>Iclesia</em>, <em>Arias Defense Components</em>, etc.) con selector Google, auto-renovación de token y subida resumible MP4/MOV.</td>
        </tr>
        <tr>
          <td><strong>OAuth 2.1 + DCR + PKCE</strong></td>
          <td><code>/.well-known/*</code>, <code>/oauth/register</code>, <code>/oauth/token</code></td>
          <td>Cada usuario (Jimmy, Patricia o cliente SaaS autorizado) conecta ChatGPT en 1 clic con su sesión CRM y código PKCE S256.</td>
        </tr>
        <tr>
          <td><strong>create_or_publish_social_post</strong></td>
          <td>MCP Write + <code>marketing_assets</code></td>
          <td>Descarga el flyer o video (<code>image_file</code>, <code>openaiFileIdRefs</code> o URL), respalda en Storage público y crea en estado <em>published</em>, <em>scheduled</em> o <em>draft</em>.</td>
        </tr>
        <tr>
          <td><strong>Acciones en lote y Eliminados</strong></td>
          <td>Selección múltiple + Soft-delete</td>
          <td>Permite publicar o mover varios posts a Eliminados en lote, conservando auditoría de fecha/usuario y botón <em>Restaurar</em> en 1 clic.</td>
        </tr>
        <tr>
          <td><strong>Estadísticas, Campañas &amp; Calidad</strong></td>
          <td><code>meta-ads-insights</code> (solo lectura) + UI ejecutiva</td>
          <td>Inicia por defecto en <em>Solo Meta Ads</em>, calcula alcance único deduplicado de cuenta, separa CPL de Leads vs global, compara vs período anterior y muestra <strong>Erróneos (llegaron mal)</strong>, pipeline abierto y alertas de fechas CRM.</td>
        </tr>
        <tr>
          <td><strong>Filtro Este Mes (MTD)</strong></td>
          <td>Reportes BI (<code>/reports</code>)</td>
          <td>Rango <code>Este Mes (MTD)</code> por defecto desde el día 1 del mes en embudo comercial y Card de Consumo OpenAI (IA).</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h">Criterio multi-empresa y costo \$0 API</h3>
    <p class="body-p">La generación visual se ejecuta con el motor nativo de <strong>ChatGPT Plus (\$20/mes)</strong> conectado mediante <em>Plugins → Custom MCP server</em> (<code>https://www.ariascrm.com/mcp</code>), sin gasto adicional de API de imágenes y preservando intacto el módulo clásico <strong>Social Media Hub</strong> (<code>/marketing/social</code>).</p>
  </div>
  ${ftr(3, 22)}
</section>

<!-- PAGE 4: 03 / EJECUCIÓN -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / EJECUCIÓN</div>
    <h1 class="sec-h1">Responsabilidades por área</h1>
    <p class="lead-p">Vinculación en 1 clic para cada integrante, operación diaria en la nueva interfaz Planning y administración de redes.</p>

    <h3 class="sub-h">A. Cómo se conecta cualquier usuario autorizado (Jimmy, Patricia o SaaS)</h3>
    <div class="step-hdr"><span class="num">01 ·</span> Copiar URL MCP desde Arias CRM</div>
    <p class="body-p">En la barra superior de <strong>Planning → Conectar ChatGPT</strong>, copiar la única URL oficial: <code>https://www.ariascrm.com/mcp</code>.</p>

    <div class="step-hdr"><span class="num">02 ·</span> Agregar servidor MCP en ChatGPT Plugins</div>
    <p class="body-p">Abrir <code>chatgpt.com/plugins</code>, elegir <strong>+ → Add custom MCP server</strong>, pegar la URL, seleccionar <strong>OAuth</strong> y pulsar <strong>Create</strong>.</p>

    <div class="step-hdr"><span class="num">03 ·</span> Autorizar en 1 clic con sesión del CRM</div>
    <p class="body-p">ChatGPT abre automáticamente <code>ariascrm.com/oauth/chatgpt-authorize</code>. Cada integrante inicia sesión con su propio usuario CRM y presiona <strong>Autorizar ChatGPT</strong>.</p>

    <h3 class="sub-h">B. Operación diaria en Planning y ChatGPT Plus</h3>
    <div class="step-hdr"><span class="num">01 ·</span> Invocar @Arias CRM Planning o crear desde el Calendario por Horas</div>
    <p class="body-p">Desde ChatGPT, mencionar <code>@Arias CRM Planning</code> para leer <code>get_content_memory</code> y generar el episodio siguiente; o en el CRM hacer clic directo en cualquier franja horaria del Calendario.</p>

    <div class="step-hdr"><span class="num">02 ·</span> Verificar Vista Previa y confirmar modo de salida</div>
    <p class="body-p">En el modal de 2 columnas, comprobar cómo luce el post en <strong>Vista previa en vivo</strong> (Facebook o Instagram), elegir <em>Publicar ahora</em>, <em>Programar fecha</em> o <em>Guardar borrador</em> y guardar.</p>

    <h3 class="sub-h">C. Conexión de YouTube Multi-Canal (proceso simple de 2 clics para cualquier usuario)</h3>
    <div class="step-hdr"><span class="num">01 ·</span> Vincular todos los canales necesarios (Iclesia, Arias Defense o clientes SaaS)</div>
    <p class="body-p">En <strong>Planning → Conexiones</strong>, pulsar <strong>+ Conectar canal de YouTube</strong>, elegir la cuenta Google y seleccionar el canal (ej. <em>Iclesia</em>). Repetir 1 vez para agregar otro canal (ej. <em>Arias Defense Components</em>) sin configurar llaves ni APIs manuales.</p>
  </div>
  ${ftr(4, 22)}
</section>

<!-- PAGE 5: 04 / CONTROL OPERATIVO Y SUPERVISIÓN -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:10px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">04 / CONTROL OPERATIVO Y SUPERVISIÓN</div>
    <h1 class="sec-h1" style="font-size:19px;">Estados, verificación y control documental</h1>
    <p class="lead-p" style="margin-bottom:6px;">Interpretación de indicadores en Lista/Calendario y lista de chequeo semanal para Dirección.</p>

    <table class="inst" style="margin-bottom:6px;font-size:9px;">
      <thead>
        <tr>
          <th style="width:20%;">Estado visible</th>
          <th style="width:42%;">Significado en el CRM</th>
          <th style="width:38%;">Acción requerida</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>● Programado</strong></td>
          <td>En espera de fecha/hora en zona El Salvador (<code>-06:00</code>).</td>
          <td>El cron publica cada 5 min; o abrir menú <code>⋯</code> → <em>Publicar ahora</em>.</td>
        </tr>
        <tr>
          <td><strong>● Publicado</strong></td>
          <td>Enviado correctamente a Facebook / Instagram con ID Meta registrado.</td>
          <td>Alimenta la memoria automática en <code>get_content_memory</code>.</td>
        </tr>
        <tr>
          <td><strong>● Borrador</strong></td>
          <td>Creado en modo Solo Borrador o duplicado para revisión.</td>
          <td>Abrir en el compositor, revisar en <em>Vista previa en vivo</em> y programar.</td>
        </tr>
        <tr>
          <td><strong>● Error</strong></td>
          <td>Meta rechazó una página destino al intentar publicar.</td>
          <td>Revisar mensaje en la fila, reconectar en <em>Conexiones</em> y reintentar.</td>
        </tr>
        <tr>
          <td><strong>Eliminado</strong></td>
          <td>Movido a papelera con fecha y correo responsable registrados.</td>
          <td>Usar <em>Restaurar</em> en 1 clic si se desea recuperar como Borrador.</td>
        </tr>
      </tbody>
    </table>

    <h3 class="sub-h" style="margin:5px 0 3px 0;">Lista de verificación semanal</h3>
    <table class="inst" style="margin-bottom:4px;font-size:9px;">
      <thead>
        <tr><th style="width:26%;">Control</th><th style="width:48%;">Criterio de verificación</th><th style="width:26%;">Resultado</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Integridad de cola</strong></td><td>Cero posts retenidos en estado <em>Error</em> o <em>Borrador</em> vencidos sin atención.</td><td>[ ] Conforme &nbsp; [ ] Revisar</td></tr>
        <tr><td><strong>Continuidad editorial</strong></td><td>Numeración de episodios AI + LEAN™ continua sin duplicados en <em>Lista</em>.</td><td>[ ] Conforme &nbsp; [ ] Revisar</td></tr>
      </tbody>
    </table>
    <p class="body-p" style="color:#475569;margin-bottom:4px;font-size:9.2px;">Registro de revisión: Fecha _______________ &nbsp;&nbsp;&nbsp; Responsable _____________________________</p>

    <h3 class="sub-h" style="margin:4px 0 3px 0;">Cuatro reglas de oro</h3>
    <ul class="rules-list" style="margin:2px 0 6px 0;">
      <li style="margin-bottom:2px;font-size:9.2px;"><strong>01.</strong> Nunca re-crear en herramientas externas como Metricool lo que ya diseñó ChatGPT o Claude; enviarlo directo vía MCP.</li>
      <li style="margin-bottom:2px;font-size:9.2px;"><strong>02.</strong> Revisar siempre la pestaña <strong>Vista previa en vivo</strong> (y la portada <strong>Thumbnail</strong> en Reels/Videos) antes de lanzar publicaciones multicuenta.</li>
      <li style="margin-bottom:2px;font-size:9.2px;"><strong>03.</strong> Confirmar la hora local El Salvador (<code>-06:00</code>) en la barra superior antes de programar en la grilla horaria.</li>
      <li style="margin-bottom:2px;font-size:9.2px;"><strong>04.</strong> No alterar el módulo clásico <code>Social Media Hub (/marketing/social)</code>; operar toda la planificación en <code>Planning</code>.</li>
    </ul>

    <h3 class="sub-h" style="margin:4px 0 3px 0;">Historial documental</h3>
    <table class="inst" style="margin-bottom:0;font-size:8.0px;">
      <thead>
        <tr><th style="width:20%;">Versión / fecha</th><th style="width:58%;">Descripción</th><th style="width:22%;">Estado</th></tr>
      </thead>
      <tbody>
        <tr><td style="padding:5px 8px;"><strong>2.9 / 6 Dic. 2026</strong></td><td style="padding:5px 8px;"><strong>Portadas Automáticas Reels + Modal YouTube Studio + Conector Multi-IA SaaS:</strong> <code>SocialMediaThumbnail</code> en Tarjetas/Horas/Lista/Eliminados, auto-extracción y persistencia de <code>thumbnail_url</code> en Storage, reproductor 9:16 con 3 fotogramas y <em>Usar frame</em>, <code>cover_url</code> IG + <code>thumbnails/set</code> YT, detección <code>Claude/ChatGPT/MCP/API</code> e <strong>Invariante 16</strong>.</td><td style="padding:5px 8px;"><strong>Vigente en producción</strong></td></tr>
        <tr><td style="padding:5px 8px;">2.8 / 3 Dic. 2026</td><td style="padding:5px 8px;"><strong>Score Meta Oficial + CAPI Multi-Tenant SaaS:</strong> <code>opportunity_score</code> (<code>83/100</code>), <code>/recommendations</code> (<code>+11 pts</code>), modal <strong>Meta CAPI para CRM</strong> (Dataset 1-clic, trigger no bloqueante + cron 2m con <code>lead_id</code> + SHA-256, backfill 7d + bitácora) y auto-refresco JWT <code>401</code>.</td><td style="padding:5px 8px;">Superada por v2.9</td></tr>
        <tr><td style="padding:5px 8px;">2.7 / 30 Nov. 2026</td><td style="padding:5px 8px;"><strong>Motor de Recomendaciones Paso 3:</strong> pestaña <em>Recomendaciones</em> + franja ejecutiva, fugas sin doble conteo, escalado <code>+20%</code>, relevo <code>\$5/día</code>, <em>read-back</em> en Meta y <strong>Bitácora auditable</strong> + descarte 7d.</td><td style="padding:5px 8px;">Superada por v2.8</td></tr>
        <tr><td style="padding:5px 8px;">2.6 / 30 Nov. 2026</td><td style="padding:5px 8px;"><strong>Control Operativo Paso 2:</strong> rendimiento por Conjunto y Anuncio con atribución CRM/ROAS, etiquetas <em>Ganador/Revisar</em>, pausa individual y editor <code>\$2–\$500/día</code> con sync 15m.</td><td style="padding:5px 8px;">Superada por v2.7</td></tr>
        <tr><td style="padding:5px 8px;">2.4–2.5 / 30 Nov. 2026</td><td style="padding:5px 8px;"><strong>Blindaje Paso 1:</strong> activación segura, <code>\$0</code>/rechazados, saldo <em>lifetime</em> histórico, latido 15m, alertas WhatsApp, <code>x-cron-secret</code> + RBAC Admin y borrador v2 <code>\$5/día</code>.</td><td style="padding:5px 8px;">Superada por v2.6</td></tr>
        <tr><td style="padding:5px 8px;">1.8–2.3 / 28 Nov. 2026</td><td style="padding:5px 8px;">Rediseño <em>Rendimiento comercial</em>, <em>Solo Meta Ads</em>, alcance deduplicado, CPL Leads, tarjetas 1-clic a <code>/leads</code> y panel <em>Erróneos + Sin contactar</em>.</td><td style="padding:5px 8px;">Superada por v2.4</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(5, 22)}
</section>

<!-- PAGE 6: 05 / PROCEDIMIENTO VISUAL (Calendario Horario + Lista) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:12px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">05 / PROCEDIMIENTO VISUAL</div>
    <h1 class="sec-h1" style="font-size:19px;">Calendario por Horas y Vista Lista Comercial</h1>
    <p class="lead-p" style="margin-bottom:6px;">Control visual de programación semanal con mejores horarios y gestión rápida en tabla con acciones en lote.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">01 ·</span> Cambiar de marca o página en Calendario y operar la grilla horaria</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Calendario</strong>, use el selector superior estilo Metricool para filtrar por marca o página conectada, alterne <strong>Horas / Tarjetas</strong> y pulse cualquier celda o <strong>+ Crear Post</strong>.</p>
    <div class="shot-frame compact">
      <img src="${pHourly}" alt="Calendario por Horas con Selector Moderno de Marca y Páginas en Planning" />
      <div class="callout-box" style="left:24.0%;top:18.5%;width:24.8%;height:64.5%;"><span class="callout-tag bottom">1. Selector Marca + 9 Páginas (Calendario)</span></div>
      <div class="callout-box" style="left:48.8%;top:25.2%;width:31.8%;height:4.2%;"><span class="callout-tag right">2. Horas / Tarjetas, Mejores horarios y Crear Post</span></div>
      <div class="callout-box" style="left:74.8%;top:47.0%;width:9.8%;height:8.6%;"><span class="callout-tag bottom right">3. Posts semanales</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 1. Vista real del Calendario con selector moderno de marca (5 marcas agrupadas con avatar/íconos y 9 páginas conectadas).</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">02 ·</span> Supervisar estado por red y ejecutar acciones en Lista</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Lista</strong>, filtre por estado (<em>Programados</em>, <em>Publicados</em>, <em>Borradores</em>), marque casillas para <strong>Acciones en lote</strong> o use el menú <code>⋯</code> por publicación.</p>
    <div class="shot-frame compact">
      <img src="${pList}" alt="Vista Lista Comercial" />
      <div class="callout-box" style="left:35.4%;top:7.4%;width:4.6%;height:5.2%;"><span class="callout-tag">1. Pestaña Lista</span></div>
      <div class="callout-box" style="left:21.6%;top:20.2%;width:28.3%;height:3.3%;"><span class="callout-tag bottom">2. Filtros rápidos</span></div>
      <div class="callout-box" style="left:68.7%;top:14.8%;width:9.4%;height:3.9%;"><span class="callout-tag right">3. Acciones en lote</span></div>
      <div class="callout-box" style="left:80.2%;top:32.0%;width:13.6%;height:4.5%;"><span class="callout-tag bottom right">4. Redes, Estado y menú ⋯</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 2. Tabla comercial con íconos oficiales por red, origen ChatGPT, indicador de estado y menú contextual.</div>
  </div>
  ${ftr(6, 22)}
</section>

<!-- PAGE 7: 06 / PROCEDIMIENTO VISUAL (Editor 2 Columnas + Conexiones) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:12px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">06 / PROCEDIMIENTO VISUAL</div>
    <h1 class="sec-h1" style="font-size:19px;">Compositor con Vista Previa y Hub de Conexiones</h1>
    <p class="lead-p" style="margin-bottom:6px;">Edición de publicaciones con simulación de feed en vivo y administración centralizada de redes sociales.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">03 ·</span> Editar o programar posts verificando la Vista previa en vivo (FB / IG / YT)</div>
    <p class="body-p" style="margin-bottom:4px;">Seleccione las cuentas o canales a la izquierda, ajuste texto/título/video y confirme en la columna derecha cómo se verá en <strong>Facebook</strong>, <strong>Instagram</strong> o <strong>YouTube</strong>.</p>
    <div class="shot-frame compact">
      <img src="${pComposer}" alt="Modal Editor 2 Columnas con Vista Previa YouTube" />
      <div class="callout-box" style="left:15.2%;top:14.8%;width:37.8%;height:19.6%;"><span class="callout-tag">1. Selector visual de páginas y canales</span></div>
      <div class="callout-box" style="left:15.2%;top:36.8%;width:37.8%;height:50.0%;"><span class="callout-tag bottom">2. Texto, media MP4/imagen y programación</span></div>
      <div class="callout-box" style="left:55.9%;top:14.4%;width:27.6%;height:52.0%;"><span class="callout-tag right">3. Vista previa en vivo (FB / IG / YT)</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 3. Modal de creación/edición en dos columnas con vista previa real para Facebook, Instagram y YouTube.</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">04 ·</span> Conectar Meta, YouTube y cuenta publicitaria Meta Ads (solo lectura)</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Conexiones</strong>, vincule sus páginas y canales YouTube en 2 clics, o conecte su cuenta publicitaria en <strong>Meta Ads (Aislado · Solo lectura)</strong> por OAuth <code>ads_read</code> o Token Permanente.</p>
    <div class="shot-frame compact">
      <img src="${pConn}" alt="Grid Conexiones con Facebook, Instagram, YouTube y Meta Ads activo" />
      <div class="callout-box" style="left:22.8%;top:35.5%;width:23.6%;height:37.5%;"><span class="callout-tag">1. Facebook (4 activas)</span></div>
      <div class="callout-box" style="left:47.0%;top:35.5%;width:23.4%;height:23.0%;"><span class="callout-tag">2. Instagram (2 activas)</span></div>
      <div class="callout-box" style="left:70.8%;top:35.5%;width:23.8%;height:35.5%;"><span class="callout-tag right">3. YouTube (3 canales activos)</span></div>
      <div class="callout-box" style="left:22.8%;top:74.0%;width:23.6%;height:12.2%;"><span class="callout-tag bottom">4. Meta Ads (Aislado · Solo lectura)</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 4. Panel de Conexiones actualizado con Facebook, Instagram, YouTube Multi-Canal y tarjeta activa Meta Ads.</div>
  </div>
  ${ftr(7, 22)}
</section>

<!-- PAGE 8: 07 / PROCEDIMIENTO VISUAL (Eliminados + Modal ChatGPT MCP) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:12px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">07 / PROCEDIMIENTO VISUAL</div>
    <h1 class="sec-h1" style="font-size:19px;">Papelera Auditable y Servidor MCP en Arias CRM</h1>
    <p class="lead-p" style="margin-bottom:6px;">Recuperación segura de descartes y obtención de la URL oficial MCP para el equipo autorizado.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">05 ·</span> Auditar eliminaciones y restaurar al flujo en 1 clic</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Eliminados</strong> quedan registrados fecha y usuario responsable de cada descarte, permitiendo reactivarlo con <strong>Restaurar</strong> sin perder el historial.</p>
    <div class="shot-frame compact">
      <img src="${pDel}" alt="Vista Eliminados Auditable" />
      <div class="callout-box" style="left:41.2%;top:7.4%;width:6.7%;height:5.2%;"><span class="callout-tag">1. Pestaña Eliminados</span></div>
      <div class="callout-box" style="left:65.0%;top:15.2%;width:20.6%;height:11.2%;"><span class="callout-tag bottom">2. Auditoría fecha y correo</span></div>
      <div class="callout-box" style="left:87.3%;top:21.4%;width:6.7%;height:3.9%;"><span class="callout-tag right">3. Restaurar</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 5. Papelera auditable con trazabilidad completa por usuario y botón de restauración inmediata.</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">06 ·</span> Copiar la URL MCP oficial y gestionar permisos de equipo</div>
    <p class="body-p" style="margin-bottom:4px;">Pulse <strong>Conectar ChatGPT</strong> en la esquina superior derecha para copiar <code>https://www.ariascrm.com/mcp</code> y administrar qué usuarios publican directo.</p>
    <div class="shot-frame compact">
      <img src="${pModal}" alt="Modal Conectar ChatGPT MCP" />
      <div class="callout-box" style="left:63.6%;top:25.7%;width:9.7%;height:3.9%;"><span class="callout-tag right">1. Copiar URL MCP</span></div>
      <div class="callout-box" style="left:25.8%;top:31.3%;width:47.4%;height:4.7%;"><span class="callout-tag">2. URL oficial del servidor MCP</span></div>
      <div class="callout-box" style="left:24.7%;top:48.2%;width:49.6%;height:28.0%;"><span class="callout-tag bottom">3. Sesiones y permisos por usuario</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 6. Modal comercial del Conector ChatGPT Plus con enlace MCP único y control de permisos por integrante.</div>
  </div>
  ${ftr(8, 22)}
</section>

<!-- PAGE 9: 08 / PROCEDIMIENTO VISUAL (Configurar Plugin MCP y Autorizar OAuth en 1 clic) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:12px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">08 / PROCEDIMIENTO VISUAL</div>
    <h1 class="sec-h1" style="font-size:19px;">Conectar Servidor MCP en ChatGPT y Autorizar OAuth</h1>
    <p class="lead-p" style="margin-bottom:6px;">Configuración guiada paso a paso para cualquier usuario autorizado desde <code>chatgpt.com/plugins</code>.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">07 ·</span> Abrir Plugins → Add custom MCP server y pegar la URL oficial</div>
    <p class="body-p" style="margin-bottom:4px;">Entre a <code>chatgpt.com/plugins</code>, presione <strong>+ → Add custom MCP server</strong>, escriba <em>Arias CRM Planning</em>, pegue <code>https://www.ariascrm.com/mcp</code>, elija <strong>OAuth</strong>, marque la casilla inferior y presione <strong>Create</strong>.</p>
    <div class="shot-frame compact">
      <img src="${cAddMcp}" alt="Modal Add custom MCP server en ChatGPT Plugins" />
      <div class="callout-box" style="left:34.2%;top:24.2%;width:30.6%;height:17.2%;"><span class="callout-tag">1. Nombre y Descripción</span></div>
      <div class="callout-box" style="left:34.2%;top:48.2%;width:30.6%;height:4.8%;"><span class="callout-tag right">2. Pegar https://www.ariascrm.com/mcp</span></div>
      <div class="callout-box" style="left:34.2%;top:55.5%;width:30.6%;height:6.5%;"><span class="callout-tag bottom">3. Authentication: OAuth</span></div>
      <div class="callout-box" style="left:35.0%;top:83.5%;width:29.5%;height:10.0%;"><span class="callout-tag right">4. Aceptar y Create</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 7. Registro del servidor MCP de Arias CRM dentro de ChatGPT Plugins (sin copiar esquemas ni tokens manuales).</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">08 ·</span> Aprobar el acceso en 1 clic con tu usuario de Arias CRM</div>
    <p class="body-p" style="margin-bottom:4px;">ChatGPT abrirá la pantalla de consentimiento de Arias CRM verificando empresa y usuario. Presione <strong>Autorizar ChatGPT</strong> para completar el enlace OAuth 2.1 automáticamente.</p>
    <div class="shot-frame compact">
      <img src="${cOauth}" alt="Pantalla de consentimiento OAuth en Arias CRM" />
      <div class="callout-box" style="left:39.4%;top:38.5%;width:21.2%;height:7.9%;"><span class="callout-tag right">1. Empresa y usuario CRM</span></div>
      <div class="callout-box" style="left:39.4%;top:50.8%;width:21.2%;height:11.2%;"><span class="callout-tag">2. Alcance de permisos</span></div>
      <div class="callout-box" style="left:50.1%;top:63.8%;width:10.5%;height:5.2%;"><span class="callout-tag bottom right">3. Autorizar en 1 clic</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 8. Pantalla oficial de consentimiento OAuth 2.1 garantizando aislamiento estricto multi-empresa.</div>
  </div>
  ${ftr(9, 22)}
</section>

<!-- PAGE 10: 09 / PROCEDIMIENTO VISUAL (Plugin Conectado, Prueba Real & Privacidad) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:12px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">09 / PROCEDIMIENTO VISUAL</div>
    <h1 class="sec-h1" style="font-size:19px;">Verificación de Herramientas y Operación en el Chat</h1>
    <p class="lead-p" style="margin-bottom:6px;">Confirmación de las 4 herramientas MCP activas y prueba real consultando páginas desde ChatGPT Plus.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">09 ·</span> Confirmar las 4 herramientas MCP activas en el plugin</div>
    <p class="body-p" style="margin-bottom:4px;">Al finalizar el enlace OAuth, ChatGPT muestra conectado <strong>Arias CRM Planning</strong> con sus 2 herramientas de escritura y 2 de lectura listas para usar en cualquier chat.</p>
    <div class="shot-frame compact">
      <img src="${cConnected}" alt="Plugin Arias CRM Planning conectado con 4 herramientas MCP" />
      <div class="callout-box" style="left:35.3%;top:25.2%;width:29.2%;height:38.3%;"><span class="callout-tag right">1. Write: Publicar / Programar / Borrar</span></div>
      <div class="callout-box" style="left:35.3%;top:64.8%;width:29.2%;height:24.2%;"><span class="callout-tag bottom">2. Read: Memoria y Páginas Meta</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 9. Detalle de herramientas MCP verificadas tras completar la autorización OAuth 2.1.</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">10 ·</span> Invocar @Arias CRM Planning dentro del chat para diseñar y publicar</div>
    <p class="body-p" style="margin-bottom:4px;">En un chat nuevo, mencione <code>@Arias CRM Planning</code> para consultar sus páginas o memoria y crear flyers; al aprobar el diseño confirme si se publica de una vez o entra a Planning.</p>
    <div class="shot-frame compact">
      <img src="${cLive}" alt="Prueba en vivo de Arias CRM Planning en ChatGPT" />
      <div class="callout-box" style="left:43.0%;top:10.1%;width:27.8%;height:12.0%;"><span class="callout-tag">1. Invocar @Arias CRM Planning</span></div>
      <div class="callout-box" style="left:30.8%;top:33.2%;width:26.0%;height:37.0%;"><span class="callout-tag bottom">2. Respuesta en tiempo real del CRM</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 10. Consulta real ejecutada desde ChatGPT Plus devolviendo las páginas conectadas de Arias Defense.</div>
  </div>
  ${ftr(10, 22)}
</section>

<!-- PAGE 11: 10 / PROCEDIMIENTO VISUAL (Resumen & ROI Estilo Metricool + Salud Operativa Erróneos + Ventas & Cohorte CRM) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:10px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">10 / PROCEDIMIENTO VISUAL</div>
    <h1 class="sec-h1" style="font-size:18px;">Rendimiento Comercial: ROI Real, Erróneos, Pipeline y Cohorte CRM</h1>
    <p class="lead-p" style="margin-bottom:4px;">Inicia en <strong>Solo Meta Ads</strong> con alcance deduplicado, comparativo vs período anterior y trazabilidad de leads erróneos y pipeline abierto.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">11 ·</span> Auditar ROI Meta Ads, Salud Operativa y Redirigir Leads Sin Contactar por Asesor</div>
    <p class="body-p" style="margin-bottom:3px;">Pulse cualquiera de las 5 tarjetas para abrir esos leads exactos en <code>/leads</code>; en <strong>Sin contactar</strong> expanda <strong>Ver por asesor</strong> para ver días de espera, copiar el aviso a WhatsApp o filtrar por asesor.</p>
    <div class="shot-frame compact" style="width:50%;">
      <img src="${pAnalytics}" alt="Resumen y ROI Meta Ads con Redirecciones CRM y Panel Sin Contactar por Asesor" />
      <div class="callout-box" style="left:4.5%;top:14.8%;width:91.0%;height:8.8%;"><span class="callout-tag">1. ROI Meta Ads + Δ vs mes ant. + CPL Leads</span></div>
      <div class="callout-box" style="left:57.5%;top:25.2%;width:38.0%;height:31.5%;"><span class="callout-tag right">2. Embudo Meta + Erróneos + Alcance real</span></div>
      <div class="callout-box" style="left:4.5%;top:58.5%;width:91.0%;height:40.2%;"><span class="callout-tag">3. Tarjetas 1-clic a CRM + Sin contactar por asesor</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:4px;">Figura 11. Resumen y ROI (Solo Meta Ads por defecto) con redirección en 1 clic a /leads y panel de seguimiento Sin contactar.</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">12 ·</span> Auditar origen exacto y detectar anomalías de fechas en Ventas y cohortes</div>
    <p class="body-p" style="margin-bottom:3px;">En <strong>Ventas y cohortes</strong>, valide ingreso CRM, cierre real y días de maduración; si algún registro cierra antes de su ingreso al CRM se muestra la alerta <strong>Revisar fechas</strong>.</p>
    <div class="shot-frame compact" style="width:68%;">
      <img src="${pRoiCierres}" alt="Ventas y cohortes con alerta de higiene Revisar fechas" />
      <div class="callout-box" style="left:4.5%;top:18.0%;width:91.0%;height:15.0%;"><span class="callout-tag">1. Resumen por cohorte y origen exacto</span></div>
      <div class="callout-box" style="left:4.5%;top:43.5%;width:91.0%;height:34.0%;"><span class="callout-tag bottom">2. Alerta de fechas invertidas (Revisar fechas)</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 12. Auditoría exacta de cierres con detección automática de inconsistencias entre fecha de ingreso CRM y fecha de cierre.</div>
  </div>
  ${ftr(11, 22)}
</section>

<!-- PAGE 12: 11 / PROCEDIMIENTO VISUAL (Campañas Meta Desktop + Detalle + Móvil) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:10px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">11 / PROCEDIMIENTO VISUAL</div>
    <h1 class="sec-h1" style="font-size:18.5px;">Campañas Meta: CPL Separado, Calidad CRM (Erróneos/Abiertos) y Detalle</h1>
    <p class="lead-p" style="margin-bottom:5px;">Separa el CPL de campañas de Leads frente al gasto de Crecimiento, muestra alcance deduplicado y desglosa erróneos por campaña.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">13 ·</span> Comparar campañas con CPL real de Leads, CPL válido y calidad CRM en Desktop</div>
    <p class="body-p" style="margin-bottom:3px;">En <strong>Campañas Meta</strong>, consulte el <strong>CPL Leads</strong> (y su comparativo vs período anterior), el <strong>CPL válido</strong> excluyendo erróneos, y el desglose <em>CRM · erróneos · abiertos · ROAS</em> por fila.</p>
    <div class="shot-frame compact" style="width:74%;">
      <img src="${pCampDesktop}" alt="Vista Desktop de Campañas Meta con CPL separado y calidad CRM" />
      <div class="callout-box" style="left:4.5%;top:18.5%;width:91.0%;height:16.5%;"><span class="callout-tag right">1. CPL Leads separado + CPL válido + ROAS</span></div>
      <div class="callout-box" style="left:4.5%;top:43.0%;width:91.0%;height:47.0%;"><span class="callout-tag bottom right">2. CRM (erróneos · abiertos · cierres) y alcance cuenta</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 13. Comparativa desktop de Campañas Meta con separación de CPL, conteo de leads erróneos/abiertos y alcance deduplicado.</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">14 ·</span> Filtrar Ganados / Abiertos / Erróneos en el Detalle y consultar tarjetas Móvil</div>
    <p class="body-p" style="margin-bottom:3px;">Al abrir una campaña, el panel <strong>Detalle</strong> incluye el embudo completo con <em>Erróneos (llegaron mal)</em>, <em>Leads válidos</em>, barra de estado y filtros rápidos en la lista CRM; en móvil conserva tarjetas de 3 columnas.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:63%;margin:0;">
        <img src="${pCampDetalle}" alt="Panel Detalle de Campaña con embudo de Erróneos y Pipeline" />
        <div class="callout-box" style="left:61.5%;top:22.8%;width:37.0%;height:10.5%;"><span class="callout-tag right" style="top:3px;right:18px;left:auto;">1. KPIs y ROAS</span></div>
        <div class="callout-box" style="left:61.5%;top:35.8%;width:37.0%;height:29.8%;"><span class="callout-tag right">2. Gráfico diario</span></div>
        <div class="callout-box" style="left:61.5%;top:68.5%;width:37.0%;height:29.8%;"><span class="callout-tag right">3. Embudo c/Erróneos</span></div>
      </div>
      <div class="shot-frame" style="width:20%;margin:0;">
        <img src="${pCampMovil}" alt="Tarjetas móviles estilo Meta Ads con erróneos y abiertos" />
        <div class="callout-box" style="left:3.5%;top:69.5%;width:93.0%;height:29.5%;"><span class="callout-tag right">4. Móvil CRM/ROAS</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 14. Detalle de Campaña (izquierda) con trazabilidad de leads erróneos y válidos, y vista móvil nativa (derecha).</div>
  </div>
  ${ftr(12, 22)}
</section>

<!-- PAGE 13: 12 / REPORTES BI Y FÓRMULAS ROI -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:10px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">12 / REPORTES BI Y FÓRMULAS ROI</div>
    <h1 class="sec-h1" style="font-size:18.5px;">Reportes BI (MTD), Fórmulas ROI y Criterios de Calidad</h1>
    <p class="lead-p" style="margin-bottom:5px;">Criterios ejecutivos exactos de rentabilidad, alcance deduplicado, costo real por lead válido y control operativo mensual en /reports.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">15 ·</span> Auditar desempeño mensual acumulado con Este Mes (MTD) en /reports</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Reportes BI → Gráficos e Insights</strong>, el filtro <strong>Este Mes (MTD)</strong> carga por defecto el rango del día 1 al día actual junto al consumo real de OpenAI IA.</p>
    <div class="shot-frame compact" style="width:70%;">
      <img src="${pReportsMtd}" alt="Reportes BI con filtro Este Mes MTD" />
      <div class="callout-box" style="left:65.4%;top:20.8%;width:31.4%;height:4.8%;"><span class="callout-tag">1. Filtro Este Mes (MTD) por defecto</span></div>
      <div class="callout-box" style="left:20.0%;top:41.2%;width:76.8%;height:24.0%;"><span class="callout-tag">2. Card Consumo Estimado OpenAI (MTD)</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:6px;">Figura 15. Reportes BI en modo Este Mes (MTD) mostrando totales acumulados del mes actual y gasto OpenAI IA.</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Fórmulas ejecutivas de ROI, Calidad y Alcance</h3>
    <table class="inst" style="margin-bottom:6px;">
      <thead>
        <tr><th style="width:24%;">Indicador</th><th style="width:36%;">Fórmula aplicada</th><th style="width:40%;">Fuente y regla operativa</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>ROI Puro Meta Ads</strong></td><td><code>(Ganado Meta − Inv. Total) / Inv.</code></td><td>Vista por defecto en <em>Resumen y ROI</em>; excluye ventas de <em>Otros</em> o <em>Redes</em> salvo que se amplíe el filtro de Origen.</td></tr>
        <tr><td><strong>Alcance Único Real</strong></td><td><code>Insights(account, time_range).reach</code></td><td>Consulta deduplicada a nivel cuenta en Meta API (nunca suma reach diario para evitar doble conteo de personas).</td></tr>
        <tr><td><strong>CPL Leads vs Global</strong></td><td><code>Gasto Camp. Leads / Formularios</code></td><td>Aísla el costo de generación de leads respecto a campañas de Crecimiento/Interacción y muestra variación vs período anterior.</td></tr>
        <tr><td><strong>Erróneos &amp; CPL Válido</strong></td><td><code>Gasto Leads / (CRM Leads − Erróneos)</code></td><td>Leads en estado <code>Erróneo</code> (WhatsApp inexistente / dato malo); mide gasto estimado perdido y costo real por lead contactable.</td></tr>
        <tr><td><strong>Pipeline y Tasa Cierre</strong></td><td><code>Ganados / Leads Válidos (y Totales)</code></td><td>Suma valor potencial de leads en <em>Cotizado / En seguimiento</em> y alerta fechas invertidas (<code>cierre &lt; ingreso</code>).</td></tr>
      </tbody>
    </table>

    <div class="privacy-title" style="margin-top:4px;">Control de privacidad y seguridad</div>
    <p class="body-p" style="color:#475569;margin-bottom:0;">Las capturas fueron tomadas sin exponer credenciales ni tokens publicitarios. Las acciones de escritura en Meta (activar/pausar campañas y editar reglas de protección) exigen rol <strong>Admin</strong> (<code>super_admin</code> / <code>company_admin</code>) y los crons automáticos se autentican mediante secreto interno <code>x-cron-secret</code> en esquema privado. Uso exclusivo de Arias Defense Components LLC.</p>
  </div>
  ${ftr(13, 22)}
</section>

<!-- PAGE 14: 13 / LATIDO DEL MONITOR, INVERSIÓN COHERENTE Y SALDO HISTÓRICO REAL -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">13 / CONTROL DE PRESUPUESTO, COHERENCIA Y VISIBILIDAD REAL</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Latido del Monitor 15m, Inversión Exacta y Saldo Histórico Real</h1>
    <p class="lead-p" style="margin-bottom:5px;">Evita sorpresas de gasto mostrando el estado vivo del monitor automático, desglose exacto al centavo (Leads + Crecimiento + IA), campañas <code>ACTIVE</code> en <code>\$0</code> / rechazadas y saldo histórico real por campaña y AdSet.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">16 ·</span> Verificar el latido automático 15m y el desglose exacto de Inversión total en Resumen y ROI</div>
    <p class="body-p" style="margin-bottom:4px;">En la barra superior aparece el indicador en vivo <strong>Última revisión automática: hace X min</strong> (verde ≤20 min, ámbar ≤45 min, rojo &gt;45 min o error). El subtítulo de <strong>Inversión total</strong> siempre cuadra exacto con la suma <em>Leads + Crecimiento + IA</em>.</p>
    <div class="shot-frame compact" style="width:74%;">
      <img src="${v25ResumenTop}" alt="Resumen y ROI con latido visible del monitor 15m e Inversión total exacta con IA" />
      <div class="callout-box" style="left:51.8%;top:20.0%;width:29.4%;height:4.8%;"><span class="callout-tag right">1. Protección + Latido real 15m</span></div>
      <div class="callout-box" style="left:58.2%;top:38.2%;width:17.8%;height:14.2%;"><span class="callout-tag bottom">2. Total = Leads + Crec. + IA</span></div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:6px;">Figura 16. Barra superior con latido vivo del cron 15m (1) e Inversión total cuadrada al centavo incluyendo consumo IA (2).</div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">17 ·</span> Auditar saldo histórico real (Quedan vs Gastado total), campañas en \$0 y AdSets</div>
    <p class="body-p" style="margin-bottom:4px;">El saldo restante de campañas <em>lifetime</em> se calcula con el <strong>gasto acumulado histórico</strong> (<code>date_preset=maximum</code>), manteniéndose idéntico al cambiar entre <em>Este mes</em> y <em>Hoy</em>. Además, campañas <code>ACTIVE</code> con <code>\$0</code> o anuncios <code>DISAPPROVED / WITH_ISSUES</code> siempre aparecen con alerta visible.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v25Desglose}" alt="Desglose por campaña con saldo histórico real Quedan y Gastado acumulado" />
        <div class="callout-box" style="left:54.5%;top:45.5%;width:13.2%;height:17.5%;"><span class="callout-tag right">3. Saldo histórico real</span></div>
        <div class="callout-box" style="left:87.8%;top:45.5%;width:7.2%;height:13.5%;"><span class="callout-tag bottom right">4. Control Admin</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v25Adsets}" alt="Detalle de campaña con Presupuesto total, Quedan histórico y 4 AdSets" />
        <div class="callout-box" style="left:70.8%;top:22.4%;width:9.8%;height:15.2%;"><span class="callout-tag right">5. Quedan real</span></div>
        <div class="callout-box" style="left:62.8%;top:40.2%;width:33.5%;height:29.5%;"><span class="callout-tag bottom right">6. 4 AdSets reales</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 17. Desglose con saldo histórico real (izquierda) y panel Detalle con <code>Quedan \$64.97 · gastado total \$622.48</code> y 4 AdSets (derecha).</div>
  </div>
  ${ftr(14, 22)}
</section>

<!-- PAGE 15: 14 / MONITOR WHATSAPP, LANZADOR $5/DÍA Y BLINDAJE DE SEGURIDAD PASO 1 -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">14 / ALERTAS WHATSAPP, CANDADO \$5/DÍA Y SEGURIDAD (PASO 1)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Monitor con WhatsApp, Lanzador \$5/día y Controles de Seguridad</h1>
    <p class="lead-p" style="margin-bottom:5px;">Protección 24/7 con doble notificación (Correo + WhatsApp), activación segura que respeta anuncios pausados manualmente, borrador v2 en <code>\$5/día</code> y endurecimiento de permisos y crons.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">18 ·</span> Configurar alertas por WhatsApp y lanzar campañas nuevas con presupuesto exacto de \$5/día</div>
    <p class="body-p" style="margin-bottom:4px;">En el modal del Monitor (izquierda) configure correo y teléfono WhatsApp con botón <strong>Enviar prueba</strong> conectado a la cola de Evolution. En <strong>+ Nueva campaña</strong> (derecha) el borrador v2 descarta presupuestos obsoletos de <code>\$15</code> y garantiza <code>\$5/día</code> por defecto.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v25Monitor}" alt="Monitor automático 15 min con latido verde y alertas por WhatsApp" />
        <div class="callout-box" style="left:27.2%;top:13.8%;width:43.4%;height:5.4%;"><span class="callout-tag">1. Latido 15m en vivo</span></div>
        <div class="callout-box" style="left:28.0%;top:68.2%;width:41.8%;height:7.8%;"><span class="callout-tag right">2. WhatsApp + Enviar prueba</span></div>
        <div class="callout-box" style="left:57.5%;top:78.6%;width:12.4%;height:4.4%;"><span class="callout-tag bottom right">3. Revisar ya</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v25Launcher}" alt="Lanzador Nueva campaña en Meta Ads con presupuesto diario 5 dólares" />
        <div class="callout-box" style="left:48.8%;top:23.8%;width:28.2%;height:7.5%;"><span class="callout-tag right">4. Siempre activa</span></div>
        <div class="callout-box" style="left:20.6%;top:32.2%;width:18.5%;height:11.0%;"><span class="callout-tag bottom">5. Presupuesto \$5/día</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:6px;">Figura 18. Monitor 15m con latido en vivo y WhatsApp (izquierda) y lanzador con borrador v2 en <code>\$5/día</code> por defecto (derecha).</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Controles de seguridad, integridad y reglas automáticas vigentes</h3>
    <table class="inst" style="margin-bottom:0;font-size:9px;">
      <thead>
        <tr><th style="width:27%;">Control / Regla</th><th style="width:36%;">Comportamiento técnico verificado</th><th style="width:37%;">Riesgo prevenido</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Activación segura de campañas</strong></td><td><code>toggle_campaign_status</code> solo activa hijos CRM marcados como borrador virgen (<code>first_activated_at IS NULL</code>).</td><td>Nunca reactiva AdSets ni Ads que el equipo pausó manualmente por mal CPL.</td></tr>
        <tr><td><strong>Blindaje Cron + <code>config.toml</code></strong></td><td><code>[functions.meta-ads-insights] verify_jwt = false</code> + cabecera <code>x-cron-secret</code> validada vía RPC en esquema <code>private</code>.</td><td>Impide llamadas no autorizadas (HTTP 401) y evita que un deploy rompa los crons.</td></tr>
        <tr><td><strong>RBAC Admin + Escape HTML</strong></td><td>Solo <code>super_admin</code> / <code>company_admin</code> pueden pausar/activar campañas o cambiar reglas; correos escapan todo HTML.</td><td>Vendedores no pueden desactivar guardrails ni alterar campañas; cero inyección HTML.</td></tr>
        <tr><td><strong>Auto-pausa + Email + WhatsApp</strong></td><td>Cada 15 min evalúa <code>Gasto hoy &gt; 120%</code>, quemado último día <code>≥ \$35</code> y <code>CPL &gt; \$18</code> (min <code>\$20</code>); alerta por Email y WhatsApp.</td><td>Detiene sobregastos en ≤15 min en todas las cuentas conectadas con aviso instantáneo.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(15, 22)}
</section>

<!-- PAGE 16: 15 / CONTROL POR CONJUNTO, ANUNCIO Y PRESUPUESTO SIN ABRIR META (PASO 2) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">15 / CONTROL POR CONJUNTO, ANUNCIO Y PRESUPUESTO (PASO 2)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Rendimiento por Conjunto y Anuncio, Editor \$/día y Pausa en 1 Clic</h1>
    <p class="lead-p" style="margin-bottom:5px;">Administra campañas completas sin abrir Meta Ads Manager: detecta al instante el anuncio ganador (<code>\$4.14 CPL</code>) frente a anuncios que queman pauta (<code>\$34.81 CPL</code>), pausa individuales y edita presupuesto diario con verificación en vivo.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">19 ·</span> Comparar Conjuntos (AdSets) y Anuncios ganadores vs perdedores en el panel Detalle</div>
    <p class="body-p" style="margin-bottom:4px;">Al abrir cualquier campaña, el panel <strong>Detalle</strong> desglosa cada <strong>Conjunto</strong> (gasto, hoy, leads, CPL, CTR, frecuencia, presupuesto y edición <code>\$/día</code>) y cada <strong>Anuncio</strong> con miniatura real, etiquetas automáticas <strong>Ganador / Revisar / Error Meta</strong>, ventas CRM y botón individual de pausa/activación.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v26Conjuntos}" alt="Panel Detalle con métricas reales por Conjunto de anuncios (AdSets)" />
        <div class="callout-box" style="left:55.0%;top:34.2%;width:41.5%;height:53.5%;"><span class="callout-tag right">1. Métricas reales por Conjunto</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v26Anuncios}" alt="Rendimiento por Anuncio con etiquetas Ganador y Revisar en vivo" />
        <div class="callout-box" style="left:55.2%;top:32.2%;width:41.2%;height:14.2%;"><span class="callout-tag right">2. Ganador (\$4.14 CPL · 15.5% conv.)</span></div>
        <div class="callout-box" style="left:55.2%;top:60.0%;width:41.2%;height:14.5%;"><span class="callout-tag right">3. Revisar / Pausar (\$34.81 CPL)</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:6px;">Figura 19. Desglose por Conjunto con CPL comparativo (<code>\$4.69</code> vs <code>\$39.23</code>, izquierda) y por Anuncio con etiquetas <em>Ganador</em> y <em>Revisar</em> (derecha).</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Acciones operativas y validaciones de seguridad (Paso 2)</h3>
    <table class="inst" style="margin-bottom:0;font-size:9px;">
      <thead>
        <tr><th style="width:27%;">Acción CRM</th><th style="width:37%;">Mecanismo y verificación en Meta API</th><th style="width:36%;">Regla operativa y seguridad</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Desglose AdSets + Anuncios</strong></td><td><code>get_campaign_detail</code> cruza insights del rango + <em>Hoy</em> por AdSet y por Anuncio con leads/cierres CRM (<code>ad_id</code> / <code>ad_name</code>).</td><td>Marca automáticamente <strong>Ganador</strong> (ROAS o menor CPL) y <strong>Revisar</strong> (gasto ≥\$15 sin leads, CPL alto o fatiga ≥3x).</td></tr>
        <tr><td><strong>Pausar / Activar individual</strong></td><td><code>toggle_entity_status</code> (<code>adset</code> / <code>ad</code>) valida pertenencia a cuenta activa (anti-IDOR) y re-lee estado en Meta.</td><td>Solo rol <strong>Admin</strong>; permite apagar un anuncio perdedor sin tocar el creativo ganador ni la campaña completa.</td></tr>
        <tr><td><strong>Editar presupuesto diario</strong></td><td><code>update_entity_budget</code> (CBO o AdSet ABO) acepta <code>\$2–\$500/día</code>, verifica centavos en Meta y avisa si el salto supera <code>+30%</code>.</td><td>Bloquea cambios sobre campañas <em>lifetime</em> (no permitido por Meta) evitando errores crípticos.</td></tr>
        <tr><td><strong>Sync con Monitor 15m</strong></td><td>Al guardar nuevo <code>\$/día</code> en Meta, actualiza automáticamente <code>meta_crm_campaigns.daily_budget_usd</code>.</td><td>Evita falsas auto-pausas cuando el administrador sube intencionalmente de <code>\$5</code> a <code>\$8/día</code>.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(16, 22)}
</section>

<!-- PAGE 17: 16 / MOTOR DE RECOMENDACIONES META + CRM (PASO 3) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">16 / MOTOR DE RECOMENDACIONES AUTOMÁTICAS META + CRM (PASO 3)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Centro de Recomendaciones Deterministas sin Abrir Meta Ads Manager</h1>
    <p class="lead-p" style="margin-bottom:5px;">El CRM audita automáticamente campañas, conjuntos y anuncios cruzando gasto/CPL/frecuencia de Meta con leads válidos, erróneos, sin contactar y ventas reales del CRM, priorizando fugas de dinero, escalado seguro (+20%) y relevos en <code>\$5/día</code>.</p>

    <div class="diagram-wrap" style="margin:4px 0 8px 0;">
      <svg viewBox="0 0 680 128" width="100%" height="118" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arrRec" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>
        <rect x="6" y="10" width="146" height="46" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="79" y="29" text-anchor="middle" font-size="9.2" font-weight="700" fill="#0f172a">Meta Graph API</text>
        <text x="79" y="43" text-anchor="middle" font-size="8" fill="#475569">Camp. · AdSets · Ads · Hoy</text>

        <rect x="6" y="70" width="146" height="46" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="79" y="89" text-anchor="middle" font-size="9.2" font-weight="700" fill="#0f172a">Datos Reales CRM</text>
        <text x="79" y="103" text-anchor="middle" font-size="8" fill="#475569">Erróneos · Sin contactar · ROAS</text>

        <path d="M 152 33 L 182 33 L 182 62 L 200 62" fill="none" stroke="#475569" stroke-width="1.3" marker-end="url(#arrRec)"/>
        <path d="M 152 93 L 182 93 L 182 62" fill="none" stroke="#475569" stroke-width="1.3"/>

        <rect x="204" y="26" width="166" height="72" rx="6" fill="#142136" stroke="#0f172a" stroke-width="1.2"/>
        <text x="287" y="48" text-anchor="middle" font-size="9.5" font-weight="800" fill="#ffffff">Motor Determinista</text>
        <text x="287" y="63" text-anchor="middle" font-size="8.2" fill="#e2e8f0">Fugas CPL · Fatiga · Errores</text>
        <text x="287" y="76" text-anchor="middle" font-size="8.2" fill="#e2e8f0">Escalado +20% · Relevo \$5/d</text>
        <text x="287" y="90" text-anchor="middle" font-size="7.8" fill="#fca5a5">Sin doble conteo de ahorro</text>

        <line x1="370" y1="62" x2="398" y2="62" stroke="#475569" stroke-width="1.3" marker-end="url(#arrRec)"/>

        <rect x="402" y="10" width="132" height="46" rx="5" fill="#fef2f2" stroke="#991B2B" stroke-width="1.2"/>
        <text x="468" y="29" text-anchor="middle" font-size="9" font-weight="700" fill="#991B2B">Acción 1 Clic Meta</text>
        <text x="468" y="43" text-anchor="middle" font-size="7.8" fill="#7f1d1d">Modal · Anti-IDOR · Read-back</text>

        <rect x="402" y="70" width="132" height="46" rx="5" fill="#ecfdf5" stroke="#059669" stroke-width="1.2"/>
        <text x="468" y="89" text-anchor="middle" font-size="9" font-weight="700" fill="#065f46">Acción CRM / Relevo</text>
        <text x="468" y="103" text-anchor="middle" font-size="7.8" fill="#047857">Abrir /leads · Lanzar \$5/día</text>

        <path d="M 534 33 L 552 33 L 552 62 L 564 62" fill="none" stroke="#475569" stroke-width="1.3" marker-end="url(#arrRec)"/>
        <path d="M 534 93 L 552 93 L 552 62" fill="none" stroke="#475569" stroke-width="1.3"/>

        <rect x="568" y="26" width="106" height="72" rx="5" fill="#f8fafc" stroke="#991B2B" stroke-width="1.2"/>
        <text x="621" y="47" text-anchor="middle" font-size="8.8" font-weight="800" fill="#0f172a">Bitácora SQL</text>
        <text x="621" y="61" text-anchor="middle" font-size="7.6" fill="#475569">Antes → Después</text>
        <text x="621" y="73" text-anchor="middle" font-size="7.6" fill="#475569">Sync Monitor 15m</text>
        <text x="621" y="86" text-anchor="middle" font-size="7.6" fill="#991B2B">Descarte 7d rev.</text>
      </svg>
    </div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">20 ·</span> Revisar la franja ejecutiva en Resumen y ROI y abrir el Centro de Recomendaciones</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Resumen y ROI</strong> (izquierda) aparecen las 3 recomendaciones de mayor impacto financiero con fuga detectable (<code>\$82.72</code>). Al hacer clic en <strong>Ver centro</strong> o en la pestaña <strong>Recomendaciones</strong> (derecha), el panel muestra los 4 KPIs de auditoría, filtros por categoría y tarjetas accionables con cifras verificables.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v27ResumenRecs}" alt="Franja Recomendaciones automáticas Meta + CRM en Resumen y ROI" />
        <div class="callout-box" style="left:25.2%;top:12.4%;width:45.0%;height:5.4%;"><span class="callout-tag">1. Resumen urgentes + fuga</span></div>
        <div class="callout-box" style="left:82.4%;top:20.4%;width:11.8%;height:4.8%;"><span class="callout-tag bottom right">2. Relevo \$5/día</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v27CentroRecs}" alt="Pestaña Recomendaciones con KPIs y tarjetas Meta + CRM en producción" />
        <div class="callout-box" style="left:39.0%;top:6.8%;width:10.4%;height:4.2%;"><span class="callout-tag">3. Pestaña</span></div>
        <div class="callout-box" style="left:21.4%;top:13.2%;width:73.6%;height:15.2%;"><span class="callout-tag bottom right">4. KPIs de fuga y cobertura</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:0;">Figura 20. Franja ejecutiva en Resumen y ROI (izquierda) y Centro completo de Recomendaciones con 6 hallazgos reales Meta + CRM (derecha).</div>
  </div>
  ${ftr(17, 22)}
</section>

<!-- PAGE 18: 17 / ACCIONES EN 1 CLIC, BITÁCORA AUDITABLE Y REGLAS DEL MOTOR (PASO 3) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">17 / ACCIONES EN 1 CLIC, BITÁCORA AUDITABLE Y SEGURIDAD (PASO 3)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Descarte Reversible 7d, Relevo \$5/día y Trazabilidad en Bitácora</h1>
    <p class="lead-p" style="margin-bottom:5px;">Cada optimización aplicada o descartada se audita en PostgreSQL (<code>meta_ads_recommendation_actions</code>) con verificación <em>read-back</em> en Meta API, bloqueo de escrituras a no-administradores y lanzamiento en 1 clic del relevo ganador.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">21 ·</span> Auditar cambios en Bitácora, descartar/restaurar y lanzar relevo ganador en \$5/día</div>
    <p class="body-p" style="margin-bottom:4px;">El botón <strong>Descartar 7d</strong> oculta temporalmente un aviso registrándolo en la <strong>Bitácora auditable</strong> con botón <strong>Restaurar</strong> (izquierda). En ganadores de campañas finalizadas, <strong>Crear relevo (\$5/día)</strong> abre el asistente precargado en modo <em>Siempre activa</em> y <code>\$5/día</code> con el formulario <em>Directo CRM</em> (derecha).</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v27Bitacora}" alt="Recomendación descartada reversible y Bitácora auditable de optimizaciones" />
        <div class="callout-box" style="left:21.4%;top:54.4%;width:73.6%;height:20.4%;"><span class="callout-tag right">1. Descartada 7d + Restaurar</span></div>
        <div class="callout-box" style="left:21.4%;top:76.2%;width:73.6%;height:18.2%;"><span class="callout-tag bottom right">2. Bitácora auditable SQL</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v27Relevo}" alt="Modal Crear relevo de campaña precargado en Siempre activa y 5 dólares diarios" />
        <div class="callout-box" style="left:15.4%;top:24.0%;width:69.2%;height:19.0%;"><span class="callout-tag right">3. Siempre activa + \$5/día</span></div>
        <div class="callout-box" style="left:15.4%;top:66.5%;width:69.2%;height:9.0%;"><span class="callout-tag bottom right">4. Formulario Directo CRM</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:6px;">Figura 21. Descarte reversible y Bitácora persistida en Supabase (izquierda) y relevo en 1 clic desde creativo ganador a <code>\$5/día</code> (derecha).</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Reglas de decisión y controles de seguridad del Motor Paso 3</h3>
    <table class="inst" style="margin-bottom:0;font-size:8.9px;">
      <thead>
        <tr><th style="width:26%;">Regla / Control</th><th style="width:39%;">Criterio determinista aplicado</th><th style="width:35%;">Acción y protección garantizada</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Fugas por Anuncio / Conjunto</strong></td><td>Detecta gasto ≥\$15 con <code>0 leads</code> o <code>CPL ≥ 1.45×</code> promedio / límite guardrail; evita doble conteo al sumar ahorro.</td><td><strong>Pausar</strong> en 1 clic si está activo (con modal + <em>read-back</em>), o guía <em>No repetir</em> si ya finalizó.</td></tr>
        <tr><td><strong>Escalado seguro (+20%)</strong></td><td>Solo en activos con presupuesto diario (CBO/ABO), ≥3 leads con CPL ≤75% del tope (o ROAS ≥2x) y frecuencia &lt;2.8x.</td><td>Sube máx. <code>+25%</code> sin reiniciar aprendizaje, sincroniza monitor 15m; <strong>bloqueado</strong> si erróneos ≥25% o <em>lifetime</em>.</td></tr>
        <tr><td><strong>Calidad y fuga CRM</strong></td><td>Evalúa <strong>Leads sin contactar</strong> (≥3 o 2+ días esperando) y <strong>Erróneos ≥15%</strong> con costo perdido real.</td><td>Botón 1 clic a <code>/leads</code> filtrado exactamente a esos prospectos (invisible en Meta Ads Manager).</td></tr>
        <tr><td><strong>Seguridad RBAC + RLS</strong></td><td><code>apply_recommendation</code> y <code>restore_recommendation</code> exigen rol Admin, ID numérico, anti-IDOR por <code>account_id</code> y RLS solo lectura cliente.</td><td>Rechaza peticiones sin JWT (<code>HTTP 401</code>), bloquea inyección de rutas y evita escrituras anónimas directas.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(18, 22)}
</section>

<!-- PAGE 19: 18 / SCORE DE OPORTUNIDAD Y RECOMENDACIONES OFICIALES DE META -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">18 / SCORE DE OPORTUNIDAD Y RECOMENDACIONES OFICIALES DE META (v2.8)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Visibilidad en Vivo del Score Meta (0–100) y Recomendaciones sin Salir del CRM</h1>
    <p class="lead-p" style="margin-bottom:5px;">El CRM consulta directamente <code>GET /act_&#123;id&#125;?fields=opportunity_score</code> y <code>GET /act_&#123;id&#125;/recommendations</code> (con respaldo v22/v23 y recomendaciones por campaña), mostrando el puntaje oficial, los puntos disponibles (<code>+11 pts</code>) y el acceso directo a la acción correcta desde el CRM.</p>

    <div class="diagram-wrap" style="margin:4px 0 8px 0;">
      <svg viewBox="0 0 680 116" width="100%" height="106" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arrV28" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>
        <rect x="6" y="18" width="144" height="76" rx="6" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="78" y="40" text-anchor="middle" font-size="9.2" font-weight="800" fill="#0f172a">Meta Graph API v22+</text>
        <text x="78" y="55" text-anchor="middle" font-size="7.8" fill="#475569">opportunity_score (0–100)</text>
        <text x="78" y="68" text-anchor="middle" font-size="7.8" fill="#475569">/recommendations + lift</text>
        <text x="78" y="81" text-anchor="middle" font-size="7.8" fill="#991B2B">object_ids + signature</text>

        <line x1="150" y1="56" x2="180" y2="56" stroke="#475569" stroke-width="1.3" marker-end="url(#arrV28)"/>

        <rect x="184" y="18" width="160" height="76" rx="6" fill="#142136" stroke="#0f172a" stroke-width="1.2"/>
        <text x="264" y="40" text-anchor="middle" font-size="9.2" font-weight="800" fill="#ffffff">Normalizador Meta + CRM</text>
        <text x="264" y="55" text-anchor="middle" font-size="7.8" fill="#e2e8f0">Mapea campaña / AdSet / Ad</text>
        <text x="264" y="68" text-anchor="middle" font-size="7.8" fill="#e2e8f0">Detecta CAPI_CRM_SETUP</text>
        <text x="264" y="81" text-anchor="middle" font-size="7.8" fill="#fca5a5">Sin silenciar errores API</text>

        <line x1="344" y1="56" x2="374" y2="56" stroke="#475569" stroke-width="1.3" marker-end="url(#arrV28)"/>

        <rect x="378" y="10" width="136" height="42" rx="5" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.2"/>
        <text x="446" y="28" text-anchor="middle" font-size="8.6" font-weight="800" fill="#1d4ed8">Chip Header + Fila</text>
        <text x="446" y="41" text-anchor="middle" font-size="7.5" fill="#1e3a8a">Score 83/100 · +11 pts</text>

        <rect x="378" y="62" width="136" height="42" rx="5" fill="#ecfdf5" stroke="#059669" stroke-width="1.2"/>
        <text x="446" y="80" text-anchor="middle" font-size="8.6" font-weight="800" fill="#065f46">Modal CAPI / 1 Clic</text>
        <text x="446" y="93" text-anchor="middle" font-size="7.5" fill="#047857">Configurar CAPI o POST sig</text>

        <path d="M 514 31 L 534 31 L 534 56 L 548 56" fill="none" stroke="#475569" stroke-width="1.3" marker-end="url(#arrV28)"/>
        <path d="M 514 83 L 534 83 L 534 56" fill="none" stroke="#475569" stroke-width="1.3"/>

        <rect x="552" y="18" width="122" height="76" rx="6" fill="#f8fafc" stroke="#991B2B" stroke-width="1.2"/>
        <text x="613" y="40" text-anchor="middle" font-size="8.8" font-weight="800" fill="#0f172a">Cero Meta Manager</text>
        <text x="613" y="55" text-anchor="middle" font-size="7.6" fill="#475569">Filtro "Meta oficial"</text>
        <text x="613" y="68" text-anchor="middle" font-size="7.6" fill="#475569">Bitácora SQL auditable</text>
        <text x="613" y="81" text-anchor="middle" font-size="7.6" fill="#991B2B">Aislado por empresa</text>
      </svg>
    </div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">22 ·</span> Revisar Score Meta en Campañas Meta y el Banner Oficial en Recomendaciones</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Campañas Meta</strong> (izquierda), la cabecera muestra en vivo <strong>Score Meta: 83/100 (+11)</strong> y el estado <strong>CAPI: Activo</strong>, y cada campaña afectada muestra su chip azul <strong>1 recomendación Meta (+11 pts)</strong>. Al abrir <strong>Recomendaciones</strong> (derecha), el banner superior resume el puntaje, el filtro <strong>Meta oficial</strong> aísla los avisos de Meta y la tarjeta enlaza directo a <strong>CAPI CRM</strong>.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v28Campanas}" alt="Campañas Meta en vivo con Score Meta 83/100, CAPI Activo y badge 1 recomendación Meta" />
        <div class="callout-box" style="left:21.5%;top:25.0%;width:22.0%;height:4.4%;"><span class="callout-tag">1. Score Meta + CAPI Activo</span></div>
        <div class="callout-box" style="left:26.8%;top:79.4%;width:13.5%;height:3.3%;"><span class="callout-tag bottom">2. 1 rec. Meta (+11 pts)</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v28Recs}" alt="Pestaña Recomendaciones con Banner Puntuación 83/100 y tarjeta Meta oficial de CAPI CRM" />
        <div class="callout-box" style="left:21.4%;top:32.5%;width:73.8%;height:9.2%;"><span class="callout-tag right">3. Banner Puntuación 83/100</span></div>
        <div class="callout-box" style="left:21.4%;top:65.2%;width:73.8%;height:26.2%;"><span class="callout-tag bottom right">4. Tarjeta Meta oficial (+11 pts)</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 22. Cabecera con Score Meta 83/100 y badge por campaña (izquierda) y Centro de Recomendaciones con aviso oficial de Meta en vivo (derecha).</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Acciones soportadas para Recomendaciones Oficiales de Meta</h3>
    <table class="inst" style="margin-bottom:0;font-size:8.8px;">
      <thead>
        <tr><th style="width:24%;">Tipo de recomendación</th><th style="width:38%;">Cómo lo resuelve Arias CRM</th><th style="width:38%;">Control y trazabilidad</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>CAPI para CRM (<code>CAPI_CRM_SETUP</code>)</strong></td><td>Traduce el título a español, muestra <code>+11 pts</code> y abre el modal nativo <strong>Meta CAPI para CRM</strong> en 1 clic.</td><td>Al activarse CAPI, la tarjeta pasa automáticamente a <em>CAPI ya activo en Arias CRM</em> (botón <strong>Ver estado CAPI</strong>).</td></tr>
        <tr><td><strong>Aplicables por API (<code>signature</code>)</strong></td><td>Para mejoras con <code>recommendation_signature</code> (ej. Advantage+ Audience), muestra botón <strong>Aplicar en Meta</strong>.</td><td>Ejecuta <code>POST /act_&#123;id&#125;/recommendations</code> solo para rol <strong>Admin</strong> y registra resultado en <code>meta_ads_recommendation_actions</code>.</td></tr>
        <tr><td><strong>Auto-refresco JWT (401)</strong></td><td><code>metaAdsService.invoke</code> renueva silenciosamente sesiones expiradas antes/después de <code>HTTP 401</code>.</td><td>Evita falsos avisos de <em>No autorizado</em> al retomar la pestaña tras reposo o recarga.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(19, 22)}
</section>

<!-- PAGE 20: 19 / META CONVERSIONS API (CAPI) PARA CRM — MULTI-TENANT SAAS -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">19 / META CONVERSIONS API (CAPI) PARA CRM — GUÍA MULTI-TENANT SAAS (v2.8)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Retroalimentación Automática CRM → Meta para Cualquier Empresa SaaS</h1>
    <p class="lead-p" style="margin-bottom:5px;">Cualquier empresa administradora del CRM puede conectar su propio Dataset de Meta (sin Zapier ni costos extra) para enviar automáticamente cada avance de etapa con <code>lead_id</code> sin hash + correo/teléfono en SHA-256 (<code>action_source: system_generated</code>).</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">23 ·</span> Configurar Dataset en 1 clic, mapear etapas, probar en vivo y auditar la Bitácora CAPI</div>
    <p class="body-p" style="margin-bottom:4px;">Abrir <strong>CAPI CRM</strong> desde la cabecera o barra de campañas (izquierda): presionar <strong>Detectar Datasets de Meta</strong> o <strong>+ Crear Dataset CRM</strong>, marcar <strong>Activar envío automático</strong>, revisar el mapeo de etapas (<code>Lead calificado → QualifiedLead</code>, <code>Negociación → Opportunity</code>, <code>Cerrado/Cliente → Converted</code> con monto USD, <code>Erróneo → Disqualified</code>) y guardar. Luego (derecha) validar con <strong>Enviar prueba a Meta</strong> (confirma <code>fbtrace</code>) y pulsar <strong>Enviar leads últimos 7d</strong> para despachar el historial reciente.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v28CapiConfig}" alt="Modal Meta Conversions API CAPI para CRM activo con Dataset ID y mapeo de etapas" />
        <div class="callout-box" style="left:25.0%;top:32.8%;width:25.0%;height:4.6%;"><span class="callout-tag" style="left:calc(100% + 4px);top:50%;transform:translateY(-50%);">1. Detectar / Crear Dataset</span></div>
        <div class="callout-box" style="left:25.0%;top:38.5%;width:47.8%;height:16.2%;"><span class="callout-tag bottom right">2. Dataset ID + Activo + Alcance</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v28CapiLogs}" alt="Prueba en vivo, envío últimos 7 días y Bitácora CAPI con 79 eventos enviados a Meta" />
        <div class="callout-box" style="left:24.1%;top:35.6%;width:49.6%;height:19.2%;"><span class="callout-tag right">3. Prueba en vivo + Envío 7d</span></div>
        <div class="callout-box" style="left:24.1%;top:56.2%;width:49.6%;height:31.2%;"><span class="callout-tag bottom right">4. Bitácora CAPI (79 enviados)</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 23. Configuración multi-tenant de Dataset y etapas CRM → Meta (izquierda) y Bitácora real verificada en producción con 79 eventos aceptados por Meta (derecha).</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Arquitectura Multi-Tenant, Seguridad y Paso Final en Meta Events Manager</h3>
    <table class="inst" style="margin-bottom:0;font-size:8.7px;">
      <thead>
        <tr><th style="width:24%;">Componente SaaS</th><th style="width:39%;">Funcionamiento automático y aislamiento</th><th style="width:37%;">Garantía operativa y de seguridad</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Aislamiento por empresa</strong></td><td><code>meta_capi_configs</code> guarda <code>dataset_id</code>, mapa de etapas y token opcional por <code>(company_id, ad_account_id)</code>.</td><td>Acceso PostgREST revocado (<code>service_role</code> exclusivo); los tokens dedicados nunca se exponen al navegador y solo rol <strong>Admin</strong> edita.</td></tr>
        <tr><td><strong>Trigger cero regresiones</strong></td><td><code>trg_enqueue_meta_capi_lead_event</code> en <code>public.leads</code> encola cambios de etapa en <code>meta_capi_event_logs</code>.</td><td>Envuelto en <code>EXCEPTION WHEN OTHERS</code> (jamás bloquea el CRM/WhatsApp) y deduplica <code>Cerrado → Cliente</code> con clave única <code>event_id</code>.</td></tr>
        <tr><td><strong>Despacho Cron 2 min</strong></td><td><code>meta-capi-dispatch-2m</code> (<code>x-cron-secret</code>) envía lotes a <code>POST /&#123;dataset_id&#125;/events</code> con <code>lead_id</code> + SHA-256 <code>em</code>/<code>ph</code>.</td><td>Reintentos exponenciales (2m → 6h hasta 5 intentos) sin mezclar tokens entre empresas SaaS.</td></tr>
        <tr><td><strong>Paso único en Meta (24–72h)</strong></td><td>Cuando Meta procesa los primeros eventos en <strong>Meta Events Manager → Orígenes de datos → tu Dataset → Configuración</strong>.</td><td>Elegir etapa objetivo del embudo (<code>QualifiedLead</code> o <code>Converted</code>) para habilitar <em>Clientes potenciales de conversión</em> y sumar <strong>+11 pts</strong>.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(20, 22)}
</section>

<!-- PAGE 21: 20 / PORTADAS AUTOMÁTICAS DE REELS Y MODAL ESTILO YOUTUBE STUDIO (v2.9) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">20 / PORTADAS AUTOMÁTICAS DE REELS Y MODAL ESTILO YOUTUBE STUDIO (v2.9)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Miniaturas de Video sin Fricción y Reproductor en Vivo con Selector de Fotogramas</h1>
    <p class="lead-p" style="margin-bottom:5px;">Los Reels y videos publicados desde <strong>Claude</strong>, <strong>ChatGPT</strong>, agentes MCP o el CRM se muestran siempre con portada real en <strong>Calendario (Tarjetas / Horas)</strong>, <strong>Lista</strong> y <strong>Eliminados</strong>. Si el agente IA no envía portada, Arias CRM extrae y guarda silenciosamente el primer fotograma JPG (~25 KB) en Supabase Storage.</p>

    <div class="diagram-wrap" style="margin:4px 0 7px 0;">
      <svg viewBox="0 0 680 112" width="100%" height="102" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arrV29" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>
        <rect x="6" y="16" width="144" height="78" rx="6" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="78" y="37" text-anchor="middle" font-size="9.0" font-weight="800" fill="#0f172a">1. Agente IA o CRM</text>
        <text x="78" y="52" text-anchor="middle" font-size="7.6" fill="#475569">Claude · ChatGPT · MCP</text>
        <text x="78" y="65" text-anchor="middle" font-size="7.6" fill="#475569">Envía video_file (.mp4)</text>
        <text x="78" y="78" text-anchor="middle" font-size="7.6" fill="#991B2B">thumbnail_url opcional</text>

        <line x1="150" y1="55" x2="178" y2="55" stroke="#475569" stroke-width="1.3" marker-end="url(#arrV29)"/>

        <rect x="182" y="16" width="154" height="78" rx="6" fill="#142136" stroke="#0f172a" stroke-width="1.2"/>
        <text x="259" y="37" text-anchor="middle" font-size="9.0" font-weight="800" fill="#ffffff">2. Motor Auto-Portada</text>
        <text x="259" y="52" text-anchor="middle" font-size="7.6" fill="#e2e8f0">Inspección MP4 9:16 (Reel)</text>
        <text x="259" y="65" text-anchor="middle" font-size="7.6" fill="#e2e8f0">Auto-captura JPG al abrir</text>
        <text x="259" y="78" text-anchor="middle" font-size="7.6" fill="#fca5a5">Persiste thumbnail_url</text>

        <line x1="336" y1="55" x2="364" y2="55" stroke="#475569" stroke-width="1.3" marker-end="url(#arrV29)"/>

        <rect x="368" y="10" width="146" height="40" rx="5" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.2"/>
        <text x="441" y="27" text-anchor="middle" font-size="8.4" font-weight="800" fill="#1d4ed8">Planning + Modal Studio</text>
        <text x="441" y="40" text-anchor="middle" font-size="7.4" fill="#1e3a8a">3 frames + Usar frame + Upload</text>

        <rect x="368" y="60" width="146" height="40" rx="5" fill="#ecfdf5" stroke="#059669" stroke-width="1.2"/>
        <text x="441" y="77" text-anchor="middle" font-size="8.4" font-weight="800" fill="#065f46">Publicación Multi-Red</text>
        <text x="441" y="90" text-anchor="middle" font-size="7.4" fill="#047857">IG cover_url + YT thumbnails/set</text>

        <path d="M 514 30 L 534 30 L 534 55 L 548 55" fill="none" stroke="#475569" stroke-width="1.3" marker-end="url(#arrV29)"/>
        <path d="M 514 80 L 534 80 L 534 55" fill="none" stroke="#475569" stroke-width="1.3"/>

        <rect x="552" y="16" width="122" height="78" rx="6" fill="#f8fafc" stroke="#991B2B" stroke-width="1.2"/>
        <text x="613" y="37" text-anchor="middle" font-size="8.8" font-weight="800" fill="#0f172a">Cero Imágenes Rotas</text>
        <text x="613" y="52" text-anchor="middle" font-size="7.5" fill="#475569">SocialMediaThumbnail</text>
        <text x="613" y="65" text-anchor="middle" font-size="7.5" fill="#475569">Badge ▶ REEL / VIDEO</text>
        <text x="613" y="78" text-anchor="middle" font-size="7.5" fill="#991B2B">Invariante 16 activo</text>
      </svg>
    </div>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">24 ·</span> Visualizar portadas de Reels en Tarjetas y elegir fotograma o portada en el Modal Studio</div>
    <p class="body-p" style="margin-bottom:4px;">En <strong>Calendario → Tarjetas</strong> (izquierda), todos los Reels (<code>EPISODIO 24, 26, 27, 29</code> y <code>jj</code>) muestran su portada nítida con insignia <strong>▶ REEL</strong> y el botón superior <strong>Conectar IA (MCP)</strong>. Al abrir cualquier Reel (derecha), el modal ofrece el selector <strong>Portada / Thumbnail</strong> estilo YouTube Studio (<em>Subir portada</em>, portada <em>Activa</em> y 3 fotogramas sugeridos) junto al reproductor <strong>9:16</strong> real y el botón <strong>Usar frame</strong>.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v29TarjetasReels}" alt="Calendario Tarjetas con portadas reales de Reels y badge REEL en producción" />
        <div class="callout-box" style="left:59.3%;top:13.3%;width:11.6%;height:4.2%;"><span class="callout-tag right">1. Conectar IA (MCP)</span></div>
        <div class="callout-box" style="left:54.1%;top:37.5%;width:40.2%;height:30.8%;"><span class="callout-tag bottom right">2. Portadas Reels + ▶ REEL</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v29ModalVideoThumb}" alt="Modal Editar publicación estilo YouTube Studio con 3 fotogramas y reproductor 9:16" />
        <div class="callout-box" style="left:15.4%;top:43.4%;width:36.8%;height:20.6%;"><span class="callout-tag">3. Portada + 3 fotogramas</span></div>
        <div class="callout-box" style="left:56.0%;top:29.4%;width:27.0%;height:50.4%;"><span class="callout-tag bottom right">4. Video 9:16 + Usar frame</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 24. Vista Tarjetas en producción con portadas auto-generadas de Reels (izquierda) y modal estilo YouTube Studio con reproductor 9:16 y captura de fotograma (derecha).</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Capas de Portadas (Thumbnails) y Sincronización Multi-Red</h3>
    <table class="inst" style="margin-bottom:0;font-size:8.7px;">
      <thead>
        <tr><th style="width:24%;">Capa / Modalidad</th><th style="width:39%;">Comportamiento automático en Arias CRM</th><th style="width:37%;">Destino al publicar en redes</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Auto-Portada (Cero fricción)</strong></td><td>Cuando Claude, ChatGPT o un agente MCP sube solo el <code>.mp4</code>, Planning extrae el primer frame en segundo plano y persiste <code>thumbnail_url</code> en Supabase Storage.</td><td>Elimina esperas y evita que los agentes de IA necesiten <em>ffmpeg</em>; acelera la carga futura a ~25 KB por tarjeta.</td></tr>
        <tr><td><strong>Modal YouTube Studio</strong></td><td>Al abrir el post, muestra 3 fotogramas sugeridos (<code>~12%</code>, <code>~48%</code>, <code>~80%</code>), permite subir imagen personalizada o pausar el video y pulsar <strong>Usar frame</strong>.</td><td>Guarda la portada elegida en <code>social_posts.thumbnail_url</code> con actualización inmediata en toda la suite.</td></tr>
        <tr><td><strong>Sync Instagram y YouTube</strong></td><td><code>publish-instagram</code> envía <code>cover_url</code> al contenedor Reels (con reintento seguro sin portada si Meta rechaza proporción); <code>publish-youtube</code> aplica <code>thumbnails/set</code>.</td><td>Portada consistente entre el calendario CRM, el perfil de Instagram Reels y YouTube Studio sin trabajo duplicado.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(21, 22)}
</section>

<!-- PAGE 22: 21 / CONECTOR UNIVERSAL MULTI-IA (CHATGPT · CLAUDE · MCP) Y LISTA DE REELS (v2.9) -->
<section class="page">
  <div>
    <div class="top-rule" style="margin-bottom:8px;">
      <span class="brand">ARIAS GROUP</span>
      <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
    </div>
    <div class="kicker">21 / CONECTOR UNIVERSAL MULTI-IA (CHATGPT · CLAUDE · MCP) Y LISTA DE REELS (v2.9)</div>
    <h1 class="sec-h1" style="font-size:17.5px;">Arquitectura SaaS para Múltiples Agentes IA y Auditoría Visual en Lista</h1>
    <p class="lead-p" style="margin-bottom:5px;">El mismo servidor MCP OAuth 2.1 (<code>https://www.ariascrm.com/mcp</code>) opera de forma nativa con <strong>ChatGPT Plus/Team</strong>, <strong>Claude (Web, Desktop y Cowork)</strong> y otros agentes MCP/API. El bridge detecta automáticamente el origen del cliente, valida videos MP4/MOV hasta 100 MB, previene duplicados por hash SHA-256 y etiqueta cada publicación en <strong>Tarjetas</strong> y <strong>Lista</strong>.</p>

    <div class="step-hdr" style="margin-top:2px;"><span class="num">25 ·</span> Conectar ChatGPT o Claude en 1 clic y auditar miniaturas de Reels en la pestaña Lista</div>
    <p class="body-p" style="margin-bottom:4px;">Pulsar <strong>Conectar IA (MCP)</strong> (izquierda) para copiar la URL oficial OAuth 2.1, revisar las guías rápidas para <strong>ChatGPT Plus / Team</strong>, <strong>Claude (Web / Desktop / Cowork)</strong> y <strong>Reels y Portadas Automáticas</strong>, y gestionar tokens de equipo. En <strong>Lista</strong> (derecha), cada fila de Reel exhibe su miniatura <code>48×48</code> con icono de reproducción, línea editorial y etiqueta de origen IA.</p>
    <div style="display:flex;gap:10px;align-items:flex-start;justify-content:center;margin:4px 0 3px 0;">
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v29ModalMultiIa}" alt="Modal Conector Universal de Agentes IA ChatGPT Claude MCP en producción" />
        <div class="callout-box" style="left:25.4%;top:29.8%;width:48.1%;height:4.6%;"><span class="callout-tag right">1. URL MCP OAuth 2.1</span></div>
        <div class="callout-box" style="left:25.4%;top:35.3%;width:48.1%;height:10.7%;"><span class="callout-tag bottom right">2. ChatGPT · Claude · Auto-Portadas</span></div>
      </div>
      <div class="shot-frame" style="width:49%;margin:0;">
        <img src="${v29ListaReels}" alt="Pestaña Lista con miniaturas 48x48 de Reels, icono play y etiquetas de origen IA" />
        <div class="callout-box" style="left:31.1%;top:35.6%;width:4.4%;height:56.8%;"><span class="callout-tag">3. Miniaturas ▶ Reels</span></div>
        <div class="callout-box" style="left:44.8%;top:35.9%;width:4.8%;height:42.8%;"><span class="callout-tag" style="left:calc(100% + 4px);top:0;">4. Origen IA</span></div>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;margin-bottom:5px;">Figura 25. Conector Universal Multi-IA con guía OAuth 2.1 para ChatGPT y Claude (izquierda) y pestaña Lista con miniaturas nítidas de Reels y etiquetas de origen (derecha).</div>

    <h3 class="sub-h" style="margin:4px 0 4px 0;">Contrato Técnico Multi-IA y Blindaje Cero Regresiones (Invariante 16)</h3>
    <table class="inst" style="margin-bottom:0;font-size:8.7px;">
      <thead>
        <tr><th style="width:24%;">Capacidad SaaS</th><th style="width:39%;">Especificación en <code>arias-social-bridge</code> y UI</th><th style="width:37%;">Control de calidad y seguridad</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Detección Multi-IA</strong></td><td><code>detectAiSource</code> clasifica automáticamente <code>Claude</code>, <code>ChatGPT</code>, <code>IA · MCP</code>, <code>API</code> o <code>CRM</code> vía parámetro <code>source</code>, <code>User-Agent</code> y etiqueta de token OAuth.</td><td>Cada cliente SaaS identifica qué agente produjo cada publicación en Tarjetas y Lista sin mezclar datos entre empresas.</td></tr>
        <tr><td><strong>Contrato Reels + Portada</strong></td><td>Acepta <code>video_file</code> / <code>video_url</code> (MP4/MOV hasta 100 MB, 9:16 ≤90 s → <code>reel</code>) y campos opcionales <code>thumbnail_url</code> / <code>cover_url</code> / <code>thumbnail_base64</code>.</td><td>Verifica <em>magic bytes</em> binarios, inspecciona duración y dimensiones MP4 y bloquea duplicados (<code>HTTP 409</code>) por SHA-256.</td></tr>
        <tr><td><strong>Renderizado Blindado</strong></td><td><code>SocialMediaThumbnail</code> unifica Tarjetas, Horas, Lista, Eliminados y Compositor; fallback visual elegante si un archivo externo falla.</td><td><strong>Invariante 16</strong> en <code>npm run verify:all</code> prohíbe etiquetas <code>&lt;img src=&#123;p.content_url&#125;&gt;</code> sin clasificar video/Reel (320 tests verdes).</td></tr>
      </tbody>
    </table>
    <div class="privacy-title" style="margin-top:6px;">Cláusula de privacidad y uso interno</div>
    <p class="body-p" style="margin-bottom:0;font-size:8.6px;color:#475569;">Documento de uso exclusivo de Arias Group y administradores SaaS autorizados. Todos los datos personales enviados a Meta CAPI (<code>em</code>, <code>ph</code>) se transmiten exclusivamente cifrados en SHA-256 y las sesiones OAuth 2.1 MCP (ChatGPT, Claude y clientes autorizados) operan con aislamiento estricto por <code>company_id</code> y revocación inmediata por token.</p>
  </div>
  ${ftr(22, 22)}
</section>

</body>
</html>`;

fs.writeFileSync(TMP_HTML, html, 'utf8');
const chromePath = resolveChromePath();
execFileSync(
  chromePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--print-to-pdf=${OUT_PDF}`,
    '--no-pdf-header-footer',
    pathToFileURL(TMP_HTML).href,
  ],
  { stdio: 'inherit' },
);
try { fs.unlinkSync(TMP_HTML); } catch {}
console.log('PDF Planning generado:', OUT_PDF);
