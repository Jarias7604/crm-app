import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Send,
  Pencil,
  X,
  CheckCircle2,
  FileText,
  Clock,
  Loader2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  type SupportAiEvent,
  sendSupportAiDraft,
  takeSupportAiCase,
  dismissSupportAiEvent,
} from './supportAiService';

interface Props {
  event: SupportAiEvent;
  companyId?: string;
  onEditInComposer: (text: string) => void;
  onEventUpdated: () => Promise<void>;
}

export const SupportAiCopilotBanner: React.FC<Props> = ({
  event,
  companyId,
  onEditInComposer,
  onEventUpdated,
}) => {
  const [busy, setBusy] = useState<'send' | 'take' | 'dismiss' | null>(null);
  const pct = Math.round((Number(event.confidence) || 0) * 100);

  const handleSend = async () => {
    setBusy('send');
    try {
      await sendSupportAiDraft(event.id, event.suggested_reply || '', companyId);
      toast.success('Respuesta enviada al grupo');
      await onEventUpdated();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo enviar la sugerencia');
    } finally {
      setBusy(null);
    }
  };

  const handleTake = async () => {
    setBusy('take');
    try {
      await takeSupportAiCase({ eventId: event.id }, companyId);
      toast.success('Caso tomado · alarma silenciada');
      await onEventUpdated();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo tomar el caso');
    } finally {
      setBusy(null);
    }
  };

  const handleDismiss = async () => {
    setBusy('dismiss');
    try {
      await dismissSupportAiEvent(event.id, companyId);
      await onEventUpdated();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo descartar');
    } finally {
      setBusy(null);
    }
  };

  // ── 1. Escalation: "Requiere Técnico" (Silent AI + Active Dispatch Alarm) ──
  if (event.status === 'needs_tech') {
    return (
      <div className="mx-3 mb-2 rounded-xl border border-rose-200 bg-rose-50/95 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <span className="text-[12.5px] font-bold text-rose-900">
                Requiere Técnico
              </span>
              <span className="text-[11px] text-rose-700 bg-white/80 border border-rose-200 px-2 py-0.5 rounded-full">
                La IA guardó silencio
              </span>
            </div>
            <p className="text-[12px] text-rose-800/90 mt-0.5 leading-snug">
              {event.reason || 'Problema nuevo, confuso o requiere revisión directa.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {event.suggested_reply && (
            <button
              type="button"
              onClick={() => onEditInComposer(event.suggested_reply || '')}
              className="px-2.5 py-1.5 rounded-lg text-[12px] font-medium bg-white text-slate-700 border border-rose-200 hover:bg-rose-100/50 transition"
            >
              Ver borrador
            </button>
          )}
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleTake}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[12px] font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition"
          >
            {busy === 'take' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>Tomar caso</span>
          </button>
        </div>
      </div>
    );
  }

  // ── 2. Auto-Queued Grace Window (gives technician chance to cancel) ──
  if (event.status === 'auto_queued') {
    return (
      <div className="mx-3 mb-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 flex items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 text-[#0F2442] shrink-0" />
          <span className="text-[12px] text-slate-700 truncate">
            <strong>Respuesta automática en cola ({pct}%):</strong>{' '}
            {event.suggested_reply?.slice(0, 90)}
          </span>
        </div>
        <button
          type="button"
          disabled={busy !== null}
          onClick={handleDismiss}
          className="px-2.5 py-1 rounded-lg text-[11.5px] font-medium text-slate-600 border border-slate-200 hover:bg-slate-50 shrink-0"
        >
          Cancelar envío
        </button>
      </div>
    );
  }

  // ── 3. Copilot Suggestion Ready (1-Click Send + Media Thumbnails) ──
  if (event.status === 'draft_ready' && event.suggested_reply) {
    return (
      <div className="mx-3 mb-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-[#0F2442] text-white flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5" />
            </div>
            <span className="text-[12px] font-semibold text-slate-900">
              Sugerencia IA
            </span>
            {pct > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold">
                {pct}% segura
              </span>
            )}
            <span className="text-[11.5px] text-slate-500 truncate hidden sm:inline">
              · {event.reason}
            </span>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDismiss}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            title="Descartar sugerencia"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-[12.5px] text-slate-700 bg-slate-50 rounded-lg px-3 py-2 whitespace-pre-line line-clamp-3">
          {event.suggested_reply}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(event.suggested_media || []).map((m, i) => (
              <span
                key={`${m.file_name}-${i}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px]"
              >
                {m.mediatype === 'image' && m.url ? (
                  <img
                    src={m.url}
                    alt={m.file_name}
                    className="w-4 h-4 rounded object-cover"
                  />
                ) : (
                  <FileText className="w-3 h-3" />
                )}
                <span className="max-w-[120px] truncate">{m.file_name}</span>
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={() => onEditInComposer(event.suggested_reply || '')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 transition"
            >
              <Pencil className="w-3 h-3" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleSend}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#0F2442] hover:bg-[#16325b] text-white disabled:opacity-50 transition"
            >
              {busy === 'send' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3 h-3" />
              )}
              <span>Enviar al grupo</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
