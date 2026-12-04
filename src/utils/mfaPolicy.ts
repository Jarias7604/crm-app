export type MfaPolicy = 'off' | 'optional' | 'required_admins' | 'required_all';
export type AalLevel = 'aal1' | 'aal2' | null;

export interface MfaFactorSummary {
  id: string;
  factor_type: string;
  status: 'verified' | 'unverified';
  friendly_name?: string | null;
  created_at?: string | null;
}

export interface MfaGateInput {
  currentLevel: AalLevel;
  nextLevel: AalLevel;
  hasVerifiedFactor: boolean;
  mfaAddonEnabled: boolean;
  companyPolicy: MfaPolicy;
  userRole: string | null | undefined;
  isPlatformOwner?: boolean;
  isSimulating?: boolean;
}

export interface MfaGateDecision {
  action: 'allow' | 'verify_challenge' | 'enroll_required';
  mustVerifyMfa: boolean;
  mustEnrollMfa: boolean;
  isRequiredByPolicy: boolean;
}

export interface MfaUserStatusRow {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  has_totp: boolean;
  enrolled_at: string | null;
  friendly_name: string | null;
  recovery_codes_remaining: number;
}

export interface MfaAuditLogRow {
  id: string;
  company_id: string | null;
  target_user_id: string | null;
  target_email: string | null;
  target_full_name: string | null;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  event_type:
    | 'enrolled'
    | 'unenrolled'
    | 'recovery_codes_generated'
    | 'recovery_code_used'
    | 'recovery_code_failed'
    | 'admin_reset'
    | 'policy_updated'
    | 'addon_toggled';
  metadata: Record<string, any>;
  ip_address: string | null;
  created_at: string;
}

export interface MfaCompanyStatusResponse {
  success: boolean;
  company: {
    id: string;
    name: string;
    mfa_addon_enabled: boolean;
    mfa_policy: MfaPolicy;
    session_timeout_minutes: number;
  };
  summary: {
    total_users: number;
    enrolled_users: number;
    pending_users: number;
  };
  users: MfaUserStatusRow[];
  recent_logs: MfaAuditLogRow[];
}

export const MFA_POLICY_META: Record<
  MfaPolicy,
  {
    label: string;
    shortLabel: string;
    description: string;
    helpTip: string;
    badgeClass: string;
  }
