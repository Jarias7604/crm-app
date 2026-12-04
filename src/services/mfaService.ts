import { supabase } from './supabase';
import {
  type AalLevel,
  type MfaCompanyStatusResponse,
  type MfaFactorSummary,
  type MfaPolicy,
  normalizeTotpCodeInput,
  translateMfaError,
} from '../utils/mfaPolicy';

async function invokeMfaManagement<T = any>(payload: Record<string, unknown>): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.');
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

  const response = await fetch(`${supabaseUrl}/functions/v1/mfa-management`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: supabaseAnonKey || '',
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.error) {
    throw new Error(result?.error || `Error del servidor (${response.status})`);
  }
  return result as T;
}

export interface AssuranceSnapshot {
  currentLevel: AalLevel;
  nextLevel: AalLevel;
  verifiedTotpFactors: MfaFactorSummary[];
  unverifiedTotpFactors: MfaFactorSummary[];
  hasVerifiedFactor: boolean;
}

export interface TotpEnrollmentStart {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export const mfaService = {
  /**
   * Reads local JWT assurance level (AAL1/AAL2) and enrolled TOTP factors.
   * Safe against transient network errors so it never crashes app boot.
   */
  async getAssuranceAndFactors(): Promise<AssuranceSnapshot> {
    try {
      const [aalSettled, factorsSettled] = await Promise.allSettled([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);

      const aalRes = aalSettled.status === 'fulfilled' ? aalSettled.value : null;
      const factorsRes = factorsSettled.status === 'fulfilled' ? factorsSettled.value : null;

      const currentLevel = (aalRes?.data?.currentLevel as AalLevel) ?? null;
      const nextLevel = (aalRes?.data?.nextLevel as AalLevel) ?? null;

      const allTotp = ((factorsRes?.data?.all || []) as any[])
        .filter((f) => f?.factor_type === 'totp')
        .map((f) => ({
          id: f.id,
          factor_type: f.factor_type,
          status: f.status === 'verified' ? ('verified' as const) : ('unverified' as const),
          friendly_name: f.friendly_name || null,
          created_at: f.created_at || null,
        }));

      const verifiedTotpFactors = allTotp.filter((f) => f.status === 'verified');
      const unverifiedTotpFactors = allTotp.filter((f) => f.status !== 'verified');

      return {
        currentLevel,
        nextLevel: nextLevel || (verifiedTotpFactors.length > 0 ? 'aal2' : currentLevel),
        verifiedTotpFactors,
        unverifiedTotpFactors,
        hasVerifiedFactor: verifiedTotpFactors.length > 0,
      };
    } catch (err) {
      console.warn('[mfaService] getAssuranceAndFactors fallback:', err);
      return {
        currentLevel: null,
        nextLevel: null,
        verifiedTotpFactors: [],
        unverifiedTotpFactors: [],
        hasVerifiedFactor: false,
      };
    }
  },

  /**
   * Starts TOTP RFC 6238 enrollment.
   * Automatically cleans up stale unverified factors first to prevent duplicate-factor errors.
   */
  async startTotpEnrollment(friendlyName = 'Autenticador Móvil'): Promise<TotpEnrollmentStart> {
    const snapshot = await this.getAssuranceAndFactors();

    for (const stale of snapshot.unverifiedTotpFactors) {
      try {
        await supabase.auth.mfa.unenroll({ factorId: stale.id });
      } catch {
        // Ignore cleanup failures
      }
    }

    const uniqueName = `${friendlyName} (${new Date().toLocaleDateString('es-SV')})`;
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      issuer: 'Arias CRM',
      friendlyName: uniqueName,
    });

    if (error || !data?.totp) {
      throw new Error(translateMfaError(error?.message || 'No se pudo generar el código QR.'));
    }

    return {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    };
  },

