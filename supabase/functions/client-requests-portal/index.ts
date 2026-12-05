// ═══════════════════════════════════════════════════════════════════════════════
// EDGE FUNCTION: client-requests-portal
// Purpose:
//   1. External SaaS Client Requests Portal (OTP 6-digit login via Resend,
//      30-day persistent sessions, shared company board, Ctrl+V signed uploads,
//      client-ordered queue with strict server-side lock outside 'queued',
//      client approval/adjustment decisions).
//   2. Authenticated Staff Actions (Resend status/due-date email notifications,
//      signed uploads for Ctrl+V technician replies).
// Security:
//   - verify_jwt = false in config.toml because external clients authenticate
//     with SHA-256 hashed 30-day portal sessions, NOT Supabase CRM accounts.
//   - Staff actions explicitly verify Supabase Auth JWT, active profile, and company_id.
//   - NEVER exposes internal_notes, linked_ticket_id, company_id, or is_internal=true
//     comments to external clients.
//   - Strict tenant-scoped storage path validation prevents cross-tenant signed URL reads.
// ═══════════════════════════════════════════════════════════════════════════════

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_PUBLIC_ORIGINS = new Set([
  "https://www.ariascrm.com",
  "https://ariascrm.com",
  "https://crm.ariasdefense.com",
  "http://localhost:5173",
  "http://localhost:4173",
  "http://127.0.0.1:5173",
]);

function resolveAllowedOrigin(req: Request): string {
  const origin = String(req.headers.get("origin") || "").trim();
  if (ALLOWED_PUBLIC_ORIGINS.has(origin)) return origin;
  if (/^https:\/\/[a-z0-9-]+\.ariascrm\.com$/i.test(origin)) return origin;
  return "https://www.ariascrm.com";
}

function buildCorsHeaders(req: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveAllowedOrigin(req),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const STORAGE_BUCKET = "lead-documents";
const OTP_TTL_MINUTES = 10;
const SESSION_TTL_DAYS = 30;
const MAX_OTP_ATTEMPTS = 5;
const MAX_OTPS_PER_EMAIL_15M = 5;
const MAX_OTPS_PER_IP_15M = 20;
const MAX_OTPS_PER_ACCOUNT_15M = 30;
const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/csv": "csv",
  "text/plain": "txt",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
};

const ALLOWED_MIME_TYPES = new Set(Object.keys(MIME_TO_EXT));

const STATUS_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  queued: { label: "En cola", color: "#334155", bg: "#f1f5f9" },
  in_review: { label: "En revisión", color: "#6d28d9", bg: "#f5f3ff" },
  in_progress: { label: "En progreso", color: "#1d4ed8", bg: "#eff6ff" },
  waiting_client: { label: "Esperando tu respuesta", color: "#b45309", bg: "#fffbeb" },
  ready_for_approval: { label: "Listo para aprobar", color: "#0f766e", bg: "#f0fdfa" },
  completed: { label: "Completado", color: "#047857", bg: "#ecfdf5" },
};

interface AttachmentMeta {
  path: string;
  name: string;
  mime_type: string;
  size: number;
  uploaded_at: string;
  uploaded_by?: string;
  signed_url?: string | null;
}

function getClientIp(req: Request): string | null {
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim().slice(0, 64);
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim().slice(0, 64);
  const realIp = req.headers.get("x-real-ip");
  return realIp ? realIp.trim().slice(0, 64) : null;
}

function isSafeScopedPath(rawPath: unknown, expectedPrefix: string): rawPath is string {
  if (typeof rawPath !== "string" || !rawPath || rawPath.length > 512) return false;
  if (!expectedPrefix || !rawPath.startsWith(expectedPrefix)) return false;
  if (rawPath.includes("..") || rawPath.includes("\\") || rawPath.includes("//") || rawPath.includes("\0")) {
    return false;
  }
  const lower = rawPath.toLowerCase();
  if (lower.includes("%2e") || lower.includes("%2f") || lower.includes("%5c") || lower.includes("%00")) {
    return false;
  }
  return true;
}

function sanitizeIncomingAttachments(
  raw: unknown,
  expectedPrefix: string,
  maxItems: number
): AttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: AttachmentMeta[] = [];
  for (const item of raw.slice(0, maxItems)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (!isSafeScopedPath(obj.path, expectedPrefix)) continue;
    const mime = String(obj.mime_type || "application/octet-stream").slice(0, 120);
    if (!ALLOWED_MIME_TYPES.has(mime)) continue;
    const size = Math.max(0, Math.min(MAX_FILE_BYTES, Number(obj.size) || 0));
    out.push({
      path: obj.path,
      name: String(obj.name || "adjunto").trim().slice(0, 180) || "adjunto",
      mime_type: mime,
      size,
      uploaded_at: typeof obj.uploaded_at === "string" ? obj.uploaded_at.slice(0, 40) : new Date().toISOString(),
      ...(obj.uploaded_by ? { uploaded_by: String(obj.uploaded_by).trim().slice(0, 120) } : {}),
    });
  }
  return out;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateSixDigitOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const num = 100000 + (arr[0] % 900000);
  return String(num);
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Tenant-isolated Resend config: checks ONLY this company's row, then falls back to platform env key.
// NEVER borrows another tenant's marketing_integrations API key.
async function getResendConfig(supabase: ReturnType<typeof createClient>, companyId: string) {
  const { data: tenantResend } = await supabase
    .from("marketing_integrations")
    .select("settings")
    .eq("company_id", companyId)
    .eq("provider", "resend")
    .eq("is_active", true)
    .maybeSingle();

  const tenantSettings = (tenantResend?.settings || null) as Record<string, string> | null;
  if (tenantSettings?.apiKey) return tenantSettings;

  const envKey = Deno.env.get("RESEND_API_KEY");
  if (envKey) {
    return {
      apiKey: envKey,
      senderEmail: Deno.env.get("RESEND_SENDER_EMAIL") || "notificaciones@ariascrm.com",
      senderName: Deno.env.get("RESEND_SENDER_NAME") || "Arias CRM · Soporte",
    };
  }
  return null;
}

async function sendResendEmail(
  supabase: ReturnType<typeof createClient>,
  companyId: string,
  to: string | string[],
  subject: string,
  html: string,
  fromNameFallback = "Portal de Solicitudes"
): Promise<{ sent: boolean; id?: string; error?: string }> {
  const cfg = await getResendConfig(supabase, companyId);
  if (!cfg?.apiKey) {
    return { sent: false, error: "Servicio de correo no configurado." };
  }
  const senderEmail = cfg.senderEmail || "notificaciones@ariascrm.com";
  const senderName = cfg.senderName || fromNameFallback;
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (recipients.length === 0) {
    return { sent: false, error: "Sin destinatarios de correo" };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      from: `${senderName} <${senderEmail}>`,
      to: recipients,
      subject,
      html,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("[client-requests-portal] Resend error:", res.status, errText);
    return { sent: false, error: "No se pudo entregar el correo en este momento." };
  }

  const data = await res.json().catch(() => ({}));
  return { sent: true, id: data?.id };
}

