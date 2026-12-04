// Pure, runtime-agnostic helpers for the mfa-management Edge Function.
// Shared between Deno (Supabase Edge Runtime) and Node (--test via esbuild).

export const VALID_MFA_POLICIES = [
  'off',
  'optional',
  'required_admins',
  'required_all',
] as const;

export type MfaPolicy = (typeof VALID_MFA_POLICIES)[number];

export const RECOVERY_CODE_COUNT = 8;
export const RECOVERY_MAX_FAILED_ATTEMPTS = 5;
export const RECOVERY_WINDOW_MINUTES = 15;
export const MIN_SESSION_TIMEOUT_MINUTES = 5;
export const MAX_SESSION_TIMEOUT_MINUTES = 480;
export const DEFAULT_SESSION_TIMEOUT_MINUTES = 30;

// Unambiguous alphabet: excludes 0/O and 1/I/L so users never misread printed backup codes
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function isValidMfaPolicy(value: unknown): value is MfaPolicy {
  return typeof value === 'string' && (VALID_MFA_POLICIES as readonly string[]).includes(value);
}

export function normalizeRecoveryCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export function formatRecoveryCode(normalized8: string): string {
  const clean = normalizeRecoveryCode(normalized8);
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  const safeCount = Math.max(1, Math.min(20, Math.floor(count)));
  const seen = new Set<string>();
  const codes: string[] = [];

  while (codes.length < safeCount) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    let raw = '';
    for (let i = 0; i < 8; i++) {
      raw += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
    }
    const formatted = formatRecoveryCode(raw);
    if (!seen.has(formatted)) {
      seen.add(formatted);
      codes.push(formatted);
    }
  }
  return codes;
}

export function generateSaltHex(byteLength: number = 16): string {
  const bytes = new Uint8Array(Math.max(8, byteLength));
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashRecoveryCode(rawCode: string, saltHex: string): Promise<string> {
  const normalized = normalizeRecoveryCode(rawCode);
  const input = new TextEncoder().encode(`${saltHex}:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const strA = String(a || '');
  const strB = String(b || '');
  if (strA.length !== strB.length || strA.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

export function evaluateRecoveryRateLimit(recentFailedCount: number): {
  allowed: boolean;
  remainingAttempts: number;
  retryAfterMinutes: number;
} {
  const failed = Math.max(0, Math.floor(Number(recentFailedCount) || 0));
  const allowed = failed < RECOVERY_MAX_FAILED_ATTEMPTS;
  return {
    allowed,
    remainingAttempts: Math.max(0, RECOVERY_MAX_FAILED_ATTEMPTS - failed),
    retryAfterMinutes: allowed ? 0 : RECOVERY_WINDOW_MINUTES,
  };
}

export function sanitizeSessionTimeoutMinutes(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SESSION_TIMEOUT_MINUTES;
  return Math.max(
    MIN_SESSION_TIMEOUT_MINUTES,
    Math.min(MAX_SESSION_TIMEOUT_MINUTES, Math.round(n)),
  );
}

export interface PolicyUpdateCheckInput {
  callerRole: string | null | undefined;
  isPlatformOwner?: boolean;
  addonEnabled: boolean;
  requestedPolicy: unknown;
  requestedTimeoutMinutes?: unknown;
}

export function validateCompanyPolicyUpdate(input: PolicyUpdateCheckInput): {
  ok: boolean;
  error?: string;
  policy?: MfaPolicy;
  sessionTimeoutMinutes?: number;
} {
  const isSuper = input.callerRole === 'super_admin' || Boolean(input.isPlatformOwner);
  const isAdmin = isSuper || input.callerRole === 'company_admin';

  if (!isAdmin) {
    return { ok: false, error: 'Se requiere rol de administrador para cambiar políticas de seguridad.' };
  }

  if (!isValidMfaPolicy(input.requestedPolicy)) {
    return { ok: false, error: 'Política 2FA inválida.' };
  }

  if (!input.addonEnabled && input.requestedPolicy !== 'off' && !isSuper) {
    return {
      ok: false,
      error: 'El Add-on de Seguridad 2FA no está habilitado para esta empresa. Contacta al administrador SaaS.',
    };
  }

  const sessionTimeoutMinutes =
    input.requestedTimeoutMinutes !== undefined && input.requestedTimeoutMinutes !== null
      ? sanitizeSessionTimeoutMinutes(input.requestedTimeoutMinutes)
      : undefined;

  return {
    ok: true,
    policy: input.requestedPolicy,
    sessionTimeoutMinutes,
  };
}

export interface AdminResetCheckInput {
  callerRole: string | null | undefined;
  isPlatformOwner?: boolean;
  callerCompanyId: string | null | undefined;
  targetRole: string | null | undefined;
  targetIsPlatformOwner?: boolean;
  targetCompanyId: string | null | undefined;
  targetParentCompanyId?: string | null;
}

export function canAdminResetTargetMfa(input: AdminResetCheckInput): {
  allowed: boolean;
  reason?: string;
} {
  const callerIsSuper = input.callerRole === 'super_admin' || Boolean(input.isPlatformOwner);
  const callerIsAdmin = callerIsSuper || input.callerRole === 'company_admin';

  if (!callerIsAdmin) {
    return { allowed: false, reason: 'Se requiere rol de administrador.' };
  }

  if (callerIsSuper) {
    return { allowed: true };
  }

  // Company admin cannot reset a super_admin or platform_owner
  if (input.targetRole === 'super_admin' || Boolean(input.targetIsPlatformOwner)) {
    return { allowed: false, reason: 'No puedes restablecer el 2FA de un Super Admin.' };
  }

  // Strict fail-closed tenant check: must match caller's company or a direct child workspace
  if (!input.callerCompanyId || !input.targetCompanyId) {
    return { allowed: false, reason: 'No se pudo verificar la pertenencia de empresa.' };
  }

  const sameCompany = input.callerCompanyId === input.targetCompanyId;
  const directChildWorkspace =
    Boolean(input.targetParentCompanyId) && input.targetParentCompanyId === input.callerCompanyId;

  if (!sameCompany && !directChildWorkspace) {
    return { allowed: false, reason: 'No puedes restablecer el 2FA de usuarios de otra empresa.' };
  }

  return { allowed: true };
}

export function extractJwtAal(accessToken: string | null | undefined): 'aal1' | 'aal2' | null {
  try {
    const raw = String(accessToken || '').replace(/^Bearer\s+/i, '').trim();
    const parts = raw.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const decoded =
      typeof atob === 'function'
        ? atob(b64 + pad)
        : Buffer.from(b64 + pad, 'base64').toString('utf8');
    const payload = JSON.parse(decoded);
    if (payload?.aal === 'aal2') return 'aal2';
    if (payload?.aal === 'aal1') return 'aal1';
    return null;
  } catch {
    return null;
  }
}
