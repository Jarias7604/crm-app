// @ts-nocheck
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
//   - Staff actions explicitly verify the Supabase Auth JWT and company_id.
//   - NEVER exposes internal_notes or is_internal=true comments to external clients.
// ═══════════════════════════════════════════════════════════════════════════════

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const STORAGE_BUCKET = "lead-documents";
const OTP_TTL_MINUTES = 10;
const SESSION_TTL_DAYS = 30;
const MAX_OTP_ATTEMPTS = 5;
const MAX_OTPS_PER_15M = 5;
const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
  "application/zip",
  "application/x-zip-compressed",
]);

const STATUS_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  queued: { label: "En cola", color: "#334155", bg: "#f1f5f9" },
  in_review: { label: "En revisión", color: "#6d28d9", bg: "#f5f3ff" },
  in_progress: { label: "En progreso", color: "#1d4ed8", bg: "#eff6ff" },
  waiting_client: { label: "Esperando tu respuesta", color: "#b45309", bg: "#fffbeb" },
  ready_for_approval: { label: "Listo para probar", color: "#0f766e", bg: "#f0fdfa" },
  completed: { label: "Completado", color: "#047857", bg: "#ecfdf5" },
};

function json(payload: any, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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

// Same proven Resend lookup used by transactional-email & send-performance-report
async function getResendConfig(supabase: any, companyId: string) {
  const { data: tenantResend } = await supabase
    .from("marketing_integrations")
    .select("settings")
    .eq("company_id", companyId)
    .eq("provider", "resend")
    .eq("is_active", true)
    .maybeSingle();

  if (tenantResend?.settings?.apiKey) return tenantResend.settings;

  const { data: platformResend } = await supabase
    .from("marketing_integrations")
    .select("settings")
    .eq("provider", "resend")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  if (platformResend?.settings?.apiKey) return platformResend.settings;

  const envKey = Deno.env.get("RESEND_API_KEY");
  if (envKey) {
    return {
      apiKey: envKey,
      senderEmail: "notificaciones@ariascrm.com",
      senderName: "Arias CRM · Soporte",
    };
  }
  return null;
}

async function sendResendEmail(
  supabase: any,
  companyId: string,
  to: string | string[],
  subject: string,
  html: string,
  fromNameFallback = "Portal de Solicitudes"
): Promise<{ sent: boolean; id?: string; error?: string }> {
  const cfg = await getResendConfig(supabase, companyId);
  if (!cfg?.apiKey) {
    return { sent: false, error: "Resend no configurado (falta RESEND_API_KEY)" };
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
    const errText = await res.text();
    console.error("[client-requests-portal] Resend error:", res.status, errText);
    return { sent: false, error: `Error Resend (${res.status}): ${errText}` };
  }

  const data = await res.json();
  return { sent: true, id: data?.id };
}

async function signAttachments(supabase: any, attachments: any[]): Promise<any[]> {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  const results = await Promise.all(
    attachments.map(async (att) => {
      if (!att?.path) return att;
      const { data } = await supabase.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(att.path, 3600);
      return { ...att, signed_url: data?.signedUrl || null };
    })
  );
  return results;
}

async function validatePortalSession(supabase: any, sessionToken: string) {
  if (!sessionToken || typeof sessionToken !== "string" || sessionToken.length < 32) {
    return null;
  }
  const tokenHash = await sha256Hex(sessionToken);
  const { data: sess } = await supabase
    .from("client_portal_sessions")
    .select(`
      id, portal_account_id, portal_user_id, expires_at, revoked_at,
      account:client_portal_accounts(id, company_id, name, slug, software_name, modules, logo_url, accent_color, is_active),
      user:client_portal_users(id, email, full_name, phone, role_label, is_active)
    `)
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (!sess || !sess.account?.is_active || !sess.user?.is_active) return null;
  return sess;
}

async function verifyStaffAuth(req: Request, supabase: any) {
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const { data: userRes, error } = await supabase.auth.getUser(token);
  if (error || !userRes?.user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, company_id, full_name, role, email")
    .eq("id", userRes.user.id)
    .maybeSingle();

  if (!profile) return null;
  return { user: userRes.user, profile };
}

function sanitizeRequestForClient(reqRow: any) {
  const { internal_notes: _hidden, ...safe } = reqRow || {};
  return safe;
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

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json().catch(() => ({}));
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

      return json({
        account: {
          id: account.id,
          name: account.name,
          slug: account.slug,
          software_name: account.software_name,
          modules: Array.isArray(account.modules) ? account.modules : [],
          logo_url: account.logo_url,
          accent_color: account.accent_color || "#0f172a",
          provider_name: account.company?.name || "Soporte Técnico",
        },
      });
    }

    // ─── 2. PUBLIC: Request 6-Digit OTP via Resend ───────────────────────────
    if (action === "request_otp") {
      const slug = String(body?.slug || "").trim().toLowerCase();
      const email = String(body?.email || "").trim().toLowerCase();
      const providedName = String(body?.full_name || "").trim();

      if (!slug || !email || !email.includes("@")) {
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

      // Check existing user or allowed corporate domain
      const { data: existingUser } = await supabase
        .from("client_portal_users")
        .select("id, email, full_name, is_active")
        .eq("portal_account_id", account.id)
        .eq("email", email)
        .maybeSingle();

      let recipientName = existingUser?.full_name || providedName || email.split("@")[0];
      let needsName = false;

      if (existingUser) {
        if (!existingUser.is_active) {
          return json({ error: "Tu acceso a este portal está pausado. Contacta al administrador." }, 403);
        }
      } else {
        const domain = email.split("@")[1] || "";
        const allowed = (account.allowed_domains || []).some(
          (d: string) => String(d || "").trim().toLowerCase().replace(/^@/, "") === domain
        );
        if (!allowed) {
          return json(
            {
              error:
                "Este correo no está autorizado en el portal de esta empresa. Pide a tu administrador que agregue tu correo.",
            },
            403
          );
        }
        needsName = !providedName;
      }

      // Rate limit: max 5 codes per 15 min
      const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const { count: recentCount } = await supabase
        .from("client_portal_otp_codes")
        .select("id", { count: "exact", head: true })
        .eq("portal_account_id", account.id)
        .eq("email", email)
        .gte("created_at", windowStart);

      if ((recentCount || 0) >= MAX_OTPS_PER_15M) {
        return json({ error: "Demasiados intentos. Espera unos minutos antes de pedir otro código." }, 429);
      }

      const code = generateSixDigitOtp();
      const codeHash = await sha256Hex(`${account.id}:${email}:${code}`);
      const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();

      const { error: otpInsertErr } = await supabase.from("client_portal_otp_codes").insert({
        portal_account_id: account.id,
        email,
        code_hash: codeHash,
        expires_at: expiresAt,
      });
      if (otpInsertErr) throw otpInsertErr;

      const emailRes = await sendResendEmail(
        supabase,
        account.company_id,
        email,
        `${code} — Tu código de acceso (${account.name})`,
        buildOtpEmailHtml({
          companyName: account.name,
          softwareName: account.software_name,
          code,
          recipientName,
        }),
        `${account.name} · Portal`
      );

      if (!emailRes.sent) {
        return json(
          { error: `No se pudo enviar el correo de verificación: ${emailRes.error || "Error de envío"}` },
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

      const { data: otpRow } = await supabase
        .from("client_portal_otp_codes")
        .select("*")
        .eq("portal_account_id", account.id)
        .eq("email", email)
        .is("consumed_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow) {
        return json({ error: "Código expirado o inexistente. Solicita uno nuevo." }, 400);
      }
      if ((otpRow.attempts || 0) >= MAX_OTP_ATTEMPTS) {
        return json({ error: "Código bloqueado por demasiados intentos. Solicita uno nuevo." }, 429);
      }

      const expectedHash = await sha256Hex(`${account.id}:${email}:${code}`);
      if (expectedHash !== otpRow.code_hash) {
        await supabase
          .from("client_portal_otp_codes")
          .update({ attempts: (otpRow.attempts || 0) + 1 })
          .eq("id", otpRow.id);
        return json({ error: "Código incorrecto. Revisa tu correo e inténtalo de nuevo." }, 401);
      }

      // Mark OTP consumed
      await supabase
        .from("client_portal_otp_codes")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", otpRow.id);

      // Upsert or fetch client_portal_users row
      let { data: portalUser } = await supabase
        .from("client_portal_users")
        .select("*")
        .eq("portal_account_id", account.id)
        .eq("email", email)
        .maybeSingle();

      if (!portalUser) {
        const displayName = providedName || email.split("@")[0];
        const { data: createdUser, error: uErr } = await supabase
          .from("client_portal_users")
          .insert({
            company_id: account.company_id,
            portal_account_id: account.id,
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
        const updates: any = { last_login_at: new Date().toISOString() };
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
        portal_account_id: account.id,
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
          id: account.id,
          name: account.name,
          slug: account.slug,
          software_name: account.software_name,
          modules: Array.isArray(account.modules) ? account.modules : [],
          logo_url: account.logo_url,
          accent_color: account.accent_color || "#0f172a",
        },
      });
    }

    // ─── 4. STAFF ACTIONS (Verified via Supabase Auth JWT) ───────────────────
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
          due_date, attachments, approved_by_name, approved_at, requested_at,
          account:client_portal_accounts(id, name, slug, software_name)
        `)
        .eq("linked_ticket_id", ticketId)
        .maybeSingle();

      if (!reqRow) return json({ request: null });
      if (staff.profile.role !== "super_admin" && reqRow.company_id !== staff.profile.company_id) {
        return json({ error: "Sin permisos sobre esta empresa" }, 403);
      }

      const signedAttachments = await signAttachments(supabase, reqRow.attachments || []);
      return json({
        request: {
          ...reqRow,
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
      const appOrigin = String(body?.origin || "https://www.ariascrm.com").replace(/\/$/, "");

      let reqQuery = supabase
        .from("client_requests")
        .select(`
          id, company_id, portal_account_id, linked_ticket_id, requester_name, requester_email,
          request_code, request_type, title, status, due_date,
          account:client_portal_accounts(id, name, slug, software_name)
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
      if (staff.profile.role !== "super_admin" && reqRow.company_id !== staff.profile.company_id) {
        return json({ error: "Sin permisos sobre esta empresa" }, 403);
      }

      const recipientSet = new Set<string>();
      if (reqRow.requester_email) recipientSet.add(reqRow.requester_email.toLowerCase().trim());

      if (notifyAllCompany) {
        const { data: peers } = await supabase
          .from("client_portal_users")
          .select("email")
          .eq("portal_account_id", reqRow.portal_account_id)
          .eq("is_active", true);
        (peers || []).forEach((p: any) => {
          if (p.email) recipientSet.add(String(p.email).toLowerCase().trim());
        });
      }

      const recipients = Array.from(recipientSet);
      const slug = reqRow.account?.slug || "";
      const portalUrl = `${appOrigin}/portal/solicitudes/${slug}?req=${reqRow.id}`;
      const stMeta = STATUS_LABELS[reqRow.status] || STATUS_LABELS.queued;

      const emailRes = await sendResendEmail(
        supabase,
        reqRow.company_id,
        recipients,
        `[${reqRow.request_code}] ${stMeta.label}: ${reqRow.title}`,
        buildStatusEmailHtml({
          accountName: reqRow.account?.name || "Cliente",
          softwareName: reqRow.account?.software_name || "Sistema",
          requestCode: reqRow.request_code,
          title: reqRow.title,
          requestType: reqRow.request_type,
          statusKey: reqRow.status,
          dueDate: reqRow.due_date,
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
      const fileName = String(body?.file_name || "adjunto.png");
      const fileType = String(body?.file_type || "image/png");
      const fileSize = Number(body?.file_size || 0);

      if (!ALLOWED_MIME_TYPES.has(fileType)) {
        return json({ error: `Tipo de archivo no permitido: ${fileType}` }, 400);
      }
      if (fileSize > MAX_FILE_BYTES) {
        return json({ error: "Archivo excede el límite de 15 MB" }, 400);
      }

      const { data: acc } = await supabase
        .from("client_portal_accounts")
        .select("id, company_id")
        .eq("id", portalAccountId)
        .maybeSingle();

      if (!acc) return json({ error: "Cuenta de portal no encontrada" }, 404);
      if (staff.profile.role !== "super_admin" && acc.company_id !== staff.profile.company_id) {
        return json({ error: "Sin permisos" }, 403);
      }

      const ext = (fileName.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
      const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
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
      // Only allow signing paths under client-requests/<staff.company_id>/ (unless super_admin)
      const allowed = attachments.filter((att: any) => {
        const p = String(att?.path || "");
        if (!p.startsWith("client-requests/")) return false;
        if (staff.profile.role === "super_admin") return true;
        return p.startsWith(`client-requests/${staff.profile.company_id}/`);
      });
      const signed = await signAttachments(supabase, allowed);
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

    if (action === "logout") {
      await supabase
        .from("client_portal_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", session.id);
      return json({ success: true });
    }

    if (action === "list_requests") {
      const [{ data: rows, error: listErr }, { data: peers }] = await Promise.all([
        supabase
          .from("client_requests")
          .select(`
            id, company_id, portal_account_id, requester_user_id, requester_name, requester_email,
            request_code, request_type, title, description, module_name, status,
            client_priority_rank, urgency, due_date, attachments, approved_by_name,
            approved_at, completed_at, requested_at, created_at, updated_at
          `)
          .eq("portal_account_id", account.id)
          .order("client_priority_rank", { ascending: true })
          .order("created_at", { ascending: false })
          .limit(300),
        supabase
          .from("client_portal_users")
          .select("id, full_name, email, role_label")
          .eq("portal_account_id", account.id)
          .eq("is_active", true)
          .order("full_name"),
      ]);

      if (listErr) throw listErr;

      const signedRows = await Promise.all(
        (rows || []).map(async (r: any) => ({
          ...sanitizeRequestForClient(r),
          attachments: await signAttachments(supabase, r.attachments || []),
        }))
      );

      return json({
        user: portalUser,
        account: {
          id: account.id,
          name: account.name,
          slug: account.slug,
          software_name: account.software_name,
          modules: Array.isArray(account.modules) ? account.modules : [],
          logo_url: account.logo_url,
          accent_color: account.accent_color || "#0f172a",
        },
        teammates: peers || [],
        requests: signedRows,
      });
    }

    if (action === "get_request_detail") {
      const requestId = String(body?.request_id || "");
      const { data: reqRow } = await supabase
        .from("client_requests")
        .select(`
          id, company_id, portal_account_id, requester_user_id, requester_name, requester_email,
          request_code, request_type, title, description, module_name, status,
          client_priority_rank, urgency, due_date, attachments, approved_by_name,
          approved_at, completed_at, requested_at, created_at, updated_at
        `)
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);

      const { data: comments } = await supabase
        .from("client_request_comments")
        .select("id, request_id, author_type, author_name, author_email, is_internal, body, attachments, created_at")
        .eq("request_id", reqRow.id)
        .eq("is_internal", false)
        .order("created_at", { ascending: true });

      const signedComments = await Promise.all(
        (comments || []).map(async (c: any) => ({
          ...c,
          attachments: await signAttachments(supabase, c.attachments || []),
        }))
      );

      return json({
        request: {
          ...sanitizeRequestForClient(reqRow),
          attachments: await signAttachments(supabase, reqRow.attachments || []),
        },
        comments: signedComments,
      });
    }

    if (action === "create_upload_url") {
      const fileName = String(body?.file_name || "captura.png");
      const fileType = String(body?.file_type || "image/png");
      const fileSize = Number(body?.file_size || 0);

      if (!ALLOWED_MIME_TYPES.has(fileType)) {
        return json({ error: `Tipo de archivo no permitido (${fileType})` }, 400);
      }
      if (fileSize > MAX_FILE_BYTES) {
        return json({ error: "El archivo supera el máximo permitido de 15 MB" }, 400);
      }

      const ext = (fileName.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
      const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const filePath = `client-requests/${account.company_id}/${account.id}/${safeName}`;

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
      const title = String(body?.title || "").trim();
      const description = String(body?.description || "").trim();
      const requestType = body?.request_type === "feature" ? "feature" : "bug";
      const moduleName = body?.module_name ? String(body.module_name).trim() : null;
      const urgency = ["low", "normal", "high", "critical"].includes(body?.urgency)
        ? body.urgency
        : "normal";
      const attachments = Array.isArray(body?.attachments) ? body.attachments.slice(0, 12) : [];

      if (title.length < 3) {
        return json({ error: "Escribe un título claro de al menos 3 caracteres." }, 400);
      }

      // Compute next request_code (SOL-001...) and bottom queue rank for this client account
      const [{ count: totalCount }, { data: maxRankRow }] = await Promise.all([
        supabase
          .from("client_requests")
          .select("id", { count: "exact", head: true })
          .eq("portal_account_id", account.id),
        supabase
          .from("client_requests")
          .select("client_priority_rank")
          .eq("portal_account_id", account.id)
          .eq("status", "queued")
          .order("client_priority_rank", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const nextCode = `SOL-${String((totalCount || 0) + 1).padStart(3, "0")}`;
      const nextRank = (maxRankRow?.client_priority_rank || 0) + 1;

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
          id, company_id, portal_account_id, requester_user_id, requester_name, requester_email,
          request_code, request_type, title, description, module_name, status,
          client_priority_rank, urgency, due_date, attachments, requested_at, created_at, updated_at
        `)
        .single();

      if (createErr) throw createErr;

      // Lean single-engine chain: automatically create & link the operational Ticket in public.tickets
      const ticketPriority =
        urgency === "critical" ? "urgent" : urgency === "high" ? "high" : urgency === "low" ? "low" : "medium";
      let linkedTicketId: string | null = null;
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
          linkedTicketId = createdTicket.id;
          await supabase
            .from("client_requests")
            .update({ linked_ticket_id: linkedTicketId })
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
          ...sanitizeRequestForClient({ ...created, linked_ticket_id: linkedTicketId }),
          attachments: await signAttachments(supabase, created.attachments || []),
        },
      });
    }

    if (action === "reorder_queue") {
      const orderedIds: string[] = Array.isArray(body?.ordered_ids)
        ? body.ordered_ids.map((x: any) => String(x))
        : [];

      if (orderedIds.length === 0) {
        return json({ error: "Lista de orden vacía" }, 400);
      }

      const { data: accountReqs } = await supabase
        .from("client_requests")
        .select("id, status, client_priority_rank")
        .eq("portal_account_id", account.id);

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

      // Append any remaining queued requests to keep strict 1..N ordering
      const remaining = (accountReqs || [])
        .filter((r: any) => r.status === "queued" && !seen.has(r.id))
        .sort((a: any, b: any) => a.client_priority_rank - b.client_priority_rank);
      for (const r of remaining) {
        updates.push({ id: r.id, rank: updates.length + 1 });
      }

      await Promise.all(
        updates.map((u) =>
          supabase
            .from("client_requests")
            .update({ client_priority_rank: u.rank })
            .eq("id", u.id)
            .eq("portal_account_id", account.id)
            .eq("status", "queued")
        )
      );

      return json({ success: true, ranks: updates });
    }

    if (action === "add_comment") {
      const requestId = String(body?.request_id || "");
      const commentBody = String(body?.body || "").trim();
      const attachments = Array.isArray(body?.attachments) ? body.attachments.slice(0, 8) : [];

      if (!commentBody && attachments.length === 0) {
        return json({ error: "Escribe un mensaje o pega una imagen/archivo." }, 400);
      }

      const { data: reqRow } = await supabase
        .from("client_requests")
        .select("id, company_id, status")
        .eq("id", requestId)
        .eq("portal_account_id", account.id)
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

      // If team was waiting on client, automatically return to 'in_progress'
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
          attachments: await signAttachments(supabase, inserted.attachments || []),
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
        .maybeSingle();

      if (!reqRow) return json({ error: "Solicitud no encontrada" }, 404);
      if (reqRow.status !== "ready_for_approval") {
        return json({ error: "Esta solicitud no está pendiente de aprobación." }, 409);
      }

      const nowIso = new Date().toISOString();
      if (decision === "approve") {
        await supabase
          .from("client_requests")
          .update({
            status: "completed",
            approved_by_name: portalUser.full_name,
            approved_at: nowIso,
            completed_at: nowIso,
          })
          .eq("id", reqRow.id);

        await supabase.from("client_request_comments").insert({
          company_id: account.company_id,
          request_id: reqRow.id,
          author_type: "system",
          author_name: portalUser.full_name,
          author_email: portalUser.email,
          is_internal: false,
          body: note
            ? `✅ Aprobado y cerrado por ${portalUser.full_name}: "${note}"`
            : `✅ Aprobado y cerrado por ${portalUser.full_name}.`,
        });

        return json({ success: true, status: "completed" });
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

    return json({ error: `Acción no soportada: ${action}` }, 400);
  } catch (err: any) {
    console.error("[client-requests-portal] Fatal error:", err);
    return json({ error: err?.message || "Error interno del servidor" }, 500);
  }
});
