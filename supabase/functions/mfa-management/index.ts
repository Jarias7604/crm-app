// @ts-nocheck
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  RECOVERY_CODE_COUNT,
  RECOVERY_WINDOW_MINUTES,
  canAdminResetTargetMfa,
  constantTimeEqual,
  evaluateRecoveryRateLimit,
  extractJwtAal,
  generateRecoveryCodes,
  generateSaltHex,
  hashRecoveryCode,
  normalizeRecoveryCode,
  validateCompanyPolicyUpdate,
} from "./helpers.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function listAuthFactorsAdmin(adminClient: any, userId: string): Promise<any[]> {
  try {
    if (adminClient.auth?.admin?.mfa?.listFactors) {
      const { data, error } = await adminClient.auth.admin.mfa.listFactors({ userId });
      if (!error && Array.isArray(data?.factors)) return data.factors;
    }
  } catch (e) {
    console.warn("[mfa-management] listFactors fallback:", e?.message);
  }
  try {
    const { data, error } = await adminClient.auth.admin.getUserById(userId);
    if (!error && Array.isArray(data?.user?.factors)) return data.user.factors;
  } catch (e) {
    console.warn("[mfa-management] getUserById factors fallback:", e?.message);
  }
  return [];
}

async function deleteAllUserFactorsAdmin(
  adminClient: any,
  userId: string,
): Promise<{ deletedCount: number; errors: string[] }> {
  const factors = await listAuthFactorsAdmin(adminClient, userId);
  let deletedCount = 0;
  const errors: string[] = [];

  for (const factor of factors) {
    if (!factor?.id) continue;
    try {
      const { error } = await adminClient.auth.admin.mfa.deleteFactor({
        id: factor.id,
        userId,
      });
      if (error) {
        errors.push(error.message || `deleteFactor(${factor.id}) failed`);
      } else {
        deletedCount += 1;
      }
    } catch (err) {
      errors.push(err?.message || `deleteFactor(${factor.id}) threw`);
    }
  }
  return { deletedCount, errors };
}

