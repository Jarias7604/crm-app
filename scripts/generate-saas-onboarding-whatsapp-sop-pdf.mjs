import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/c6ff62e8-608b-487b-a68d-b9a4735fd27e/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SCRATCH_SHOTS = path.join(SCRATCH_DIR, 'sop_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Alta_Empresa_SaaS_WhatsApp_Leads_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_saas_onboarding_wa_v1_0.html');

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

function loadShot(filename) {
  const full = path.join(SCRATCH_SHOTS, filename);
  if (!fs.existsSync(full)) {
    throw new Error(`Falta captura real: ${full}`);
  }
  const buf = fs.readFileSync(full);
  return `data:image/png;base64,${buf.toString('base64')}`;
}

const sCompanies = loadShot('shot_01_admin_companies_switches.png');
const sRoles = loadShot('shot_02_roles_permissions.png');
const sWaQr = loadShot('shot_03_integrations_wa_qr.png');
const sWaMeta = loadShot('shot_04_integrations_wa_meta.png');
const sFbLink = loadShot('shot_04b_fb_link_generator.png');
const sLeadsEs = loadShot('shot_05_leads_es.png');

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
    margin-bottom: 13px;
  }
  .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: #111827; }
  .doc-code { font-size: 9.5px; color: #475569; font-weight: 500; }
  .kicker {
    font-size: 8.8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em;
    color: #991B2B; margin-bottom: 5px;
  }
  .cover-title {
    font-size: 25px; font-weight: 800; color: #0f172a; line-height: 1.13; letter-spacing: -0.02em;
    margin-bottom: 10px;
  }
  .cover-sub { font-size: 11px; color: #334155; font-weight: 500; margin-bottom: 16px; line-height: 1.42; }
  h1.sec-h1 { font-size: 18.2px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.5px; color: #475569; line-height: 1.42; margin-bottom: 8px; }
  p.body-p { font-size: 9.0px; color: #1f2937; line-height: 1.43; margin-bottom: 5.5px; }
  h3.sub-h { font-size: 10.6px; font-weight: 800; color: #0f172a; margin: 8px 0 4.5px 0; }
  .step-hdr { font-size: 9.5px; font-weight: 800; color: #0f172a; margin: 6px 0 2.5px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 9px; font-size: 8.4px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5.6px 7.8px;
    font-size: 8.1px; font-weight: 700;
  }
  table.inst td {
    padding: 5.2px 7.8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.35;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 13px; font-size: 8.9px; }
  .kv-table td { padding: 6.0px 9.0px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 29%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.36; }
  .diagram-wrap { margin: 6px 0 8px 0; }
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
  .shot-frame.compact-88 { width: 88%; margin: 4px auto 3px auto; }
  .shot-frame.compact-84 { width: 84%; margin: 4px auto 3px auto; }
  .shot-frame.compact-66 { width: 66%; margin: 3px auto 2px auto; }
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
    top: -14px;
    left: -2px;
    background: #991B2B;
    color: #ffffff;
    font-size: 7.0px;
    font-weight: 800;
    padding: 2px 5px;
    line-height: 1.1;
    border-radius: 2px;
    white-space: nowrap;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.25);
  }
  .callout-tag.bottom { top: auto; bottom: -14px; }
  .callout-tag.right { left: auto; right: -2px; }
  .callout-tag.side-left {
    top: 2px;
    left: auto;
    right: calc(100% + 5px);
    width: max-content;
    max-width: 165px;
    white-space: normal;
    line-height: 1.2;
    text-align: right;
  }
  .callout-tag.side-right {
    top: 2px;
    left: calc(100% + 5px);
    width: max-content;
    max-width: 155px;
    white-space: normal;
    line-height: 1.2;
  }
  .fig-cap { font-size: 7.7px; color: #64748b; margin-bottom: 5.5px; line-height: 1.3; }
  .rules-list { list-style: none; margin: 4px 0 7px 0; }
  .rules-list li { font-size: 8.7px; color: #1f2937; margin-bottom: 3.8px; line-height: 1.38; }
  .rules-list li strong { color: #0f172a; }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 3px;
    font-size: 7.6px;
    font-weight: 700;
    white-space: nowrap;
  }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .b-amber { background: #fef3c7; color: #92400e; }
  .b-slate { background: #f1f5f9; color: #334155; }
  .tip-box {
    border-left: 3px solid #142136;
    background: #f8fafc;
    padding: 6.5px 9.5px;
    margin-top: 5px;
    border-radius: 2px;
  }
  .tip-title { font-size: 8.5px; font-weight: 800; color: #142136; margin-bottom: 2.5px; }
  .privacy-box {
    border-top: 1.5px solid #991B2B;
    background: #f8fafc;
    padding: 7px 9.5px;
    margin-top: 5px;
    border-radius: 2px;
  }
  .privacy-title { font-size: 8.5px; font-weight: 800; color: #991B2B; margin-bottom: 2.5px; letter-spacing: 0.02em; }
  .footer-rule {
    border-top: 1px solid #cbd5e1;
    padding-top: 7px;
    display: flex;
    justify-content: space-between;
    font-size: 8.2px;
    color: #64748b;
  }
  code {
    font-family: Consolas, 'Courier New', monospace;
    font-size: 8.0px;
    background: #f1f5f9;
    padding: 1px 4px;
    border-radius: 2px;
    color: #0f172a;
  }
</style>
</head>
<body>`;

const hdr = (code = 'SOP-COM-2026-16 | Uso interno') => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${code}</span>
  </div>`;

const ftr = (page, total) => `
  <div class="footer-rule">
    <span>Operación SaaS · Alta de Empresas, Roles Independientes y WhatsApp → Leads / Versión 1.1</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const TOTAL = 7;

const html = `${commonHead('SOP-COM-2026-16 — Alta de Empresas SaaS, Roles Independientes y Vinculación WhatsApp → Leads en Arias CRM')}

<!-- PAGE 1: PORTADA Y CONTROL DOCUMENTAL -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top:12px;">
      <div class="kicker">OPERACIÓN SAAS / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <div class="cover-title">Alta de Empresas SaaS, Roles Independientes<br/>y Vinculación WhatsApp → Leads</div>
      <div class="cover-sub">Manual visual ultra-claro paso a paso para dar de alta cualquier nueva empresa cliente en Arias CRM, controlar módulos comerciales independientes (<strong>Leads</strong>, <strong>Chat WhatsApp</strong> y <strong>Social Planning</strong>) y conectar un número de WhatsApp desde Facebook directo al módulo de Leads en menos de 1 minuto.</div>

      <div class="kicker" style="margin-top:12px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-16</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">1.1 · SaaS Multi-Tenant Hardened + Switches Chat/Planning + Conector Dual WhatsApp con Iconografía Formal y Ayuda Contextual (?)</td></tr>
        <tr><td class="kv-key">Vigencia</td><td class="kv-val">Diciembre 2026 (Validado con 333 pruebas automatizadas y 18 invariantes críticos con 0 fallos)</td></tr>
        <tr><td class="kv-key">Métodos de conexión</td><td class="kv-val"><strong>Opción A: QR Rápido (15 seg)</strong> vía instancia aislada · <strong>Opción B: Meta Oficial 1-Clic / Coexistence / Manual</strong></td></tr>
        <tr><td class="kv-key">Módulos cubiertos</td><td class="kv-val">Empresas (<code>/admin/companies</code>), Roles y Permisos (<code>/company/permissions</code>), Integraciones (<code>/company/integrations</code>) y Leads (<code>/leads</code>)</td></tr>
      </table>

      <h3 class="sub-h">Resumen exprés: 4 pasos tan simples que cualquiera puede seguirlos</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:12%;">Paso</th><th style="width:24%;">Quién lo hace</th><th style="width:64%;">Qué hace exactamente</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Paso 1</strong></td><td><strong>Super Admin SaaS</strong></td><td>Crea la empresa en <code>Admin → Empresas</code> y enciende <strong>solo</strong> los módulos contratados (ej. <code>Leads</code> ON; <code>Chat WhatsApp</code> y <code>Social Planning</code> OFF si aún no los contrata).</td></tr>
          <tr><td><strong>Paso 2</strong></td><td><strong>Admin del Cliente</strong></td><td>Entra a <code>Roles y Permisos</code> para decidir qué ve cada puesto de su equipo. Si más adelante contrata Chat o Planning, basta 1 clic para otorgar permisos por rol.</td></tr>
          <tr><td><strong>Paso 3</strong></td><td><strong>Admin del Cliente</strong></td><td>Abre <code>Configuración → Integraciones → WhatsApp &amp; Leads</code>, elige <strong>Solo Captura a Leads</strong> y conecta su número con <strong>QR Rápido (15 seg)</strong> o <strong>Meta Oficial 1-Clic</strong>.</td></tr>
          <tr><td><strong>Paso 4</strong></td><td><strong>Admin / Marketing</strong></td><td>Copia el enlace verde <code>https://wa.me/...</code> del Paso 3 y lo pega en su página o anuncio de Facebook. Desde ese segundo, cada interesado entra automático en <code>Leads</code>.</td></tr>
        </tbody>
      </table>

      <h3 class="sub-h">Responsables y roles operativos</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:28%;">Rol</th><th style="width:72%;">Responsabilidad en el onboarding SaaS</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Super Admin (Arias Group)</strong></td><td>Aprovisiona la empresa cliente, asigna su licencia comercial de módulos (<code>Leads</code>, <code>Chat WhatsApp</code>, <code>Social Planning</code>, <code>2FA</code>) y entrega las credenciales al Administrador inicial.</td></tr>
          <tr><td><strong>Administrador de Empresa</strong></td><td>Configura los perfiles de acceso de su equipo, vincula su número de WhatsApp (QR o Meta Oficial) y pega su enlace en Facebook.</td></tr>
          <tr><td><strong>Vendedor / Asesor Cliente</strong></td><td>Recibe los prospectos nuevos automáticamente en <code>Leads</code> con su primer mensaje y origen de Facebook, listos para llamar y dar seguimiento.</td></tr>
        </tbody>
      </table>
    </div>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: 01 / ARQUITECTURA SAAS Y COMPARATIVA DE LOS 2 MÉTODOS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / ARQUITECTURA SAAS Y LOS 2 MÉTODOS DE CONEXIÓN</div>
    <h1 class="sec-h1">Cómo fluye un prospecto desde Facebook hasta Leads (100% aislado)</h1>
    <p class="lead-p">Cada empresa cliente opera dentro de su propio contenedor lógico multi-tenant. El cliente elige el método más cómodo para vincular su WhatsApp —<strong>ambos métodos alimentan exactamente el mismo módulo de Leads</strong> y el cliente puede migrar de QR Rápido a Meta Oficial cuando quiera sin perder ningún prospecto.</p>

    <div class="diagram-wrap">
      <svg viewBox="0 0 700 232" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;border:1px solid #cbd5e1;border-radius:3px;background:#f8fafc;">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#142136"/>
          </marker>
          <marker id="arrRed" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#991B2B"/>
          </marker>
          <marker id="arrGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#15803d"/>
          </marker>
        </defs>

        <!-- Step 1 -->
        <rect x="14" y="18" width="146" height="60" rx="5" fill="#142136"/>
        <text x="87" y="36" text-anchor="middle" fill="#ffffff" font-size="8.6" font-weight="800">1. SUPER ADMIN SAAS</text>
        <text x="87" y="49" text-anchor="middle" fill="#cbd5e1" font-size="7.4">Admin → Empresas → Licencias</text>
        <text x="87" y="61" text-anchor="middle" fill="#93c5fd" font-size="7.3" font-weight="700">Leads ON · Chat / Planning</text>
        <text x="87" y="72" text-anchor="middle" fill="#93c5fd" font-size="7.1">independientes (1 clic)</text>

        <line x1="160" y1="48" x2="188" y2="48" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Step 2 -->
        <rect x="192" y="18" width="142" height="60" rx="5" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <text x="263" y="36" text-anchor="middle" fill="#142136" font-size="8.4" font-weight="800">2. ROLES Y PERMISOS</text>
        <text x="263" y="49" text-anchor="middle" fill="#475569" font-size="7.4">Doble capa de seguridad:</text>
        <text x="263" y="61" text-anchor="middle" fill="#0f172a" font-size="7.4" font-weight="700">Licencia Empresa ∩ Rol</text>
        <text x="263" y="72" text-anchor="middle" fill="#64748b" font-size="7.1">(Menús y rutas blindadas)</text>

        <line x1="334" y1="48" x2="362" y2="48" stroke="#991B2B" stroke-width="1.6" marker-end="url(#arrRed)"/>

        <!-- Step 3 -->
        <rect x="366" y="16" width="152" height="64" rx="5" fill="#fff1f2" stroke="#991B2B" stroke-width="1.6"/>
        <text x="442" y="34" text-anchor="middle" fill="#991B2B" font-size="8.4" font-weight="800">3. CONECTOR WHATSAPP</text>
        <text x="442" y="47" text-anchor="middle" fill="#111827" font-size="7.5" font-weight="700">Modo: «Solo Captura a Leads»</text>
        <text x="442" y="59" text-anchor="middle" fill="#475569" font-size="7.2">Cero respuestas IA no deseadas</text>
        <text x="442" y="71" text-anchor="middle" fill="#991B2B" font-size="7.1" font-weight="700">Elige Opción A o Opción B ↓</text>

        <line x1="518" y1="48" x2="546" y2="48" stroke="#15803d" stroke-width="1.6" marker-end="url(#arrGreen)"/>

        <!-- Step 4 -->
        <rect x="550" y="18" width="136" height="60" rx="5" fill="#dcfce7" stroke="#15803d" stroke-width="1.6"/>
        <text x="618" y="36" text-anchor="middle" fill="#166534" font-size="8.6" font-weight="800">4. MÓDULO LEADS</text>
        <text x="618" y="49" text-anchor="middle" fill="#14532d" font-size="7.4">Prospecto creado en 2 seg</text>
        <text x="618" y="61" text-anchor="middle" fill="#14532d" font-size="7.3">+ Primer mensaje + Teléfono</text>
        <text x="618" y="72" text-anchor="middle" fill="#166534" font-size="7.2" font-weight="700">+ Anuncio de Facebook</text>

        <!-- Dual Paths from Step 3 -->
        <path d="M 410 80 L 410 105 L 185 105 L 185 124" fill="none" stroke="#3730a3" stroke-width="1.5" marker-end="url(#arr)"/>
        <path d="M 474 80 L 474 105 L 515 105 L 515 124" fill="none" stroke="#15803d" stroke-width="1.5" marker-end="url(#arrGreen)"/>

        <!-- Option A Box -->
        <rect x="28" y="128" width="314" height="64" rx="5" fill="#e0e7ff" stroke="#3730a3" stroke-width="1.4"/>
        <text x="185" y="145" text-anchor="middle" fill="#3730a3" font-size="8.5" font-weight="800">OPCIÓN A · QR RÁPIDO (15 SEGUNDOS)</text>
        <text x="185" y="159" text-anchor="middle" fill="#1e1b4b" font-size="7.5">Igual que WhatsApp Web: escanea el QR con tu celular.</text>
        <text x="185" y="171" text-anchor="middle" fill="#1e1b4b" font-size="7.4">Usa instancia privada aislada (whatsapp-tenant-qr).</text>
        <text x="185" y="183" text-anchor="middle" fill="#3730a3" font-size="7.2" font-weight="700">Ideal para arrancar hoy mismo sin trámites de Meta Business</text>

        <!-- Option B Box -->
        <rect x="358" y="128" width="314" height="64" rx="5" fill="#ecfdf5" stroke="#15803d" stroke-width="1.4"/>
        <text x="515" y="145" text-anchor="middle" fill="#166534" font-size="8.5" font-weight="800">OPCIÓN B · META OFICIAL 1-CLIC (COEXISTENCE / API)</text>
        <text x="515" y="159" text-anchor="middle" fill="#14532d" font-size="7.5">Inicia sesión con Facebook y elige tu número (o pega credenciales).</text>
        <text x="515" y="171" text-anchor="middle" fill="#14532d" font-size="7.4">0% riesgo de baneo · Conserva app WhatsApp Business en celular.</text>
        <text x="515" y="183" text-anchor="middle" fill="#166534" font-size="7.2" font-weight="700">Captura el nombre exacto del anuncio Click-to-WhatsApp de Facebook</text>

        <!-- Security Banner -->
        <text x="350" y="216" text-anchor="middle" fill="#991B2B" font-size="7.7" font-weight="800">BLINDAJE MULTI-TENANT: La línea productiva de Arias Defense (+503 7971-8911) está 100% aislada y es inaccesible para clientes SaaS.</text>
      </svg>
    </div>

    <h3 class="sub-h">Comparativa rápida: ¿qué método recomendar a cada empresa cliente?</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:22%;">Criterio</th><th style="width:39%;">Opción A: QR Rápido (15 seg)</th><th style="width:39%;">Opción B: Meta Oficial 1-Clic / Coexistence</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Tiempo de conexión</strong></td><td><span class="badge-pill b-indigo">15 segundos</span> Escanear QR y listo.</td><td><span class="badge-pill b-green">2 minutos</span> Ventana oficial de Facebook o pegado manual.</td></tr>
        <tr><td><strong>Facilidad para el cliente</strong></td><td>Extrema: idéntico a vincular WhatsApp Web en una computadora.</td><td>Muy alta: clic en <em>Conectar con Facebook</em>, sin configurar webhooks a mano.</td></tr>
        <tr><td><strong>WhatsApp en el celular</strong></td><td>Sigue usando su app normal de WhatsApp o WhatsApp Business.</td><td>Con <strong>Coexistence</strong> sigue usando WhatsApp Business en su celular.</td></tr>
        <tr><td><strong>Atribución Facebook Ads</strong></td><td>Guarda origen <code>WhatsApp</code> + texto prellenado del enlace <code>wa.me</code>.</td><td>Captura origen <strong>Facebook Ads</strong> + nombre exacto del anuncio / campaña.</td></tr>
        <tr><td><strong>Escala y seguridad</strong></td><td>Aislada por empresa (requiere servidor Evolution SaaS dedicado).</td><td><strong>0% riesgo de baneo</strong>, infraestructura directa de Meta Graph API v22.0.</td></tr>
        <tr><td><strong>¿Cuándo elegirlo?</strong></td><td>Clientes nuevos que quieren probar hoy mismo sin cuenta Meta Business.</td><td>Empresas con pauta activa en Facebook Ads y alto volumen comercial.</td></tr>
      </tbody>
    </table>

    <div class="tip-box">
      <div class="tip-title">CONSEJO COMERCIAL PARA ARIAS GROUP</div>
      <p class="body-p" style="margin-bottom:0;">Ofrece los <strong>2 métodos en el mismo panel</strong>: el cliente empieza en 15 segundos con <strong>QR Rápido</strong> (o entra directo con <strong>Meta Oficial 1-Clic</strong> si ya usa Meta Business) y cuando crezca su volumen, migra a Meta Oficial en el mismo botón sin perder un solo lead.</p>
    </div>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: 02 / PASO 1 (SUPER ADMIN): ALTA DE EMPRESA Y SWITCHES INDEPENDIENTES -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / PASO 1 (SUPER ADMIN) — CREAR EMPRESA Y MÓDULOS</div>
    <h1 class="sec-h1">Crear empresa cliente y controlar Chat y Social Planning por separado</h1>
    <p class="lead-p">Desde <code>Admin → Empresas (/admin/companies)</code>, el Super Admin crea la nueva empresa y activa <strong>únicamente</strong> los módulos contratados. <strong>Chat WhatsApp</strong> y <strong>Social Planning</strong> son interruptores completamente independientes: un cliente puede usar <code>Leads</code> sin ver Chat, o contratar <code>Social Planning</code> más adelante con 1 solo clic.</p>

    <div class="shot-frame compact-84">
      <img src="${sCompanies}" alt="Modal Nueva Empresa pestaña Licencias con switches independientes" />
      <div class="callout-box" style="left:19.5%; top:84.0%; width:11.6%; height:4.2%;">
        <span class="callout-tag">1. Pestaña Licencias</span>
      </div>
      <div class="callout-box" style="left:33.9%; top:35.8%; width:21.8%; height:6.0%;">
        <span class="callout-tag">2. Leads (CRM) activo</span>
      </div>
      <div class="callout-box" style="left:56.1%; top:49.1%; width:21.8%; height:6.0%;">
        <span class="callout-tag side-right">3. Social Planning independiente</span>
      </div>
      <div class="callout-box" style="left:33.9%; top:55.7%; width:21.8%; height:6.0%;">
        <span class="callout-tag side-left">4. Chat WhatsApp independiente</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 1. Modal <strong>Nueva Empresa / Editar Empresa</strong> (<code>/admin/companies</code>) en la pestaña <strong>Licencias</strong> mostrando los interruptores independientes de <code>Leads (CRM)</code>, <code>Social Planning</code> y <code>Chat WhatsApp</code>.</div>

    <div class="step-hdr"><span class="num">PASO 1.1</span> Completar datos de la empresa y abrir Licencias</div>
    <p class="body-p">Haz clic en <strong>+ Nueva Empresa</strong>, llena el nombre, límite de usuarios y plan en <strong>Perfil</strong>. Luego haz clic en la pestaña <strong>Licencias [1]</strong>.</p>

    <div class="step-hdr"><span class="num">PASO 1.2</span> Encender solo los módulos contratados</div>
    <p class="body-p">Deja encendido <strong>Leads (CRM) [2]</strong>. Si el cliente <em>no</em> contrató el módulo de chat ni planeación de redes, haz clic en <strong>Social Planning [3]</strong> y <strong>Chat WhatsApp [4]</strong> para dejarlos en <em>Inactivo</em> (gris). Los módulos desactivados desaparecen por completo del menú lateral, del menú móvil y de sus rutas directas.</p>

    <div class="step-hdr"><span class="num">PASO 1.3</span> Crear el Administrador inicial del cliente</div>
    <p class="body-p">Abre la pestaña <strong>Admin</strong> (abajo a la izquierda), ingresa el correo y contraseña inicial del administrador de la empresa cliente y presiona <strong>Crear empresa</strong>. El sistema crea automáticamente su suscripción, sus 3 roles base (<em>Gerente Comercial, Vendedor, Soporte</em>) y deja la cuenta lista para entrar directo sin pantallas de bienvenida innecesarias.</p>

    <div class="tip-box">
      <div class="tip-title">¿Y SI EL CLIENTE PIDE CHAT O SOCIAL PLANNING UN MES DESPUÉS?</div>
      <p class="body-p" style="margin-bottom:0;">Solo regresa a <code>Admin → Empresas → Editar → Licencias</code>, haz clic en <strong>Chat WhatsApp [4]</strong> o <strong>Social Planning [3]</strong> para ponerlo en <strong>Activo</strong> y guarda. En el siguiente segundo ya aparece disponible para el Administrador del cliente.</p>
    </div>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: 03 / PASO 2 (ADMIN CLIENTE): ROLES Y PERMISOS (DOBLE CAPA) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / PASO 2 (ADMIN CLIENTE) — ROLES Y PERMISOS</div>
    <h1 class="sec-h1">Doble capa SaaS: qué ve cada colaborador dentro de la empresa</h1>
    <p class="lead-p">En Arias CRM cada módulo funciona con <strong>doble capa profesional</strong>: primero la <em>Licencia de Empresa</em> (controlada por Arias Group) y segundo los <em>Roles y Permisos</em> (controlados por el Administrador de la empresa cliente en <code>/company/permissions</code>). Ningún usuario puede auto-asignarse permisos que su empresa no tiene contratados.</p>

    <div class="shot-frame compact-84">
      <img src="${sRoles}" alt="Pantalla Roles y Permisos con perfiles de acceso y matriz de módulos" />
      <div class="callout-box" style="left:81.8%; top:8.2%; width:15.0%; height:4.8%;">
        <span class="callout-tag side-left">1. Crear nuevo perfil de acceso</span>
      </div>
      <div class="callout-box" style="left:20.0%; top:19.0%; width:17.9%; height:67.9%;">
        <span class="callout-tag">2. Elegir puesto o perfil</span>
      </div>
      <div class="callout-box" style="left:39.6%; top:19.0%; width:57.1%; height:78.0%;">
        <span class="callout-tag right">3. Activar permisos por módulo (Leads, Chat, Social Planning)</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 2. Matriz de <strong>Roles y Permisos</strong> (<code>/company/permissions</code>): el Administrador gestiona accesos por puesto sin afectar a otras empresas.</div>

    <h3 class="sub-h">Matriz de control por doble capa (Leads, Chat WhatsApp y Social Planning)</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:22%;">Módulo</th><th style="width:26%;">Capa 1: Licencia (Super Admin)</th><th style="width:52%;">Capa 2: Permisos por Perfil (Admin Cliente)</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Leads (CRM)</strong></td><td><span class="badge-pill b-green">Activo (Base)</span></td><td>Controla quién crea, edita, elimina, exporta o ve solo sus leads asignados vs. todos los de la empresa.</td></tr>
        <tr><td><strong>Chat WhatsApp</strong></td><td><span class="badge-pill b-amber">Opcional (1 clic)</span></td><td>Si está <strong>OFF</strong> en Licencia, nadie ve el chat (tampoco en celular). Si está <strong>ON</strong>, el Admin decide por puesto: <em>Ver todos los chats</em>, <em>Solo asignados</em> o <em>Ninguno</em>.</td></tr>
        <tr><td><strong>Social Planning</strong></td><td><span class="badge-pill b-indigo">Opcional (1 clic)</span></td><td>Si está <strong>OFF</strong> en Licencia, el calendario de redes queda oculto. Si está <strong>ON</strong>, el Admin separa funciones: <em>Ver calendario</em>, <em>Crear/Editar posts</em>, <em>Aprobar</em>, <em>Publicar</em> y <em>Conectar cuentas</em>.</td></tr>
      </tbody>
    </table>

    <div class="step-hdr"><span class="num">PASO 2.1</span> Ajustar un perfil en 20 segundos</div>
    <p class="body-p">Haz clic en un puesto de la lista izquierda <strong>[2]</strong> (o presiona <strong>+ Nuevo Perfil de Acceso [1]</strong>), despliega el módulo en el panel derecho <strong>[3]</strong> y enciende únicamente las casillas que ese colaborador necesita. Los cambios aplican de inmediato.</p>
  </div>
  ${ftr(4, TOTAL)}
</section>

<!-- PAGE 5: 04 / PASO 3 (CLIENTE — OPCIÓN A EN 15 SEG): QR RÁPIDO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">04 / PASO 3 (OPCIÓN A — 15 SEGUNDOS) — CONECTAR CON QR RÁPIDO</div>
    <h1 class="sec-h1">Vincular WhatsApp a Leads escaneando un QR (como WhatsApp Web)</h1>
    <p class="lead-p">Esta es la ruta más rápida del mercado para una empresa nueva que solo quiere que sus mensajes de WhatsApp y Facebook entren automáticamente al módulo de <strong>Leads</strong>. No necesita cuenta de Facebook Developers ni configuraciones técnicas.</p>

    <div class="shot-frame compact-84">
      <img src="${sWaQr}" alt="Integraciones pestaña WhatsApp & Leads con modo Solo Captura y QR Rápido" />
      <div class="callout-box" style="left:51.8%; top:10.3%; width:11.8%; height:3.6%;">
        <span class="callout-tag">1. WhatsApp &amp; Leads</span>
      </div>
      <div class="callout-box" style="left:22.3%; top:45.3%; width:23.6%; height:18.1%;">
        <span class="callout-tag bottom">2. Elegir «Solo Captura a Leads»</span>
      </div>
      <div class="callout-box" style="left:71.1%; top:73.6%; width:11.7%; height:4.1%;">
        <span class="callout-tag">3. Clic en «QR Rápido»</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 3. Conector unificado en <code>Configuración → Integraciones → WhatsApp &amp; Leads</code>: Paso 1 elige cómo trabaja el equipo y Paso 2 selecciona <strong>QR Rápido (15 seg)</strong>.</div>

    <div class="step-hdr"><span class="num">PASO 3.1</span> Abrir Integraciones → WhatsApp &amp; Leads</div>
    <p class="body-p">En el menú izquierdo entra a <strong>Configuración → Integraciones</strong> y asegúrate de estar en la primera pestaña <strong>WhatsApp &amp; Leads [1]</strong> (siempre visible para el Administrador aunque no tenga el módulo de Chat).</p>

    <div class="step-hdr"><span class="num">PASO 3.2</span> Seleccionar el modo «Solo Captura a Leads»</div>
    <p class="body-p">En el bloque <strong>1. Elige cómo trabajará tu equipo</strong>, selecciona la tarjeta <strong>Solo Captura a Leads [2]</strong>. Esto garantiza que cada persona que escriba se registre como Lead con su primer mensaje y <strong>el CRM nunca enviará respuestas automáticas de IA</strong>.</p>

    <div class="step-hdr"><span class="num">PASO 3.3</span> Generar y escanear el código QR con el celular</div>
    <p class="body-p">En el bloque <strong>2. Elige tu método de conexión</strong>, selecciona <strong>QR Rápido (15 seg) [3]</strong> y presiona el botón <strong>Generar Código QR</strong>. Luego toma el teléfono con el WhatsApp de tu empresa:</p>
    <ul class="rules-list">
      <li>• <strong>En Android:</strong> Abre WhatsApp → toca los <strong>3 puntos (⋮)</strong> arriba a la derecha → <strong>Dispositivos vinculados</strong> → <strong>Vincular un dispositivo</strong> → apunta al QR.</li>
      <li>• <strong>En iPhone:</strong> Abre WhatsApp → toca <strong>Configuración</strong> abajo a la derecha → <strong>Dispositivos vinculados</strong> → <strong>Vincular un dispositivo</strong> → apunta al QR.</li>
      <li>• En menos de 5 segundos el estado cambia a verde <strong>Conectado y recibiendo Leads</strong>. ¡Listo!</li>
    </ul>
  </div>
  ${ftr(5, TOTAL)}
</section>

<!-- PAGE 6: 05 / PASO 4 (CLIENTE — OPCIÓN B): META OFICIAL 1-CLIC Y MANUAL -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">05 / PASO 4 (OPCIÓN B — OFICIAL META) — API 1-CLIC Y CONEXIÓN MANUAL</div>
    <h1 class="sec-h1">Vincular con Meta Oficial (0% riesgo de baneo y atribución Facebook Ads)</h1>
    <p class="lead-p">Para empresas que invierten en anuncios <strong>Click-to-WhatsApp en Facebook / Instagram</strong> o manejan alto volumen diario, la pestaña <strong>Meta Oficial 1-Clic</strong> conecta directamente con WhatsApp Cloud API (Graph API <code>v22.0</code>) y soporta <strong>WhatsApp Coexistence</strong> para seguir contestando desde el celular.</p>

    <div class="shot-frame compact-84">
      <img src="${sWaMeta}" alt="Pestaña Meta Oficial 1-Clic y Manual con Webhook copy box e iconos de ayuda ?" />
      <div class="callout-box" style="left:75.5%; top:34.4%; width:17.5%; height:3.9%;">
        <span class="callout-tag right">1. 1-Clic Facebook o Manual / App propia</span>
      </div>
      <div class="callout-box" style="left:22.1%; top:43.0%; width:35.5%; height:34.5%;">
        <span class="callout-tag bottom">2. Credenciales (con ayuda ?) + Probar Conexión + Guardar</span>
      </div>
      <div class="callout-box" style="left:59.2%; top:43.0%; width:35.2%; height:28.5%;">
        <span class="callout-tag bottom right">3. Copiar Callback URL y Verify Token</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 4. Pestaña <strong>Meta Oficial 1-Clic</strong> en <code>/company/integrations</code>: iconografía vectorial formal, iconos interactivos <code>?</code> en cada campo técnico, validación Graph API v22.0 y caja de Webhook.</div>

    <div class="step-hdr"><span class="num">RUTA B1</span> Conexión en 1 Clic con Facebook (Más fácil — recomendado)</div>
    <p class="body-p">Deja seleccionado <strong>1-Clic Facebook [1]</strong> y haz clic en el botón verde <strong>Conectar WhatsApp con Facebook</strong>. Inicia sesión en el Facebook comercial de la empresa, elige la cuenta de WhatsApp Business (o vincula tu número existente con Coexistence) y presiona <strong>Aceptar</strong>. El CRM guarda el token de larga duración y suscribe el webhook automáticamente.</p>

    <div class="step-hdr"><span class="num">RUTA B2</span> Conexión Manual / App propia de Meta (Para equipos técnicos o agencias)</div>
    <p class="body-p">Si la empresa tiene su propia App en Meta Developers, cambia a <strong>Manual / App propia [1]</strong> y sigue estos 3 pasos:</p>
    <ul class="rules-list">
      <li>• <strong>1. Pega tus datos en [2]:</strong> <code>Access Token</code> (System User), <code>Phone Number ID</code>, <code>WABA ID</code>, número visible y tu <code>Meta App Secret</code> (para validar la firma de seguridad HMAC exclusiva de tu empresa).</li>
      <li>• <strong>2. Valida y guarda:</strong> Haz clic en <strong>Probar Conexión</strong> (confirma el nombre verificado en Meta) y luego presiona <strong>Guardar y Activar</strong>.</li>
      <li>• <strong>3. Pega el Webhook en Meta [3]:</strong> Usa los botones de copiar en <strong>Callback URL</strong> y <strong>Verify Token</strong>, pégalos en <em>Meta Developers → WhatsApp → Configuración → Webhook</em> y suscribe el campo <code>messages</code>.</li>
    </ul>

    <p class="body-p"><strong>Filtro opcional por país:</strong> Debajo del botón Guardar puedes escribir códigos telefónicos (ej. <code>503, 502, 1</code>) si solo atiendes ciertos países. Si lo dejas vacío, el CRM acepta prospectos de <strong>todos los países</strong> automáticamente.</p>
  </div>
  ${ftr(6, TOTAL)}
</section>

<!-- PAGE 7: 06 / PASO 5: ENLACE PARA FACEBOOK, VERIFICACIÓN EN LEADS Y CIERRE -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">06 / PASO 5 — PUBLICAR EN FACEBOOK Y VERIFICAR LEAD EN VIVO</div>
    <h1 class="sec-h1">Copiar tu enlace para Facebook y comprobar el primer Lead en 10 segundos</h1>
    <p class="lead-p">En la parte inferior de <code>WhatsApp &amp; Leads</code>, el Paso 3 genera automáticamente el enlace listo para pegar en tu página de Facebook, biografía de Instagram o anuncio. Haz una prueba enviando un mensaje desde otro celular y verifica el resultado en <code>Leads</code>.</p>

    <div class="shot-frame compact-66">
      <img src="${sFbLink}" alt="Generador de enlace wa.me listo para Facebook" />
      <div class="callout-box" style="left:22.3%; top:76.4%; width:72.2%; height:8.4%;">
        <span class="callout-tag right">1. Tu número WhatsApp + mensaje prellenado</span>
      </div>
      <div class="callout-box" style="left:22.3%; top:86.1%; width:72.2%; height:6.7%;">
        <span class="callout-tag bottom right">2. Clic en «Copiar enlace» y pégalo en Facebook</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 5. Paso 3 en <code>/company/integrations</code>: generador automático de enlace <code>https://wa.me/...</code> con botón de copiado y prueba en vivo.</div>

    <div class="shot-frame compact-66">
      <img src="${sLeadsEs}" alt="Módulo de Leads mostrando prospectos entrantes listos para seguimiento" />
      <div class="callout-box" style="left:20.0%; top:45.2%; width:76.8%; height:49.5%;">
        <span class="callout-tag right">3. El prospecto aparece aquí con teléfono, mensaje y origen Facebook</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 6. Módulo <strong>Lead Discovery</strong> (<code>/leads</code>): cada clic de Facebook crea o actualiza el prospecto con su nota inicial lista para el equipo comercial.</div>

    <div class="step-hdr"><span class="num">PRUEBA FINAL (10 SEGUNDOS)</span> Checklist de aprobación antes de lanzar pauta</div>
    <p class="body-p">1) Copia el enlace verde <strong>[2]</strong> y envíalo a un celular distinto → 2) Envía el mensaje prellenado → 3) Abre <code>Leads</code> <strong>[3]</strong> y confirma que aparece el contacto nuevo con su nota del primer mensaje y sin respuestas no deseadas de IA.</p>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO, SEGURIDAD MULTI-TENANT Y CERO REGRESIONES</div>
      <p class="body-p" style="margin-bottom:0;">Documento oficial de uso interno de <strong>Arias Group</strong>. Ninguna empresa externa puede ver datos, tokens ni la instancia principal de WhatsApp de Arias Defense (<code>+503 7971-8911</code>). Todo despliegue en producción (migración SQL <code>20261207120000_saas_multitenant_hardening_and_whatsapp_qr.sql</code> y Edge Functions) debe pasar <code>npm run verify:all</code> (333 pruebas / 18 invariantes con 0 fallos).</p>
    </div>
  </div>
  ${ftr(7, TOTAL)}
</section>

</body>
</html>`;

fs.mkdirSync(SCRATCH_DIR, { recursive: true });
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
  { stdio: 'pipe' },
);

const stat = fs.statSync(OUT_PDF);
console.log(`✅ SOP PDF generado: ${OUT_PDF} (${(stat.size / 1024).toFixed(1)} KB)`);
