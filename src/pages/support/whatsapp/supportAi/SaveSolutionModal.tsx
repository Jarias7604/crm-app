import React, { useEffect, useState } from 'react';
import { X, BookOpen, Loader2, ChevronDown } from 'lucide-react';
import toast from 'react-hot-toast';
import { saveSupportAiSolution, type SupportAiMediaItem } from './supportAiService';

const CATEGORIES = [
  'Facturación / DTE',
  'Impresoras',
  'Accesos / Claves',
  'Sistema / Errores',
  'Cobros y Pagos',
  'General',
];

export interface SaveSolutionSeed {
  ticketId: string;
  answerText: string;
  symptomHint?: string;
  mediaItems?: SupportAiMediaItem[];
}

interface Props {
  seed: SaveSolutionSeed | null;
  companyId?: string;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const SaveSolutionModal: React.FC<Props> = ({
  seed,
  companyId,
  isAdmin,
  onClose,
  onSaved,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [symptom, setSymptom] = useState('');
  const [answerText, setAnswerText] = useState('');
  const [autoApproved, setAutoApproved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!seed) return;
    setTitle('');
    setCategory('General');
    setSymptom(seed.symptomHint || '');
    setAnswerText(seed.answerText || '');
    setAutoApproved(false);
  }, [seed]);

  useEffect(() => {
    if (!seed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [seed, onClose]);

  if (!seed) return null;

  const handleSave = async () => {
    if (!title.trim() || !answerText.trim()) {
      toast.error('Escribe un título corto y la respuesta');
      return;
    }
    setSaving(true);
    try {
      await saveSupportAiSolution(
        {
          title: title.trim(),
          category,
          symptom_summary: symptom.trim(),
          symptom_keywords: [],
          answer_text: answerText.trim(),
          media_items: seed.mediaItems || [],
          auto_approved: isAdmin ? autoApproved : false,
          source_ticket_id: seed.ticketId,
        },
        companyId,
      );
      toast.success(
        isAdmin
          ? 'Solución guardada en la Base de Soluciones'
          : 'Guardada como borrador para que el Admin la apruebe',
      );
      await onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo guardar la solución');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[240] bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0F2442] text-white flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[14.5px] font-semibold text-slate-900">
                Guardar como solución
              </h3>
              <p className="text-[11.5px] text-slate-500">
                La IA podrá sugerir o responder esto cuando otro cliente tenga el mismo problema.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[12px] font-medium text-slate-700 mb-1">
                ¿Qué problema resuelve?
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Error de impresora térmica desconectada"
                className="w-full px-3 py-2 text-[13px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">
                Categoría
              </label>
              <div className="relative">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3 py-2 pr-8 text-[13px] text-slate-800 focus:outline-none focus:border-[#0F2442]"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">
              ¿Qué dice normalmente el cliente? (opcional)
            </label>
            <input
              type="text"
              value={symptom}
              onChange={(e) => setSymptom(e.target.value)}
              placeholder="Ej: No me imprime el ticket o aparece en blanco"
              className="w-full px-3 py-2 text-[13px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-slate-700 mb-1">
              Respuesta guardada
            </label>
            <textarea
              rows={4}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              className="w-full px-3 py-2 text-[13px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442] resize-none"
            />
          </div>

          {isAdmin && (
            <label className="flex items-center gap-2 text-[12.5px] text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoApproved}
                onChange={(e) => setAutoApproved(e.target.checked)}
                className="rounded border-slate-300 text-[#0F2442] focus:ring-[#0F2442]"
              />
              <span>Aprobar también para Modo Automático</span>
            </label>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl text-[12.5px] font-medium text-slate-600 hover:bg-slate-200/60"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[#0F2442] hover:bg-[#16325b] text-white disabled:opacity-50 transition"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Guardar solución</span>
          </button>
        </div>
      </div>
    </div>
  );
};
