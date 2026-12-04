import { useState, useEffect } from 'react';
import {
  X,
  Send,
  CheckCircle2,
  Loader2,
  LogOut,
  ExternalLink,
  ShieldCheck,
  ShieldOff,
  KeyRound,
  Smartphone,
  Copy,
  Check,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { useAuth } from '../auth/AuthProvider';
import toast from 'react-hot-toast';
import { mfaService } from '../services/mfaService';
import {
  canUserDisableOwnMfa,
  canUserEnrollMfa,
} from '../utils/mfaPolicy';
import { SecurityHelpTip } from './ui/SecurityHelpTip';
import { MfaSetupModal } from './auth/MfaSetupModal';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function UserProfileModal({ isOpen, onClose }: UserProfileModalProps) {
  const { profile, mfaState, refreshMfaState, signOut } = useAuth();
  const [telegramId, setTelegramId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // 2FA UI states
  const [setupOpen, setSetupOpen] = useState(false);
  const [remainingBackupCodes, setRemainingBackupCodes] = useState<number | null>(null);
  const [regeneratingCodes, setRegeneratingCodes] = useState(false);
  const [freshBackupCodes, setFreshBackupCodes] = useState<string[] | null>(null);
  const [copiedFreshCodes, setCopiedFreshCodes] = useState(false);
  const [disabling2fa, setDisabling2fa] = useState(false);
  const [confirmDisable2fa, setConfirmDisable2fa] = useState(false);

  useEffect(() => {
    if (!isOpen || !profile) return;
    setFreshBackupCodes(null);
    setConfirmDisable2fa(false);

    // Load current telegram_chat_id
    supabase
      .from('profiles')
      .select('telegram_chat_id')
      .eq('id', profile.id)
      .single()
      .then(({ data }) => {
        if (data?.telegram_chat_id) setTelegramId(data.telegram_chat_id);
      });

    // Load remaining recovery codes if user has 2FA active
    if (mfaState.hasVerifiedFactor) {
      mfaService.getMyRecoverySummary().then((cnt) => setRemainingBackupCodes(cnt));
    } else {
      setRemainingBackupCodes(null);
    }
  }, [isOpen, profile, mfaState.hasVerifiedFactor]);

  const handleSave = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ telegram_chat_id: telegramId.trim() || null })
        .eq('id', profile.id);
      if (error) throw error;
      setSaved(true);
      toast.success('✅ Preferencias guardadas');
      setTimeout(() => setSaved(false), 2500);
    } catch {
      toast.error('Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    window.location.href = '/login';
  };

  const handleRegenerateBackupCodes = async () => {
    setRegeneratingCodes(true);
    try {
      const res = await mfaService.generateRecoveryCodes();
      setFreshBackupCodes(res.codes);
      setRemainingBackupCodes(res.remaining_codes);
      toast.success('🔑 Nuevos códigos de respaldo generados');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudieron regenerar los códigos');
    } finally {
      setRegeneratingCodes(false);
    }
  };

  const handleCopyFreshCodes = async () => {
    if (!freshBackupCodes) return;
    await navigator.clipboard.writeText(freshBackupCodes.join('\n'));
    setCopiedFreshCodes(true);
    toast.success('Códigos copiados');
    setTimeout(() => setCopiedFreshCodes(false), 2500);
  };

  const handleDisable2fa = async () => {
    if (!mfaState.verifiedFactorId) return;
    setDisabling2fa(true);
    try {
      await mfaService.unenrollOwnTotp(mfaState.verifiedFactorId);
      await refreshMfaState();
      setConfirmDisable2fa(false);
      setFreshBackupCodes(null);
      setRemainingBackupCodes(null);
      toast.success('2FA desactivado en tu cuenta');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo desactivar el 2FA');
    } finally {
      setDisabling2fa(false);
    }
  };

  if (!isOpen) return null;

  const firstName = profile?.full_name?.split(' ')[0] || profile?.email?.split('@')[0] || 'Usuario';
  const initials = (profile?.full_name || profile?.email || 'U')
    .split(' ')
    .map((w: string) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const enrollCheck = canUserEnrollMfa({
    mfaAddonEnabled: mfaState.mfaAddonEnabled,
    companyPolicy: mfaState.companyPolicy,
    userRole: profile?.role,
    isPlatformOwner: profile?.is_platform_owner,
  });

  const disableCheck = canUserDisableOwnMfa({
    mfaAddonEnabled: mfaState.mfaAddonEnabled,
    companyPolicy: mfaState.companyPolicy,
    userRole: profile?.role,
    isPlatformOwner: profile?.is_platform_owner,
  });

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-[300]"
        onClick={onClose}
      />

      {/* Modal - Bottom Sheet on Mobile / Dropdown on Desktop */}
      <div className="fixed inset-x-2 bottom-2.5 sm:bottom-auto sm:inset-x-auto sm:top-16 sm:right-8 z-[301] w-auto sm:w-[375px] max-w-[calc(100vw-16px)] bg-white rounded-3xl sm:rounded-2xl shadow-2xl border border-gray-100 overflow-hidden animate-in slide-in-from-bottom-4 sm:slide-in-from-top-2 duration-200 max-h-[88vh] flex flex-col">

        {/* Mobile drag handle */}
        <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 sm:py-4 border-b border-gray-100 bg-gradient-to-r from-[#4449AA]/5 to-transparent shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#4449AA] text-white flex items-center justify-center text-sm font-black shadow-xs">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-gray-900 truncate">{profile?.full_name || firstName}</p>
              <p className="text-[11px] text-gray-400 truncate max-w-[205px]">{profile?.email}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-xl text-gray-400 hover:text-gray-700 transition-all cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 space-y-4 sm:space-y-5 overflow-y-auto">

          {/* ─── Security 2FA Section ────────────────────────────────────── */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#4449AA] shrink-0" />
                <p className="text-xs font-black text-gray-800 uppercase tracking-wide whitespace-nowrap">
                  Seguridad 2FA
                </p>
                <SecurityHelpTip
                  title="¿Cómo funciona el 2FA?"
                  text="Vincula Microsoft Authenticator o Sophos Intercept X for Mobile escaneando un código QR o pegando una clave manual. Al entrar al CRM ingresarás un código temporal de 6 dígitos."
                  bullets={[
                    '100% web (funciona en PC y celular responsive).',
                    'Incluye 8 códigos de respaldo por si pierdes tu celular.',
                  ]}
                />
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase border ${
                  mfaState.hasVerifiedFactor
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {mfaState.hasVerifiedFactor ? '● Activo' : 'Inactivo'}
              </span>
            </div>

            {mfaState.hasVerifiedFactor ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-black text-emerald-950">
                      Cuenta protegida con Autenticador
                    </p>
                    <p className="text-[10.5px] text-emerald-800/80 mt-0.5">
                      {mfaState.verifiedFactorName || 'App Autenticadora TOTP'} ·{' '}
                      {remainingBackupCodes !== null
                        ? `${remainingBackupCodes} códigos de respaldo`
                        : 'Estándar RFC 6238'}
                    </p>
                  </div>
                </div>

                {/* Freshly regenerated recovery codes box */}
                {freshBackupCodes && (
                  <div className="rounded-xl bg-slate-900 text-white p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        Nuevos códigos (guárdalos hoy)
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyFreshCodes}
                        className="text-[10px] font-bold text-slate-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedFreshCodes ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        {copiedFreshCodes ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[10.5px]">
                      {freshBackupCodes.map((c) => (
                        <div key={c} className="bg-white/10 rounded-lg px-2 py-1 text-center font-bold">
                          {c}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={regeneratingCodes}
                    onClick={handleRegenerateBackupCodes}
                    className="flex-1 h-8 px-2.5 rounded-xl bg-white border border-emerald-200 hover:border-[#4449AA] text-slate-700 hover:text-[#4449AA] text-[10.5px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {regeneratingCodes ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    Nuevos respaldos
                  </button>

                  {disableCheck.allowed ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDisable2fa((v) => !v)}
                      className="h-8 px-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <ShieldOff className="w-3 h-3" />
                      Desactivar
                    </button>
                  ) : (
                    <span
                      title={disableCheck.reason}
                      className="h-8 px-2.5 rounded-xl bg-white/80 border border-slate-200 text-slate-400 text-[10px] font-bold inline-flex items-center gap-1"
                    >
                      <Lock className="w-3 h-3" />
                      Obligatorio
                    </span>
                  )}
                </div>

                {confirmDisable2fa && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                    <p className="text-[10.5px] font-bold text-rose-800">
                      ¿Confirmas desactivar el 2FA? También se eliminarán tus códigos de respaldo.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDisable2fa(false)}
                        className="flex-1 h-7 rounded-lg bg-white border border-slate-200 text-[10.5px] font-bold text-slate-600 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={disabling2fa}
                        onClick={handleDisable2fa}
                        className="flex-1 h-7 rounded-lg bg-rose-600 text-white text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {disabling2fa && <Loader2 className="w-3 h-3 animate-spin" />}
                        Sí, desactivar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-2.5">
                <p className="text-[11px] text-slate-600 leading-snug">
                  Protege tu acceso con <strong>Microsoft Authenticator</strong> o <strong>Sophos Intercept X Mobile</strong> (códigos de 6 dígitos).
                </p>

                {enrollCheck.allowed ? (
                  <button
                    type="button"
                    onClick={() => setSetupOpen(true)}
                    className="w-full h-9 rounded-xl bg-[#142136] hover:bg-[#1f3354] text-white text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-emerald-300" />
                    Activar 2FA en 1 minuto
                  </button>
                ) : (
                  <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white border border-slate-200 text-[10.5px] text-slate-500">
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{enrollCheck.reason}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Divider */}
          <div className="border-t border-gray-100" />

          {/* Telegram Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-[#229ED9]" />
              <p className="text-xs font-black text-gray-800 uppercase tracking-wide">Notificaciones Telegram</p>
            </div>

            {/* Instructions */}
            <div className="bg-sky-50/70 border border-sky-100 rounded-2xl p-3 space-y-1.5 text-slate-700">
              <p className="text-[11px] text-[#229ED9] font-black">¿Cómo vincular tu Telegram?</p>
              <ol className="text-[11px] text-slate-600 space-y-1 list-decimal list-inside font-medium">
                <li>Abre Telegram en tu celular</li>
                <li>Busca el bot oficial <strong>@userinfobot</strong></li>
                <li>Presiona <strong>Start</strong> o envíale un mensaje</li>
                <li>Copia el número que aparece en <strong>Id:</strong></li>
              </ol>
              <a
                href="https://t.me/userinfobot"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-[#229ED9] font-bold hover:underline mt-1"
              >
                Abrir @userinfobot en Telegram <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wide">
                Tu Telegram Chat ID
              </label>
              <input
                type="text"
                value={telegramId}
                onChange={e => setTelegramId(e.target.value.replace(/\D/g, ''))}
                placeholder="Ej: 847291034"
                className="w-full text-sm border border-gray-200 rounded-xl px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#4449AA]/20 focus:border-[#4449AA] bg-white font-mono shadow-2xs"
              />
              {telegramId ? (
                <p className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                  Las alertas de leads y cierres calientes llegarán a este Telegram
                </p>
              ) : (
                <p className="text-[10px] text-slate-400">
                  Ingresa tu Chat ID para recibir alertas instantáneas cuando un lead esté listo para cerrar.
                </p>
              )}
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-[#4449AA] hover:bg-[#383d8f] text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : saved ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {saved ? '¡Guardado con éxito!' : 'Guardar Telegram ID'}
            </button>
          </div>

          {/* Divider */}
          <div className="border-t border-gray-100" />

          {/* Logout */}
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition-all cursor-pointer border border-red-100 bg-red-50/40"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </div>

      {/* 2FA Guided Wizard Modal */}
      <MfaSetupModal
        isOpen={setupOpen}
        forced={false}
        userEmail={profile?.email}
        onClose={() => setSetupOpen(false)}
        onCompleted={async () => {
          await refreshMfaState();
          const cnt = await mfaService.getMyRecoverySummary();
          setRemainingBackupCodes(cnt);
        }}
      />
    </>
  );
}