// Single batched Storage signing call with strict tenant-prefix validation
async function signAttachments(
  supabase: ReturnType<typeof createClient>,
  attachments: unknown,
  expectedPrefix: string
): Promise<AttachmentMeta[]> {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  const safeItems = (attachments as Record<string, unknown>[]).filter((att) =>
    isSafeScopedPath(att?.path, expectedPrefix)
  ) as unknown as AttachmentMeta[];

  if (safeItems.length === 0) return [];

  const uniquePaths = Array.from(new Set(safeItems.map((a) => a.path)));
  const urlByPath = new Map<string, string | null>();

  const { data: signedList, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrls(uniquePaths, 3600);

  if (!error && Array.isArray(signedList)) {
    for (const entry of signedList) {
      if (entry?.path) {
        urlByPath.set(entry.path, entry.signedUrl || null);
      }
    }
  } else {
    console.error("[client-requests-portal] createSignedUrls error:", error);
  }

  return safeItems.map((att) => ({
    ...att,
    signed_url: urlByPath.get(att.path) || null,
  }));
}

async function validatePortalSession(supabase: ReturnType<typeof createClient>, sessionToken: string) {
  if (!sessionToken || typeof sessionToken !== "string" || sessionToken.length < 32) {
    return null;
  }
  const tokenHash = await sha256Hex(sessionToken);
  const { data: sess } = await supabase
    .from("client_portal_sessions")
    .select(`
      id, portal_account_id, portal_user_id, expires_at, revoked_at,
      account:client_portal_accounts(id, company_id, name, slug, software_name, modules, logo_url, accent_color, is_active, last_reordered_by_name, last_reordered_at, survey_requested_at),
      user:client_portal_users(id, company_id, portal_account_id, email, full_name, phone, role_label, is_active)
    `)
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  const s = sess as any;
  if (!s || !s.account?.is_active || !s.user?.is_active) return null;
  // Cross-tenant belt-and-suspenders check
  if (s.user.company_id !== s.account.company_id || s.user.portal_account_id !== s.account.id) {
    return null;
  }
  return s;
}

async function verifyStaffAuth(req: Request, supabase: ReturnType<typeof createClient>) {
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const { data: userRes, error } = await supabase.auth.getUser(token);
  if (error || !userRes?.user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, company_id, full_name, role, email, is_active, is_platform_owner")
    .eq("id", userRes.user.id)
    .maybeSingle();

  const p = profile as any;
  if (!p || p.is_active === false) return null;
  return { user: userRes.user, profile: p };
}

function sanitizeRequestForClient(reqRow: Record<string, unknown> | null | undefined) {
  const {
    internal_notes: _hiddenNotes,
    linked_ticket_id: _hiddenTicket,
    company_id: _hiddenCompany,
    ...safe
  } = reqRow || {};
  return safe;
}

function resolveSafePortalOrigin(): string {
  const configured = String(Deno.env.get("APP_PUBLIC_ORIGIN") || "").trim().replace(/\/$/, "");
  if (configured && /^https:\/\/[a-z0-9.-]+$/i.test(configured)) {
    return configured;
  }
  return "https://www.ariascrm.com";
}

function buildOtpEmailHtml(params: {
  companyName: string;
  softwareName: string;
  code: string;
  recipientName: string;
}) {
  return `
    <div style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px 20px;background:#f8fafc;">
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <div style="border-top:4px solid #0f172a;padding:24px 28px 16px;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
            ${escapeHtml(params.companyName)} · ${escapeHtml(params.softwareName)}
          </p>
          <h1 style="margin:0;font-size:20px;font-weight:800;color:#0f172a;">Tu código de acceso al Portal</h1>
        </div>
        <div style="padding:8px 28px 28px;color:#334155;font-size:14px;line-height:1.6;">
          <p style="margin:0 0 16px;">Hola <strong>${escapeHtml(params.recipientName)}</strong>, usa este código de 6 dígitos para entrar al portal de solicitudes de tu empresa:</p>
          <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:18px;text-align:center;margin:16px 0 18px;">
            <span style="font-size:34px;font-weight:800;letter-spacing:0.24em;color:#0f172a;font-family:Consolas,monospace;">${escapeHtml(params.code)}</span>
          </div>
          <p style="margin:0;font-size:12px;color:#64748b;">Válido por <strong>${OTP_TTL_MINUTES} minutos</strong>. Tu sesión quedará activa 30 días en este dispositivo para que no tengas que pedir código cada vez.</p>
        </div>
      </div>
    </div>
  `;
}

function buildStatusEmailHtml(params: {
  accountName: string;
  softwareName: string;
  requestCode: string;
  title: string;
  requestType: string;
  statusKey: string;
  dueDate: string | null;
  customMessage: string | null;
  portalUrl: string;
}) {
  const st = STATUS_LABELS[params.statusKey] || STATUS_LABELS.queued;
  const typeLabel = params.requestType === "feature" ? "Mejora / Personalización" : "Error del sistema";
  const dueRow = params.dueDate
    ? `<p style="margin:8px 0 0;font-size:13px;color:#334155;"><strong>Fecha tentativa de entrega:</strong> ${escapeHtml(params.dueDate)}</p>`
    : "";
  const msgBlock = params.customMessage
    ? `<div style="margin:16px 0;padding:14px 16px;background:#f8fafc;border-left:3px solid #0f172a;border-radius:6px;font-size:13.5px;color:#1e293b;white-space:pre-line;">${escapeHtml(params.customMessage)}</div>`
    : "";
  const approveHint =
    params.statusKey === "ready_for_approval"
      ? `<p style="margin:12px 0 0;font-size:13px;color:#0f766e;font-weight:600;">Ingresa al portal para probar la entrega y pulsar "Aprobar y cerrar" o solicitar un ajuste.</p>`
      : params.statusKey === "waiting_client"
        ? `<p style="margin:12px 0 0;font-size:13px;color:#b45309;font-weight:600;">Necesitamos tu respuesta o información adicional en el portal para continuar.</p>`
        : "";

  return `
    <div style="font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px 20px;background:#f8fafc;">
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <div style="border-top:4px solid #0f172a;padding:22px 28px 14px;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;">
            ${escapeHtml(params.accountName)} · ${escapeHtml(params.softwareName)}
          </p>
          <h1 style="margin:0;font-size:18px;font-weight:800;color:#0f172a;">Actualización de tu solicitud ${escapeHtml(params.requestCode)}</h1>
        </div>
        <div style="padding:10px 28px 28px;color:#334155;font-size:14px;line-height:1.55;">
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:14px;">
            <p style="margin:0 0 6px;font-size:12px;color:#64748b;font-weight:600;">${escapeHtml(typeLabel)}</p>
            <p style="margin:0 0 12px;font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(params.title)}</p>
            <span style="display:inline-block;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;background:${st.bg};color:${st.color};border:1px solid ${st.color}33;">
              Estado actual: ${escapeHtml(st.label)}
            </span>
            ${dueRow}
          </div>
          ${msgBlock}
          ${approveHint}
          <div style="margin-top:22px;">
            <a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 20px;border-radius:10px;">
              Ver solicitud en el portal →
            </a>
          </div>
        </div>
      </div>
    </div>
  `;
}

serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  const json = (payload: unknown, status = 200) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = (await req.json().catch(() => ({}))) as Record<string, any>;
    const action = String(body?.action || "");

    // ─── 1. PUBLIC: Get Portal Branding by Slug ──────────────────────────────
    if (action === "get_portal_info") {
      const slug = String(body?.slug || "").trim().toLowerCase();
      if (!slug) return json({ error: "Portal no especificado" }, 400);

      const { data: account } = await supabase
        .from("client_portal_accounts")
        .select("id, name, slug, software_name, modules, logo_url, accent_color, is_active, company:companies(name)")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();

      if (!account) {
        return json({ error: "Este portal de solicitudes no existe o fue desactivado." }, 404);
      }

      const acc = account as any;
      return json({
        account: {
          id: acc.id,
          name: acc.name,
          slug: acc.slug,
          software_name: acc.software_name,
          modules: Array.isArray(acc.modules) ? acc.modules : [],
          logo_url: acc.logo_url,
          accent_color: acc.accent_color || "#0f172a",
          provider_name: acc.company?.name || "Soporte Técnico",
        },
      });
    }

    // ─── 2. PUBLIC: Request 6-Digit OTP via Resend ───────────────────────────
    if (action === "request_otp") {
      const slug = String(body?.slug || "").trim().toLowerCase();
      const email = String(body?.email || "").trim().toLowerCase();
      const providedName = String(body?.full_name || "").trim();
      const clientIp = getClientIp(req);

      if (!slug || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: "Ingresa un correo electrónico válido." }, 400);
      }

      const { data: account } = await supabase
        .from("client_portal_accounts")
        .select("id, company_id, name, slug, software_name, allowed_domains, is_active")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();

      if (!account) {
        return json({ error: "Portal no encontrado o inactivo." }, 404);
      }

      const acc = account as any;

      // 3-tier rate limiting (email + account + IP) BEFORE user check to blunt enumeration/mailbombing
      const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const rateChecks = [
        supabase
          .from("client_portal_otp_codes")
          .select("id", { count: "exact", head: true })
          .eq("portal_account_id", acc.id)
          .eq("email", email)
          .gte("created_at", windowStart),
        supabase
          .from("client_portal_otp_codes")
          .select("id", { count: "exact", head: true })
          .eq("portal_account_id", acc.id)
          .gte("created_at", windowStart),
      ];
      if (clientIp) {
        rateChecks.push(
          supabase
            .from("client_portal_otp_codes")
            .select("id", { count: "exact", head: true })
            .eq("client_ip", clientIp)
            .gte("created_at", windowStart)
        );
      }

      const [emailRate, accountRate, ipRate] = await Promise.all(rateChecks);
      if (
        (emailRate.count || 0) >= MAX_OTPS_PER_EMAIL_15M ||
        (accountRate.count || 0) >= MAX_OTPS_PER_ACCOUNT_15M ||
        (ipRate && (ipRate.count || 0) >= MAX_OTPS_PER_IP_15M)
      ) {
        return json({ error: "Demasiados intentos. Espera unos minutos antes de pedir otro código." }, 429);
      }

      // Check existing user (strictly scoped to account + company_id) or allowed corporate domain
      const { data: existingUser } = await supabase
        .from("client_portal_users")
        .select("id, email, full_name, is_active")
        .eq("portal_account_id", acc.id)
        .eq("company_id", acc.company_id)
        .eq("email", email)
        .maybeSingle();

      const recipientName = existingUser?.full_name || providedName || email.split("@")[0];
      let needsName = false;

      if (existingUser) {
        if (!existingUser.is_active) {
          return json({ error: "No pudimos enviar un código a este correo. Contacta al administrador del portal." }, 403);
        }
      } else {
        const domain = email.split("@")[1] || "";
        const allowed = (acc.allowed_domains || []).some(
          (d: string) => String(d || "").trim().toLowerCase().replace(/^@/, "") === domain
        );
        if (!allowed) {
          return json(
            {
              error:
                "No pudimos enviar un código a este correo. Pide a tu administrador que autorice tu acceso al portal.",
            },
            403
          );
        }
        needsName = !providedName;
      }

      // Invalidate any prior unconsumed OTPs for this account+email so older codes cannot resurrect
      await supabase
        .from("client_portal_otp_codes")
        .update({ consumed_at: new Date().toISOString() })
        .eq("portal_account_id", acc.id)
        .eq("email", email)
        .is("consumed_at", null);

      const code = generateSixDigitOtp();
      const codeHash = await sha256Hex(`${acc.id}:${email}:${code}`);
      const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();

      const { error: otpInsertErr } = await supabase.from("client_portal_otp_codes").insert({
        portal_account_id: acc.id,
        email,
        code_hash: codeHash,
        expires_at: expiresAt,
        client_ip: clientIp,
      });
      if (otpInsertErr) throw otpInsertErr;

      const emailRes = await sendResendEmail(
        supabase,
        acc.company_id,
        email,
        `${code} — Tu código de acceso (${acc.name})`,
        buildOtpEmailHtml({
          companyName: acc.name,
          softwareName: acc.software_name,
          code,
          recipientName,
        }),
        `${acc.name} · Portal`
      );

      if (!emailRes.sent) {
        return json(
          { error: "No se pudo enviar el correo de verificación en este momento. Intenta de nuevo." },
          502
        );
      }

      return json({
        success: true,
        needs_name: needsName,
        expires_in_minutes: OTP_TTL_MINUTES,
      });
    }

    // ─── 3. PUBLIC: Verify 6-Digit OTP & Issue 30-Day Session ────────────────
    if (action === "verify_otp") {
      const slug = String(body?.slug || "").trim().toLowerCase();
      const email = String(body?.email || "").trim().toLowerCase();
      const code = String(body?.code || "").replace(/\D/g, "");
      const providedName = String(body?.full_name || "").trim();

      if (!slug || !email || code.length !== 6) {
        return json({ error: "Ingresa el código completo de 6 dígitos." }, 400);
      }

      const { data: account } = await supabase
        .from("client_portal_accounts")
        .select("id, company_id, name, slug, software_name, modules, allowed_domains, logo_url, accent_color, is_active")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();

      if (!account) return json({ error: "Portal no encontrado." }, 404);
      const acc = account as any;

      const expectedHash = await sha256Hex(`${acc.id}:${email}:${code}`);

      // Atomic row-locked OTP verification & consumption (prevents parallel brute force & replay)
      const { data: verifyOutcome, error: verifyRpcErr } = await supabase.rpc(
        "verify_and_consume_portal_otp",
        {
          p_portal_account_id: acc.id,
          p_email: email,
          p_code_hash: expectedHash,
          p_max_attempts: MAX_OTP_ATTEMPTS,
        }
      );

      if (verifyRpcErr) {
        console.error("[client-requests-portal] verify_and_consume_portal_otp error:", verifyRpcErr);
        return json({ error: "No se pudo verificar el código. Intenta de nuevo." }, 500);
      }

      if (verifyOutcome === "not_found") {
        return json({ error: "Código expirado o inexistente. Solicita uno nuevo." }, 400);
      }
      if (verifyOutcome === "locked") {
        return json({ error: "Código bloqueado por demasiados intentos. Solicita uno nuevo." }, 429);
      }
      if (verifyOutcome !== "ok") {
        return json({ error: "Código incorrecto. Revisa tu correo e inténtalo de nuevo." }, 401);
      }

      // Upsert or fetch client_portal_users row strictly scoped to account + company_id
      let { data: portalUser } = await supabase
        .from("client_portal_users")
        .select("*")
        .eq("portal_account_id", acc.id)
        .eq("company_id", acc.company_id)
        .eq("email", email)
        .maybeSingle();

      if (!portalUser) {
        const displayName = providedName || email.split("@")[0];
        const { data: createdUser, error: uErr } = await supabase
          .from("client_portal_users")
          .insert({
            company_id: acc.company_id,
            portal_account_id: acc.id,
            email,
            full_name: displayName,
            is_active: true,
            last_login_at: new Date().toISOString(),
          })
          .select("*")
          .single();
        if (uErr) throw uErr;
        portalUser = createdUser;
      } else {
        if (!portalUser.is_active) {
          return json({ error: "Tu acceso está pausado." }, 403);
        }
        const updates: Record<string, string> = { last_login_at: new Date().toISOString() };
        if (providedName && providedName !== portalUser.full_name) {
          updates.full_name = providedName;
        }
        const { data: updatedUser } = await supabase
          .from("client_portal_users")
          .update(updates)
          .eq("id", portalUser.id)
          .select("*")
          .single();
        if (updatedUser) portalUser = updatedUser;
      }

      const rawToken = generateSessionToken();
      const tokenHash = await sha256Hex(rawToken);
      const sessionExpires = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();

      const { error: sessErr } = await supabase.from("client_portal_sessions").insert({
        portal_account_id: acc.id,
        portal_user_id: portalUser.id,
        token_hash: tokenHash,
        expires_at: sessionExpires,
      });
      if (sessErr) throw sessErr;

      return json({
        session_token: rawToken,
        expires_at: sessionExpires,
        user: {
          id: portalUser.id,
          email: portalUser.email,
          full_name: portalUser.full_name,
          role_label: portalUser.role_label,
        },
        account: {
          id: acc.id,
          name: acc.name,
          slug: acc.slug,
          software_name: acc.software_name,
          modules: Array.isArray(acc.modules) ? acc.modules : [],
          logo_url: acc.logo_url,
          accent_color: acc.accent_color || "#0f172a",
        },
      });
    }

    // ─── 4. STAFF ACTIONS (Verified via Supabase Auth JWT + active profile) ──
    if (action === "get_linked_request_for_ticket") {
      const staff = await verifyStaffAuth(req, supabase);
      if (!staff) return json({ error: "No autorizado" }, 401);

      const ticketId = String(body?.ticket_id || "");
      if (!ticketId) return json({ error: "ticket_id requerido" }, 400);

      const { data: reqRow } = await supabase
        .from("client_requests")
        .select(`
          id, company_id, portal_account_id, linked_ticket_id,
          requester_name, requester_email, request_code, request_type,
          title, module_name, status, client_priority_rank, urgency,
          due_date, attachments, approved_by_name, approved_at, requested_at
        `)
        .eq("linked_ticket_id", ticketId)
        .maybeSingle();

      if (!reqRow) return json({ request: null });
      const row = reqRow as any;
      const isPlatformSuper = staff.profile.role === "super_admin" || Boolean(staff.profile.is_platform_owner);
      if (!isPlatformSuper && row.company_id !== staff.profile.company_id) {
        return json({ error: "Sin permisos sobre esta empresa" }, 403);
      }

      const { data: accRow } = await supabase
        .from("client_portal_accounts")
        .select("id, name, slug, software_name")
        .eq("id", row.portal_account_id)
        .eq("company_id", row.company_id)
        .maybeSingle();

      const prefix = `client-requests/${row.company_id}/${row.portal_account_id}/`;
      const signedAttachments = await signAttachments(supabase, row.attachments || [], prefix);
      return json({
        request: {
          ...row,
          account: accRow || null,
          attachments: signedAttachments,
        },
      });
    }

    if (action === "notify_status_change") {
      const staff = await verifyStaffAuth(req, supabase);
      if (!staff) return json({ error: "No autorizado" }, 401);

      const requestId = String(body?.request_id || "");
      const ticketId = String(body?.ticket_id || "");
      const notifyAllCompany = Boolean(body?.notify_all_company_users);
      const customMessage = body?.custom_message ? String(body.custom_message).trim() : null;
      // Never trust client-supplied body.origin (prevents phishing CTA links)
      const appOrigin = resolveSafePortalOrigin();

      let reqQuery = supabase
        .from("client_requests")
        .select(`
          id, company_id, portal_account_id, linked_ticket_id, requester_name, requester_email,
          request_code, request_type, title, status, due_date
        `);
      if (requestId) {
        reqQuery = reqQuery.eq("id", requestId);
      } else if (ticketId) {
        reqQuery = reqQuery.eq("linked_ticket_id", ticketId);
      } else {
        return json({ error: "request_id o ticket_id requerido" }, 400);
      }

      const { data: reqRow } = await reqQuery.maybeSingle();
      if (!reqRow) return json({ sent: false, recipients: [], skipped: true, reason: "Solicitud no vinculada" });

      const row = reqRow as any;
      const isPlatformSuper = staff.profile.role === "super_admin" || Boolean(staff.profile.is_platform_owner);
      if (!isPlatformSuper && row.company_id !== staff.profile.company_id) {
        return json({ error: "Sin permisos sobre esta empresa" }, 403);
      }

      const { data: accRow } = await supabase
        .from("client_portal_accounts")
        .select("id, name, slug, software_name")
        .eq("id", row.portal_account_id)
        .eq("company_id", row.company_id)
        .maybeSingle();
      row.account = accRow || null;

      const recipientSet = new Set<string>();
      if (row.requester_email) recipientSet.add(String(row.requester_email).toLowerCase().trim());

      if (notifyAllCompany) {
        const { data: peers } = await supabase
          .from("client_portal_users")
          .select("email")
          .eq("portal_account_id", row.portal_account_id)
          .eq("company_id", row.company_id)
          .eq("is_active", true);
        (peers || []).forEach((p: any) => {
          if (p.email) recipientSet.add(String(p.email).toLowerCase().trim());
        });
      }

      const recipients = Array.from(recipientSet);
      const slug = row.account?.slug || "";
      const portalUrl = `${appOrigin}/portal/solicitudes/${encodeURIComponent(slug)}?req=${encodeURIComponent(row.id)}`;
      const stMeta = STATUS_LABELS[row.status] || STATUS_LABELS.queued;

      const emailRes = await sendResendEmail(
        supabase,
        row.company_id,
        recipients,
        `[${row.request_code}] ${stMeta.label}: ${row.title}`,
        buildStatusEmailHtml({
          accountName: row.account?.name || "Cliente",
          softwareName: row.account?.software_name || "Sistema",
          requestCode: row.request_code,
          title: row.title,
          requestType: row.request_type,
          statusKey: row.status,
          dueDate: row.due_date,
          customMessage,
          portalUrl,
        }),
        "Soporte · Portal de Solicitudes"
      );

      return json({
        sent: emailRes.sent,
        recipients,
        email_id: emailRes.id || null,
        error: emailRes.error || null,
      });
    }

    if (action === "create_staff_upload_url") {
      const staff = await verifyStaffAuth(req, supabase);
      if (!staff) return json({ error: "No autorizado" }, 401);

      const portalAccountId = String(body?.portal_account_id || "");
      const fileType = String(body?.file_type || "image/png").toLowerCase().trim();
      const fileSize = Number(body?.file_size || 0);

      const ext = MIME_TO_EXT[fileType];
      if (!ext) {
        return json({ error: `Tipo de archivo no permitido: ${fileType}` }, 400);
      }
      if (fileSize <= 0 || fileSize > MAX_FILE_BYTES) {
        return json({ error: "Archivo inválido o excede el límite de 15 MB" }, 400);
      }

      const { data: acc } = await supabase
        .from("client_portal_accounts")
        .select("id, company_id")
        .eq("id", portalAccountId)
        .maybeSingle();

      if (!acc) return json({ error: "Cuenta de portal no encontrada" }, 404);
      const isPlatformSuper = staff.profile.role === "super_admin" || Boolean(staff.profile.is_platform_owner);
      if (!isPlatformSuper && acc.company_id !== staff.profile.company_id) {
        return json({ error: "Sin permisos" }, 403);
      }

      const safeName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const filePath = `client-requests/${acc.company_id}/${acc.id}/staff/${safeName}`;

      const { data: uploadData, error: upErr } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUploadUrl(filePath);
      if (upErr || !uploadData) throw upErr || new Error("No se pudo generar URL de subida");

      return json({
        path: filePath,
        signedUrl: uploadData.signedUrl,
        token: uploadData.token,
      });
    }

    if (action === "sign_staff_attachments") {
      const staff = await verifyStaffAuth(req, supabase);
      if (!staff) return json({ error: "No autorizado" }, 401);
      const attachments = Array.isArray(body?.attachments) ? body.attachments : [];
      const isPlatformSuper = staff.profile.role === "super_admin" || Boolean(staff.profile.is_platform_owner);
      const allowedPrefix = isPlatformSuper
        ? "client-requests/"
        : `client-requests/${staff.profile.company_id}/`;
      const signed = await signAttachments(supabase, attachments, allowedPrefix);
      return json({ attachments: signed });
    }

    // ─── 5. AUTHENTICATED PORTAL CLIENT ACTIONS (Session Token Required) ─────
    const sessionToken = String(body?.session_token || "");
    const session = await validatePortalSession(supabase, sessionToken);
    if (!session) {
      return json({ error: "SESSION_EXPIRED", message: "Tu sesión expiró. Vuelve a ingresar con un código." }, 401);
    }

    const account = session.account;
    const portalUser = session.user;
    const accountStoragePrefix = `client-requests/${account.company_id}/${account.id}/`;

    if (action === "logout") {
      await supabase
        .from("client_portal_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", session.id);
      return json({ success: true });
    }

    if (action === "list_requests") {
      // Split active vs completed queries so completed history never crowds out active queued items,
      // and do NOT sign attachments here (table only renders count; drawer signs on-demand in 1 batch).
      const reqCols = `
        id, portal_account_id, requester_user_id, requester_name, requester_email,
        request_code, request_type, title, description, module_name, status,
        client_priority_rank, urgency, due_date, attachments, approved_by_name,
        approved_at, completed_at, upvote_count, csat_rating, csat_tags,
        csat_comment, csat_rated_by, csat_rated_at, merged_into_request_id,
        requested_at, created_at, updated_at
      `;
      const [activeRes, completedRes, peersRes, myUpvotesRes, lastSurveyRes] = await Promise.all([
        supabase
          .from("client_requests")
          .select(reqCols)
          .eq("portal_account_id", account.id)
          .eq("company_id", account.company_id)
          .neq("status", "completed")
          .order("client_priority_rank", { ascending: true })
          .order("created_at", { ascending: false })
          .limit(300),
        supabase
          .from("client_requests")
          .select(reqCols)
          .eq("portal_account_id", account.id)
          .eq("company_id", account.company_id)
          .eq("status", "completed")
          .order("completed_at", { ascending: false })
          .limit(150),
        supabase
          .from("client_portal_users")
          .select("id, full_name, email, role_label")
          .eq("portal_account_id", account.id)
          .eq("company_id", account.company_id)
          .eq("is_active", true)
          .order("full_name"),
        supabase
          .from("client_request_upvotes")
          .select("request_id")
          .eq("portal_account_id", account.id)
          .eq("portal_user_id", portalUser.id),
        supabase
          .from("client_portal_surveys")
          .select("id, created_at")
          .eq("portal_account_id", account.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (activeRes.error) throw activeRes.error;
      if (completedRes.error) throw completedRes.error;

      const combined = [...(activeRes.data || []), ...(completedRes.data || [])].map((r: any) => ({
        ...sanitizeRequestForClient(r),
        attachments: Array.isArray(r.attachments)
          ? r.attachments.filter((att: any) => isSafeScopedPath(att?.path, accountStoragePrefix))
          : [],
      }));

      return json({
        user: {
          id: portalUser.id,
          email: portalUser.email,
          full_name: portalUser.full_name,
          role_label: portalUser.role_label,
        },
        account: {
          id: account.id,
          name: account.name,
          slug: account.slug,
          software_name: account.software_name,
          modules: Array.isArray(account.modules) ? account.modules : [],
          logo_url: account.logo_url,
          accent_color: account.accent_color || "#0f172a",
          last_reordered_by_name: account.last_reordered_by_name || null,
          last_reordered_at: account.last_reordered_at || null,
          survey_requested_at: account.survey_requested_at || null,
        },
        teammates: peersRes.data || [],
        my_upvoted_request_ids: (myUpvotesRes.data || []).map((u: any) => u.request_id),
        last_survey_at: lastSurveyRes.data?.created_at || null,
        requests: combined,
      });
    }

    if (action === "get_request_detail") {
      const requestId = String(body?.request_id || "");
      const { data: reqRow } = await supabase
        .from("client_requests")
        .select(`
          id, portal_account_id, requester_user_id, requester_name, requester_email,
          request_code, request_type, title, description, module_name, status,
          client_priority_rank, urgency, due_date, attachments, approved_by_name,
          approved_at, completed_at, upvote_count, csat_rating, csat_tags,
          csat_comment, csat_rated_by, csat_rated_at, merged_into_request_id,
          requested_at, created_at, updated_at
        `)
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id)
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);

      const { data: comments } = await supabase
        .from("client_request_comments")
        .select("id, request_id, author_type, author_name, author_email, is_internal, body, attachments, created_at")
        .eq("request_id", reqRow.id)
        .eq("company_id", account.company_id)
        .eq("is_internal", false)
        .order("created_at", { ascending: true });

      // Batch-sign request + all comment attachments in ONE Storage API call
      const allRawAtts: unknown[] = [
        ...(Array.isArray(reqRow.attachments) ? reqRow.attachments : []),
        ...(comments || []).flatMap((c: any) => (Array.isArray(c.attachments) ? c.attachments : [])),
      ];
      const signedAll = await signAttachments(supabase, allRawAtts, accountStoragePrefix);
      const urlMap = new Map<string, string | null>();
      for (const a of signedAll) {
        urlMap.set(a.path, a.signed_url || null);
      }

      const hydrateAtts = (list: unknown) =>
        (Array.isArray(list) ? list : [])
          .filter((a: any) => isSafeScopedPath(a?.path, accountStoragePrefix))
          .map((a: any) => ({ ...a, signed_url: urlMap.get(a.path) || null }));

      return json({
        request: {
          ...sanitizeRequestForClient(reqRow as Record<string, unknown>),
          attachments: hydrateAtts(reqRow.attachments),
        },
        comments: (comments || []).map((c: any) => ({
          ...c,
          attachments: hydrateAtts(c.attachments),
        })),
      });
    }

    if (action === "create_upload_url") {
      const fileType = String(body?.file_type || "image/png").toLowerCase().trim();
      const fileSize = Number(body?.file_size || 0);

      const ext = MIME_TO_EXT[fileType];
      if (!ext) {
        return json({ error: `Tipo de archivo no permitido (${fileType})` }, 400);
      }
      if (fileSize <= 0 || fileSize > MAX_FILE_BYTES) {
        return json({ error: "El archivo supera el máximo permitido de 15 MB" }, 400);
      }

      const safeName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const filePath = `${accountStoragePrefix}${safeName}`;

      const { data: uploadData, error: upErr } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUploadUrl(filePath);
      if (upErr || !uploadData) throw upErr || new Error("No se pudo generar URL de subida");

      return json({
        path: filePath,
        signedUrl: uploadData.signedUrl,
        token: uploadData.token,
      });
    }

    if (action === "create_request") {
      const title = String(body?.title || "").trim().slice(0, 420);
      const description = String(body?.description || "").trim().slice(0, 6000);
      const requestType = body?.request_type === "feature" ? "feature" : "bug";
      const moduleName = body?.module_name ? String(body.module_name).trim().slice(0, 120) : null;
      const urgency = ["low", "normal", "high", "critical"].includes(body?.urgency)
        ? body.urgency
        : "normal";
      const attachments = sanitizeIncomingAttachments(body?.attachments, accountStoragePrefix, 12);

      if (title.length < 3) {
        return json({ error: "Escribe un título claro de al menos 3 caracteres." }, 400);
      }

      // Atomically allocate next request_code (SOL-XXX) and bottom queue rank
      const { data: slotRows, error: slotErr } = await supabase.rpc(
        "allocate_client_request_slot",
        { p_portal_account_id: account.id }
      );
      if (slotErr || !Array.isArray(slotRows) || !slotRows[0]) {
        console.error("[client-requests-portal] allocate_client_request_slot error:", slotErr);
        return json({ error: "No se pudo reservar número de solicitud. Intenta de nuevo." }, 500);
      }

      const nextCode = String(slotRows[0].request_code);
      const nextRank = Number(slotRows[0].next_rank) || 1;

      const { data: created, error: createErr } = await supabase
        .from("client_requests")
        .insert({
          company_id: account.company_id,
          portal_account_id: account.id,
          requester_user_id: portalUser.id,
          requester_name: portalUser.full_name,
          requester_email: portalUser.email,
          request_code: nextCode,
          request_type: requestType,
          title,
          description,
          module_name: moduleName,
          status: "queued",
          client_priority_rank: nextRank,
          urgency,
          attachments,
          requested_at: new Date().toISOString(),
        })
        .select(`
          id, portal_account_id, requester_user_id, requester_name, requester_email,
          request_code, request_type, title, description, module_name, status,
          client_priority_rank, urgency, due_date, attachments, requested_at, created_at, updated_at
        `)
        .single();

      if (createErr) throw createErr;

      // Lean single-engine chain: automatically create & link the operational Ticket in public.tickets
      const ticketPriority =
        urgency === "critical" ? "urgent" : urgency === "high" ? "high" : urgency === "low" ? "low" : "medium";
      try {
        const { data: createdTicket, error: ticketErr } = await supabase
          .from("tickets")
          .insert({
            company_id: account.company_id,
            title: `[${nextCode}] ${title}`,
            description,
            status: "new",
            priority: ticketPriority,
            lead_name: `🌐 ${account.name} · ${nextCode}`,
            metadata: {
              source: "client_portal",
              client_request_id: created.id,
              client_request_code: nextCode,
              portal_account_id: account.id,
              portal_account_name: account.name,
              portal_slug: account.slug,
              software_name: account.software_name,
              request_type: requestType,
              module_name: moduleName,
              requester_name: portalUser.full_name,
              requester_email: portalUser.email,
              client_priority_rank: nextRank,
              portal_status: "queued",
              portal_attachments: attachments,
            },
          })
          .select("id")
          .single();

        if (!ticketErr && createdTicket?.id) {
          await supabase
            .from("client_requests")
            .update({ linked_ticket_id: createdTicket.id })
            .eq("id", created.id);
        } else if (ticketErr) {
          console.error("[client-requests-portal] Auto-ticket link failed:", ticketErr);
        }
      } catch (tErr) {
        console.error("[client-requests-portal] Auto-ticket exception:", tErr);
      }

      await supabase.from("client_request_comments").insert({
        company_id: account.company_id,
        request_id: created.id,
        author_type: "system",
        author_name: portalUser.full_name,
        author_email: portalUser.email,
        is_internal: false,
        body: `Solicitud creada en estado "En cola" (Prioridad #${nextRank}).`,
      });

      return json({
        request: {
          ...sanitizeRequestForClient(created as Record<string, unknown>),
          attachments: await signAttachments(supabase, created.attachments || [], accountStoragePrefix),
        },
      });
    }

    if (action === "reorder_queue") {
      const orderedIds: string[] = Array.isArray(body?.ordered_ids)
        ? body.ordered_ids.map((x: unknown) => String(x))
        : [];

      if (orderedIds.length === 0) {
        return json({ error: "Lista de orden vacía" }, 400);
      }

      const { data: accountReqs } = await supabase
        .from("client_requests")
        .select("id, status, client_priority_rank")
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id);

      const byId = new Map<string, any>();
      (accountReqs || []).forEach((r: any) => byId.set(r.id, r));

      for (const id of orderedIds) {
        const row = byId.get(id);
        if (!row) continue;
        if (row.status !== "queued") {
          return json(
            {
              error:
                "Solo puedes reordenar solicitudes en estado 'En cola'. Las que ya están en revisión o en progreso tienen el orden bloqueado.",
            },
            409
          );
        }
      }

      const seen = new Set<string>();
      const updates: Array<{ id: string; rank: number }> = [];
      for (const id of orderedIds) {
        const row = byId.get(id);
        if (!row || row.status !== "queued" || seen.has(id)) continue;
        seen.add(id);
        updates.push({ id, rank: updates.length + 1 });
      }

      const remaining = (accountReqs || [])
        .filter((r: any) => r.status === "queued" && !seen.has(r.id))
        .sort((a: any, b: any) => a.client_priority_rank - b.client_priority_rank);
      for (const r of remaining) {
        updates.push({ id: r.id, rank: updates.length + 1 });
      }

      // Only persist rows whose rank actually changed, in a single SQL statement
      const changed = updates.filter((u) => {
        const cur = byId.get(u.id);
        return cur && cur.client_priority_rank !== u.rank;
      });

      let reorderedBy: string | null = account.last_reordered_by_name || null;
      let reorderedAt: string | null = account.last_reordered_at || null;

      if (changed.length > 0) {
        const { error: reorderErr } = await supabase.rpc("reorder_client_request_queue", {
          p_portal_account_id: account.id,
          p_ids: changed.map((c) => c.id),
          p_ranks: changed.map((c) => c.rank),
        });
        if (reorderErr) throw reorderErr;

        reorderedBy = portalUser.full_name;
        reorderedAt = new Date().toISOString();
        await supabase
          .from("client_portal_accounts")
          .update({
            last_reordered_by_name: reorderedBy,
            last_reordered_at: reorderedAt,
          })
          .eq("id", account.id)
          .eq("company_id", account.company_id);
      }

      return json({
        success: true,
        ranks: updates,
        last_reordered_by_name: reorderedBy,
        last_reordered_at: reorderedAt,
      });
    }

    if (action === "toggle_upvote") {
      const requestId = String(body?.request_id || "").trim();
      if (!requestId) return json({ error: "request_id requerido" }, 400);

      const { data: reqRow } = await supabase
        .from("client_requests")
        .select("id, company_id, portal_account_id, status, merged_into_request_id")
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id)
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);
      if (reqRow.status === "completed" || reqRow.merged_into_request_id) {
        return json({ error: "No se puede votar en una solicitud cerrada." }, 409);
      }

      const { data: existingVote } = await supabase
        .from("client_request_upvotes")
        .select("id")
        .eq("request_id", reqRow.id)
        .eq("portal_user_id", portalUser.id)
        .maybeSingle();

      let upvoted = false;
      if (existingVote?.id) {
        await supabase.from("client_request_upvotes").delete().eq("id", existingVote.id);
        upvoted = false;
      } else {
        const { error: upErr } = await supabase.from("client_request_upvotes").insert({
          company_id: account.company_id,
          portal_account_id: account.id,
          request_id: reqRow.id,
          portal_user_id: portalUser.id,
          voter_name: portalUser.full_name,
        });
        if (upErr && !String(upErr.message || "").includes("duplicate")) throw upErr;
        upvoted = true;
      }

      const { count: nextCount } = await supabase
        .from("client_request_upvotes")
        .select("id", { count: "exact", head: true })
        .eq("request_id", reqRow.id);

      const finalCount = Number(nextCount || 0);
      await supabase
        .from("client_requests")
        .update({ upvote_count: finalCount })
        .eq("id", reqRow.id)
        .eq("company_id", account.company_id);

      return json({ upvoted, upvote_count: finalCount });
    }

    if (action === "update_queued_request") {
      const requestId = String(body?.request_id || "").trim();
      if (!requestId) {
        return json({ error: "request_id requerido" }, 400);
      }

      const { data: reqRow } = await supabase
        .from("client_requests")
        .select(`
          id, company_id, portal_account_id, linked_ticket_id,
          request_code, request_type, title, description, module_name,
          status, client_priority_rank, urgency, due_date, attachments,
          requester_user_id, requester_name, requester_email,
          approved_by_name, approved_at, completed_at, requested_at, created_at, updated_at
        `)
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id)
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);

      // Strict server-side lock: clients can ONLY edit requests still in 'queued' ("En cola")
      if (reqRow.status !== "queued") {
        return json(
          {
            error:
              "Esta solicitud ya fue tomada por el equipo y no se puede editar. Usa 'Agregar aclaración' para enviar información adicional.",
          },
          409
        );
      }

      const urgencyLabels: Record<string, string> = {
        low: "Baja",
        normal: "Normal",
        high: "Alta",
        critical: "Crítico",
      };
      const typeLabels: Record<string, string> = {
        bug: "Error",
        feature: "Mejora",
      };

      const nextTitle =
        body?.title !== undefined ? String(body.title || "").trim().slice(0, 420) : String(reqRow.title || "");
      if (nextTitle.length < 3) {
        return json({ error: "Escribe un título claro de al menos 3 caracteres." }, 400);
      }

      const nextDescription =
        body?.description !== undefined
          ? String(body.description || "").trim().slice(0, 6000)
          : String(reqRow.description || "");

      const nextType =
        body?.request_type !== undefined
          ? body.request_type === "feature"
            ? "feature"
            : body.request_type === "bug"
            ? "bug"
            : null
          : reqRow.request_type;
      if (!nextType) {
        return json({ error: "Tipo de solicitud inválido." }, 400);
      }

      const nextModule =
        body?.module_name !== undefined
          ? body.module_name
            ? String(body.module_name).trim().slice(0, 120)
            : null
          : reqRow.module_name;

      const nextUrgency =
        body?.urgency !== undefined
          ? ["low", "normal", "high", "critical"].includes(body.urgency)
            ? body.urgency
            : null
          : reqRow.urgency;
      if (!nextUrgency) {
        return json({ error: "Nivel de prioridad inválido." }, 400);
      }

      const prevAtts = Array.isArray(reqRow.attachments) ? reqRow.attachments : [];
      const nextAtts =
        body?.attachments !== undefined
          ? sanitizeIncomingAttachments(body.attachments, accountStoragePrefix, 12)
          : prevAtts;

      const changes: string[] = [];
      if (nextUrgency !== reqRow.urgency) {
        changes.push(`Prioridad ${urgencyLabels[reqRow.urgency] || reqRow.urgency} → ${urgencyLabels[nextUrgency] || nextUrgency}`);
      }
      if (nextType !== reqRow.request_type) {
        changes.push(`Tipo ${typeLabels[reqRow.request_type] || reqRow.request_type} → ${typeLabels[nextType] || nextType}`);
      }
      if ((nextModule || null) !== (reqRow.module_name || null)) {
        changes.push(`Módulo ${reqRow.module_name || "General"} → ${nextModule || "General"}`);
      }
      if (nextTitle !== String(reqRow.title || "").trim()) {
        changes.push("Título actualizado");
      }
      if (nextDescription !== String(reqRow.description || "").trim()) {
        changes.push("Detalle actualizado");
      }
      const prevPaths = prevAtts.map((a: any) => a?.path).join("|");
      const nextPaths = nextAtts.map((a: any) => a?.path).join("|");
      if (prevPaths !== nextPaths) {
        changes.push(`Adjuntos (${prevAtts.length} → ${nextAtts.length})`);
      }

      if (changes.length === 0) {
        return json({
          request: {
            ...sanitizeRequestForClient(reqRow as Record<string, unknown>),
            attachments: await signAttachments(supabase, prevAtts, accountStoragePrefix),
          },
          comment: null,
          unchanged: true,
        });
      }

      // Optimistic concurrency lock: require status = 'queued' at update time
      const { data: updated, error: updErr } = await supabase
        .from("client_requests")
        .update({
          request_type: nextType,
          title: nextTitle,
          description: nextDescription,
          module_name: nextModule,
          urgency: nextUrgency,
          attachments: nextAtts,
        })
        .eq("id", reqRow.id)
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id)
        .eq("status", "queued")
        .select(`
          id, portal_account_id, requester_user_id, requester_name, requester_email,
          request_code, request_type, title, description, module_name, status,
          client_priority_rank, urgency, due_date, attachments, approved_by_name,
          approved_at, completed_at, requested_at, created_at, updated_at
        `)
        .maybeSingle();

      if (updErr) throw updErr;
      if (!updated) {
        return json(
          {
            error:
              "Esta solicitud acaba de pasar a atención del equipo y ya no puede editarse. Usa 'Agregar aclaración'.",
          },
          409
        );
      }

      // Keep linked operational Ticket synchronized (title, description, priority, metadata)
      if (reqRow.linked_ticket_id) {
        const ticketPriority =
          nextUrgency === "critical" ? "urgent" : nextUrgency === "high" ? "high" : nextUrgency === "low" ? "low" : "medium";
        try {
          const { data: existingTicket } = await supabase
            .from("tickets")
            .select("metadata")
            .eq("id", reqRow.linked_ticket_id)
            .eq("company_id", account.company_id)
            .maybeSingle();

          const mergedMeta = {
            ...((existingTicket?.metadata as Record<string, unknown>) || {}),
            request_type: nextType,
            module_name: nextModule,
            portal_attachments: nextAtts,
          };

          await supabase
            .from("tickets")
            .update({
              title: `[${reqRow.request_code}] ${nextTitle}`,
              description: nextDescription,
              priority: ticketPriority,
              metadata: mergedMeta,
            })
            .eq("id", reqRow.linked_ticket_id)
            .eq("company_id", account.company_id);
        } catch (syncErr) {
          console.error("[client-requests-portal] Linked ticket edit sync failed:", syncErr);
        }
      }

      const { data: sysComment } = await supabase
        .from("client_request_comments")
        .insert({
          company_id: account.company_id,
          request_id: reqRow.id,
          author_type: "system",
          author_name: portalUser.full_name,
          author_email: portalUser.email,
          is_internal: false,
          body: `✏️ ${portalUser.full_name} editó la solicitud en cola: ${changes.join(" · ")}.`,
        })
        .select("id, request_id, author_type, author_name, author_email, is_internal, body, attachments, created_at")
        .single();

      return json({
        request: {
          ...sanitizeRequestForClient(updated as Record<string, unknown>),
          attachments: await signAttachments(supabase, updated.attachments || [], accountStoragePrefix),
        },
        comment: sysComment || null,
      });
    }

    if (action === "add_comment") {
      const requestId = String(body?.request_id || "");
      const commentBody = String(body?.body || "").trim();
      const attachments = sanitizeIncomingAttachments(body?.attachments, accountStoragePrefix, 8);

      if (!commentBody && attachments.length === 0) {
        return json({ error: "Escribe un mensaje o pega una imagen/archivo." }, 400);
      }

      const { data: reqRow } = await supabase
        .from("client_requests")
        .select("id, company_id, status")
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id)
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);
      if (reqRow.status === "completed") {
        return json(
          {
            error:
              "Esta solicitud ya fue completada y cerrada. Crea una nueva solicitud para reportar un nuevo error o mejora.",
          },
          409
        );
      }

      const { data: inserted, error: cErr } = await supabase
        .from("client_request_comments")
        .insert({
          company_id: account.company_id,
          request_id: reqRow.id,
          author_type: "client",
          author_name: portalUser.full_name,
          author_email: portalUser.email,
          is_internal: false,
          body: commentBody || "(Adjunto enviado)",
          attachments,
        })
        .select("id, request_id, author_type, author_name, author_email, is_internal, body, attachments, created_at")
        .single();

      if (cErr) throw cErr;

      let nextStatus = reqRow.status;
      if (reqRow.status === "waiting_client") {
        nextStatus = "in_progress";
        await supabase
          .from("client_requests")
          .update({ status: "in_progress" })
          .eq("id", reqRow.id);
      }

      return json({
        comment: {
          ...inserted,
          attachments: await signAttachments(supabase, inserted.attachments || [], accountStoragePrefix),
        },
        status: nextStatus,
      });
    }

    if (action === "client_review_decision") {
      const requestId = String(body?.request_id || "");
      const decision = body?.decision === "approve" ? "approve" : "request_changes";
      const note = String(body?.note || "").trim();

      const { data: reqRow } = await supabase
        .from("client_requests")
        .select("id, company_id, status")
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id)
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);
      if (reqRow.status !== "ready_for_approval") {
        return json({ error: "Esta solicitud no está pendiente de aprobación." }, 409);
      }

      const nowIso = new Date().toISOString();
      if (decision === "approve") {
        const rawRating = Number(body?.csat_rating);
        const hasRating = Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5;
        const cleanTags = Array.isArray(body?.csat_tags)
          ? body.csat_tags.map((t: unknown) => String(t || "").trim().slice(0, 48)).filter(Boolean).slice(0, 4)
          : [];
        const cleanCsatComment = body?.csat_comment ? String(body.csat_comment).trim().slice(0, 600) : null;

        const updatePayload: Record<string, unknown> = {
          status: "completed",
          approved_by_name: portalUser.full_name,
          approved_at: nowIso,
          completed_at: nowIso,
        };
        if (hasRating) {
          updatePayload.csat_rating = rawRating;
          updatePayload.csat_tags = cleanTags;
          updatePayload.csat_comment = cleanCsatComment;
          updatePayload.csat_rated_by = portalUser.full_name;
          updatePayload.csat_rated_at = nowIso;
        }

        await supabase
          .from("client_requests")
          .update(updatePayload)
          .eq("id", reqRow.id);

        const starSuffix = hasRating ? ` · Calificación: ${"★".repeat(rawRating)} (${rawRating}/5)` : "";
        await supabase.from("client_request_comments").insert({
          company_id: account.company_id,
          request_id: reqRow.id,
          author_type: "system",
          author_name: portalUser.full_name,
          author_email: portalUser.email,
          is_internal: false,
          body: note
            ? `✅ Aprobado y cerrado por ${portalUser.full_name}: "${note}"${starSuffix}`
            : `✅ Aprobado y cerrado por ${portalUser.full_name}.${starSuffix}`,
        });

        if (hasRating && rawRating <= 3) {
          await supabase.from("client_request_comments").insert({
            company_id: account.company_id,
            request_id: reqRow.id,
            author_type: "system",
            author_name: "Alerta CSAT",
            is_internal: true,
            body: `⚠️ Alerta de experiencia (${rawRating}/5★ por ${portalUser.full_name})${cleanTags.length ? ` · Motivos: ${cleanTags.join(", ")}` : ""}${cleanCsatComment ? ` · "${cleanCsatComment}"` : ""}`,
          });
        }

        return json({
          success: true,
          status: "completed",
          csat_rating: hasRating ? rawRating : null,
        });
      } else {
        if (!note) {
          return json({ error: "Indica brevemente qué ajuste se requiere." }, 400);
        }
        await supabase
          .from("client_requests")
          .update({ status: "in_progress" })
          .eq("id", reqRow.id);

        await supabase.from("client_request_comments").insert({
          company_id: account.company_id,
          request_id: reqRow.id,
          author_type: "client",
          author_name: portalUser.full_name,
          author_email: portalUser.email,
          is_internal: false,
          body: `↩️ Solicitud de ajuste: ${note}`,
        });

        return json({ success: true, status: "in_progress" });
      }
    }

    if (action === "submit_delivery_csat") {
      const requestId = String(body?.request_id || "").trim();
      const rating = Number(body?.rating);
      if (!requestId) return json({ error: "request_id requerido" }, 400);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return json({ error: "Selecciona una calificación de 1 a 5 estrellas." }, 400);
      }
      const cleanTags = Array.isArray(body?.tags)
        ? body.tags.map((t: unknown) => String(t || "").trim().slice(0, 48)).filter(Boolean).slice(0, 4)
        : [];
      const cleanComment = body?.comment ? String(body.comment).trim().slice(0, 600) : null;

      const { data: reqRow } = await supabase
        .from("client_requests")
        .select("id, company_id, status")
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
        .eq("company_id", account.company_id)
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);
      if (reqRow.status !== "completed" && reqRow.status !== "ready_for_approval") {
        return json({ error: "Solo puedes calificar solicitudes entregadas o listas para aprobar." }, 409);
      }

      const nowIso = new Date().toISOString();
      const { error: uErr } = await supabase
        .from("client_requests")
        .update({
          csat_rating: rating,
          csat_tags: cleanTags,
          csat_comment: cleanComment,
          csat_rated_by: portalUser.full_name,
          csat_rated_at: nowIso,
        })
        .eq("id", reqRow.id)
        .eq("company_id", account.company_id);
      if (uErr) throw uErr;

      if (rating <= 3) {
        await supabase.from("client_request_comments").insert({
          company_id: account.company_id,
          request_id: reqRow.id,
          author_type: "system",
          author_name: "Alerta CSAT",
          is_internal: true,
          body: `⚠️ Alerta de experiencia (${rating}/5★ por ${portalUser.full_name})${cleanTags.length ? ` · Motivos: ${cleanTags.join(", ")}` : ""}${cleanComment ? ` · "${cleanComment}"` : ""}`,
        });
      }

      return json({
        success: true,
        csat_rating: rating,
        csat_tags: cleanTags,
        csat_comment: cleanComment,
        csat_rated_by: portalUser.full_name,
        csat_rated_at: nowIso,
      });
    }

    if (action === "submit_executive_survey") {
      const scoreSpeed = Number(body?.score_speed);
      const scoreQuality = Number(body?.score_quality);
      const scoreCommunication = Number(body?.score_communication);
      const scorePortalUx = Number(body?.score_portal_ux);
      const npsScore = Number(body?.nps_score);
      const comment = body?.comment ? String(body.comment).trim().slice(0, 1000) : null;

      const validStar = (n: number) => Number.isInteger(n) && n >= 1 && n <= 5;
      if (
        !validStar(scoreSpeed) ||
        !validStar(scoreQuality) ||
        !validStar(scoreCommunication) ||
        !validStar(scorePortalUx)
      ) {
        return json({ error: "Califica las 4 dimensiones del servicio de 1 a 5 estrellas." }, 400);
      }
      if (!Number.isInteger(npsScore) || npsScore < 0 || npsScore > 10) {
        return json({ error: "Selecciona tu puntuación de recomendación de 0 a 10." }, 400);
      }

      const { data: survey, error: sErr } = await supabase
        .from("client_portal_surveys")
        .insert({
          company_id: account.company_id,
          portal_account_id: account.id,
          portal_user_id: portalUser.id,
          respondent_name: portalUser.full_name,
          respondent_email: portalUser.email,
          score_speed: scoreSpeed,
          score_quality: scoreQuality,
          score_communication: scoreCommunication,
          score_portal_ux: scorePortalUx,
          nps_score: npsScore,
          comment,
        })
        .select("*")
        .single();
      if (sErr) throw sErr;

      // Clear on-demand invite banner once answered
      await supabase
        .from("client_portal_accounts")
        .update({ survey_requested_at: null })
        .eq("id", account.id)
        .eq("company_id", account.company_id);

      return json({ success: true, survey });
    }

    return json({ error: `Acción no soportada: ${action}` }, 400);
  } catch (err: unknown) {
    console.error("[client-requests-portal] Fatal error:", err);
    return json({ error: "Error interno del servidor. Intenta de nuevo." }, 500);
  }
});