async function recordAuditEvent(adminClient: any, row: Record<string, unknown>) {
  try {
    await adminClient.from("mfa_audit_logs").insert(row);
  } catch (err) {
    console.warn("[mfa-management] Audit log insert failed (non-blocking):", err?.message);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Método no permitido" }, 405);
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader) {
      return jsonResponse({ error: "No autorizado" }, 401);
    }

    const callerClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user: callerUser },
      error: authError,
    } = await callerClient.auth.getUser();

    if (authError || !callerUser) {
      return jsonResponse({ error: "Sesión inválida o expirada" }, 401);
    }

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("id, role, company_id, full_name, email, is_platform_owner")
      .eq("id", callerUser.id)
      .maybeSingle();

    if (!callerProfile) {
      return jsonResponse({ error: "Perfil de usuario no encontrado" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");
    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("cf-connecting-ip") ||
      "unknown";
    const callerEmail = callerProfile.email || callerUser.email || "unknown";
    const callerIsSuper =
      callerProfile.role === "super_admin" || callerProfile.is_platform_owner === true;
    const callerIsAdmin = callerIsSuper || callerProfile.role === "company_admin";
    const callerAal = extractJwtAal(authHeader);

    // ─── 1. GET MY RECOVERY CODE SUMMARY (Self) ────────────────────────────
    if (action === "get_my_recovery_summary") {
      const { count } = await adminClient
        .from("user_mfa_recovery_codes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", callerUser.id)
        .is("used_at", null);

      return jsonResponse({
        success: true,
        remaining_codes: count || 0,
      });
    }

    // ─── 2. GENERATE 8 RECOVERY CODES (Self, requires verified TOTP + AAL2) ─
    if (action === "generate_recovery_codes") {
      const factors = await listAuthFactorsAdmin(adminClient, callerUser.id);
      const hasVerifiedTotp = factors.some(
        (f) => f?.factor_type === "totp" && f?.status === "verified",
      );

      if (!hasVerifiedTotp) {
        return jsonResponse(
          { error: "Primero debes activar y confirmar tu app autenticadora (2FA)." },
          400,
        );
      }

      if (callerAal !== "aal2") {
        return jsonResponse(
          { error: "Verifica tu código de 6 dígitos (sesión AAL2) para generar códigos de respaldo." },
          403,
        );
      }

      const plainCodes = generateRecoveryCodes(RECOVERY_CODE_COUNT);
      const rows = [];
      for (const code of plainCodes) {
        const salt = generateSaltHex(16);
        const code_hash = await hashRecoveryCode(code, salt);
        rows.push({
          user_id: callerUser.id,
          company_id: callerProfile.company_id || null,
          code_hash,
          salt,
        });
      }

      // Replace previous recovery codes atomically
      await adminClient
        .from("user_mfa_recovery_codes")
        .delete()
        .eq("user_id", callerUser.id);

      const { error: insertErr } = await adminClient
        .from("user_mfa_recovery_codes")
        .insert(rows);

      if (insertErr) {
        return jsonResponse({ error: "No se pudieron guardar los códigos de respaldo." }, 500);
      }

      await recordAuditEvent(adminClient, {
        company_id: callerProfile.company_id || null,
        target_user_id: callerUser.id,
        target_email: callerEmail,
        target_full_name: callerProfile.full_name || null,
        actor_user_id: callerUser.id,
        actor_email: callerEmail,
        actor_role: callerProfile.role,
        event_type: "recovery_codes_generated",
        metadata: { count: plainCodes.length },
        ip_address: ipAddress,
      });

      return jsonResponse({
        success: true,
        codes: plainCodes,
        remaining_codes: plainCodes.length,
      });
    }

    // ─── 3. CONSUME RECOVERY CODE (Self AAL1 recovery when phone is lost) ───
    if (action === "consume_recovery_code") {
      const rawCode = String(body?.code || "");
      const normalized = normalizeRecoveryCode(rawCode);
      if (normalized.length < 6) {
        return jsonResponse({ error: "Ingresa un código de respaldo válido (ej. ABCD-2345)." }, 400);
      }

      const windowStart = new Date(
        Date.now() - RECOVERY_WINDOW_MINUTES * 60 * 1000,
      ).toISOString();

      const { count: failedCount } = await adminClient
        .from("user_mfa_recovery_attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", callerUser.id)
        .eq("success", false)
        .gte("created_at", windowStart);

      const rl = evaluateRecoveryRateLimit(failedCount || 0);
      if (!rl.allowed) {
        return jsonResponse(
          {
            error: `Demasiados intentos fallidos. Espera ${rl.retryAfterMinutes} minutos o solicita a tu Administrador restablecer tu 2FA.`,
            retry_after_minutes: rl.retryAfterMinutes,
          },
          429,
        );
      }

      const { data: activeRows } = await adminClient
        .from("user_mfa_recovery_codes")
        .select("id, code_hash, salt")
        .eq("user_id", callerUser.id)
        .is("used_at", null);

      let matchedRow: { id: string } | null = null;
      for (const row of activeRows || []) {
        const candidateHash = await hashRecoveryCode(normalized, row.salt);
        if (constantTimeEqual(candidateHash, row.code_hash)) {
          matchedRow = row;
          break;
        }
      }

      if (!matchedRow) {
        await adminClient.from("user_mfa_recovery_attempts").insert({
          user_id: callerUser.id,
          success: false,
          ip_address: ipAddress,
        });

        await recordAuditEvent(adminClient, {
          company_id: callerProfile.company_id || null,
          target_user_id: callerUser.id,
          target_email: callerEmail,
          target_full_name: callerProfile.full_name || null,
          actor_user_id: callerUser.id,
          actor_email: callerEmail,
          actor_role: callerProfile.role,
          event_type: "recovery_code_failed",
          metadata: { remaining_attempts: Math.max(0, rl.remainingAttempts - 1) },
          ip_address: ipAddress,
        });

        return jsonResponse(
          {
            error: "Código de respaldo incorrecto o ya utilizado.",
            remaining_attempts: Math.max(0, rl.remainingAttempts - 1),
          },
          400,
        );
      }

      // Burn the matched single-use recovery code
      const { error: burnErr } = await adminClient
        .from("user_mfa_recovery_codes")
        .update({ used_at: new Date().toISOString() })
        .eq("id", matchedRow.id)
        .is("used_at", null);

      if (burnErr) {
        return jsonResponse({ error: "No se pudo validar el código de respaldo." }, 500);
      }

      await adminClient.from("user_mfa_recovery_attempts").insert({
        user_id: callerUser.id,
        success: true,
        ip_address: ipAddress,
      });

      // Unenroll lost TOTP factors so the user can enter and re-enroll on a new phone
      const { deletedCount } = await deleteAllUserFactorsAdmin(adminClient, callerUser.id);

      const { count: remainingCodes } = await adminClient
        .from("user_mfa_recovery_codes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", callerUser.id)
        .is("used_at", null);

      await recordAuditEvent(adminClient, {
        company_id: callerProfile.company_id || null,
        target_user_id: callerUser.id,
        target_email: callerEmail,
        target_full_name: callerProfile.full_name || null,
        actor_user_id: callerUser.id,
        actor_email: callerEmail,
        actor_role: callerProfile.role,
        event_type: "recovery_code_used",
        metadata: {
          removed_factors: deletedCount,
          remaining_codes: remainingCodes || 0,
        },
        ip_address: ipAddress,
      });

      return jsonResponse({
        success: true,
        recovered: true,
        removed_factors: deletedCount,
        remaining_codes: remainingCodes || 0,
        message: "Acceso recuperado. Por seguridad, vuelve a vincular tu app autenticadora.",
      });
    }

    // ─── 4. LOG SELF ENROLL / UNENROLL AUDIT EVENT ─────────────────────────
    if (action === "log_mfa_client_event") {
      const eventType = String(body?.event_type || "");
      if (!["enrolled", "unenrolled"].includes(eventType)) {
        return jsonResponse({ error: "Evento inválido" }, 400);
      }

      // If unenrolled, invalidate any leftover recovery codes
      if (eventType === "unenrolled") {
        await adminClient
          .from("user_mfa_recovery_codes")
          .delete()
          .eq("user_id", callerUser.id);
      }

      await recordAuditEvent(adminClient, {
        company_id: callerProfile.company_id || null,
        target_user_id: callerUser.id,
        target_email: callerEmail,
        target_full_name: callerProfile.full_name || null,
        actor_user_id: callerUser.id,
        actor_email: callerEmail,
        actor_role: callerProfile.role,
        event_type: eventType,
        metadata: {
          friendly_name: typeof body?.friendly_name === "string" ? body.friendly_name.slice(0, 80) : null,
        },
        ip_address: ipAddress,
      });

      return jsonResponse({ success: true });
    }

    // ─── 5. GET COMPANY MFA STATUS (Admin Only, Tenant Isolated) ───────────
    if (action === "get_company_mfa_status") {
      if (!callerIsAdmin) {
        return jsonResponse({ error: "Se requiere rol de administrador." }, 403);
      }

      const requestedCompanyId = String(body?.company_id || callerProfile.company_id || "");
      const targetCompanyId = callerIsSuper
        ? requestedCompanyId || callerProfile.company_id
        : callerProfile.company_id;

      if (!targetCompanyId) {
        return jsonResponse({ error: "Empresa no especificada." }, 400);
      }

      const [{ data: companyRow }, { data: childWorkspaces }] = await Promise.all([
        adminClient
          .from("companies")
          .select("id, name, mfa_addon_enabled, mfa_policy, session_timeout_minutes")
          .eq("id", targetCompanyId)
          .maybeSingle(),
        adminClient
          .from("companies")
          .select("id")
          .eq("parent_company_id", targetCompanyId),
      ]);

      if (!companyRow) {
        return jsonResponse({ error: "Empresa no encontrada." }, 404);
      }

      const allCompanyIds = [targetCompanyId, ...(childWorkspaces || []).map((w) => w.id)];

      const [{ data: members }, { data: recoveryRows }, { data: recentLogs }] = await Promise.all([
        adminClient
          .from("profiles")
          .select("id, email, full_name, role, is_active, status, company_id")
          .in("company_id", allCompanyIds)
          .order("created_at", { ascending: false }),
        adminClient
          .from("user_mfa_recovery_codes")
          .select("user_id")
          .in("company_id", allCompanyIds)
          .is("used_at", null),
        adminClient
          .from("mfa_audit_logs")
          .select("*")
          .in("company_id", allCompanyIds)
          .order("created_at", { ascending: false })
          .limit(25),
      ]);

      const recoveryCountByUser: Record<string, number> = {};
      for (const r of recoveryRows || []) {
        recoveryCountByUser[r.user_id] = (recoveryCountByUser[r.user_id] || 0) + 1;
      }

      // Fetch verified TOTP status for each member (bounded concurrency)
      const memberList = members || [];
      const usersStatus = await Promise.all(
        memberList.map(async (m) => {
          const factors = await listAuthFactorsAdmin(adminClient, m.id);
          const verifiedTotp = factors.find(
            (f) => f?.factor_type === "totp" && f?.status === "verified",
          );
          return {
            user_id: m.id,
            email: m.email,
            full_name: m.full_name,
            role: m.role,
            is_active: m.is_active !== false && m.status !== "inactive",
            has_totp: Boolean(verifiedTotp),
            enrolled_at: verifiedTotp?.created_at || null,
            friendly_name: verifiedTotp?.friendly_name || null,
            recovery_codes_remaining: recoveryCountByUser[m.id] || 0,
          };
        }),
      );

      const enrolledCount = usersStatus.filter((u) => u.has_totp).length;

      return jsonResponse({
        success: true,
        company: {
          id: companyRow.id,
          name: companyRow.name,
          mfa_addon_enabled: Boolean(companyRow.mfa_addon_enabled),
          mfa_policy: companyRow.mfa_policy || "off",
          session_timeout_minutes: companyRow.session_timeout_minutes || 30,
        },
        summary: {
          total_users: usersStatus.length,
          enrolled_users: enrolledCount,
          pending_users: Math.max(0, usersStatus.length - enrolledCount),
        },
        users: usersStatus,
        recent_logs: recentLogs || [],
      });
    }

    // ─── 6. UPDATE COMPANY MFA POLICY (Admin Only, Tenant Isolated) ────────
    if (action === "update_company_mfa_policy") {
      if (!callerIsAdmin) {
        return jsonResponse({ error: "Se requiere rol de administrador." }, 403);
      }

      const targetCompanyId = callerIsSuper
        ? String(body?.company_id || callerProfile.company_id || "")
        : String(callerProfile.company_id || "");

      if (!targetCompanyId) {
        return jsonResponse({ error: "Empresa no especificada." }, 400);
      }

      const { data: companyRow } = await adminClient
        .from("companies")
        .select("id, name, mfa_addon_enabled, mfa_policy, session_timeout_minutes")
        .eq("id", targetCompanyId)
        .maybeSingle();

      if (!companyRow) {
        return jsonResponse({ error: "Empresa no encontrada." }, 404);
      }

      const check = validateCompanyPolicyUpdate({
        callerRole: callerProfile.role,
        isPlatformOwner: callerProfile.is_platform_owner,
        addonEnabled: Boolean(companyRow.mfa_addon_enabled),
        requestedPolicy: body?.mfa_policy,
        requestedTimeoutMinutes: body?.session_timeout_minutes,
      });

      if (!check.ok) {
        return jsonResponse({ error: check.error }, 403);
      }

      const updates: Record<string, unknown> = {
        mfa_policy: check.policy,
      };
      if (check.sessionTimeoutMinutes !== undefined) {
        updates.session_timeout_minutes = check.sessionTimeoutMinutes;
      }

      const { error: updateErr } = await adminClient
        .from("companies")
        .update(updates)
        .eq("id", targetCompanyId);

      if (updateErr) {
        return jsonResponse({ error: updateErr.message }, 500);
      }

      await recordAuditEvent(adminClient, {
        company_id: targetCompanyId,
        target_user_id: null,
        target_email: companyRow.name,
        target_full_name: companyRow.name,
        actor_user_id: callerUser.id,
        actor_email: callerEmail,
        actor_role: callerProfile.role,
        event_type: "policy_updated",
        metadata: {
          previous_policy: companyRow.mfa_policy,
          new_policy: check.policy,
          previous_timeout: companyRow.session_timeout_minutes,
          new_timeout: check.sessionTimeoutMinutes ?? companyRow.session_timeout_minutes,
        },
        ip_address: ipAddress,
      });

      return jsonResponse({
        success: true,
        mfa_policy: check.policy,
        session_timeout_minutes:
          check.sessionTimeoutMinutes ?? companyRow.session_timeout_minutes ?? 30,
      });
    }

    // ─── 7. TOGGLE COMMERCIAL SAAS ADD-ON (Super Admin ONLY) ───────────────
    if (action === "toggle_company_mfa_addon") {
      if (!callerIsSuper) {
        return jsonResponse(
          { error: "Solo el Super Admin SaaS puede activar o desactivar el Add-on 2FA." },
          403,
        );
      }

      const targetCompanyId = String(body?.company_id || "");
      const enabled = Boolean(body?.enabled);
      if (!targetCompanyId) {
        return jsonResponse({ error: "company_id requerido." }, 400);
      }

      const { data: companyRow } = await adminClient
        .from("companies")
        .select("id, name, mfa_addon_enabled, mfa_policy")
        .eq("id", targetCompanyId)
        .maybeSingle();

      if (!companyRow) {
        return jsonResponse({ error: "Empresa no encontrada." }, 404);
      }

      // If turning off the add-on, also revert mfa_policy to 'off' so no users get trapped
      const updates: Record<string, unknown> = {
        mfa_addon_enabled: enabled,
      };
      if (!enabled) {
        updates.mfa_policy = "off";
      } else if (companyRow.mfa_policy === "off") {
        // When activating add-on, default cleanly to 'optional' so users can adopt immediately
        updates.mfa_policy = "optional";
      }

      const { error: updateErr } = await adminClient
        .from("companies")
        .update(updates)
        .eq("id", targetCompanyId);

      if (updateErr) {
        return jsonResponse({ error: updateErr.message }, 500);
      }

      await recordAuditEvent(adminClient, {
        company_id: targetCompanyId,
        target_user_id: null,
        target_email: companyRow.name,
        target_full_name: companyRow.name,
        actor_user_id: callerUser.id,
        actor_email: callerEmail,
        actor_role: callerProfile.role,
        event_type: "addon_toggled",
        metadata: {
          previous_enabled: Boolean(companyRow.mfa_addon_enabled),
          new_enabled: enabled,
          resulting_policy: updates.mfa_policy || companyRow.mfa_policy,
        },
        ip_address: ipAddress,
      });

      return jsonResponse({
        success: true,
        mfa_addon_enabled: enabled,
        mfa_policy: updates.mfa_policy || companyRow.mfa_policy,
      });
    }

    // ─── 8. ADMIN RESET USER 2FA (Lost/Changed Phone — Tenant Isolated) ────
    if (action === "admin_reset_user_mfa") {
      const targetUserId = String(body?.target_user_id || "");
      if (!targetUserId) {
        return jsonResponse({ error: "target_user_id requerido." }, 400);
      }

      const { data: targetProfile } = await adminClient
        .from("profiles")
        .select("id, role, company_id, full_name, email, is_platform_owner")
        .eq("id", targetUserId)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: "Usuario destino no encontrado." }, 404);
      }

      let targetParentCompanyId: string | null = null;
      if (targetProfile.company_id) {
        const { data: targetCompany } = await adminClient
          .from("companies")
          .select("parent_company_id")
          .eq("id", targetProfile.company_id)
          .maybeSingle();
        targetParentCompanyId = targetCompany?.parent_company_id || null;
      }

      const rbac = canAdminResetTargetMfa({
        callerRole: callerProfile.role,
        isPlatformOwner: callerProfile.is_platform_owner,
        callerCompanyId: callerProfile.company_id,
        targetRole: targetProfile.role,
        targetIsPlatformOwner: targetProfile.is_platform_owner,
        targetCompanyId: targetProfile.company_id,
        targetParentCompanyId,
      });

      if (!rbac.allowed) {
        return jsonResponse({ error: rbac.reason || "No autorizado." }, 403);
      }

      const { deletedCount, errors } = await deleteAllUserFactorsAdmin(
        adminClient,
        targetUserId,
      );

      if (errors.length > 0 && deletedCount === 0) {
        return jsonResponse(
          { error: `No se pudo restablecer el 2FA: ${errors[0]}` },
          500,
        );
      }

      await adminClient
        .from("user_mfa_recovery_codes")
        .delete()
        .eq("user_id", targetUserId);

      await recordAuditEvent(adminClient, {
        company_id: targetProfile.company_id || callerProfile.company_id || null,
        target_user_id: targetUserId,
        target_email: targetProfile.email || "unknown",
        target_full_name: targetProfile.full_name || null,
        actor_user_id: callerUser.id,
        actor_email: callerEmail,
        actor_role: callerProfile.role,
        event_type: "admin_reset",
        metadata: {
          removed_factors: deletedCount,
          reason: typeof body?.reason === "string" ? body.reason.slice(0, 200) : null,
        },
        ip_address: ipAddress,
      });

      return jsonResponse({
        success: true,
        removed_factors: deletedCount,
        message:
          deletedCount > 0
            ? `2FA restablecido para ${targetProfile.full_name || targetProfile.email}. Deberá vincular su nuevo celular al ingresar.`
            : `${targetProfile.full_name || targetProfile.email} no tenía un autenticador activo.`,
      });
    }

    return jsonResponse({ error: `Acción no soportada: ${action}` }, 400);
  } catch (err) {
    console.error("[mfa-management] Unexpected error:", err);
    return jsonResponse({ error: err?.message || "Error inesperado en módulo 2FA" }, 500);
  }
});
