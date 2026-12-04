import { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  Users,
  Clock,
  RotateCcw,
  CheckCircle2,
  Loader2,
  Sparkles,
  Lock,
  Smartphone,
  History,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { mfaService } from '../../services/mfaService';
import {
  MFA_AUDIT_EVENT_META,
  MFA_POLICY_META,
  type MfaCompanyStatusResponse,
  type MfaPolicy,
  type MfaUserStatusRow,
} from '../../utils/mfaPolicy';
import { SecurityHelpTip } from '../ui/SecurityHelpTip';

interface CompanyMfaSecurityPanelProps {
  companyId: string;
  isSuperAdmin: boolean;
  onStatusLoaded?: (userMap: Record<string, boolean>) => void;
}

const TIMEOUT_PRESETS = [15, 30, 60, 120];

const POLICY_ICONS: Record<MfaPolicy, any> = {
  off: ShieldOff,
  optional: Smartphone,
  required_admins: Lock,
  required_all: ShieldCheck,
};

export function CompanyMfaSecurityPanel({
  companyId,
  isSuperAdmin,
  onStatusLoaded,
}: CompanyMfaSecurityPanelProps) {
  const [data, setData] = useState<MfaCompanyStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [togglingAddon, setTogglingAddon] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState<MfaPolicy>('off');
  const [timeoutMinutes, setTimeoutMinutes] = useState<number>(30);
  const [resetTarget, setResetTarget] = useState<MfaUserStatusRow | null>(null);
  const [resetReason, setResetReason] = useState('');
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await mfaService.getCompanyMfaStatus(companyId);
      setData(res);
      setSelectedPolicy(res.company.mfa_policy);
      setTimeoutMinutes(res.company.session_timeout_minutes || 30);
      if (onStatusLoaded) {
        const map: Record<string, boolean> = {};
        res.users.forEach((u) => {
          map[u.user_id] = u.has_totp;
        });
        onStatusLoaded(map);
      }
    } catch (err: any) {
      setError(err?.message || 'No se pudo cargar el estado de Seguridad 2FA.');
    } finally {
      setLoading(false);
    }
  }, [companyId, onStatusLoaded]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    try {
      await mfaService.updateCompanyMfaPolicy({
        companyId,
        mfa_policy: selectedPolicy,
        session_timeout_minutes: timeoutMinutes,
      });
      toast.success('✅ Política de Seguridad 2FA guardada correctamente');
      await loadStatus();
    } catch (err: any) {
      toast.error(err?.message || 'Error guardando política 2FA');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleToggleAddon = async (enabled: boolean) => {
    setTogglingAddon(true);
    try {
      await mfaService.toggleCompanyMfaAddon(companyId, enabled);
      toast.success(
        enabled
          ? '🛡️ Add-on Seguridad 2FA activado para esta empresa'
          : 'Add-on Seguridad 2FA desactivado para esta empresa',
      );
      await loadStatus();
    } catch (err: any) {
      toast.error(err?.message || 'Error actualizando Add-on 2FA');
    } finally {
      setTogglingAddon(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!resetTarget) return;
    setResetting(true);
    try {
      const res = await mfaService.adminResetUserMfa(
        resetTarget.user_id,
        resetReason.trim() || 'Solicitud del usuario (cambio o pérdida de celular)',
      );
      toast.success(`✅ ${res.message}`, { duration: 6000 });
      setResetTarget(null);
      setResetReason('');
      await loadStatus();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo restablecer el 2FA');
    } finally {
      setResetting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 text-[#4449AA] animate-spin" />
        <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
          Cargando panel de Seguridad 2FA...
        </p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-slate-800">{error}</p>
        <p className="text-xs text-slate-500">
          Verifica que la migración y la Edge Function <code className="px-1.5 py-0.5 bg-slate-100 rounded">mfa-management</code> estén desplegadas en este entorno.
        </p>
        <button
          type="button"
          onClick={loadStatus}
          className="h-9 px-4 rounded-xl bg-[#4449AA] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  if (!data) return null;

  const addonEnabled = data.company.mfa_addon_enabled;
  const hasUnsavedChanges =
    selectedPolicy !== data.company.mfa_policy ||
    timeoutMinutes !== (data.company.session_timeout_minutes || 30);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top SaaS Add-on Banner */}
      <div
        className={`rounded-3xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          addonEnabled
            ? 'bg-gradient-to-r from-emerald-50 via-white to-indigo-50/40 border-emerald-200'
            : 'bg-gradient-to-r from-slate-900 to-[#142136] text-white border-slate-800'
        }`}
      >
        <div className="flex items-start gap-4">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              addonEnabled
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-200'
                : 'bg-white/10 text-amber-300 border border-white/15'
            }`}
          >
            {addonEnabled ? (
              <ShieldCheck className="w-6 h-6" />
            ) : (
              <Sparkles className="w-6 h-6" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`text-sm sm:text-base font-black tracking-tight ${
                  addonEnabled ? 'text-slate-900' : 'text-white'
                }`}
              >
                Add-on Seguridad Corporativa 2FA (TOTP)
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                  addonEnabled
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : 'bg-amber-400/20 text-amber-200 border-amber-400/30'
                }`}
              >
                {addonEnabled ? '● Activo en licencia' : 'Módulo SaaS Premium'}
              </span>
              <SecurityHelpTip
                theme={addonEnabled ? 'light' : 'dark'}
                title="Control Comercial SaaS (Add-on 2FA)"
                text="Este módulo es administrado por el Super Admin SaaS desde Admin → Empresas. Permite activar autenticación con Microsoft Authenticator y Sophos Intercept X Mobile por empresa cliente."
                bullets={[
                  'Estándar TOTP RFC 6238 ($0 en SMS externos).',
                  'Incluye 8 códigos de respaldo de un solo uso por usuario.',
                  'Incluye auditoría y reseteo de 2FA por Administrador.',
                ]}
              />
            </div>
            <p
              className={`text-xs leading-relaxed max-w-2xl ${
                addonEnabled ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              {addonEnabled
                ? 'Compatible con Microsoft Authenticator, Sophos Intercept X for Mobile y Google Authenticator. Configura abajo si es opcional u obligatorio para tu equipo.'
                : 'Protege el acceso web de tu equipo con códigos temporales de 6 dígitos en Microsoft Authenticator o Sophos Intercept X Mobile. Solicita a tu ejecutivo activar este complemento en tu suscripción.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isSuperAdmin && (
            <button
              type="button"
              disabled={togglingAddon}
              onClick={() => handleToggleAddon(!addonEnabled)}
              className={`h-10 px-4 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                addonEnabled
                  ? 'bg-white border border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-600'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg'
              }`}
            >
              {togglingAddon ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : addonEnabled ? (
                <ShieldOff className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              {addonEnabled ? 'Desactivar Add-on' : 'Activar Add-on ahora'}
            </button>
          )}
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className={`h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              addonEnabled
                ? 'bg-white border-slate-200 text-slate-600 hover:text-[#4449AA]'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Protegidos con 2FA
            </p>
            <p className="text-xl font-black text-slate-900">
              {data.summary.enrolled_users}{' '}
              <span className="text-xs font-bold text-slate-400">
                / {data.summary.total_users}
              </span>
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Sin 2FA aún
            </p>
            <p className="text-xl font-black text-slate-900">{data.summary.pending_users}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-[#4449AA] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Política actual
            </p>
            <p className="text-sm font-black text-slate-900 truncate">
              {MFA_POLICY_META[data.company.mfa_policy]?.shortLabel || 'Desactivado'}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Cierre inactividad
            </p>
            <p className="text-xl font-black text-slate-900">
              {data.company.session_timeout_minutes || 30}{' '}
              <span className="text-xs font-bold text-slate-400">min</span>
            </p>
          </div>
        </div>
      </div>

      {/* Policy + Session Timeout Configurator */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                Política de Acceso 2FA de la Empresa
              </h3>
              <SecurityHelpTip
                title="¿Cómo elegir la mejor política?"
                text="Recomendamos empezar con 'Opcional' o 'Obligatorio para Administradores' durante los primeros días, y luego pasar a 'Obligatorio para todo el equipo'."
                bullets={[
                  'Si un colaborador pierde su celular, podrás restablecer su 2FA con 1 clic en la tabla inferior.',
                  'Ningún usuario existente pierde datos ni historial al activar 2FA.',
                ]}
              />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Define quién debe usar Microsoft Authenticator o Sophos Intercept X Mobile al ingresar.
            </p>
          </div>

          <button
            type="button"
            disabled={savingPolicy || !hasUnsavedChanges || (!addonEnabled && !isSuperAdmin)}
            onClick={handleSavePolicy}
            className="h-10 px-5 rounded-xl bg-[#4449AA] hover:bg-[#383d8f] disabled:opacity-40 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer shrink-0"
          >
            {savingPolicy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            Guardar política
          </button>
        </div>

        {/* 4 Visual Policy Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {(['off', 'optional', 'required_admins', 'required_all'] as MfaPolicy[]).map(
            (policyKey) => {
              const meta = MFA_POLICY_META[policyKey];
              const Icon = POLICY_ICONS[policyKey];
              const isSelected = selectedPolicy === policyKey;
              const disabled = !addonEnabled && !isSuperAdmin && policyKey !== 'off';

              return (
                <div
                  key={policyKey}
                  role="button"
                  tabIndex={disabled ? -1 : 0}
                  onClick={() => !disabled && setSelectedPolicy(policyKey)}
                  onKeyDown={(e) => {
                    if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      setSelectedPolicy(policyKey);
                    }
                  }}
                  className={`rounded-2xl border p-4 text-left transition-all flex flex-col justify-between gap-3 ${
                    disabled
                      ? 'opacity-50 cursor-not-allowed bg-slate-50 border-slate-200'
                      : isSelected
                        ? 'bg-indigo-50/60 border-[#4449AA] ring-2 ring-[#4449AA]/15 shadow-sm cursor-pointer'
                        : 'bg-white border-slate-200 hover:border-indigo-200 hover:bg-slate-50/50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        isSelected
                          ? 'bg-[#4449AA] text-white'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-1">
                      <SecurityHelpTip title={meta.label} text={meta.helpTip} />
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          isSelected
                            ? 'border-[#4449AA] bg-[#4449AA]'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-black text-slate-900">{meta.label}</p>
                    <p className="text-[11px] text-slate-500 leading-snug mt-1">
                      {meta.description}
                    </p>
                  </div>
                </div>
              );
            },
          )}
        </div>

        {/* Inactivity Session Timeout Control */}
        <div className="pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#4449AA]" />
              <span className="text-xs font-black text-slate-800 uppercase tracking-wide">
                Cierre automático por inactividad
              </span>
              <SecurityHelpTip
                title="Seguridad en equipos compartidos"
                text="Si un usuario deja su computadora abierta sin actividad durante este tiempo, el CRM cerrará su sesión automáticamente y volverá a pedirle contraseña + código 2FA."
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Rango permitido: 5 a 480 minutos (recomendado: 30 min).
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {TIMEOUT_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={!addonEnabled && !isSuperAdmin}
                onClick={() => setTimeoutMinutes(mins)}
                className={`h-9 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                  timeoutMinutes === mins
                    ? 'bg-[#4449AA] text-white border-[#4449AA]'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-200'
                }`}
              >
                {mins} min
              </button>
            ))}
            <div className="flex items-center gap-1.5 ml-1">
              <input
                type="number"
                min={5}
                max={480}
                disabled={!addonEnabled && !isSuperAdmin}
                value={timeoutMinutes}
                onChange={(e) =>
                  setTimeoutMinutes(
                    Math.max(5, Math.min(480, parseInt(e.target.value || '30', 10) || 30)),
                  )
                }
                className="w-20 h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-black text-center text-slate-800 focus:border-[#4449AA] outline-none disabled:opacity-50"
              />
              <span className="text-[11px] font-bold text-slate-400">min</span>
            </div>
          </div>
        </div>
      </div>

      {/* Team 2FA Status Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#4449AA] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                  Estado 2FA del Equipo ({data.users.length})
                </h3>
                <SecurityHelpTip
                  title="Recuperación de acceso ante pérdida de celular"
                  text="Si un colaborador cambia o pierde su teléfono y no guardó sus códigos de respaldo, usa el botón 'Restablecer 2FA'. Al entrar nuevamente, el sistema le pedirá vincular su nuevo autenticador."
                />
              </div>
              <p className="text-[11px] text-slate-400">
                Supervisa quién tiene autenticador activo y restablece accesos con auditoría.
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-500">
                <th className="px-6 py-3">Colaborador</th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">Estado 2FA</th>
                <th className="px-4 py-3">Códigos respaldo</th>
                <th className="px-6 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.users.map((u) => (
                <tr key={u.user_id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-6 py-3.5">
                    <p className="font-bold text-slate-900">{u.full_name || 'Sin nombre'}</p>
                    <p className="text-[11px] text-slate-400">{u.email}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600">
                      {u.role === 'super_admin'
                        ? 'Super Admin'
                        : u.role === 'company_admin'
                          ? 'Admin'
                          : 'Colaborador'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    {u.has_totp ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        2FA Activo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-slate-100 text-slate-500 border border-slate-200">
                        <ShieldOff className="w-3.5 h-3.5" />
                        Sin activar
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[11px] font-bold text-slate-600">
                    {u.has_totp ? `${u.recovery_codes_remaining} disponibles` : '—'}
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    {u.has_totp && (u.role !== 'super_admin' || isSuperAdmin) ? (
                      <button
                        type="button"
                        onClick={() => setResetTarget(u)}
                        className="h-8 px-3 rounded-xl border border-orange-200 bg-orange-50/70 hover:bg-orange-100 text-orange-700 text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restablecer 2FA
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-300">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent 2FA Audit Events */}
      {data.recent_logs.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                Últimos Eventos de Seguridad 2FA
              </h3>
              <p className="text-[11px] text-slate-400">
                Auditoría automática de activaciones, códigos de respaldo, cambios de política y reseteos.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {data.recent_logs.slice(0, 10).map((log) => {
              const meta = MFA_AUDIT_EVENT_META[log.event_type] || {
                label: log.event_type,
                description: '',
                badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
              };
              return (
                <div
                  key={log.id}
                  className="px-6 py-3 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0 ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <p className="text-slate-700 truncate">
                      <strong>{log.actor_email || 'Sistema'}</strong>
                      {log.target_email && log.target_email !== log.actor_email && (
                        <>
                          {' '}
                          → <span className="text-[#4449AA] font-bold">{log.target_email}</span>
                        </>
                      )}{' '}
                      <span className="text-slate-400">· {meta.description}</span>
                    </p>
                  </div>
                  <span className="text-[10.5px] font-mono text-slate-400 shrink-0">
                    {new Date(log.created_at).toLocaleString('es-SV', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirmation Modal for Admin Reset 2FA */}
      {resetTarget && (
        <div className="fixed inset-0 z-[510] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900">
                  ¿Restablecer 2FA de {resetTarget.full_name || resetTarget.email}?
                </h4>
                <p className="text-[11px] text-slate-500">
                  Se eliminará su autenticador actual y sus códigos de respaldo anteriores.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-snug">
              Usa esta acción solo si el colaborador confirmó que perdió o cambió su celular. Esta acción quedará registrada en el historial de auditoría.
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                Motivo (opcional para auditoría)
              </label>
              <input
                type="text"
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="Ej. Cambió de teléfono móvil"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs focus:border-[#4449AA] outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => {
                  setResetTarget(null);
                  setResetReason('');
                }}
                className="h-10 px-4 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleConfirmReset}
                className="h-10 px-5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {resetting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                Sí, restablecer 2FA
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
