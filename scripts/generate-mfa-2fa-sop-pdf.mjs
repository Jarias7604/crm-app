import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const WORKSPACE = process.cwd();
const DEFAULT_SCRATCH =
  'C:/Users/jaria/.gemini/antigravity/brain/cecf294b-6df3-45fc-903c-1310eadc823c/scratch';
const SCRATCH_DIR = process.env.SOP_SCRATCH_DIR || DEFAULT_SCRATCH;
const SCRATCH_SHOTS = path.join(SCRATCH_DIR, 'sop_mfa_shots');
const OUT_PDF = path.join(WORKSPACE, 'docs', 'SOP_Seguridad_2FA_Autenticador_Arias_CRM.pdf');
const TMP_HTML = path.join(SCRATCH_DIR, 'sop_seguridad_2fa_v1_0.html');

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

const sLoginStep2 = loadShot('mfa_01_login_step2_challenge.png');
const sProfile2fa = loadShot('mfa_02a_profile_modal_2fa.png');
const sWizardQr = loadShot('mfa_02_setup_wizard_qr_manual.png');
const sWizardCodes = loadShot('mfa_03_setup_wizard_backup_codes.png');
const sTeamPanel = loadShot('mfa_04_team_security_2fa_panel.png');
const sCompaniesAddon = loadShot('mfa_05_admin_companies_addon.png');
const sAuditLog = loadShot('mfa_06_audit_log_2fa.png');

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
    color: #991B2B; margin-bottom: 5px;
  }
  .cover-title {
    font-size: 26px; font-weight: 800; color: #0f172a; line-height: 1.13; letter-spacing: -0.02em;
    margin-bottom: 10px;
  }
  .cover-sub { font-size: 11.4px; color: #334155; font-weight: 500; margin-bottom: 18px; line-height: 1.42; }
  h1.sec-h1 { font-size: 18.8px; font-weight: 800; color: #0f172a; letter-spacing: -0.015em; margin-bottom: 4px; }
  p.lead-p { font-size: 9.6px; color: #475569; line-height: 1.42; margin-bottom: 9px; }
  p.body-p { font-size: 9.1px; color: #1f2937; line-height: 1.44; margin-bottom: 6px; }
  h3.sub-h { font-size: 10.8px; font-weight: 800; color: #0f172a; margin: 9px 0 5px 0; }
  .step-hdr { font-size: 9.6px; font-weight: 800; color: #0f172a; margin: 6px 0 2.5px 0; }
  .step-hdr .num { color: #991B2B; margin-right: 4px; }
  table.inst { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 8.5px; }
  table.inst th {
    background: #142136; color: #ffffff; text-align: left; padding: 5.8px 8px;
    font-size: 8.2px; font-weight: 700;
  }
  table.inst td {
    padding: 5.4px 8px; border-bottom: 1px solid #cbd5e1; color: #1f2937; vertical-align: top; line-height: 1.35;
  }
  table.inst tr:nth-child(even) td { background: #f8fafc; }
  .kv-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; font-size: 9.1px; }
  .kv-table td { padding: 6.5px 9.5px; border-bottom: 1px solid #cbd5e1; vertical-align: top; }
  .kv-table tr:nth-child(odd) td { background: #f8fafc; }
  .kv-key { width: 31%; color: #475569; font-weight: 500; }
  .kv-val { color: #0f172a; font-weight: 600; line-height: 1.36; }
  .diagram-wrap { margin: 7px 0 8px 0; }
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
  .shot-frame.compact-88 {
    width: 88%;
    margin: 4px auto 3px auto;
  }
  .shot-frame.compact-76 {
    width: 76%;
    margin: 4px auto 3px auto;
  }
  .shot-frame.compact-72 {
    width: 72%;
    margin: 3px auto 2px auto;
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
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.25);
  }
  .callout-tag.bottom { top: auto; bottom: -14px; }
  .callout-tag.right { left: auto; right: -2px; }
  .callout-tag.side-left {
    top: 2px;
    left: auto;
    right: calc(100% + 5px);
    width: max-content;
    max-width: 175px;
    white-space: normal;
    line-height: 1.2;
    text-align: right;
  }
  .callout-tag.side-right {
    top: 2px;
    left: calc(100% + 5px);
    width: max-content;
    max-width: 170px;
    white-space: normal;
    line-height: 1.2;
  }
  .fig-cap { font-size: 7.8px; color: #64748b; margin-bottom: 6px; line-height: 1.3; }
  .rules-list { list-style: none; margin: 4px 0 8px 0; }
  .rules-list li { font-size: 8.8px; color: #1f2937; margin-bottom: 4px; line-height: 1.38; }
  .rules-list li strong { color: #0f172a; }
  .badge-pill {
    display: inline-block;
    padding: 1.5px 6px;
    border-radius: 3px;
    font-size: 7.7px;
    font-weight: 700;
    white-space: nowrap;
  }
  .b-green { background: #dcfce7; color: #166534; }
  .b-indigo { background: #e0e7ff; color: #3730a3; }
  .b-amber { background: #fef3c7; color: #92400e; }
  .b-slate { background: #f1f5f9; color: #334155; }
  .privacy-box {
    border-top: 1.5px solid #991B2B;
    background: #f8fafc;
    padding: 7.5px 10px;
    margin-top: 6px;
    border-radius: 2px;
  }
  .privacy-title { font-size: 8.8px; font-weight: 800; color: #991B2B; margin-bottom: 3px; letter-spacing: 0.02em; }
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
    font-size: 8.1px;
    background: #f1f5f9;
    padding: 1px 4px;
    border-radius: 2px;
    color: #0f172a;
  }
</style>
</head>
<body>`;

const hdr = (code = 'SOP-COM-2026-10 | Uso interno') => `
  <div class="top-rule">
    <span class="brand">ARIAS GROUP</span>
    <span class="doc-code">${code}</span>
  </div>`;

const ftr = (page, total) => `
  <div class="footer-rule">
    <span>Seguridad SaaS · Autenticación de Doble Factor (2FA / TOTP) / Versión 1.1</span>
    <span>${String(page).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
  </div>`;

const TOTAL = 8;

const html = `${commonHead('SOP-COM-2026-10 — Módulo SaaS de Seguridad 2FA (TOTP RFC 6238) en Arias CRM')}

<!-- PAGE 1: PORTADA Y CONTROL DOCUMENTAL -->
<section class="page">
  <div>
    ${hdr()}
    <div style="margin-top:16px;">
      <div class="kicker">SEGURIDAD SAAS / PROCEDIMIENTO ESTÁNDAR DE OPERACIÓN</div>
      <div class="cover-title">Autenticación de Doble Factor (2FA)<br/>y Control Corporativo SaaS</div>
      <div class="cover-sub">Guía operativa y administrativa para activar, operar y auditar 2FA estándar TOTP (RFC 6238) compatible con Microsoft Authenticator y Sophos Intercept X for Mobile, códigos de respaldo de un solo uso y cierre automático por inactividad en Arias CRM</div>

      <div class="kicker" style="margin-top:14px;">CONTROL DOCUMENTAL</div>
      <table class="kv-table">
        <tr><td class="kv-key">Código</td><td class="kv-val">SOP-COM-2026-10</td></tr>
        <tr><td class="kv-key">Versión</td><td class="kv-val">1.1 · Add-on Comercial 2FA (TOTP) + 8 Códigos de Respaldo + Perfil SaaS Limpio + Auditoría</td></tr>
        <tr><td class="kv-key">Vigencia</td><td class="kv-val">Diciembre 2026 (Validado en entorno aislado con 239 pruebas automatizadas y QA E2E en navegador)</td></tr>
        <tr><td class="kv-key">Estándar técnico</td><td class="kv-val">TOTP RFC 6238 (códigos temporales de 6 dígitos cada 30 s) sobre Supabase Auth (<code>AAL1 → AAL2</code>)</td></tr>
        <tr><td class="kv-key">Apps compatibles</td><td class="kv-val"><strong>Microsoft Authenticator</strong>, <strong>Sophos Intercept X for Mobile</strong> (función Authenticator), Google Authenticator, Authy y 1Password — 100% web (PC y móvil responsive)</td></tr>
        <tr><td class="kv-key">Módulos cubiertos</td><td class="kv-val">Login (<code>/login</code>), Perfil de Usuario, Equipo → Seguridad 2FA (<code>/company/team</code>), Empresas → Licencias (<code>/admin/companies</code>) y Auditoría (<code>/admin/audit-log</code>)</td></tr>
      </table>

      <h3 class="sub-h">Responsables y roles operativos</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:30%;">Rol</th><th style="width:70%;">Alcance y responsabilidad</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Super Admin SaaS</strong></td><td>Habilita o desactiva el <strong>Add-on Comercial Seguridad 2FA</strong> por empresa cliente en <code>/admin/companies</code> y audita eventos globales.</td></tr>
          <tr><td><strong>Administrador de Empresa</strong></td><td>Define la política 2FA (Opcional / Solo Admins / Todo el equipo), el cierre por inactividad (5–480 min) y restablece el 2FA si un empleado cambia o pierde su celular.</td></tr>
          <tr><td><strong>Colaborador / Usuario</strong></td><td>Vincula su autenticador en 1 minuto (QR o clave manual Base32), resguarda sus 8 códigos de respaldo e ingresa su código de 6 dígitos al iniciar sesión.</td></tr>
        </tbody>
      </table>

      <h3 class="sub-h">Control de versiones</h3>
      <table class="inst">
        <thead>
          <tr><th style="width:14%;">Versión</th><th style="width:18%;">Fecha</th><th style="width:68%;">Descripción de implementación</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>1.0</strong></td><td>04 dic 2026</td><td>Lanzamiento integral en producción: Add-on SaaS multi-tenant (<code>mfa_addon_enabled</code>), políticas granulares, asistente QR + clave manual con iconos <code>?</code>, 8 códigos de respaldo (SHA-256), <code>ProtectedRoute</code> anti-bypass, reseteo admin auditado e <strong>Invariant 8</strong>.</td></tr>
          <tr><td><strong>1.1</strong></td><td>04 dic 2026</td><td>Limpieza ejecutiva del menú Perfil (<code>UserProfileModal</code>): se removió el bloque legacy de Notificaciones Telegram para dejar foco limpio en <strong>Seguridad 2FA</strong> y <strong>Cerrar sesión</strong> (sin alterar base de datos ni backend).</td></tr>
        </tbody>
      </table>

      <p class="body-p" style="color:#475569;">Distribución prevista: Dirección General, Equipo Comercial SaaS, Administradores de Empresas Cliente y Soporte Técnico.</p>
    </div>
  </div>
  ${ftr(1, TOTAL)}
</section>

<!-- PAGE 2: 01 / ARQUITECTURA Y FLUJO OPERATIVO (SVG) -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">01 / ARQUITECTURA Y FLUJO OPERATIVO</div>
    <h1 class="sec-h1">Flujo de autenticación AAL1 → AAL2 y cero regresiones</h1>
    <p class="lead-p">Todas las empresas existentes inician con <code>mfa_addon_enabled = false</code> y <code>mfa_policy = 'off'</code>, garantizando impacto cero en clientes actuales. Cuando una empresa activa el Add-on, el sistema aplica defensa en profundidad tanto en <code>Login.tsx</code> como en <code>ProtectedRoute.tsx</code> y en el backend (<code>mfa-management</code>).</p>

    <div class="diagram-wrap">
      <svg viewBox="0 0 700 228" width="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;border:1px solid #cbd5e1;border-radius:3px;background:#f8fafc;">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#142136"/>
          </marker>
          <marker id="arrRed" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#991B2B"/>
          </marker>
        </defs>

        <!-- Step 1: Login -->
        <rect x="14" y="22" width="136" height="58" rx="5" fill="#142136"/>
        <text x="82" y="42" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="800">1. LOGIN WEB (/login)</text>
        <text x="82" y="56" text-anchor="middle" fill="#cbd5e1" font-size="7.8">Correo + Contraseña o OTP</text>
        <text x="82" y="68" text-anchor="middle" fill="#93c5fd" font-size="7.5" font-weight="700">Sesión inicial AAL1</text>

        <line x1="150" y1="51" x2="180" y2="51" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Step 2: Decision -->
        <rect x="184" y="18" width="144" height="66" rx="5" fill="#ffffff" stroke="#991B2B" stroke-width="1.8"/>
        <text x="256" y="37" text-anchor="middle" fill="#991B2B" font-size="8.6" font-weight="800">2. EVALUACIÓN 2FA</text>
        <text x="256" y="51" text-anchor="middle" fill="#0f172a" font-size="8.2" font-weight="700">¿Factor TOTP verificado?</text>
        <text x="256" y="64" text-anchor="middle" fill="#475569" font-size="7.4">AuthProvider + ProtectedRoute</text>
        <text x="256" y="75" text-anchor="middle" fill="#475569" font-size="7.3">(Anti-bypass por URL directa)</text>

        <!-- Branch YES (Right) -->
        <line x1="328" y1="51" x2="372" y2="51" stroke="#991B2B" stroke-width="1.6" marker-end="url(#arrRed)"/>
        <text x="350" y="45" text-anchor="middle" fill="#991B2B" font-size="7.6" font-weight="800">SÍ</text>

        <!-- Step 3: Challenge -->
        <rect x="376" y="18" width="154" height="66" rx="5" fill="#fff1f2" stroke="#991B2B" stroke-width="1.4"/>
        <text x="453" y="36" text-anchor="middle" fill="#991B2B" font-size="8.5" font-weight="800">3. RETO 6 DÍGITOS</text>
        <text x="453" y="49" text-anchor="middle" fill="#111827" font-size="7.8" font-weight="700">Microsoft Auth / Sophos X</text>
        <text x="453" y="61" text-anchor="middle" fill="#475569" font-size="7.3">o Código de Respaldo (1 uso)</text>
        <text x="453" y="73" text-anchor="middle" fill="#991B2B" font-size="7.2">Rate-limit: máx. 5 intentos / 15m</text>

        <line x1="530" y1="51" x2="562" y2="51" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Step 4: Access AAL2 -->
        <rect x="566" y="20" width="120" height="62" rx="5" fill="#dcfce7" stroke="#15803d" stroke-width="1.6"/>
        <text x="626" y="40" text-anchor="middle" fill="#166534" font-size="9" font-weight="800">ACCESO AAL2</text>
        <text x="626" y="54" text-anchor="middle" fill="#14532d" font-size="7.7">CRM desbloqueado</text>
        <text x="626" y="66" text-anchor="middle" fill="#14532d" font-size="7.3">Timeout inactividad</text>

        <!-- Branch NO (Down) -->
        <line x1="256" y1="84" x2="256" y2="122" stroke="#142136" stroke-width="1.6" marker-end="url(#arr)"/>
        <text x="272" y="106" text-anchor="start" fill="#475569" font-size="7.6" font-weight="800">NO</text>

        <!-- Step 2B: Policy Check -->
        <rect x="168" y="126" width="176" height="58" rx="5" fill="#ffffff" stroke="#142136" stroke-width="1.5"/>
        <text x="256" y="144" text-anchor="middle" fill="#142136" font-size="8.4" font-weight="800">POLÍTICA DE LA EMPRESA</text>
        <text x="256" y="158" text-anchor="middle" fill="#475569" font-size="7.6">¿Add-on activo + Política exige</text>
        <text x="256" y="169" text-anchor="middle" fill="#475569" font-size="7.6">2FA al rol del usuario?</text>

        <!-- Left from 2B: Off/Optional -->
        <line x1="168" y1="155" x2="132" y2="155" stroke="#142136" stroke-width="1.5" marker-end="url(#arr)"/>
        <text x="150" y="149" text-anchor="middle" fill="#475569" font-size="7.3" font-weight="800">NO</text>
        <rect x="14" y="128" width="114" height="54" rx="5" fill="#e0e7ff" stroke="#3730a3" stroke-width="1.3"/>
        <text x="71" y="147" text-anchor="middle" fill="#3730a3" font-size="8.3" font-weight="800">ACCESO NORMAL</text>
        <text x="71" y="160" text-anchor="middle" fill="#1e1b4b" font-size="7.3">0 fricción (puede activar</text>
        <text x="71" y="171" text-anchor="middle" fill="#1e1b4b" font-size="7.3">2FA en su Perfil)</text>

        <!-- Right from 2B: Required Enrollment -->
        <line x1="344" y1="155" x2="372" y2="155" stroke="#991B2B" stroke-width="1.6" marker-end="url(#arrRed)"/>
        <text x="358" y="149" text-anchor="middle" fill="#991B2B" font-size="7.3" font-weight="800">SÍ</text>
        <rect x="376" y="126" width="154" height="58" rx="5" fill="#fef3c7" stroke="#b45309" stroke-width="1.5"/>
        <text x="453" y="143" text-anchor="middle" fill="#92400e" font-size="8.3" font-weight="800">ASISTENTE OBLIGATORIO</text>
        <text x="453" y="156" text-anchor="middle" fill="#78350f" font-size="7.5">1. App → 2. QR / Clave manual</text>
        <text x="453" y="168" text-anchor="middle" fill="#78350f" font-size="7.5">3. Guardar 8 códigos respaldo</text>

        <!-- Up-right from Required Enrollment to AAL2 -->
        <path d="M 530 155 L 626 155 L 626 85" fill="none" stroke="#15803d" stroke-width="1.6" marker-end="url(#arr)"/>

        <!-- Footer note inside SVG -->
        <text x="350" y="212" text-anchor="middle" fill="#475569" font-size="7.8" font-weight="600">Salvaguarda Anti-Lockout: Códigos de respaldo (SHA-256) + Botón Admin «Restablecer 2FA» + Auditoría automática en mfa_audit_logs</text>
      </svg>
    </div>

    <h3 class="sub-h">Políticas de acceso configurables por empresa</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:24%;">Política</th><th style="width:16%;">Estado badge</th><th style="width:60%;">Comportamiento operativo</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Desactivado (<code>off</code>)</strong></td><td><span class="badge-pill b-slate">Default</span></td><td>Acceso tradicional con contraseña u OTP por email. Ningún cliente existente cambia su operación.</td></tr>
        <tr><td><strong>Opcional (<code>optional</code>)</strong></td><td><span class="badge-pill b-indigo">Adopción gradual</span></td><td>Cada usuario puede activar 2FA voluntariamente desde su Perfil sin bloquear a quienes aún no lo vinculan.</td></tr>
        <tr><td><strong>Solo Admins (<code>required_admins</code>)</strong></td><td><span class="badge-pill b-amber">Gerencial</span></td><td>Exige 2FA obligatorio a todos los Administradores de Empresa; para colaboradores permanece opcional.</td></tr>
        <tr><td><strong>Todo el equipo (<code>required_all</code>)</strong></td><td><span class="badge-pill b-green">Corporativo máx.</span></td><td>Obliga a todo usuario de la empresa a completar el asistente QR antes de ver datos del CRM.</td></tr>
      </tbody>
    </table>

    <h3 class="sub-h">Blindaje técnico y aislamiento de módulos</h3>
    <ul class="rules-list">
      <li>• <strong>Aislamiento absoluto:</strong> No se modificó WhatsApp/Evolution, Calificador IA, Meta Ads/CAPI, Facturación, Cotizador ni el Portal Externo de Solicitudes (<code>/portal/solicitudes/*</code> permanece fuera de <code>ProtectedRoute</code>).</li>
      <li>• <strong>Cero exposición de hashes:</strong> Las tablas <code>user_mfa_recovery_codes</code> y <code>user_mfa_recovery_attempts</code> tienen <code>REVOKE ALL</code> para <code>anon</code> y <code>authenticated</code>; solo la Edge Function <code>mfa-management</code> las consulta.</li>
      <li>• <strong>Anti-IDOR entre empresas:</strong> Un <code>company_admin</code> únicamente puede ver o restablecer el 2FA de su propia empresa o workspaces hijos, y jamás de un <code>super_admin</code>.</li>
      <li>• <strong>Ayuda visual universal (<code>?</code>):</strong> Cada pantalla, política y paso del asistente incorpora un icono <code>?</code> explicativo en español claro para que cualquier usuario opere sin fricción.</li>
    </ul>
  </div>
  ${ftr(2, TOTAL)}
</section>

<!-- PAGE 3: 02 / ACTIVACIÓN DESDE EL PERFIL DE USUARIO -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">02 / GUÍA DEL USUARIO — ACTIVACIÓN</div>
    <h1 class="sec-h1">Activar 2FA desde el Perfil en menos de 1 minuto</h1>
    <p class="lead-p">Cualquier usuario cuya empresa tenga el Add-on activo puede vincular su celular desde el menú superior de Perfil. Si la empresa tiene política obligatoria, el asistente se abre automáticamente al iniciar sesión.</p>

    <div class="shot-frame compact-88">
      <img src="${sProfile2fa}" alt="Perfil de usuario con tarjeta Seguridad 2FA" />
      <div class="callout-box" style="left:72.0%; top:16.4%; width:25.2%; height:5.4%;">
        <span class="callout-tag side-left">1. Estado 2FA e icono ? de ayuda</span>
      </div>
      <div class="callout-box" style="left:73.3%; top:26.5%; width:22.4%; height:5.2%;">
        <span class="callout-tag side-left">2. Clic en «Activar 2FA en 1 minuto»</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 1. Panel de Perfil (<code>UserProfileModal</code>) con tarjeta dedicada de Seguridad 2FA, icono de ayuda <code>?</code> y acceso directo al asistente guiado.</div>

    <div class="step-hdr"><span class="num">PASO 1</span> Abrir la tarjeta Seguridad 2FA</div>
    <p class="body-p">Haz clic en tu icono de perfil en la esquina superior derecha del CRM. Verás el estado actual (<strong>Inactivo</strong> o <strong>● Activo</strong>), el icono interactivo <code>?</code> con la explicación rápida y el botón <strong>Activar 2FA en 1 minuto</strong>.</p>

    <div class="step-hdr"><span class="num">PASO 2</span> Preparar tu app autenticadora (Microsoft Authenticator o Sophos Intercept X)</div>
    <p class="body-p">En el Paso 1 del asistente, confirma que tienes instalada cualquiera de las apps corporativas estándar en tu teléfono (iOS o Android) y presiona <strong>Generar Código QR</strong>:</p>

    <table class="inst">
      <thead>
        <tr><th style="width:28%;">App Autenticadora</th><th style="width:72%;">Ruta rápida dentro de la app del celular</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Microsoft Authenticator</strong></td><td>Tocar <strong>+</strong> (Agregar cuenta) → elegir <strong>Otra cuenta (Google, Facebook, etc.)</strong> → escanear el código QR de Arias CRM.</td></tr>
        <tr><td><strong>Sophos Intercept X for Mobile</strong></td><td>Abrir menú lateral → entrar a <strong>Authenticator</strong> → tocar <strong>+</strong> → escanear el QR o elegir entrada manual con la clave Base32.</td></tr>
        <tr><td><strong>Google Authenticator / Authy</strong></td><td>Tocar <strong>+</strong> → elegir <strong>Escanear un código QR</strong> o <strong>Ingresar clave de configuración</strong> (basada en tiempo).</td></tr>
      </tbody>
    </table>

    <p class="body-p"><strong>Nota importante (100% web):</strong> El usuario NO necesita descargar ninguna app móvil de Arias CRM. El CRM se sigue operando desde el navegador de PC o celular responsive; el autenticador vive únicamente en el teléfono del usuario.</p>
  </div>
  ${ftr(3, TOTAL)}
</section>

<!-- PAGE 4: 03 / VINCULACIÓN CON QR Y CLAVE MANUAL BASE32 -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">03 / GUÍA DEL USUARIO — VINCULACIÓN QR</div>
    <h1 class="sec-h1">Escanear QR o copiar clave manual (respaldo Sophos / móvil)</h1>
    <p class="lead-p">El Paso 2 del asistente muestra simultáneamente un código QR vectorial de alta precisión y la <strong>clave secreta manual Base32</strong> formateada en bloques de 4 caracteres, imprescindible cuando el usuario entra desde el navegador móvil o cuando Sophos Intercept X prefiere ingreso manual.</p>

    <div class="shot-frame compact-88">
      <img src="${sWizardQr}" alt="Asistente 2FA Paso 2 con QR y clave manual Base32" />
      <div class="callout-box" style="left:35.0%; top:40.2%; width:12.8%; height:20.4%;">
        <span class="callout-tag side-left">1. Código QR estándar RFC 6238</span>
      </div>
      <div class="callout-box" style="left:48.4%; top:43.0%; width:17.2%; height:9.5%;">
        <span class="callout-tag side-right">2. Clave manual Base32 + botón Copiar</span>
      </div>
      <div class="callout-box" style="left:33.8%; top:66.6%; width:32.4%; height:6.5%;">
        <span class="callout-tag side-left">3. Ingresar 6 dígitos de la app</span>
      </div>
      <div class="callout-box" style="left:40.2%; top:74.4%; width:26.0%; height:5.6%;">
        <span class="callout-tag side-right">4. Confirmar y Activar 2FA</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 2. Asistente <code>MfaSetupModal</code> (Paso 2): QR generado por <code>QRCodeSVG</code>, clave Base32 copiable con icono <code>?</code> y confirmación inmediata de 6 dígitos.</div>

    <div class="step-hdr"><span class="num">PASO 1</span> Escanear el QR o pegar la clave manual</div>
    <p class="body-p">Apunta la cámara desde Microsoft Authenticator o Sophos Intercept X al recuadro <strong>[1]</strong>. Si estás navegando desde el mismo celular o el escáner rechaza la cámara, presiona <strong>Copiar</strong> en el bloque <strong>[2]</strong> y pega la clave en la opción «Ingresar clave manualmente» de tu autenticador.</p>

    <div class="step-hdr"><span class="num">PASO 2</span> Validar el primer código de 6 dígitos</div>
    <p class="body-p">Inmediatamente aparecerá una cuenta llamada <strong>Arias CRM</strong> con un número de 6 dígitos que se renueva cada 30 segundos. Escríbelo en el campo <strong>[3]</strong> y presiona <strong>Confirmar y Activar 2FA [4]</strong>. El sistema valida el reto y promueve la sesión a nivel <code>AAL2</code>.</p>

    <div class="privacy-box">
      <div class="privacy-title">LIMPIEZA AUTOMÁTICA DE INTENTOS INCOMPLETOS</div>
      <p class="body-p" style="margin-bottom:0;">Si un usuario cierra el asistente antes de confirmar los 6 dígitos, al volver a abrirlo el sistema elimina automáticamente cualquier factor <code>unverified</code> huérfano para que el nuevo QR funcione siempre al primer intento.</p>
    </div>
  </div>
  ${ftr(4, TOTAL)}
</section>

<!-- PAGE 5: 04 / CÓDIGOS DE RESPALDO DE EMERGENCIA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">04 / CONTINUIDAD OPERATIVA — RESPALDO</div>
    <h1 class="sec-h1">Resguardo de los 8 códigos de respaldo de un solo uso</h1>
    <p class="lead-p">Al confirmar el primer código TOTP, el Paso 3 entrega automáticamente <strong>8 códigos de emergencia</strong> generados criptográficamente (sin caracteres ambiguos <code>0/O/1/I/L</code>). Estos códigos permiten recuperar el acceso si el usuario pierde o cambia su teléfono.</p>

    <div class="shot-frame compact-88">
      <img src="${sWizardCodes}" alt="Asistente 2FA Paso 3 con 8 códigos de respaldo" />
      <div class="callout-box" style="left:52.4%; top:42.4%; width:13.8%; height:4.3%;">
        <span class="callout-tag side-right">1. Copiar o Descargar .txt</span>
      </div>
      <div class="callout-box" style="left:33.7%; top:48.0%; width:32.6%; height:20.4%;">
        <span class="callout-tag side-left">2. 8 códigos únicos (visibles 1 sola vez)</span>
      </div>
      <div class="callout-box" style="left:33.7%; top:69.7%; width:32.6%; height:5.2%;">
        <span class="callout-tag side-left">3. Casilla obligatoria de confirmación</span>
      </div>
      <div class="callout-box" style="left:33.7%; top:76.3%; width:32.6%; height:5.8%;">
        <span class="callout-tag side-right">4. Finalizar y Continuar al CRM</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 3. Asistente <code>MfaSetupModal</code> (Paso 3): entrega única de los 8 códigos de respaldo, botones de exportación rápida y validación de resguardo.</div>

    <h3 class="sub-h">Reglas de seguridad de los códigos de respaldo</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:28%;">Control</th><th style="width:72%;">Implementación en Arias CRM</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>Almacenamiento cifrado</strong></td><td>El servidor nunca guarda los códigos en texto plano; únicamente almacena su hash <strong>SHA-256 con salt aleatorio</strong> por código.</td></tr>
        <tr><td><strong>Un solo uso (burn-on-use)</strong></td><td>Al utilizar un código para recuperar acceso, queda quemado permanentemente (<code>used_at</code>), se desvincula el teléfono perdido y el sistema guía al usuario a vincular su nuevo celular.</td></tr>
        <tr><td><strong>Protección anti fuerza bruta</strong></td><td>Límite estricto en servidor de <strong>5 intentos fallidos por ventana de 15 minutos</strong> (<code>HTTP 429</code> + evento en auditoría).</td></tr>
        <tr><td><strong>Regeneración segura</strong></td><td>Desde <strong>Perfil → Seguridad 2FA → Nuevos respaldos</strong>, el usuario con sesión verificada <code>AAL2</code> puede generar 8 códigos nuevos (invalidando los anteriores).</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(5, TOTAL)}
</section>

<!-- PAGE 6: 05 / INICIO DE SESIÓN EN 2 PASOS -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">05 / OPERACIÓN DIARIA — LOGIN AAL2</div>
    <h1 class="sec-h1">Inicio de sesión diario con Verificación en 2 Pasos</h1>
    <p class="lead-p">Una vez activo el 2FA, el usuario inicia sesión normalmente con correo y contraseña (o código OTP por correo) y el CRM presenta de inmediato la pantalla de <strong>Verificación en 2 Pasos</strong> sin salir del flujo de acceso.</p>

    <div class="shot-frame compact-88">
      <img src="${sLoginStep2}" alt="Pantalla de Login Paso 2 Verificación 2FA" />
      <div class="callout-box" style="left:11.4%; top:33.4%; width:19.8%; height:4.0%;">
        <span class="callout-tag side-right">1. Título + icono ? de ayuda rápida</span>
      </div>
      <div class="callout-box" style="left:5.7%; top:45.2%; width:31.5%; height:4.4%;">
        <span class="callout-tag side-right">2. Apps compatibles (MS Auth / Sophos)</span>
      </div>
      <div class="callout-box" style="left:5.7%; top:53.5%; width:31.5%; height:14.4%;">
        <span class="callout-tag side-right">3. Campo 6 dígitos + Verificar y Entrar</span>
      </div>
      <div class="callout-box" style="left:9.0%; top:70.2%; width:24.8%; height:5.5%;">
        <span class="callout-tag bottom">4. Acceso con código de respaldo si perdió celular</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 4. Paso 2 en <code>/login</code> (<code>MfaChallengePanel</code>): entrada numérica compatible con autocompletado móvil, ayuda contextual <code>?</code> y enlace de recuperación.</div>

    <h3 class="sub-h">Resolución rápida de incidencias comunes</h3>
    <table class="inst">
      <thead>
        <tr><th style="width:32%;">Situación</th><th style="width:68%;">Acción recomendada</th></tr>
      </thead>
      <tbody>
        <tr><td><strong>«Código incorrecto o expirado»</strong></td><td>Esperar al siguiente ciclo de 30 segundos y verificar que el teléfono tenga activada la opción <strong>Fecha y hora automática</strong> (requerido por RFC 6238).</td></tr>
        <tr><td><strong>Perdió o cambió de celular (tiene respaldos)</strong></td><td>Hacer clic en <strong>«¿Perdiste o cambiaste tu celular? Usar código de respaldo» [4]</strong>, ingresar uno de sus 8 códigos <code>XXXX-XXXX</code> y vincular el nuevo celular.</td></tr>
        <tr><td><strong>Perdió celular y no tiene respaldos</strong></td><td>Solicitar al <strong>Administrador de su empresa</strong> ejecutar <strong>Restablecer 2FA</strong> en <code>Equipo → Seguridad 2FA</code> (queda auditado).</td></tr>
        <tr><td><strong>Intento de salto por URL directa</strong></td><td><code>ProtectedRoute.tsx</code> intercepta cualquier acceso directo a <code>/dashboard</code> u otra ruta privada sin sesión <code>AAL2</code> y muestra el reto 2FA en pantalla completa.</td></tr>
      </tbody>
    </table>
  </div>
  ${ftr(6, TOTAL)}
</section>

<!-- PAGE 7: 06 / PANEL DE ADMINISTRACIÓN DE EMPRESA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">06 / ADMINISTRACIÓN POR EMPRESA</div>
    <h1 class="sec-h1">Gestión de políticas, inactividad y reseteo en Equipo</h1>
    <p class="lead-p">Los Administradores de Empresa cuentan con la nueva pestaña <strong>Seguridad 2FA</strong> dentro de <code>Equipo (/company/team)</code> para supervisar la adopción en tiempo real, cambiar la política corporativa, configurar el cierre por inactividad y restablecer accesos de forma auditada.</p>

    <div class="shot-frame compact-88">
      <img src="${sTeamPanel}" alt="Equipo pestaña Seguridad 2FA" />
      <div class="callout-box" style="left:85.2%; top:7.7%; width:11.2%; height:4.4%;">
        <span class="callout-tag side-left">1. Pestaña Seguridad 2FA</span>
      </div>
      <div class="callout-box" style="left:19.8%; top:14.2%; width:77.2%; height:13.8%;">
        <span class="callout-tag">2. Estado del Add-on + indicador comercial</span>
      </div>
      <div class="callout-box" style="left:19.8%; top:41.2%; width:77.2%; height:34.8%;">
        <span class="callout-tag right">3. 4 Políticas 2FA (con iconos ?) + Cierre inactividad</span>
      </div>
      <div class="callout-box" style="left:85.8%; top:92.6%; width:9.4%; height:4.5%;">
        <span class="callout-tag side-left">4. Restablecer 2FA con auditoría</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 5. Panel <code>CompanyMfaSecurityPanel</code> en <code>/company/team</code>: métricas KPI, tarjetas visuales de política con ayuda <code>?</code>, timeout configurable y tabla de colaboradores.</div>

    <div class="step-hdr"><span class="num">PASO 1</span> Seleccionar la política y el cierre por inactividad</div>
    <p class="body-p">Elige una de las 4 tarjetas visuales <strong>[3]</strong> (cada una incluye un icono <code>?</code> con explicación), ajusta el tiempo de cierre automático por inactividad (5 a 480 min; recomendado: 30 min) y presiona <strong>Guardar política</strong>.</p>

    <div class="step-hdr"><span class="num">PASO 2</span> Restablecer el 2FA de un colaborador (pérdida o cambio de celular)</div>
    <p class="body-p">Ubica al usuario en la tabla <strong>Estado 2FA del Equipo</strong> (o en el modal de edición del colaborador en <code>Directorio</code>), presiona <strong>Restablecer 2FA [4]</strong>, ingresa el motivo opcional y confirma. Se eliminan sus factores anteriores y códigos de respaldo, y queda registrado en Auditoría.</p>
  </div>
  ${ftr(7, TOTAL)}
</section>

<!-- PAGE 8: 07 / CONTROL COMERCIAL SAAS Y AUDITORÍA -->
<section class="page">
  <div>
    ${hdr()}
    <div class="kicker">07 / CONTROL COMERCIAL SAAS Y AUDITORÍA</div>
    <h1 class="sec-h1">Habilitación del Add-on por empresa y trazabilidad 2FA</h1>
    <p class="lead-p">Como plataforma SaaS multi-tenant, el Super Admin decide desde <code>Admin → Empresas → Licencias</code> qué empresas tienen habilitado comercialmente el <strong>Add-on Seguridad 2FA</strong>, y consulta la trazabilidad completa en <code>Admin → Auditoría</code>.</p>

    <div class="shot-frame compact-72">
      <img src="${sCompaniesAddon}" alt="Admin Empresas Licencias Add-on Comercial 2FA" />
      <div class="callout-box" style="left:34.3%; top:21.7%; width:44.3%; height:17.0%;">
        <span class="callout-tag bottom right">1. Control comercial Add-on 2FA + Política inicial</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 6. Pestaña <strong>Licencias</strong> en <code>/admin/companies</code>: interruptor del Add-on comercial 2FA por tenant cliente.</div>

    <div class="shot-frame compact-72">
      <img src="${sAuditLog}" alt="Audit Log sección Auditoría de Seguridad 2FA" />
      <div class="callout-box" style="left:19.8%; top:44.4%; width:77.2%; height:30.2%;">
        <span class="callout-tag right">2. Historial dedicado de eventos 2FA (IP, actor y fecha)</span>
      </div>
    </div>
    <div class="fig-cap" style="text-align:center;">Figura 7. Bloque <strong>Auditoría de Seguridad 2FA</strong> en <code>/admin/audit-log</code> con registro de activaciones, códigos de respaldo, políticas y reseteos.</div>

    <div class="privacy-box">
      <div class="privacy-title">CLÁUSULA DE USO INTERNO, DESPLIEGUE Y SEGURIDAD</div>
      <p class="body-p" style="margin-bottom:0;">Documento de uso interno de <strong>Arias Group</strong>. Todo cambio a producción en base de datos (<code>20261204120000_enterprise_mfa_2fa_system.sql</code>), Edge Function (<code>mfa-management</code>) o rama <code>main</code> requiere aprobación previa de Dirección General y paso completo de <code>npm run verify:all</code> (239 pruebas / 8 invariantes críticos con 0 fallos).</p>
    </div>
  </div>
  ${ftr(8, TOTAL)}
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