> = {
  off: {
    label: 'Desactivado',
    shortLabel: 'Desactivado',
    description: 'El equipo entra solo con correo y contraseña (o OTP por email).',
    helpTip:
      'No exige códigos de app autenticadora. Si algún usuario ya tenía 2FA personal vinculado, podrá seguir usándolo o desactivarlo.',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  optional: {
    label: 'Opcional por usuario',
    shortLabel: 'Opcional',
    description: 'Cada colaborador decide desde su perfil si activa su app autenticadora.',
    helpTip:
      'Ideal para adopción gradual: los usuarios pueden activar Microsoft Authenticator o Sophos Intercept X desde su perfil sin bloquear a quienes aún no lo configuran.',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  required_admins: {
    label: 'Obligatorio para Administradores',
    shortLabel: 'Solo Admins',
    description: 'Los administradores deben activar 2FA; colaboradores es opcional.',
    helpTip:
      'Protege las cuentas con acceso a configuración, permisos y exportación de datos. Los colaboradores pueden activarlo voluntariamente.',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  required_all: {
    label: 'Obligatorio para todo el equipo',
    shortLabel: 'Todo el equipo',
    description: 'Todos los usuarios de la empresa deben usar 2FA al iniciar sesión.',
    helpTip:
      'Nivel corporativo máximo: al iniciar sesión, cualquier usuario sin autenticador será guiado paso a paso para vincular Microsoft Authenticator o Sophos Intercept X antes de ver datos del CRM.',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export const MFA_AUDIT_EVENT_META: Record<
  MfaAuditLogRow['event_type'],
  { label: string; description: string; badgeClass: string }
> = {
  enrolled: {
    label: '2FA Activado',
    description: 'Vinculó app autenticadora TOTP',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  unenrolled: {
    label: '2FA Desactivado',
    description: 'Desvinculó su app autenticadora',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  recovery_codes_generated: {
    label: 'Códigos Generados',
    description: 'Generó nuevos códigos de respaldo',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  recovery_code_used: {
    label: 'Respaldo Utilizado',
    description: 'Recuperó acceso con código de un solo uso',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  recovery_code_failed: {
    label: 'Intento Fallido',
    description: 'Código de respaldo inválido',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  admin_reset: {
    label: 'Reseteo Admin',
    description: 'Administrador restableció 2FA del usuario',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  policy_updated: {
    label: 'Política Actualizada',
    description: 'Cambió política 2FA o tiempo de inactividad',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  addon_toggled: {
    label: 'Add-on SaaS',
    description: 'Activó o desactivó el módulo comercial 2FA',
    badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  },
};

export function sanitizeMfaPolicy(value: unknown): MfaPolicy {
  if (
    value === 'off' ||
    value === 'optional' ||
    value === 'required_admins' ||
    value === 'required_all'
  ) {
    return value;
  }
  return 'off';
}

export function isPolicyRequiredForRole(
  mfaAddonEnabled: boolean,
  companyPolicy: MfaPolicy,
  userRole: string | null | undefined,
  isPlatformOwner?: boolean,
  isSimulating?: boolean,
): boolean {
  // Platform owner simulating a client company is never locked out by the client's policy
  if (isPlatformOwner && isSimulating) return false;
  if (!mfaAddonEnabled || companyPolicy === 'off' || companyPolicy === 'optional') {
    return false;
  }
  if (companyPolicy === 'required_admins') {
    return userRole === 'company_admin' || (userRole === 'super_admin' && !isPlatformOwner);
  }
  if (companyPolicy === 'required_all') {
    return !isPlatformOwner;
  }
  return false;
}

export function evaluateMfaGate(input: MfaGateInput): MfaGateDecision {
  const isRequired = isPolicyRequiredForRole(
    input.mfaAddonEnabled,
    input.companyPolicy,
    input.userRole,
    input.isPlatformOwner,
    input.isSimulating,
  );

  // 1. If the user has an enrolled verified TOTP factor (nextLevel === 'aal2'),
  //    they MUST complete the 6-digit challenge regardless of role (no backdoor bypass).
  const needsStepUp =
    (input.hasVerifiedFactor || input.nextLevel === 'aal2') &&
    input.currentLevel !== 'aal2';

  if (needsStepUp) {
    return {
      action: 'verify_challenge',
      mustVerifyMfa: true,
      mustEnrollMfa: false,
      isRequiredByPolicy: isRequired,
    };
  }

  // 2. If user does not have a verified factor yet, check if company policy requires enrollment
  if (!input.hasVerifiedFactor && isRequired) {
    return {
      action: 'enroll_required',
      mustVerifyMfa: false,
      mustEnrollMfa: true,
      isRequiredByPolicy: true,
    };
  }

  return {
    action: 'allow',
    mustVerifyMfa: false,
    mustEnrollMfa: false,
    isRequiredByPolicy: isRequired,
  };
}

export function canUserEnrollMfa(params: {
  mfaAddonEnabled: boolean;
  companyPolicy: MfaPolicy;
  userRole: string | null | undefined;
  isPlatformOwner?: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.isPlatformOwner || params.userRole === 'super_admin') {
    return { allowed: true };
  }
  if (!params.mfaAddonEnabled) {
    return {
      allowed: false,
      reason:
        'El módulo de Seguridad 2FA es un Add-on empresarial no activado aún para tu empresa.',
    };
  }
  if (params.companyPolicy === 'off') {
    return {
      allowed: false,
      reason:
        'Tu administrador aún tiene la política 2FA desactivada. Pídele habilitarla en Equipo → Seguridad 2FA.',
    };
  }
  return { allowed: true };
}

export function canUserDisableOwnMfa(params: {
  mfaAddonEnabled: boolean;
  companyPolicy: MfaPolicy;
  userRole: string | null | undefined;
  isPlatformOwner?: boolean;
}): { allowed: boolean; reason?: string } {
  const required = isPolicyRequiredForRole(
    params.mfaAddonEnabled,
    params.companyPolicy,
    params.userRole,
    params.isPlatformOwner,
    false,
  );
  if (required) {
    return {
      allowed: false,
      reason:
        'La política de seguridad de tu empresa exige mantener 2FA activo. Si cambiaste de celular, pídele a tu Administrador restablecer tu 2FA.',
    };
  }
  return { allowed: true };
}

export function normalizeTotpCodeInput(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 6);
}

export function isValidTotpCode(code: string): boolean {
  return /^\d{6}$/.test(normalizeTotpCodeInput(code));
}

export function formatManualSecret(secret: string): string {
  const clean = String(secret || '').replace(/\s+/g, '').toUpperCase();
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

export function translateMfaError(rawMessage: string): string {
  const msg = String(rawMessage || '').toLowerCase();
  if (
    msg.includes('invalid totp') ||
    msg.includes('invalid_code') ||
    msg.includes('invalid code') ||
    msg.includes('mfa_verification_failed')
  ) {
    return 'Código incorrecto o expirado. Verifica los 6 dígitos actuales en tu app y asegúrate de que la hora de tu celular esté en automático.';
  }
  if (msg.includes('expired') || msg.includes('challenge')) {
    return 'El reto de verificación expiró. Intenta nuevamente con el código actual de tu app.';
  }
  if (msg.includes('already exists') || msg.includes('duplicate') || msg.includes('friendly name')) {
    return 'Ya existe un registro previo sin confirmar. Cierra e intenta nuevamente para generar un QR nuevo.';
  }
  if (msg.includes('aal2') || msg.includes('assurance')) {
    return 'Debes completar primero la verificación con tu código de 6 dígitos.';
  }
  if (msg.includes('rate limit') || msg.includes('too many') || msg.includes('429')) {
    return 'Demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentar.';
  }
  if (msg.includes('disabled') || msg.includes('not enabled')) {
    return 'El módulo MFA TOTP no está habilitado en el servidor de autenticación.';
  }
  return rawMessage || 'No se pudo completar la verificación 2FA. Intenta de nuevo.';
}
