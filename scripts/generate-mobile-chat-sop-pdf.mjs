import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const SCRATCH_SHOTS =
  'C:/Users/jaria/.gemini/antigravity/brain/f6e136e3-8fd0-4b66-a458-78558685f5ef/scratch/screenshots';
const ANTIBAN_SHOTS =
  'C:/Users/jaria/.gemini/antigravity/brain/18d31319-6008-443a-b629-920f8269d595/scratch/screenshots_antiban';
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Chat_WhatsApp_Movil_Nativo_Arias_CRM.pdf');
const TMP_HTML = path.join(
  'C:/Users/jaria/.gemini/antigravity/brain/18d31319-6008-443a-b629-920f8269d595/scratch',
  'sop_mobile_chat.html',
);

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

function loadShot(name, baseDir = SCRATCH_SHOTS) {
  const full = path.join(baseDir, name);
  const ext = path.extname(name).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

const sLista = loadShot('mobile_chat_lista.png');
const sAbierto = loadShot('mobile_chat_abierto.png');
const sAccionesMsg = loadShot('mobile_chat_acciones_mensaje.png');
const sMenu = loadShot('mobile_chat_menu_acciones.png');
const sAlertas = loadShot('mobile_chat_alertas_centrado.png');
const sFiltros = loadShot('mobile_chat_filtros.png');
const sBridgeQr = loadShot('bridge_modal_qr_pairing.png');
const sNoEnviados = loadShot('chat_no_enviados_reenviar.png');
const sNuevoProspecto = loadShot('mobile_nuevo_prospecto.png');
const sNuevaCotizacion = loadShot('mobile_nueva_cotizacion.png');
const sAntiBanModal = loadShot('reactivation_modal_blocked_1440.png', ANTIBAN_SHOTS);

const hdr = () => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">SOP-COM-2026-04 | Uso interno</span>
  </div>`;

const ftr = (page, total) => `
  <div class="footer-rule">
    <span>Comercial &amp; Soporte Técnico / Versión 2.1 · Documentación operativa</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const TOTAL_PAGES = 10;

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>SOP Chat WhatsApp Móvil Nativo — Arias CRM</title>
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
    margin-bottom: 18px;
  }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: #111827; }
  .doc-code { font-size: 9.5px; color: #475569; font-weight: 500; }
  .kicker {
    font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 5px;
  }
  .cover-title {
    font-size: 27px; font-weight: 800; color: #0f172a; line-height: 1.12; letter-spacing: -0.02em;
    margin-bottom: 10px;
  }
  .cover-sub { font-size: 13px; color: #334155; font-weight: 500; margin-bottom: 22px; line-height: 1.4; }
  h1.sec-h1 { font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 5px; }
  p.lead-p { font-size: 10.3px; color: #475569; line-height: 1.48; margin-bottom: 12px; }
  p.body-p { font-size: 9.7px; color: #1f2937; line-height: 1.48; margin-bottom: 8px; }
  h3.sub-h { font-size: 11.2px; font-weight: 800; color: #0f172a; margin: 10px 0 6px 0; }
  .step-hdr { font-size: 10.3px; font-weight: 800; color: #0f172a; margin: 6px 0 4px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 9.2px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 7px 10px;
    font-size: 8.8px; font-weight: 700;
  }
  table.inst td {
    padding: 6.5px 10px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.38;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 9.6px; }
  .kv-table td { padding: 7px 10px; border-bottom: 1px solid #cbd5e1; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 34%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; }
  .alert-box {
    background: #fef2f2;
    border-left: 3px solid #991B2B;
    padding: 9px 12px;
    margin: 8px 0 12px 0;
    font-size: 9.5px;
    color: #1f2937;
    line-height: 1.45;
  }
  .info-box {
    background: #f8fafc;
    border-left: 3px solid #142136;
    padding: 8px 11px;
    margin: 8px 0;
    font-size: 9.3px;
    color: #1f2937;
    line-height: 1.42;
  }
  .two-phones {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 22px;
    margin-top: 8px;
  }
  .phone-col {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .phone-frame {
    position: relative;
    width: 226px;
    border: 1.5px solid #cbd5e1;
    border-radius: 14px;
    overflow: visible;
    background: #ffffff;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08);
    padding: 4px;
    margin-top: 12px;
  }
  .phone-frame img {
    width: 100%;
    height: auto;
    display: block;
    border-radius: 10px;
  }
  .callout-box {
    position: absolute;
    border: 2.2px solid #B91C1C;
    border-radius: 4px;
    background: rgba(185, 28, 28, 0.05);
    pointer-events: none;
    z-index: 2;
  }
  .callout-tag {
    position: absolute;
    top: -15px;
    left: -1px;
    background: #991B2B;
    color: #ffffff;
    font-size: 7.3px;
    font-weight: 800;
    padding: 2px 6px;
    line-height: 1.15;
    border-radius: 2px;
    white-space: nowrap;
  }
  .callout-tag.bottom {
    top: auto;
    bottom: -15px;
  }
  .callout-tag.right {
    left: auto;
    right: -1px;
  }
  .fig-cap {
    font-size: 8.4px;
    color: #64748b;
    margin-top: 16px;
    line-height: 1.38;
    text-align: center;
    padding: 0 6px;
  }
  .rules-list { list-style: none; margin: 6px 0 8px 0; }
  .rules-list li { font-size: 9.4px; color: #1f2937; margin-bottom: 4.5px; line-height: 1.42; }
  .rules-list li strong { color: #0f172a; }
  .privacy-title { font-size: 10px; font-weight: 800; color: #0f172a; margin-top: 8px; margin-bottom: 4px; }
  .footer-rule {
    border-top: 1px solid #cbd5e1;
    padding-top: 7px;
    display: flex;
    justify-content: space-between;
    font-size: 8.5px;
    color: #64748b;
  }
  code { font-family: Consolas, monospace; font-size: 8.8px; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; color: #0f172a; }
</style>
</head>
<body>

<!-- PAGE 1: PORTADA & CONTROL DOCUMENTAL -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top: 8px;">
      <div class="kicker">MÓDULO COMERCIAL &amp; SOPORTE / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <h1 class="cover-title">Chat WhatsApp Móvil Nativo<br/>y Retiro de Inbox Antiguo</h1>
      <p class="cover-sub">Unificación en <code>/support/chat</code>, experiencia móvil limpia de pantalla completa (<code>390×844</code>), íconos 100% vectoriales y acciones contextuales por mensaje (Responder, Editar y Borrar).</p>

      <div class="kicker" style="margin-top: 4px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-04</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">2.1 · Desplegado en producción (ariascrm.com)</td></tr>
        <tr><td class="kv-key">Fecha de vigencia</td><td class="kv-val">30 de noviembre de 2026 (v2.1: Semáforo Anti-Ban Unificado 8/h Equipo + 4/h IA con hora exacta de desbloqueo, pausa aleatoria 45–75s, variación natural de texto y monitor en Calificador IA)</td></tr>
        <tr><td class="kv-key">Áreas usuarias</td><td class="kv-val">Equipo Comercial (Diana, Patricia, Grecia), Soporte Técnico y Dirección</td></tr>
        <tr><td class="kv-key">Alcance técnico</td><td class="kv-val">Chat Móvil Nativo, Anti-Desconexión Evolution (+503 7971-8911), Semáforo Anti-Ban Unificado y Gate CI Cero Regresiones</td></tr>
      </table>

      <h3 class="sub-h">Criterio de diseño por dispositivo (Producto)</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:28%;">Dispositivo</th><th style="width:72%;">Objetivo operativo y alcance de herramientas</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Teléfono Móvil (&lt; 768 px)</strong></td><td>Responder mensajes rápido en la calle con pantalla limpia, teclado sin obstrucciones, menú <code>⋮</code> de 3 acciones esenciales (<em>Cambiar estado</em>, <em>Crear Ticket</em>, <em>Atendido/Llamar</em>) y gestión directa por mensaje (<em>Responder · Editar · Borrar</em>).</td></tr>
          <tr><td><strong>Tablet / Laptop / Desktop (&gt;= 768 px)</strong></td><td>Operación completa sin recortes: <em>Cotizador Pro</em>, <em>Diagnóstico HUD</em>, <em>Agendar Google Meet</em>, <em>Configuración IA</em>, <em>Control/Pulso</em>, <em>Accesos por rol</em>, filtros multi-estado y panel derecho de tickets.</td></tr>
          <tr><td><strong>Ruta retirada (/marketing/chat)</strong></td><td>El antiguo <em>Inbox Centralizado</em> fue retirado del menú lateral y de la barra móvil; cualquier marcador o enlace previo redirige automáticamente a <code>/support/chat</code>.</td></tr>
        </tbody>
      </table>

      <div class="privacy-title">Uso interno y confidencialidad</div>
      <p class="body-p" style="color:#475569;">Documento operativo interno de Arias Group. Todas las capturas incluidas corresponden a pantallas reales en producción (<code>390×844</code> sobre <code>ariascrm.com</code>) sin alteración de datos ni exposición externa.</p>
    </div>
  </div>
  ${ftr(1, TOTAL_PAGES)}
</section>

<!-- PAGE 2: ARQUITECTURA & RETIRO DE CHAT VIEJO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / ARQUITECTURA DE NAVEGACIÓN Y RESPONSIVIDAD</div>
    <h1 class="sec-h1">Un solo Chat WhatsApp y separación Móvil vs. Desktop</h1>
    <p class="lead-p">Eliminamos la duplicidad del menú “Mensajes” y evitamos sobrecargar la pantalla del teléfono con botones de escritorio.</p>

    <div class="alert-box">
      <strong>Cambio de ruta unificada:</strong> El botón <strong>Chat</strong> de la barra inferior móvil (<code>MobileNav</code>) y el menú lateral (<code>Sidebar</code>) ahora abren directamente <code>/support/chat</code>. Visitar <code>/marketing/chat</code> redirige de forma automática sin pantallas intermedias.
    </div>

    <!-- Clean Inline SVG Architecture Diagram -->
    <div style="margin: 10px 0 14px 0;">
      <svg viewBox="0 0 720 198" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
          </marker>
        </defs>
        <!-- Node 1: Entry -->
        <rect x="8" y="64" width="146" height="66" rx="8" fill="#f8fafc" stroke="#142136" stroke-width="1.6"/>
        <text x="81" y="88" text-anchor="middle" font-size="10.5" font-weight="800" fill="#0f172a">Acceso Chat CRM</text>
        <text x="81" y="104" text-anchor="middle" font-size="9" fill="#475569">/support/chat único</text>
        <text x="81" y="118" text-anchor="middle" font-size="8.5" font-weight="700" fill="#991B2B">(retira /marketing/chat)</text>

        <!-- Arrows to Mobile and Desktop -->
        <path d="M 154 84 L 222 46" fill="none" stroke="#475569" stroke-width="1.6" marker-end="url(#arr)"/>
        <path d="M 154 110 L 222 146" fill="none" stroke="#475569" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Mobile Branch -->
        <rect x="226" y="12" width="218" height="72" rx="8" fill="#EEF0FF" stroke="#4F46E5" stroke-width="1.6"/>
        <text x="335" y="33" text-anchor="middle" font-size="10.5" font-weight="800" fill="#312E81">Móvil (&lt; 768 px)</text>
        <text x="335" y="49" text-anchor="middle" font-size="9" fill="#1e293b">1. Leads 3 pasos: Nuevos → Proceso → Renov.</text>
        <text x="335" y="63" text-anchor="middle" font-size="9" fill="#1e293b">2. Dock iOS 26 Liquid Glass esmerilado</text>
        <text x="335" y="77" text-anchor="middle" font-size="8.5" font-weight="700" fill="#4338CA">Cola unificada Sin responder + Dueño</text>

        <path d="M 444 48 L 494 48" fill="none" stroke="#475569" stroke-width="1.6" marker-end="url(#arr)"/>

        <rect x="498" y="12" width="214" height="72" rx="8" fill="#ffffff" stroke="#991B2B" stroke-width="1.6"/>
        <text x="605" y="33" text-anchor="middle" font-size="10.5" font-weight="800" fill="#991B2B">Acciones Móvil (Vector)</text>
        <text x="605" y="49" text-anchor="middle" font-size="9" fill="#1f2937">• Burbuja: Responder · Editar · Borrar</text>
        <text x="605" y="63" text-anchor="middle" font-size="9" fill="#1f2937">• Botón + : Archivo · Plantilla · Nota</text>
        <text x="605" y="77" text-anchor="middle" font-size="9" fill="#1f2937">• Menú ⋮ : Estado · Ticket · Llamar</text>

        <!-- Desktop Branch -->
        <rect x="226" y="112" width="486" height="72" rx="8" fill="#f8fafc" stroke="#142136" stroke-width="1.6"/>
        <text x="469" y="133" text-anchor="middle" font-size="10.5" font-weight="800" fill="#0f172a">Desktop / Laptop / Tablet (&gt;= 768 px) — Suite Completa</text>
        <text x="469" y="150" text-anchor="middle" font-size="9.2" fill="#334155">Mantiene 100% de herramientas avanzadas: Control/Pulso, Accesos por rol, Configuración IA,</text>
        <text x="469" y="165" text-anchor="middle" font-size="9.2" fill="#334155">Cotizador Pro, Diagnóstico HUD (7 preguntas), Agendar Google Meet y Panel derecho de Tickets.</text>
      </svg>
    </div>

    <h3 class="sub-h">Comportamiento técnico para evitar que el teclado tape la conversación</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:30%;">Mecanismo</th><th style="width:70%;">Beneficio directo para el usuario en celular</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Flujo Leads en 3 pasos (v1.7)</strong></td><td>Separa la bandeja <strong>Leads</strong> en <strong>Nuevos</strong> (con badge <code>Nuevo · Hoy</code> y franja discreta <code>Por tomar</code>), <strong>En proceso</strong> (<code>En seguimiento</code> / <code>Demo</code>) y <strong>Renovaciones</strong> (<code>Cliente · Renov.</code> sin mezclarlos con prospectos nuevos).</td></tr>
        <tr><td><strong>Cola unificada <code>Sin responder</code> + Dock Liquid Glass</strong></td><td><code>Sin responder</code> primero en móvil/desktop sincronizado 1:1 con el título; chip de bandeja activa (<code>Leads ×</code>) siempre visible y barra inferior <strong>iOS 26 Liquid Glass</strong> blanco esmerilado suave (<code>36%–54%</code>, <code>blur(6px)</code>).</td></tr>
        <tr><td><strong>Tarjetas móviles 3 líneas con dueño</strong></td><td>Línea 1: Nombre completo + hora; Línea 2: Vista previa + estado (<em>Sin abrir</em>, <em>Sin responder</em>, <em>👁 Visto</em>); Línea 3: etapa pastel (<code>Nuevo · Hoy</code>), dueño corto (<em>Diana</em> / <em>Patricia</em> / <em>Sin asignar</em>) e indicador IA.</td></tr>
        <tr><td><strong>Scroll nativo (<code>window</code>) + Bottom Sheet iOS (v1.8)</strong></td><td>Cabecera fija translúcida (<code>60px</code>), modales centradas (<em>Alertas</em>) y <strong>Bottom Sheet estilo iOS</strong> (<code>85dvh</code>) para <em>Filtros</em> con período (<code>Hoy · Semana · Mes</code>), multi-selección de bandejas y botón inferior fijo.</td></tr>
        <tr><td><strong>Estándar 100% SVG vectorial</strong></td><td>Todos los botones, barra flotante, indicadores de IA y acciones de burbuja usan vectores nítidos (cero emojis).</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(2, TOTAL_PAGES)}
</section>

<!-- PAGE 3: VISTA LISTA & VISTA CHAT PANTALLA COMPLETA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / OPERACIÓN EN CELULAR · LISTA Y CONVERSACIÓN</div>
    <h1 class="sec-h1">Pantallas limpias: entrar a Chats y responder con aire visual</h1>
    <p class="lead-p">Capturas reales de producción en formato móvil (<code>390×844</code>) mostrando el orden visual desde la bandeja hasta la conversación activa.</p>

    <div class="two-phones">
      <!-- Column 1: List View -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">01 ·</span> Flujo Leads en 3 pasos y Dock Liquid Glass</div>
        <div class="phone-frame" style="margin-top: 20px;">
          <img src="${sLista}" alt="Lista de Chat WhatsApp en móvil con flujo 3 pasos y Liquid Glass" />
          <div class="callout-box" style="left:1.5%;top:0.2%;width:97%;height:6.2%;"><span class="callout-tag">1. Cabecera Liquid Glass + Alertas</span></div>
          <div class="callout-box" style="left:1.5%;top:14.4%;width:97%;height:16.8%;"><span class="callout-tag" style="top:auto;bottom:-14px;left:45%;">2. Flujo 3 pasos + Por tomar</span></div>
          <div class="callout-box" style="left:1.5%;top:32.2%;width:97%;height:12.6%;"><span class="callout-tag" style="top:auto;bottom:-14px;left:45%;">3. Nuevo · Hoy + Dueño + IA</span></div>
          <div class="callout-box" style="left:1.5%;top:90.2%;width:97%;height:8.4%;"><span class="callout-tag bottom">4. Dock iOS 26 Liquid Glass esmerilado</span></div>
        </div>
        <div class="fig-cap" style="margin-top:20px;"><strong>Figura 1.</strong> Bandeja <strong>Leads</strong> ordenada (<code>Nuevos</code> → <code>En proceso</code> → <code>Renovaciones</code>), dueño visible (<em>Patricia</em> / <em>Diana</em>) y dock Liquid Glass.</div>
      </div>

      <!-- Column 2: Active Chat -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">02 ·</span> Chat pantalla completa con barras fijas</div>
        <div class="phone-frame" style="margin-top: 20px;">
          <img src="${sAbierto}" alt="Conversación abierta en pantalla completa móvil" />
          <div class="callout-box" style="left:1.5%;top:0.4%;width:97%;height:6.8%;"><span class="callout-tag">1. Barra fija 60px: ‹ Chats · Nombre · ⋮</span></div>
          <div class="callout-box" style="left:1.5%;top:92.5%;width:97%;height:7.0%;"><span class="callout-tag">2. Compositor fijo + y botones 44px</span></div>
        </div>
        <div class="fig-cap"><strong>Figura 2.</strong> Incluso en hilos largos, la cabecera arriba y el campo abajo permanecen fijos al deslizar para leer historial.</div>
      </div>
    </div>
  </div>
  ${ftr(3, TOTAL_PAGES)}
</section>

<!-- PAGE 4: RESPONDER / EDITAR / BORRAR + MENÚ ⋮ MÓVIL -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / ACCIONES POR MENSAJE Y MENÚ RÁPIDO ⋮</div>
    <h1 class="sec-h1">Responder, editar (lápiz), borrar y cambiar estado en 1 toque</h1>
    <p class="lead-p">Las burbujas permanecen limpias todo el tiempo; las opciones aparecen solo cuando el usuario toca un mensaje o el botón superior <code>⋮</code>.</p>

    <div class="two-phones">
      <!-- Column 1: Message Contextual Pill -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">03 ·</span> Tocar un mensaje para Responder, Editar o Borrar</div>
        <div class="phone-frame">
          <img src="${sAccionesMsg}" alt="Menú contextual Responder, Editar y Borrar sobre burbuja" />
          <div class="callout-box" style="left:16.5%;top:57.2%;width:82%;height:24.2%;"><span class="callout-tag">1. Píldora flotante 100% vectorial</span></div>
        </div>
        <div class="fig-cap"><strong>Figura 3.</strong> Toca cualquier burbuja para citar (<em>Responder</em>) o, en mensajes propios, abrir edición con <em>lápiz</em> o <em>Borrar</em> del chat.</div>
      </div>

      <!-- Column 2: MoreVertical Action Sheet -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">04 ·</span> Menú superior ⋮ (solo acciones móviles)</div>
        <div class="phone-frame">
          <img src="${sMenu}" alt="Menú inferior móvil de acciones esenciales" />
          <div class="callout-box" style="left:1.5%;top:48.5%;width:97%;height:50.8%;"><span class="callout-tag">1. Estado · Ticket · Atendido · Llamar</span></div>
        </div>
        <div class="fig-cap"><strong>Figura 4.</strong> Al tocar <code>⋮</code> se despliega la hoja inferior limpia con estados, tickets y llamada directa más aviso para herramientas de escritorio.</div>
      </div>
    </div>

    <div class="info-box" style="margin-top: 10px;">
      <strong>Recordatorio operativo para el equipo:</strong>
      <ul class="rules-list" style="margin-bottom:0;">
        <li><strong>En mensajes recibidos del cliente:</strong> al tocar la burbuja verás el botón <em>Responder</em>, que inserta la cita compacta sobre el campo de escritura.</li>
        <li><strong>En mensajes enviados por el equipo:</strong> además de <em>Responder</em>, puedes pulsar <em>Editar</em> (lápiz para corregir en el historial o reenviar por WhatsApp) o <em>Borrar</em>.</li>
        <li><strong>Cotizaciones, Diagnóstico, Google Meet y Config IA:</strong> continúan disponibles con vista completa en Laptop, Desktop o Tablet.</li>
      </ul>
    </div>
  </div>
  ${ftr(4, TOTAL_PAGES)}
</section>

<!-- PAGE 5: ALERTAS CENTRADA & BOTTOM SHEET iOS DE FILTROS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">04 / PANELES EN MÓVIL · ALERTAS Y BOTTOM SHEET iOS (FILTROS)</div>
    <h1 class="sec-h1">Alertas centradas y Filtros Bottom Sheet estilo iOS Apple</h1>
    <p class="lead-p"><em>Alertas</em> abre centrado para abrir chats urgentes sin recortes, y <strong>Filtros</strong> sube desde abajo como hoja iOS (<code>85dvh</code>) con selector de <strong>Período</strong> (<code>Todo · Hoy · Semana · Mes</code>) y multi-selección de bandejas.</p>

    <div class="two-phones">
      <!-- Column 1: Centered Alerts Modal -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">05 ·</span> Centro de Alertas WhatsApp</div>
        <div class="phone-frame" style="margin-top: 16px;">
          <img src="${sAlertas}" alt="Modal Centro de Alertas WhatsApp centrada en móvil" />
          <div class="callout-box" style="left:2.4%;top:7.6%;width:92.2%;height:83.5%;"><span class="callout-tag">1. Centrada + nombres completos (15.5px)</span></div>
        </div>
        <div class="fig-cap"><strong>Figura 5.</strong> Al tocar cualquier alerta abre directo la conversación en modo móvil completo.</div>
      </div>

      <!-- Column 2: iOS Apple Bottom Sheet Filters -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">06 ·</span> Bottom Sheet iOS · Filtros (Refinar)</div>
        <div class="phone-frame" style="margin-top: 16px;">
          <img src="${sFiltros}" alt="Bottom Sheet iOS Refinar conversaciones en móvil" />
          <div class="callout-box" style="left:1.5%;top:14.2%;width:97.0%;height:84.8%;"><span class="callout-tag">2. Sheet iOS · Período + Multi-bandeja</span></div>
        </div>
        <div class="fig-cap"><strong>Figura 6.</strong> Hoja inferior iOS más alta (<code>85dvh</code>) con filtro <strong>Hoy / Semana / Mes</strong>, varias bandejas a la vez y botón fijo inferior.</div>
      </div>
    </div>

    <div class="info-box" style="margin-top: 10px;">
      <strong>Checklist de calidad verificado en producción (<code>ariascrm.com/support/chat</code>):</strong>
      <ul class="rules-list" style="margin-bottom:0; margin-top:4px;">
        <li><strong>Móvil (<code>390×844</code>):</strong> Bottom Sheet iOS en <em>Filtros</em> (Período + multi-selección de bandejas), lista de 3 líneas sin contradicción <code>Hoy/Ayer</code> y <strong>0 errores de consola</strong>.</li>
        <li><strong>Desktop (<code>1440×900</code>):</strong> conserva sus filas compactas de 2 líneas, 3 columnas, selector <code>Período</code> en <em>Filtros</em> y suite comercial/IA intacta con <strong>0 errores de consola</strong>.</li>
      </ul>
    </div>
  </div>
  ${ftr(5, TOTAL_PAGES)}
</section>

<!-- PAGE 6: PROTECCIÓN ANTI-BAN Y RECONEXIÓN / QR DESDE ENGRANAJE ⚙️ -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">05 / PROTECCIÓN ANTI-BAN Y RECONEXIÓN WHATSAPP</div>
    <h1 class="sec-h1">Escudo Anti-Ban, visor QR con vigencia (55s) y código 8 dígitos</h1>
    <p class="lead-p">Para proteger el número <code>+503 7971-8911</code> y evitar escaneos sobre códigos QR expirados, el modal <strong>⚙️ Estado de la conexión WhatsApp</strong> muestra un contador en vivo, alerta si el puente VPS está sin señal y un código de 8 dígitos copiable.</p>

    <div style="display:flex; flex-direction:column; align-items:center; margin: 2px 0 8px 0;">
      <div class="phone-frame" style="width: 82%; margin-top: 6px; border-radius: 10px;">
        <img src="${sBridgeQr}" alt="Modal Estado de conexión WhatsApp con contador QR y código de 8 dígitos" style="border-radius: 6px;" />
        <div class="callout-box" style="left:96.0%;top:1.0%;width:2.8%;height:4.5%;"><span class="callout-tag bottom right">1. Engranaje ⚙️</span></div>
        <div class="callout-box" style="left:35.8%;top:45.8%;width:28.0%;height:31.2%;"><span class="callout-tag right">2. QR vivo + Contador 55s</span></div>
        <div class="callout-box" style="left:35.8%;top:78.2%;width:28.0%;height:16.5%;"><span class="callout-tag bottom">3. Código 8 dígitos + Copiar</span></div>
      </div>
      <div class="fig-cap" style="margin-top: 16px;"><strong>Figura 7.</strong> Visor en producción (<code>ariascrm.com/support/chat</code>): contador regresivo de vigencia (<code>Válido Xs</code>), ocultado automático al vencer (0s) y vinculación alterna por número de teléfono con código de 8 dígitos.</div>
    </div>

    <table class="inst" style="margin-bottom: 8px;">
      <thead>
        <tr><th style="width:32%;">Control / Regla</th><th style="width:68%;">Comportamiento automático en Producción</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Límites Anti-Ban en servidor</strong></td><td>Presupuesto unificado v2.1: <strong>8 reactivaciones/hora · 20/día</strong> para Equipo + <strong>4/hora · 20/día</strong> reservados para IA (máx. 12/h · 40/día frío), pausa aleatoria <strong>45–75s</strong>, horario seguro <strong>8:00 a. m. – 6:00 p. m. SV</strong> y bloqueo con hora exacta (<code>HTTP 429</code> / <code>503</code>).</td></tr>
        <tr><td><strong>Visor QR 55s + Código 8 dígitos</strong></td><td>El QR se entrega sin retraso artificial y caduca visualmente a los <strong>55s</strong> (evita escanear capturas viejas). Incluye <strong>Código de vinculación</strong> para <em>Vincular con el número de teléfono</em>.</td></tr>
        <tr><td><strong>Alerta Puente Evolution (⚙️)</strong></td><td>Si el puente lleva &gt;2 min <em>Sin señal</em>, avisa antes de generar QR para reiniciar el servicio en VPS antes de vincular.</td></tr>
      </tbody>
    </table>

    <div class="alert-box" style="margin: 2px 0 0 0;">
      <strong>Regla de oro al vincular (+503 7971-8911):</strong> Nunca enviar captura del QR por WhatsApp (expira en ~45s). Quien tenga el celular debe abrir el CRM en su propia pantalla, verificar <em>Servidor Evolution: En línea</em>, pulsar <strong>Reconectar / Generar QR</strong> y escanear antes de 45s (o ingresar el código de 8 dígitos).
    </div>
  </div>
  ${ftr(6, TOTAL_PAGES)}
</section>

<!-- PAGE 7: RECUPERACIÓN DE ENVÍOS FALLIDOS Y TRAZABILIDAD IA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">06 / RECUPERACIÓN DE ENVÍOS FALLIDOS Y TRAZABILIDAD IA</div>
    <h1 class="sec-h1">Filtro “No enviados (N)” y reenvío 1-clic sin pausar la IA</h1>
    <p class="lead-p">Cuando WhatsApp sufre una caída temporal (ej. código <code>401</code>), los mensajes del Calificador IA o del equipo quedan trazados con <code>▲ No enviado</code>. El sistema permite ubicarlos y reencolarlos en segundos sin duplicar burbujas ni apagar la IA.</p>

    <div style="display:flex; flex-direction:column; align-items:center; margin: 2px 0 8px 0;">
      <div class="phone-frame" style="width: 84%; margin-top: 6px; border-radius: 10px;">
        <img src="${sNoEnviados}" alt="Filtro No enviados y botón Reenviar en burbuja del Calificador IA" style="border-radius: 6px;" />
        <div class="callout-box" style="left:16.0%;top:21.1%;width:7.7%;height:3.1%;"><span class="callout-tag" style="top:1px;left:calc(100% + 4px);">1. Filtro No enviados (N)</span></div>
        <div class="callout-box" style="left:16.0%;top:25.4%;width:24.7%;height:5.5%;"><span class="callout-tag" style="top:6px;left:calc(100% + 4px);">2. Reenviar todos (20s)</span></div>
        <div class="callout-box" style="left:91.3%;top:44.3%;width:5.8%;height:2.8%;"><span class="callout-tag bottom right">3. Reenviar 1-clic (sin pausar IA)</span></div>
      </div>
      <div class="fig-cap" style="margin-top: 16px;"><strong>Figura 8.</strong> Bandeja filtrada por <code>No enviados (3)</code>: muestra el badge rojo por conversación, barra de reenvío masivo espaciado (20s) y botón directo <em>↻ Reenviar</em> en cada burbuja fallida.</div>
    </div>

    <table class="inst" style="margin-bottom: 8px;">
      <thead>
        <tr><th style="width:30%;">Mecanismo</th><th style="width:70%;">Regla operativa y trazabilidad garantizada</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Filtro global <code>No enviados (N)</code></strong></td><td>Detecta envíos recuperables con error de las últimas <strong>72h</strong> (excluye números sin WhatsApp <code>exists:false</code>) en desktop y móvil.</td></tr>
        <tr><td><strong>Botón <code>↻ Reenviar</code> (burbuja)</strong></td><td>Reencola el <strong>mismo registro</strong> en <code>whatsapp_outbox</code> (<code>error → pending</code>): <strong>no duplica burbujas</strong>, <strong>no pausa el Calificador IA</strong> y actualiza a <code>✓✓</code> al entregarse.</td></tr>
        <tr><td><strong>Reenvío en lote (pausa 20s)</strong></td><td>Al activar el filtro, permite reenviar todos con pausa automática de <strong>20s</strong> entre mensajes, botón <em>Detener</em> y bloqueo si la sesión está desconectada (<code>HTTP 503</code>).</td></tr>
      </tbody>
    </table>

    <div class="info-box" style="margin: 2px 0 0 0;">
      <strong>Protocolo tras reconectar WhatsApp:</strong> Abrir el filtro <strong>No enviados (N)</strong> en horario laboral (8:00 AM – 6:00 PM) y pulsar <strong>Reenviar todos (20s)</strong> o <strong>↻ Reenviar</strong> en cada lead nuevo para no perder ningún prospecto ni cortar el flujo autónomo del Calificador IA.
    </div>
  </div>
  ${ftr(7, TOTAL_PAGES)}
</section>

<!-- PAGE 8: FLUJOS RÁPIDOS + NUEVO EN IPHONE 16 (393×852) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">07 / FLUJOS RÁPIDOS + NUEVO EN IPHONE 16 (393×852)</div>
    <h1 class="sec-h1">Nuevo Prospecto y Nueva Cotización sin traslapes en botones inferiores</h1>
    <p class="lead-p">Al usar <strong>+ Nuevo</strong> en iPhone (<code>393×852</code>), los formularios enfocan la pantalla completa (<code>MobileNav</code> se oculta temporalmente) y agregan amplio margen inferior de scroll para operar <strong>Crear Prospecto</strong> y <strong>Siguiente</strong> sin obstrucciones.</p>

    <div class="two-phones">
      <!-- Column 1: Nuevo Prospecto -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">07 ·</span> + Nuevo → Nuevo Prospecto</div>
        <div class="phone-frame" style="margin-top: 16px;">
          <img src="${sNuevoProspecto}" alt="Modal Nuevo Prospecto en iPhone 16 sin barra flotante encima" />
          <div class="callout-box" style="left:3.5%;top:92.0%;width:93.0%;height:6.4%;"><span class="callout-tag">1. Botón CREAR PROSPECTO 100% libre</span></div>
        </div>
        <div class="fig-cap"><strong>Figura 9.</strong> Portal en <code>100dvh</code> con espacio extra bajo <em>Notas de acción</em> y barra dock oculta hasta cerrar.</div>
      </div>

      <!-- Column 2: Nueva Cotización -->
      <div class="phone-col">
        <div class="step-hdr" style="text-align:center;"><span class="num">08 ·</span> + Nuevo → Nueva Cotización</div>
        <div class="phone-frame" style="margin-top: 16px;">
          <img src="${sNuevaCotizacion}" alt="Asistente Nueva Cotización en iPhone 16 con botón Siguiente despejado" />
          <div class="callout-box" style="left:2.5%;top:92.2%;width:95.0%;height:6.4%;"><span class="callout-tag">2. Barra fija Siguiente sin dock encima</span></div>
        </div>
        <div class="fig-cap"><strong>Figura 10.</strong> Barra fija en <code>bottom-0</code>, botón <em>← Volver</em> superior y scroll holgado bajo el último campo.</div>
      </div>
    </div>

    <table class="inst" style="margin-top: 10px; margin-bottom: 0;">
      <thead>
        <tr><th style="width:32%;">Regla de arquitectura móvil</th><th style="width:68%;">Garantía en iPhone 16 (393×852) y pantallas táctiles</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Jerarquía de capas (<code>z-index</code>)</strong></td><td>El dock <code>MobileNav</code> usa <code>z-40</code> (debajo de modales <code>z-50+</code>) y se oculta automáticamente en <code>CreateLeadFullscreen</code> y <code>CotizadorPro</code>.</td></tr>
        <tr><td><strong>Espacio extra de scroll inferior</strong></td><td>Margen inferior ampliado globalmente (<code>pb-36</code> / <code>pb-48</code> + <code>safe-area-inset-bottom</code>) en chats, leads y cotizaciones para navegar hasta el fondo con holgura.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(8, TOTAL_PAGES)}
</section>

<!-- PAGE 9: BLINDAJE ANTI-DESCONEXIÓN WHATSAPP Y ESCUDO CERO REGRESIONES -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">08 / BLINDAJE ANTI-DESCONEXIÓN WHATSAPP Y ESCUDO CERO REGRESIONES</div>
    <h1 class="sec-h1">Estabilidad permanente (+503 7971-8911) y Gate CI obligatorio</h1>
    <p class="lead-p">Para eliminar las desconexiones recurrentes del puente Evolution y garantizar que ninguna mejora futura en otro módulo rompa el chat o el Calificador IA, la v2.0 bloquea en servidor y en CI cinco invariantes permanentes.</p>

    <!-- Clean Inline SVG: Anti-Disconnect Watchdog & Anti-Ban Pacing -->
    <div style="margin: 8px 0 12px 0;">
      <svg viewBox="0 0 720 202" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;">
        <defs>
          <marker id="arr9" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
          </marker>
          <marker id="arr9red" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#991B2B"/>
          </marker>
        </defs>

        <!-- Band 1 Label -->
        <text x="6" y="13" font-size="8.5" font-weight="800" fill="#991B2B" letter-spacing="0.04em">FLUJO A · WATCHDOG &amp; RECONEXIÓN SEGURA (BRIDGE SAFETY)</text>

        <!-- Node A1 -->
        <rect x="6" y="22" width="136" height="58" rx="6" fill="#f8fafc" stroke="#142136" stroke-width="1.5"/>
        <text x="74" y="42" text-anchor="middle" font-size="9.5" font-weight="800" fill="#0f172a">Watchdog (2 min)</text>
        <text x="74" y="56" text-anchor="middle" font-size="8.2" fill="#475569">Evalúa estado real</text>
        <text x="74" y="69" text-anchor="middle" font-size="8" font-weight="700" fill="#142136">open / connecting / close</text>

        <path d="M 142 42 L 178 34" fill="none" stroke="#475569" stroke-width="1.5" marker-end="url(#arr9)"/>
        <path d="M 142 60 L 178 72" fill="none" stroke="#991B2B" stroke-width="1.5" marker-end="url(#arr9red)"/>

        <!-- Node A2: Open path -->
        <rect x="182" y="18" width="224" height="34" rx="6" fill="#ecfdf5" stroke="#059669" stroke-width="1.4"/>
        <text x="294" y="33" text-anchor="middle" font-size="8.8" font-weight="800" fill="#065f46">Sesión OPEN → 0 reinicios</text>
        <text x="294" y="45" text-anchor="middle" font-size="8" fill="#047857">Solo message_catchup read-only</text>

        <!-- Node A3: Closed/Stuck path -->
        <rect x="182" y="58" width="224" height="38" rx="6" fill="#fef2f2" stroke="#991B2B" stroke-width="1.4"/>
        <text x="294" y="74" text-anchor="middle" font-size="8.8" font-weight="800" fill="#991B2B">Close o Connecting &gt;= 6 min</text>
        <text x="294" y="88" text-anchor="middle" font-size="8" fill="#7f1d1d">Cooldown 15m · Pausa 6h si error 401</text>

        <path d="M 406 77 L 444 77" fill="none" stroke="#991B2B" stroke-width="1.5" marker-end="url(#arr9red)"/>

        <!-- Node A4: Auto-heal vs Manual -->
        <rect x="448" y="18" width="266" height="34" rx="6" fill="#f8fafc" stroke="#142136" stroke-width="1.4"/>
        <text x="581" y="33" text-anchor="middle" font-size="8.8" font-weight="800" fill="#0f172a">Manual Admin (⚙️ → Generar QR)</text>
        <text x="581" y="45" text-anchor="middle" font-size="8" fill="#475569">mode=pair_qr · usa ?number= solo aquí</text>

        <rect x="448" y="58" width="266" height="38" rx="6" fill="#142136" stroke="#142136" stroke-width="1.4"/>
        <text x="581" y="74" text-anchor="middle" font-size="8.8" font-weight="800" fill="#ffffff">Auto-Heal: silent_reconnect</text>
        <text x="581" y="88" text-anchor="middle" font-size="8" fill="#cbd5e1">SIN ?number= · conserva credenciales Baileys</text>

        <!-- Divider -->
        <line x1="6" y1="112" x2="714" y2="112" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4 3"/>

        <!-- Band 2 Label -->
        <text x="6" y="128" font-size="8.5" font-weight="800" fill="#142136" letter-spacing="0.04em">FLUJO B · PACING ANTI-BAN EN OUTBOX VPS Y SEGUIMIENTOS IA</text>

        <!-- Node B1 -->
        <rect x="6" y="138" width="208" height="56" rx="6" fill="#f8fafc" stroke="#142136" stroke-width="1.5"/>
        <text x="110" y="156" text-anchor="middle" font-size="9.2" font-weight="800" fill="#0f172a">Seguimientos IA (cron 15m)</text>
        <text x="110" y="170" text-anchor="middle" font-size="8" fill="#475569">Exige WhatsApp OPEN antes de IA</text>
        <text x="110" y="183" text-anchor="middle" font-size="8" font-weight="700" fill="#991B2B">IA: 4/h · 20/24h (Techo 12/h · 40/d)</text>

        <path d="M 214 166 L 250 166" fill="none" stroke="#475569" stroke-width="1.5" marker-end="url(#arr9)"/>

        <!-- Node B2 -->
        <rect x="254" y="138" width="212" height="56" rx="6" fill="#f8fafc" stroke="#142136" stroke-width="1.5"/>
        <text x="360" y="156" text-anchor="middle" font-size="9.2" font-weight="800" fill="#0f172a">Outbox Bridge (VPS 5s)</text>
        <text x="360" y="170" text-anchor="middle" font-size="8" fill="#475569">Se pausa si sesión != open</text>
        <text x="360" y="183" text-anchor="middle" font-size="8" font-weight="700" fill="#142136">Máx. 5 msgs/ciclo + sleep 5s</text>

        <path d="M 466 166 L 502 166" fill="none" stroke="#475569" stroke-width="1.5" marker-end="url(#arr9)"/>

        <!-- Node B3 -->
        <rect x="506" y="138" width="208" height="56" rx="6" fill="#ecfdf5" stroke="#059669" stroke-width="1.5"/>
        <text x="610" y="156" text-anchor="middle" font-size="9.2" font-weight="800" fill="#065f46">Entrega limpia + 0 ráfagas</text>
        <text x="610" y="170" text-anchor="middle" font-size="8" fill="#047857">Protege +503 7971-8911 ante</text>
        <text x="610" y="183" text-anchor="middle" font-size="8" font-weight="700" fill="#065f46">cierres 401 / 428 / rate-limit</text>
      </svg>
    </div>

    <table class="inst" style="margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="width:28%;">Invariante bloqueado</th>
          <th style="width:36%;">Regla técnica activa en código</th>
          <th style="width:36%;">Fallo de raíz que previene</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>1. Watchdog sin reinicios falsos</strong></td>
          <td><code>evaluateWatchdogHealDecision</code>: jamás reinicia sesión <code>open</code>; espera <code>&gt;=6m</code> en <code>connecting</code> y pausa <code>6h</code> si hay <code>401</code>.</td>
          <td>Evita que el cron de 2 min tumbe una sesión activa al recuperar mensajes entrantes.</td>
        </tr>
        <tr>
          <td><strong>2. URL de conexión separada</strong></td>
          <td><code>buildEvoConnectUrl</code> omite <code>?number=</code> en auto-heal; solo lo agrega en <code>pair_qr</code> manual desde <code>⚙️</code>.</td>
          <td>Evita forzar pairing-code en Evolution v2/Baileys y abortar la reconexión con credenciales guardadas.</td>
        </tr>
        <tr>
          <td><strong>3. Pacing Outbox del Puente</strong></td>
          <td><code>OUTBOX_MAX_BATCH_PER_POLL = 5</code> + <code>sleep 5s</code> entre envíos + bloqueo si estado != <code>open</code>.</td>
          <td>Elimina ráfagas de 20 mensajes seguidos a 0 segundos que disparan alertas anti-spam en WhatsApp.</td>
        </tr>
        <tr>
          <td><strong>4. Guard Anti-Ban en IA</strong></td>
          <td><code>evaluateFollowupAntiBanGate</code>: exige WhatsApp <code>open</code>, cupo reservado IA <strong>4/h · 20/24h</strong> y techo global <strong>12/h · 40/24h</strong> antes de invocar OpenAI.</td>
          <td>Elimina picos de 25 seguimientos fríos a las 8:00 AM y protege el cupo IA sin que el equipo lo agote.</td>
        </tr>
        <tr>
          <td><strong>5. Gate CI Cero Regresiones</strong></td>
          <td><code>npm run verify:all</code> (<strong>178 pruebas</strong> + <code>verify-critical-invariants.mjs</code> + <code>tsc</code> + <code>vite build</code>) en GitHub Actions.</td>
          <td>Impide que una mejora en otro módulo rompa WhatsApp, webhooks (<code>verify_jwt = false</code>) o Calificador IA.</td>
        </tr>
      </tbody>
    </table>

    <div class="alert-box" style="margin: 4px 0 0 0;">
      <strong>Regla Bloqueada 5 (<code>AGENTS.md</code> — Cero Regresiones):</strong> Ningún cambio o mejora futura puede desplegarse si falla <code>npm run verify:all</code> o altera flujos críticos ya probados (WhatsApp Evolution, Calificador IA, webhooks públicos, Meta Ads RBAC). Tras este blindaje, vincular <code>+503 7971-8911</code> desde <strong>⚙️ → Reconectar / Generar QR</strong> una sola vez mantiene la sesión estable sin desconexiones provocadas por el sistema.
    </div>
  </div>
  ${ftr(9, TOTAL_PAGES)}
</section>

<!-- PAGE 10: SEMÁFORO ANTI-BAN UNIFICADO Y VALIDACIÓN CON HORA EXACTA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">09 / SEMÁFORO ANTI-BAN UNIFICADO (EQUIPO + CALIFICADOR IA)</div>
    <h1 class="sec-h1">Validación previa con hora exacta de desbloqueo y pausa humana 45–75s</h1>
    <p class="lead-p">Antes de permitir cualquier envío de reactivación en <code>+503 7971-8911</code>, el modal consulta <code>reactivation_quota_status</code>, ajusta el lote al cupo real disponible y —si se alcanzó el límite horario, diario o fuera de horario laboral— bloquea el botón informando el motivo exacto y la hora de El Salvador en que vuelve a abrir.</p>

    <div style="display:flex; flex-direction:column; align-items:center; margin: 2px 0 6px 0;">
      <div class="phone-frame" style="width: 82%; margin-top: 6px; border-radius: 10px;">
        <img src="${sAntiBanModal}" alt="Modal de Reactivación WhatsApp con Semáforo Anti-Ban en pausa y hora exacta 2:15 p. m." style="border-radius: 6px;" />
        <div class="callout-box" style="left:14.6%;top:15.1%;width:70.8%;height:8.6%;"><span class="callout-tag right">1. Semáforo en vivo + Hora exacta (2:15 p. m.)</span></div>
        <div class="callout-box" style="left:46.2%;top:50.6%;width:36.2%;height:15.4%;"><span class="callout-tag right">2. Firma Arias Defense + Variación Anti-Spam</span></div>
        <div class="callout-box" style="left:15.4%;top:83.0%;width:54.0%;height:9.6%;"><span class="callout-tag bottom">3. Pausa 45–75s + Botón bloqueado con hora exacta</span></div>
      </div>
      <div class="fig-cap" style="margin-top: 15px;"><strong>Figura 11.</strong> Modal <em>Reactivación de Prospectos por WhatsApp</em> (<code>1440×900</code>): semáforo rojo al cumplir 8/8 envíos en la última hora, indicando desbloqueo exacto (<code>hoy a las 2:15 p. m.</code>), cupo protegido del Calificador IA (<code>7/20 hoy</code>) y variación automática de redacción.</div>
    </div>

    <table class="inst" style="margin-bottom: 8px;">
      <thead>
        <tr>
          <th style="width:30%;">Canal en +503 7971-8911</th>
          <th style="width:18%;">Tope / Hora</th>
          <th style="width:18%;">Tope / 24h</th>
          <th style="width:34%;">Regla operativa y pacing automático</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>Clientes y grupos activos</strong></td>
          <td>Sin límite</td>
          <td>Sin límite</td>
          <td>Respuestas manuales en conversaciones activas no consumen cupo frío.</td>
        </tr>
        <tr>
          <td><strong>Calificador IA (reservado)</strong></td>
          <td><strong>4 / hora</strong></td>
          <td><strong>20 / día</strong></td>
          <td>Cupo protegido que el equipo no puede agotar; visible en <code>LeadQualifierConfig</code>.</td>
        </tr>
        <tr>
          <td><strong>Reactivación Equipo (Ventas)</strong></td>
          <td><strong>8 / hora</strong></td>
          <td><strong>20 / día</strong></td>
          <td>Lote máx. 8, pausa aleatoria <strong>45–75s</strong>, 5 variantes naturales de texto y horario <strong>8 AM–6 PM SV</strong>.</td>
        </tr>
        <tr>
          <td><strong>Techo frío combinado</strong></td>
          <td><strong>12 / hora</strong></td>
          <td><strong>40 / día</strong></td>
          <td>Doble validación UI + servidor (<code>HTTP 429</code> / <code>503</code> con <code>next_allowed_label</code> exacto).</td>
        </tr>
      </tbody>
    </table>

    <div class="info-box" style="margin: 2px 0 0 0;">
      <strong>Visibilidad compartida y corrección de firma:</strong> El mismo monitor vivo aparece en <strong>Marketing → Calificador IA</strong> (<code>WhatsAppAntiBanQuotaBanner</code>) para ver en tiempo real el consumo de IA y Equipo. Además, la firma reemplaza automáticamente nombres internos genéricos (<code>General</code> → <code>Arias Defense</code>) y rota 5 estilos naturales de saludo/cierre para evitar envíos copy-paste idénticos.
    </div>
  </div>
  ${ftr(10, TOTAL_PAGES)}
</section>

</body>
</html>`;

fs.mkdirSync(path.dirname(TMP_HTML), { recursive: true });
fs.mkdirSync(path.dirname(OUT_PDF), { recursive: true });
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
fs.unlinkSync(TMP_HTML);
console.log('PDF SOP Móvil generado correctamente:', OUT_PDF);
