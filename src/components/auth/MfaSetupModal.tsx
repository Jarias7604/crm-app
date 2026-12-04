import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  ShieldCheck,
  Smartphone,
  QrCode,
  KeyRound,
  Copy,
  Check,
  Download,
  Loader2,
  X,
  ArrowRight,
  ArrowLeft,
  AlertTriangle,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { mfaService, type TotpEnrollmentStart } from '../../services/mfaService';
import {
  formatManualSecret,
  normalizeTotpCodeInput,
} from '../../utils/mfaPolicy';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';

interface MfaSetupModalProps {
  isOpen: boolean;
  forced?: boolean;
  companyName?: string | null;
  userEmail?: string | null;
  onClose?: () => void;
  onCompleted: () => Promise<void> | void;
  onSignOut?: () => Promise<void> | void;
}

type WizardStep = 1 | 2 | 3;

export function MfaSetupModal({
  isOpen,
  forced = false,
  companyName,
  userEmail,
  onClose,
  onCompleted,
  onSignOut,
}: MfaSetupModalProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [enrollment, setEnrollment] = useState<TotpEnrollmentStart | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [codesSavedConfirmed, setCodesSavedConfirmed] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setStep(1);
      setEnrollment(null);
      setVerifyCode('');
      setRecoveryCodes([]);
      setCodesSavedConfirmed(false);
      setError(null);
    }
  }, [isOpen]);

  const handleStartQrStep = async () => {
    setLoadingQr(true);
    setError(null);
    try {
      const data = await mfaService.startTotpEnrollment('App Autenticadora');
      setEnrollment(data);
      setStep(2);
    } catch (err: any) {
      setError(err?.message || 'No se pudo iniciar la configuración 2FA.');
    } finally {
      setLoadingQr(false);
    }
  };

  const handleVerifyEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    const clean = normalizeTotpCodeInput(verifyCode);
    if (clean.length !== 6) {
      setError('Ingresa los 6 dígitos que muestra tu app autenticadora.');
      return;
    }

    setVerifying(true);
    setError(null);
    try {
      await mfaService.verifyTotpCode(enrollment.factorId, clean);
      await mfaService.logClientEvent('enrolled', 'App Autenticadora');

      // Generate 8 one-time recovery codes
      try {
        const res = await mfaService.generateRecoveryCodes();
        setRecoveryCodes(res.codes);
      } catch (rcErr: any) {
        console.warn('[MfaSetupModal] Recovery codes generation fallback:', rcErr?.message);
        setRecoveryCodes([]);
      }

      toast.success('🛡️ ¡2FA activado con éxito!');
      setStep(3);
    } catch (err: any) {
      setError(err?.message || 'Código incorrecto. Verifica e intenta de nuevo.');
    } finally {
      setVerifying(false);
    }
  };

  const handleCopySecret = async () => {
    if (!enrollment?.secret) return;
    await navigator.clipboard.writeText(enrollment.secret);
    setCopiedSecret(true);
    toast.success('Clave manual copiada');
    setTimeout(() => setCopiedSecret(false), 2500);
  };

  const handleCopyRecoveryCodes = async () => {
    if (recoveryCodes.length === 0) return;
    const text = [
      'ARIAS CRM — CÓDIGOS DE RESPALDO 2FA (UN SOLO USO)',
      `Cuenta: ${userEmail || 'Usuario CRM'}`,
      `Fecha: ${new Date().toLocaleString('es-SV')}`,
      '-----------------------------------------',
      ...recoveryCodes.map((c, i) => `${i + 1}. ${c}`),
      '-----------------------------------------',
      'Guarda estos códigos en un lugar seguro. Cada código funciona 1 sola vez.',
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedCodes(true);
    toast.success('8 códigos copiados al portapapeles');
    setTimeout(() => setCopiedCodes(false), 2500);
  };

  const handleDownloadRecoveryCodes = () => {
    if (recoveryCodes.length === 0) return;
    const text = [
      'ARIAS CRM — CÓDIGOS DE RESPALDO 2FA (UN SOLO USO)',
      `Cuenta: ${userEmail || 'Usuario CRM'}`,
      `Empresa: ${companyName || 'Arias CRM'}`,
      `Generado: ${new Date().toLocaleString('es-SV')}`,
      '',
      ...recoveryCodes.map((c, i) => `${String(i + 1).padStart(2, '0')}. ${c}`),
      '',
      'IMPORTANTE:',
      '- Cada código funciona UNA sola vez.',
      '- Úsalos solo si pierdes o cambias tu celular con Microsoft Authenticator / Sophos Intercept X.',
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arias-crm-codigos-respaldo-2fa.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Archivo .txt descargado');
  };

  const handleFinish = async () => {
    await onCompleted();
    if (!forced && onClose) onClose();
  };

  if (!isOpen) return null;

  const stepLabels = [
    { num: 1, title: 'App', icon: Smartphone },
    { num: 2, title: 'Vincular QR', icon: QrCode },
    { num: 3, title: 'Respaldo', icon: KeyRound },
  ];

  const modalContent = (
    <div className="fixed inset-0 z-[500] flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#142136] to-[#273859] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm sm:text-base font-black tracking-tight truncate">
                  {forced ? 'Activa tu Seguridad 2FA Obligatoria' : 'Configurar Doble Factor (2FA)'}
                </h3>
                <SecurityHelpTip
                  theme="dark"
                  align="right"
                  title="¿Qué es 2FA (TOTP)?"
                  text="Es una capa extra de protección: además de tu contraseña, al iniciar sesión ingresarás un código temporal de 6 dígitos generado en tu celular."
                  bullets={[
                    '100% compatible con Microsoft Authenticator y Sophos Intercept X Mobile.',
                    'Toma menos de 1 minuto configurarlo.',
                    'No requiere pagar SMS ni apps extra.',
                  ]}
                />
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                {forced
                  ? `${companyName || 'Tu empresa'} requiere 2FA activo antes de ingresar al CRM`
                  : 'Protege tu cuenta con Microsoft Authenticator o Sophos Intercept X'}
              </p>
            </div>
          </div>

          {!forced && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Visual 3-Step Progress Bar */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
          {stepLabels.map((item, idx) => {
            const Icon = item.icon;
            const isActive = step === item.num;
            const isDone = step > item.num;
            return (
              <div key={item.num} className="flex items-center gap-2 flex-1">
                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all ${
                    isDone
                      ? 'bg-emerald-100 text-emerald-700'
                      : isActive
                        ? 'bg-[#4449AA] text-white shadow-sm'
                        : 'bg-white text-slate-400 border border-slate-200'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Icon className="w-3.5 h-3.5" />
                  )}
                  <span className="truncate">
                    {item.num}. {item.title}
                  </span>
                </div>
                {idx < stepLabels.length - 1 && (
                  <div
                    className={`flex-1 h-0.5 rounded-full ${
                      isDone ? 'bg-emerald-400' : 'bg-slate-200'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Choose / Open Authenticator App */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-sm font-black text-slate-900">
                    Paso 1: Abre tu app autenticadora en el celular
                  </h4>
                  <SecurityHelpTip
                    title="Estándar abierto TOTP (RFC 6238)"
                    text="Arias CRM funciona con cualquier autenticador corporativo estándar. No necesitas instalar ninguna app propia nuestra."
                  />
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Si ya usas una de estas apps en tu teléfono (iOS o Android), ya estás listo para escanear el código QR:
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl border border-blue-100 bg-blue-50/50 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-xs shadow-sm">
                      MS
                    </div>
                    <div>
                      <p className="text-xs font-black text-slate-900">Microsoft Authenticator</p>
                      <p className="text-[10px] font-bold text-blue-600">Recomendada · iOS / Android</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Toca <strong>+</strong> → <strong>Otra cuenta (Google, Facebook, etc.)</strong> para escanear el QR.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl border border-indigo-100 bg-indigo-50/50 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-[#142136] text-white flex items-center justify-center font-black text-xs shadow-sm">
                      SX
                    </div>
                    <div>
                      <p className="text-xs font-black text-slate-900">Sophos Intercept X</p>
                      <p className="text-[10px] font-bold text-indigo-700">Función Authenticator</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Abre <strong>Authenticator</strong> → toca <strong>+</strong> para escanear el QR o pegar la clave manual.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2.5 text-[11px] text-slate-600">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  También compatible 100% con <strong>Google Authenticator</strong>, <strong>Authy</strong> y <strong>1Password</strong>.
                </span>
              </div>

              <button
                type="button"
                onClick={handleStartQrStep}
                disabled={loadingQr}
                className="w-full h-12 rounded-xl bg-[#4449AA] hover:bg-[#383d8f] disabled:opacity-60 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-indigo-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {loadingQr ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generando código QR seguro...
                  </>
                ) : (
                  <>
                    Generar Código QR
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}

          {/* STEP 2: Scan QR or Copy Manual Secret + Verify 6 digits */}
          {step === 2 && enrollment && (
            <form onSubmit={handleVerifyEnrollment} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-sm font-black text-slate-900">
                    Paso 2: Escanea el QR y confirma el código
                  </h4>
                  <SecurityHelpTip
                    title="¿Usas el CRM desde tu celular o falla el escáner?"
                    text="No necesitas otra pantalla. Toca 'Copiar' en la Clave Manual, abre tu app autenticadora y elige 'Ingresar clave manualmente' (tipo: basada en tiempo)."
                  />
                </div>
              </div>

              {/* QR + Manual Secret Box */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-sm shrink-0">
                  <QRCodeSVG
                    value={enrollment.uri}
                    size={156}
                    level="M"
                    includeMargin={false}
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2.5 w-full">
                  <div>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                        Clave manual (respaldo Sophos / móvil)
                      </span>
                      <SecurityHelpTip
                        title="Clave secreta Base32"
                        text="Es exactamente equivalente al código QR. Úsala si Sophos Intercept X o tu teléfono prefieren ingreso manual."
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 px-2.5 py-2 rounded-xl bg-white border border-slate-200 font-mono text-[11px] font-bold text-slate-800 break-all select-all">
                        {formatManualSecret(enrollment.secret)}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopySecret}
                        className="h-9 px-3 rounded-xl bg-white border border-slate-200 hover:border-[#4449AA] hover:text-[#4449AA] text-slate-600 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                      >
                        {copiedSecret ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedSecret ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-snug">
                    Una vez escaneado, tu app mostrará un número de <strong>6 dígitos</strong> bajo <strong>Arias CRM</strong>. Escríbelo abajo para confirmar.
                  </p>
                </div>
              </div>

              {/* 6-digit verification input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="setup-totp-code"
                  className="block text-[11px] font-black uppercase tracking-wider text-slate-600"
                >
                  Código de confirmación (6 dígitos)
                </label>
                <input
                  id="setup-totp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={verifyCode}
                  onChange={(e) => {
                    setError(null);
                    setVerifyCode(normalizeTotpCodeInput(e.target.value));
                  }}
                  className="w-full h-13 rounded-xl border border-slate-300 bg-white text-center font-mono text-2xl font-black tracking-[0.45em] text-slate-900 focus:border-[#4449AA] focus:ring-2 focus:ring-[#4449AA]/20 outline-none"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setError(null);
                  }}
                  className="h-11 px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Atrás
                </button>
                <button
                  type="submit"
                  disabled={verifying || verifyCode.length !== 6}
                  className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider shadow-md inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Verificando...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Confirmar y Activar 2FA
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Save 8 One-Time Recovery Codes */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-black text-emerald-900">
                    ¡Tu app autenticadora ya está vinculada!
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    Ahora guarda tus <strong>8 códigos de respaldo de un solo uso</strong>. Se muestran una sola vez.
                  </p>
                </div>
              </div>

              {recoveryCodes.length > 0 ? (
                <>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                        Tus 8 códigos de emergencia
                      </span>
                      <SecurityHelpTip
                        title="¿Para qué sirven estos códigos?"
                        text="Si alguna vez pierdes, dañas o cambias tu celular, puedes ingresar uno de estos códigos en el login para recuperar tu acceso sin esperar soporte."
                        bullets={[
                          'Cada código sirve una sola vez.',
                          'Se guardan cifrados (hash SHA-256) en el servidor.',
                          'Puedes regenerarlos luego desde tu Perfil.',
                        ]}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyRecoveryCodes}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-[#4449AA] hover:text-[#4449AA] text-slate-600 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedCodes ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Copiar
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadRecoveryCodes}
                        className="h-8 px-2.5 rounded-lg bg-[#142136] hover:bg-[#1e3150] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Descargar .txt
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-3.5 rounded-2xl bg-slate-900 text-white">
                    {recoveryCodes.map((code, idx) => (
                      <div
                        key={code}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 font-mono text-xs font-bold tracking-wider"
                      >
                        <span className="text-[10px] text-slate-400 font-sans w-4">
                          {idx + 1}.
                        </span>
                        <span>{code}</span>
                      </div>
                    ))}
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={codesSavedConfirmed}
                      onChange={(e) => setCodesSavedConfirmed(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-[#4449AA]"
                    />
                    <span className="text-[11px] font-bold text-amber-900 leading-snug">
                      Confirmo que copié o descargué mis 8 códigos de respaldo en un lugar seguro.
                    </span>
                  </label>
                </>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Tu 2FA ya está activo. Podrás generar tus códigos de respaldo en cualquier momento desde tu <strong>Perfil → Seguridad 2FA</strong>.
                </div>
              )}

              <button
                type="button"
                disabled={recoveryCodes.length > 0 && !codesSavedConfirmed}
                onClick={handleFinish}
                className="w-full h-12 rounded-xl bg-[#4449AA] hover:bg-[#383d8f] disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-indigo-200 inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Finalizar y Continuar al CRM
              </button>
            </div>
          )}
        </div>

        {/* Footer for forced onboarding exit */}
        {forced && onSignOut && (
          <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
            <span className="text-[11px] text-slate-500 font-medium">
              ¿Necesitas ayuda? Contacta al Administrador de tu empresa.
            </span>
            <button
              type="button"
              onClick={() => onSignOut()}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 hover:underline cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