  /**
   * Verifies a 6-digit TOTP code against a factor (used for both initial enrollment confirmation and Login Step 2).
   */
  async verifyTotpCode(factorId: string, rawCode: string): Promise<void> {
    const code = normalizeTotpCodeInput(rawCode);
    if (code.length !== 6) {
      throw new Error('Ingresa los 6 dígitos de tu app autenticadora.');
    }

    const { data: challengeData, error: challengeErr } = await supabase.auth.mfa.challenge({
      factorId,
    });

    if (challengeErr || !challengeData?.id) {
      throw new Error(translateMfaError(challengeErr?.message || 'Error iniciando reto 2FA.'));
    }

    const { error: verifyErr } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challengeData.id,
      code,
    });

    if (verifyErr) {
      throw new Error(translateMfaError(verifyErr.message));
    }

    // Refresh session so JWT immediately carries aal = 'aal2'
    await supabase.auth.refreshSession().catch(() => {});
  },

  /**
   * Verifies Login Step 2 using the user's primary verified TOTP factor.
   */
  async verifyLoginChallenge(rawCode: string): Promise<void> {
    const snapshot = await this.getAssuranceAndFactors();
    const factor = snapshot.verifiedTotpFactors[0];
    if (!factor) {
      throw new Error('No se encontró un autenticador vinculado para esta cuenta.');
    }
    await this.verifyTotpCode(factor.id, rawCode);
  },

  /**
   * Unenrolls a user's own verified TOTP factor (when permitted by company policy).
   */
  async unenrollOwnTotp(factorId: string): Promise<void> {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      throw new Error(translateMfaError(error.message));
    }
    await this.logClientEvent('unenrolled').catch(() => {});
    await supabase.auth.refreshSession().catch(() => {});
  },

  async logClientEvent(eventType: 'enrolled' | 'unenrolled', friendlyName?: string): Promise<void> {
    try {
      await invokeMfaManagement({
        action: 'log_mfa_client_event',
        event_type: eventType,
        friendly_name: friendlyName || null,
      });
    } catch {
      // Non-blocking audit call
    }
  },

  async generateRecoveryCodes(): Promise<{ codes: string[]; remaining_codes: number }> {
    const res = await invokeMfaManagement<{
      success: boolean;
      codes: string[];
      remaining_codes: number;
    }>({
      action: 'generate_recovery_codes',
    });
    return { codes: res.codes || [], remaining_codes: res.remaining_codes || 0 };
  },

  async getMyRecoverySummary(): Promise<number> {
    try {
      const res = await invokeMfaManagement<{ success: boolean; remaining_codes: number }>({
        action: 'get_my_recovery_summary',
      });
      return res.remaining_codes || 0;
    } catch {
      return 0;
    }
  },

  async consumeRecoveryCode(code: string): Promise<{
    recovered: boolean;
    remaining_codes: number;
    message: string;
  }> {
    const res = await invokeMfaManagement<{
      success: boolean;
      recovered: boolean;
      remaining_codes: number;
      message: string;
    }>({
      action: 'consume_recovery_code',
      code,
    });
    // Refresh auth session so removed TOTP factor is reflected immediately in JWT
    await supabase.auth.refreshSession().catch(() => {});
    return {
      recovered: Boolean(res.recovered),
      remaining_codes: res.remaining_codes || 0,
      message: res.message || 'Acceso recuperado correctamente.',
    };
  },

  async getCompanyMfaStatus(companyId?: string): Promise<MfaCompanyStatusResponse> {
    return invokeMfaManagement<MfaCompanyStatusResponse>({
      action: 'get_company_mfa_status',
      company_id: companyId || undefined,
    });
  },

  async updateCompanyMfaPolicy(params: {
    companyId?: string;
    mfa_policy: MfaPolicy;
    session_timeout_minutes?: number;
  }): Promise<{ mfa_policy: MfaPolicy; session_timeout_minutes: number }> {
    return invokeMfaManagement({
      action: 'update_company_mfa_policy',
      company_id: params.companyId || undefined,
      mfa_policy: params.mfa_policy,
      session_timeout_minutes: params.session_timeout_minutes,
    });
  },

  async toggleCompanyMfaAddon(
    companyId: string,
    enabled: boolean,
  ): Promise<{ mfa_addon_enabled: boolean; mfa_policy: MfaPolicy }> {
    return invokeMfaManagement({
      action: 'toggle_company_mfa_addon',
      company_id: companyId,
      enabled,
    });
  },

  async adminResetUserMfa(
    targetUserId: string,
    reason?: string,
  ): Promise<{ removed_factors: number; message: string }> {
    return invokeMfaManagement({
      action: 'admin_reset_user_mfa',
      target_user_id: targetUserId,
      reason: reason || null,
    });
  },
};
