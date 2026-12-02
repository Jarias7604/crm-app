import React from 'react';
import { ShieldCheck, ShieldAlert, Clock, RefreshCw, Bot, Users, WifiOff } from 'lucide-react';
import {
  type ReactivationQuotaStatus,
  formatWaitMinutesFriendly,
} from '../../utils/whatsappReactivationSafety';

interface WhatsAppAntiBanQuotaBannerProps {
  mode: 'reactivation' | 'ai_monitor';
  quota: ReactivationQuotaStatus | null;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  selectedCount?: number;
}

export const WhatsAppAntiBanQuotaBanner: React.FC<WhatsAppAntiBanQuotaBannerProps> = ({
  mode,
  quota,
  loading = false,
  error = null,
  onRefresh,
  selectedCount = 0,
}) => {
  if (loading && !quota) {
    return (
      <div className="px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />
          <span>Verificando cupo Anti-Ban de WhatsApp (+503 7971-8911)…</span>
        </span>
      </div>
    );
  }

  if (error && !quota) {
    return (
      <div className="px-4 py-2.5 rounded-xl border border-amber-200 bg-amber-50/80 flex items-center justify-between gap-3 text-xs text-amber-800">
        <span className="inline-flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
          <span>No se pudo consultar el cupo en vivo ({error}). El servidor validará igualmente al enviar.</span>
        </span>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-amber-800 font-semibold hover:bg-amber-100/60 transition shrink-0"
          >
            Reintentar
          </button>
        )}
      </div>
    );
  }

  if (!quota) return null;

  const isDisconnected = quota.block_reason === 'whatsapp_disconnected';
  const aiQuotaExhausted =
    isDisconnected ||
    quota.ai.remaining_hour <= 0 ||
    quota.ai.remaining_day <= 0 ||
    quota.global.remaining_hour <= 0 ||
    quota.global.remaining_day <= 0;
  const isBlocked = mode === 'ai_monitor' ? aiQuotaExhausted : !quota.can_send_now;
  const isWarning =
    !isBlocked &&
    (mode === 'ai_monitor'
      ? quota.ai.remaining_hour <= 1 || quota.ai.remaining_day <= 4
      : quota.status_level === 'warning');

  const containerCls = isBlocked
    ? 'border-rose-200 bg-rose-50/85 text-rose-900'
    : isWarning
    ? 'border-amber-200 bg-amber-50/85 text-amber-900'
    : 'border-emerald-200/90 bg-emerald-50/75 text-emerald-950';

  const badgeCls = isBlocked
    ? 'bg-rose-600 text-white'
    : isWarning
    ? 'bg-amber-600 text-white'
    : 'bg-emerald-600 text-white';

  const badgeLabel = isDisconnected
    ? 'Sesión pausada'
    : isBlocked
    ? 'En pausa Anti-Ban'
    : isWarning
    ? 'Cupo limitado'
    : 'Listo para enviar';

  const waitFriendly = formatWaitMinutesFriendly(quota.wait_minutes);

  if (mode === 'ai_monitor') {
    return (
      <div className={`rounded-2xl border px-5 py-3.5 shadow-2xs transition ${containerCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isDisconnected ? (
              <WifiOff className="w-4 h-4 text-rose-600 shrink-0" />
            ) : isBlocked ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <ShieldCheck className={`w-4 h-4 shrink-0 ${isWarning ? 'text-amber-600' : 'text-emerald-600'}`} />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-900">
                  Semáforo Anti-Ban Compartido (+503 7971-8911)
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeCls}`}>
                  {badgeLabel}
                </span>
                <span className="text-[11px] text-slate-600">
                  Horario seguro: {quota.business_hours.start_label} – {quota.business_hours.end_label} (SV)
                </span>
              </div>
              <p className="text-[11.5px] mt-0.5 leading-snug text-slate-700">
                {isBlocked ? (
                  <>
                    <strong>Motivo:</strong> {quota.block_message}
                  </>
                ) : (
                  <>
                    Presupuesto separado para que <strong>Calificador IA</strong> y <strong>Reactivación Equipo</strong> nunca saturen WhatsApp. Clientes activos que te escriben no tienen límite.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="px-2.5 py-1.5 rounded-xl bg-white/90 border border-slate-200/80 text-[11px]">
              <div className="flex items-center gap-1 text-slate-500 font-medium">
                <Bot className="w-3 h-3 text-indigo-600" />
                <span>Calificador IA (reservado)</span>
              </div>
              <div className="font-bold text-slate-900 mt-0.5">
                {quota.ai.used_hour}/{quota.ai.reserved_hour} hora · {quota.ai.used_day}/{quota.ai.reserved_day} hoy
              </div>
            </div>

            <div className="px-2.5 py-1.5 rounded-xl bg-white/90 border border-slate-200/80 text-[11px]">
              <div className="flex items-center gap-1 text-slate-500 font-medium">
                <Users className="w-3 h-3 text-emerald-600" />
                <span>Reactivación Equipo</span>
              </div>
              <div className="font-bold text-slate-900 mt-0.5">
                {quota.team.used_hour}/{quota.team.limit_hour} hora · {quota.team.used_day}/{quota.team.limit_day} hoy
              </div>
            </div>

            <div className="px-2.5 py-1.5 rounded-xl bg-white/90 border border-slate-200/80 text-[11px]">
              <div className="flex items-center gap-1 text-slate-500 font-medium">
                <ShieldCheck className="w-3 h-3 text-slate-600" />
                <span>Total frío del número</span>
              </div>
              <div className="font-bold text-slate-900 mt-0.5">
                {quota.global.used_hour}/{quota.global.limit_hour} hora · {quota.global.used_day}/{quota.global.limit_day} hoy
              </div>
            </div>

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="p-2 rounded-xl bg-white/90 hover:bg-white border border-slate-200/80 text-slate-600 transition"
                title="Actualizar cupo Anti-Ban"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // mode === 'reactivation' (inside WhatsAppReactivationModal)
  return (
    <div className={`px-5 py-2.5 border-b shrink-0 ${containerCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="mt-0.5 shrink-0">
            {isDisconnected ? (
              <WifiOff className="w-4 h-4 text-rose-600" />
            ) : isBlocked ? (
              <ShieldAlert className="w-4 h-4 text-rose-600" />
            ) : (
              <ShieldCheck className={`w-4 h-4 ${isWarning ? 'text-amber-600' : 'text-emerald-600'}`} />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${badgeCls}`}>
                {badgeLabel}
              </span>
              {isBlocked && quota.next_allowed_label ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-800">
                  <Clock className="w-3.5 h-3.5" />
                  Próximo envío: {quota.next_allowed_label}
                  {waitFriendly ? ` (en ${waitFriendly})` : ''}
                </span>
              ) : !isBlocked ? (
                <span className="text-xs font-bold text-slate-900">
                  Puedes enviar hasta {quota.remaining_now} prospecto{quota.remaining_now === 1 ? '' : 's'} ahora
                  {quota.next_refill_label ? (
                    <span className="font-normal text-slate-600">
                      {' '}· Siguiente recarga de cupo: <strong>{quota.next_refill_label}</strong>
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>

            <p className="text-[11.5px] leading-snug mt-0.5 text-slate-700">
              {isBlocked
                ? quota.block_message
                : selectedCount > quota.remaining_now
                ? `Seleccionaste ${selectedCount}, pero solo se habilitarán ${quota.remaining_now} ahora para proteger +503 7971-8911. El resto podrás enviarlo ${quota.next_refill_label || 'en la siguiente hora'}.`
                : `Pausa humana aleatoria (${quota.pacing.min_seconds}–${quota.pacing.max_seconds}s) + variación automática de texto para evitar bloqueos de WhatsApp.`}
            </p>
          </div>
        </div>

        {/* Live Compact Counters */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="px-2.5 py-1 rounded-lg bg-white/90 border border-slate-200/80 text-[11px] leading-tight">
            <span className="text-slate-500 block text-[10px]">Equipo (esta hora)</span>
            <strong className={quota.team.remaining_hour === 0 ? 'text-rose-700' : 'text-slate-900'}>
              {quota.team.used_hour} / {quota.team.limit_hour} usados
            </strong>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white/90 border border-slate-200/80 text-[11px] leading-tight">
            <span className="text-slate-500 block text-[10px]">Equipo (hoy 24h)</span>
            <strong className={quota.team.remaining_day === 0 ? 'text-rose-700' : 'text-slate-900'}>
              {quota.team.used_day} / {quota.team.limit_day} usados
            </strong>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white/90 border border-slate-200/80 text-[11px] leading-tight">
            <span className="text-slate-500 block text-[10px]">IA (protegida)</span>
            <strong className="text-indigo-700">
              {quota.ai.used_day} / {quota.ai.reserved_day} hoy
            </strong>
          </div>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="p-1.5 rounded-lg bg-white/90 hover:bg-white border border-slate-200/80 text-slate-600 transition"
              title="Actualizar estado del cupo"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
