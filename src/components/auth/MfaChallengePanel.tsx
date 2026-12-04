import { useState, useRef, useEffect } from 'react';
import {
  ShieldCheck,
  Smartphone,
  KeyRound,
  LogOut,
  Loader2,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { mfaService } from '../../services/mfaService';
import { normalizeTotpCodeInput } from '../../utils/mfaPolicy';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';

interface MfaChallengePanelProps {
  email?: string | null;
  variant?: 'embedded-dark' | 'fullscreen';
  onVerified: () => Promise<void> | void;
  onRecovered?: () => Promise<void> | void;
  onCancel: () => Promise<void> | void;
}

export function MfaChallengePanel({
  email,
  variant = 'embedded-dark',
  onVerified,
  onRecovered,
  onCancel,
}: MfaChallengePanelProps) {
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp');
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [mode]);

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeTotpCodeInput(code);
    if (clean.length !== 6) {
      setError('Ingresa los 6 dígitos de tu app autenticadora.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await mfaService.verifyLoginChallenge(clean);
      toast.success('✅ Identidad verificada con 2FA');
      await onVerified();
    } catch (err: any) {
      setError(err?.message || 'Código inválido. Verifica e intenta nuevamente.');
      setCode('');
      inputRef.current?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleUseRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = recoveryCode.trim();
    if (trimmed.length < 6) {
      setError('Ingresa uno de tus códigos de respaldo de 8 caracteres (ej. ABCD-2345).');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await mfaService.consumeRecoveryCode(trimmed);
      toast.success(
        `✅ ${res.message} (${res.remaining_codes} códigos restantes)`,
        { duration: 6000 },
      );
      if (onRecovered) {
        await onRecovered();
      } else {
        await onVerified();
      }
    } catch (err: any) {
      setError(err?.message || 'Código de respaldo inválido o ya utilizado.');
    } finally {
      setLoading(false);
    }
  };

  const isDark = variant === 'embedded-dark';

  const cardBody = (
    <div className="space-y-5">
      {/* Header */}
      <div className="text-center space-y-2">
        <div
          className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center shadow-lg ${
            isDark
              ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-blue-600/25'
              : 'bg-gradient-to-br from-[#4449AA] to-indigo-600 text-white shadow-indigo-200'
          }`}
        >
          {mode === 'totp' ? (
            <ShieldCheck className="w-7 h-7" />
          ) : (
            <KeyRound className="w-7 h-7" />
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5">
          <h2
            className={`text-xl font-black tracking-tight ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
          >
            {mode === 'totp' ? 'Verificación en 2 Pasos' : 'Usar Código de Respaldo'}
          </h2>
          <SecurityHelpTip
            theme={isDark ? 'dark' : 'light'}
            align="center"
            title={
              mode === 'totp'
                ? '¿Dónde encuentro este código?'
                : '¿Cómo funciona el código de respaldo?'
            }
            text={
              mode === 'totp'
                ? 'Abre tu app autenticadora en tu celular y busca tu cuenta de Arias CRM. El código de 6 dígitos cambia automáticamente cada 30 segundos.'
                : 'Son los 8 códigos que guardaste al activar 2FA. Cada código funciona una sola vez y libera tu autenticador perdido para vincular tu nuevo teléfono.'
            }
            bullets={
              mode === 'totp'
                ? [
                    'Compatible con Microsoft Authenticator',
                    'Compatible con Sophos Intercept X for Mobile',
                    'Compatible con Google Authenticator / Authy',
                  ]
                : [
                    'Si no tienes códigos de respaldo, pídele a tu Administrador presionar "Restablecer 2FA" en Equipo.',
                  ]
            }
          />
        </div>

        <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {mode === 'totp'
            ? 'Ingresa el código temporal de 6 dígitos de tu app autenticadora'
            : 'Ingresa uno de tus códigos de respaldo de un solo uso'}
        </p>

        {email && (
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
              isDark
                ? 'bg-white/5 text-slate-300 border border-white/10'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span className="truncate max-w-[230px]">{email}</span>
          </div>
        )}
      </div>

      {/* Compatible apps strip */}
      {mode === 'totp' && (
        <div
          className={`flex items-center justify-center gap-2 flex-wrap px-3 py-2 rounded-xl border text-[10.5px] font-semibold ${
            isDark
              ? 'bg-slate-900/70 border-white/10 text-slate-300'
              : 'bg-indigo-50/60 border-indigo-100 text-indigo-800'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <span>Microsoft Authenticator</span>
          <span className="opacity-40">•</span>
          <span>Sophos Intercept X</span>
          <span className="opacity-40">•</span>
          <span>Google Auth</span>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs font-semibold ${
            isDark
              ? 'bg-red-500/10 border-red-500/30 text-red-300'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Form */}
      {mode === 'totp' ? (
        <form onSubmit={handleVerifyTotp} className="space-y-4">
          <div>
            <label
              htmlFor="mfa-totp-code"
              className={`block text-[10px] font-black uppercase tracking-wider mb-2 ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Código de 6 dígitos
            </label>
            <input
              ref={inputRef}
              id="mfa-totp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => {
                setError(null);
                setCode(normalizeTotpCodeInput(e.target.value));
              }}
              className={`w-full h-14 rounded-xl text-center font-mono text-2xl font-black tracking-[0.45em] outline-none transition-all border ${
                isDark
                  ? 'bg-slate-900 border-white/15 text-white placeholder-slate-600 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/25'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-300 focus:bg-white focus:border-[#4449AA] focus:ring-2 focus:ring-[#4449AA]/20'
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={loading || code.length !== 6}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-black text-sm shadow-lg shadow-blue-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Verificando...
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                Verificar y Entrar
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleUseRecovery} className="space-y-4">
          <div>
            <label
              htmlFor="mfa-recovery-code"
              className={`block text-[10px] font-black uppercase tracking-wider mb-2 ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Código de respaldo (8 caracteres)
            </label>
            <input
              ref={inputRef}
              id="mfa-recovery-code"
              type="text"
              autoComplete="off"
              placeholder="Ej. ABCD-2345"
              value={recoveryCode}
              onChange={(e) => {
                setError(null);
                setRecoveryCode(e.target.value.toUpperCase());
              }}
              className={`w-full h-13 rounded-xl text-center font-mono text-lg font-black tracking-[0.2em] outline-none transition-all border px-4 ${
                isDark
                  ? 'bg-slate-900 border-white/15 text-white placeholder-slate-600 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/25'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-300 focus:bg-white focus:border-[#4449AA] focus:ring-2 focus:ring-[#4449AA]/20'
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={loading || recoveryCode.trim().length < 6}
            className="w-full h-12 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-black text-sm shadow-lg shadow-amber-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Validando respaldo...
              </>
            ) : (
              <>
                <KeyRound className="w-4 h-4" />
                Recuperar Acceso
              </>
            )}
          </button>
        </form>
      )}

      {/* Footer actions */}
      <div className="pt-2 flex flex-col items-center gap-2.5 border-t border-white/10">
        {mode === 'totp' ? (
          <button
            type="button"
            onClick={() => {
              setMode('recovery');
              setError(null);
            }}
            className={`text-xs font-bold transition-colors cursor-pointer ${
              isDark
                ? 'text-blue-400 hover:text-blue-300'
                : 'text-[#4449AA] hover:underline'
            }`}
          >
            ¿Perdiste o cambiaste tu celular? Usar código de respaldo
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMode('totp');
              setError(null);
            }}
            className={`inline-flex items-center gap-1 text-xs font-bold transition-colors cursor-pointer ${
              isDark
                ? 'text-blue-400 hover:text-blue-300'
                : 'text-[#4449AA] hover:underline'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al código de 6 dígitos
          </button>
        )}

        <button
          type="button"
          onClick={() => onCancel()}
          className={`inline-flex items-center gap-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
            isDark
              ? 'text-slate-400 hover:text-rose-400'
              : 'text-slate-400 hover:text-rose-600'
          }`}
        >
          <LogOut className="w-3.5 h-3.5" />
          Cancelar y cerrar sesión
        </button>
      </div>
    </div>
  );

  if (variant === 'fullscreen') {
    return (
      <div className="min-h-screen bg-[#070914] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-7 sm:p-8">
          {cardBody}
        </div>
      </div>
    );
  }

  return cardBody;
}
