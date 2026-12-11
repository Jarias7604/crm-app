import React from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, ShieldCheck, Wrench } from 'lucide-react';
import type { PreGenerationReadinessResult, ReadinessActionType, ReadinessItem } from './preGenReadiness';

interface PreGenerationChecklistProps {
  readiness: PreGenerationReadinessResult;
  checkingServices?: boolean;
  allowProceedWithRed: boolean;
  onToggleAllowProceedWithRed: (val: boolean) => void;
  onAction: (actionType: ReadinessActionType, item: ReadinessItem) => void;
  onRecheckServices: () => void;
}

export const PreGenerationChecklist: React.FC<PreGenerationChecklistProps> = ({
  readiness,
  checkingServices,
  allowProceedWithRed,
  onToggleAllowProceedWithRed,
  onAction,
  onRecheckServices,
}) => {
  return (
    <div
      data-testid="pre-generation-checklist"
      className={`rounded-xl border p-3 space-y-2.5 text-[11px] transition ${
        readiness.allGreen
          ? 'border-emerald-200 bg-emerald-50/45'
          : 'border-rose-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {readiness.allGreen ? (
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <div className="min-w-0">
            <p className="font-extrabold text-[#032D60] leading-tight">
              {readiness.allGreen
                ? 'Validación al 100%: listo para generar'
                : `Validación guiada: faltan ${readiness.redCount} punto${readiness.redCount === 1 ? '' : 's'} para llegar al 100%`}
            </p>
            <p className="text-[10px] text-slate-500">
              {readiness.greenCount} de {readiness.totalCount} requisitos en verde
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="btn-recheck-services"
          disabled={checkingServices}
          onClick={onRecheckServices}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:border-[#0176D3] text-[10px] font-bold text-[#032D60] cursor-pointer disabled:opacity-55 shrink-0"
        >
          <RefreshCw className={`w-3 h-3 text-[#0176D3] ${checkingServices ? 'animate-spin' : ''}`} />
          {checkingServices ? 'Probando…' : 'Probar servicios'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {readiness.groups.map((grp) => (
          <div
            key={grp.id}
            data-testid={`readiness-group-${grp.id}`}
            className="rounded-lg border border-slate-200/80 bg-[#F8FAFC]/80 px-2.5 py-2 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-[#032D60]">
                {grp.title}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${
                  grp.ok
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {grp.ok ? 'OK' : 'Pendiente'}
              </span>
            </div>

            <div className="space-y-1">
              {grp.items.map((item) => {
                const isWarn = !item.ok && Boolean(item.optional);
                return (
                <div
                  key={item.id}
                  data-testid={`readiness-item-${item.id}`}
                  data-status={item.ok ? 'green' : isWarn ? 'warning' : 'red'}
                  className={`flex items-start justify-between gap-2 rounded-md px-2 py-1.5 ${
                    item.ok
                      ? 'bg-white/90 border border-emerald-100'
                      : isWarn
                        ? 'bg-amber-50/75 border border-amber-200'
                        : 'bg-rose-50/75 border border-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-1.5 min-w-0 flex-1">
                    {item.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : isWarn ? (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className={`text-[10.5px] font-bold leading-tight ${item.ok ? 'text-slate-800' : isWarn ? 'text-amber-950' : 'text-rose-950'}`}>
                        {item.label}
                      </p>
                      <p className={`text-[10px] leading-snug ${item.ok ? 'text-slate-500' : isWarn ? 'text-amber-800' : 'text-rose-800'}`}>
                        {item.detail_es}
                      </p>
                    </div>
                  </div>
                  {!item.ok && item.action_type && item.action_label && (
                    <button
                      type="button"
                      data-testid={`readiness-fix-${item.id}`}
                      onClick={() => onAction(item.action_type!, item)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#0176D3] hover:bg-[#0160AC] text-white text-[9.5px] font-bold cursor-pointer shrink-0 shadow-2xs"
                    >
                      <Wrench className="w-2.5 h-2.5" />
                      {item.action_label}
                    </button>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {!readiness.allGreen && (
        <label
          data-testid="readiness-override-label"
          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50/80 px-2.5 py-2 cursor-pointer select-none"
        >
          <input
            type="checkbox"
            data-testid="readiness-override-checkbox"
            checked={allowProceedWithRed}
            onChange={(e) => onToggleAllowProceedWithRed(e.target.checked)}
            className="mt-0.5 rounded border-amber-400 text-[#0176D3] focus:ring-[#0176D3] cursor-pointer"
          />
          <span className="text-[10.5px] font-semibold text-amber-950 leading-snug">
            Acepto continuar y generar aunque falten {readiness.redCount} punto{readiness.redCount === 1 ? '' : 's'} en rojo (entiendo que puede afectar la calidad final).
          </span>
        </label>
      )}
    </div>
  );
};
