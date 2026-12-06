import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Bot,
  BookOpen,
  BellRing,
  Check,
  Sparkles,
  Plus,
  Search,
  Volume2,
  Trash2,
  Pencil,
  Paperclip,
  FileText,
  Image as ImageIcon,
  ShieldCheck,
  Loader2,
  Users,
  ChevronDown,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  type SupportAiConfig,
  type SupportAiGroupOption,
  type SupportAiMediaItem,
  type SupportAiMode,
  type SupportAiSolution,
  type SupportAiTeamMember,
  saveSupportAiConfig,
  saveSupportAiSolution,
  toggleSupportAiSolutionApproved,
  deleteSupportAiSolution,
  uploadSupportSolutionMedia,
  extractSolutionsFromHistory,
} from './supportAiService';
import { playSupportDispatchAlarm } from './supportAiAudio';

const CATEGORIES = [
  'Facturación / DTE',
  'Impresoras',
  'Accesos / Claves',
  'Sistema / Errores',
  'Cobros y Pagos',
  'General',
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  companyId?: string;
  config: SupportAiConfig;
  solutions: SupportAiSolution[];
  groups: SupportAiGroupOption[];
  team: SupportAiTeamMember[];
  onRefresh: () => Promise<void>;
  onConfigUpdated: (cfg: SupportAiConfig) => void;
}

export const SupportAiConfigModal: React.FC<Props> = ({
  isOpen,
  onClose,
  companyId,
  config,
  solutions,
  groups,
  team,
  onRefresh,
  onConfigUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<'mode' | 'solutions' | 'alarm'>('mode');
  const [draft, setDraft] = useState<SupportAiConfig>(config);
  const [savingConfig, setSavingConfig] = useState(false);

  // Sync draft when modal opens or config changes externally
  React.useEffect(() => {
    if (isOpen) setDraft(config);
  }, [isOpen, config]);

  // Close cleanly on Escape key
  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Group search inside Tab 1
  const [groupSearch, setGroupSearch] = useState('');

  // Solutions tab state
  const [solSearch, setSolSearch] = useState('');
  const [solCategoryFilter, setSolCategoryFilter] = useState<string>('Todas');
  const [extracting, setExtracting] = useState(false);
  const [editingSol, setEditingSol] = useState<{
    id?: string;
    title: string;
    category: string;
    symptom_summary: string;
    symptom_keywords: string;
    answer_text: string;
    media_items: SupportAiMediaItem[];
    auto_approved: boolean;
  } | null>(null);
  const [savingSol, setSavingSol] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Alarm test sound feedback
  const [testingSound, setTestingSound] = useState(false);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => g.name.toLowerCase().includes(q));
  }, [groups, groupSearch]);

  const filteredSolutions = useMemo(() => {
    const q = solSearch.trim().toLowerCase();
    return solutions.filter((s) => {
      if (solCategoryFilter !== 'Todas' && s.category !== solCategoryFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.symptom_summary.toLowerCase().includes(q) ||
        s.answer_text.toLowerCase().includes(q) ||
        (s.symptom_keywords || []).some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [solutions, solSearch, solCategoryFilter]);

  const approvedCount = useMemo(
    () => solutions.filter((s) => s.auto_approved).length,
    [solutions],
  );

  const sortedTeam = useMemo(() => {
    const nameCounts = new Map<string, number>();
    for (const m of team) {
      const k = (m.full_name || '').trim().toLowerCase();
      nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
    }
    return [...team]
      .map((m) => ({
        ...m,
        hasPhone: Boolean(m.phone && m.phone.replace(/\D/g, '').length >= 8),
        duplicateName: (nameCounts.get((m.full_name || '').trim().toLowerCase()) || 0) > 1,
      }))
      .sort((a, b) => {
        if (a.hasPhone !== b.hasPhone) return a.hasPhone ? -1 : 1;
        return a.full_name.localeCompare(b.full_name, 'es');
      });
  }, [team]);

  if (!isOpen) return null;

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const updated = await saveSupportAiConfig(draft, companyId);
      onConfigUpdated(updated);
      toast.success('Configuración guardada');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo guardar la configuración');
    } finally {
      setSavingConfig(false);
    }
  };

  const toggleGroupJid = (jid: string) => {
    setDraft((prev) => {
      const has = prev.selected_group_jids.includes(jid);
      return {
        ...prev,
        selected_group_jids: has
          ? prev.selected_group_jids.filter((x) => x !== jid)
          : [...prev.selected_group_jids, jid],
      };
    });
  };

  const toggleSlaUser = (uid: string) => {
    setDraft((prev) => {
      const has = prev.sla_notify_user_ids.includes(uid);
      return {
        ...prev,
        sla_notify_user_ids: has
          ? prev.sla_notify_user_ids.filter((x) => x !== uid)
          : [...prev.sla_notify_user_ids, uid],
      };
    });
  };

  const handleExtractHistory = async () => {
    setExtracting(true);
    try {
      const res = await extractSolutionsFromHistory(companyId);
      toast.success(res.message || `Se agregaron ${res.inserted} guías`);
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo analizar el historial');
    } finally {
      setExtracting(false);
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingSol) return;
    if (editingSol.media_items.length >= 3) {
      toast.error('Máximo 3 archivos por guía');
      return;
    }
    setUploadingMedia(true);
    try {
      const item = await uploadSupportSolutionMedia(file, companyId);
      setEditingSol((prev) =>
        prev ? { ...prev, media_items: [...prev.media_items, item] } : prev,
      );
      toast.success('Archivo adjuntado');
    } catch (err: any) {
      toast.error(err?.message || 'Error al subir archivo');
    } finally {
      setUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveSolution = async () => {
    if (!editingSol) return;
    if (!editingSol.title.trim() || !editingSol.answer_text.trim()) {
      toast.error('Completa el título del problema y la respuesta para el cliente');
      return;
    }
    setSavingSol(true);
    try {
      await saveSupportAiSolution(
        {
          id: editingSol.id,
          title: editingSol.title.trim(),
          category: editingSol.category,
          symptom_summary: editingSol.symptom_summary.trim(),
          symptom_keywords: editingSol.symptom_keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
          answer_text: editingSol.answer_text.trim(),
          media_items: editingSol.media_items,
          auto_approved: editingSol.auto_approved,
        },
        companyId,
      );
      toast.success(editingSol.id ? 'Guía actualizada' : 'Guía guardada');
      setEditingSol(null);
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo guardar la guía');
    } finally {
      setSavingSol(false);
    }
  };

  const handleToggleApproved = async (sol: SupportAiSolution) => {
    try {
      await toggleSupportAiSolutionApproved(sol.id, !sol.auto_approved, companyId);
      toast.success(!sol.auto_approved ? 'Aprobada para envío automático' : 'Movida a solo Copiloto');
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo actualizar');
    }
  };

  const handleDeleteSolution = async (sol: SupportAiSolution) => {
    if (!window.confirm(`¿Eliminar la guía "${sol.title}"?`)) return;
    try {
      await deleteSupportAiSolution(sol.id, companyId);
      toast.success('Guía eliminada');
      await onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo eliminar');
    }
  };

  const handleTestAlarm = async () => {
    setTestingSound(true);
    const played = await playSupportDispatchAlarm();
    if (!played) {
      toast.error('Tu navegador bloqueó el audio; vuelve a pulsar "Probar sonido".');
    }
    window.setTimeout(() => setTestingSound(false), 1200);
  };

  const modeCards: Array<{
    value: SupportAiMode;
    title: string;
    badge?: string;
    desc: string;
  }> = [
    {
      value: 'off',
      title: 'Apagado',
      desc: 'Tus técnicos atienden todos los grupos manualmente. La IA no interviene.',
    },
    {
      value: 'copilot',
      title: 'Modo Copiloto',
      badge: 'Recomendado al inicio',
      desc: 'La IA lee el problema (y capturas) y deja lista la respuesta + guía para que tu técnico envíe con 1 clic.',
    },
    {
      value: 'auto',
      title: 'Modo Automático',
      desc: 'Responde sola las guías que hayas aprobado. Si algo es nuevo, confuso o hay molestia, guarda silencio y alerta al técnico.',
    },
  ];

  const hasUnsavedConfig = JSON.stringify(draft) !== JSON.stringify(config);

  return (
    <div
      className="fixed inset-0 z-[240] bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 md:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean White Header */}
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#0F2442] text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[16px] font-semibold text-slate-900 tracking-tight">
                    Asistente IA Soporte
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                      draft.mode === 'auto'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : draft.mode === 'copilot'
                        ? 'bg-slate-100 text-[#0F2442] border-slate-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        draft.mode === 'auto'
                          ? 'bg-emerald-500'
                          : draft.mode === 'copilot'
                          ? 'bg-[#0F2442]'
                          : 'bg-slate-400'
                      }`}
                    />
                    {draft.mode === 'auto'
                      ? 'Automático'
                      : draft.mode === 'copilot'
                      ? 'Copiloto'
                      : 'Apagado'}
                  </span>
                </div>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Responde preguntas repetitivas en grupos de clientes y avisa cuando se necesita un técnico.
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 3-Tab Switcher */}
        <div className="px-6 pt-3 pb-0 border-b border-slate-100 bg-slate-50/50 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'mode' as const, label: 'Encender y Modo', icon: Bot },
            {
              id: 'solutions' as const,
              label: `Respuestas y Guías (${solutions.length})`,
              icon: BookOpen,
            },
            { id: 'alarm' as const, label: 'Alarma para Técnicos', icon: BellRing },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setEditingSol(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium border-b-2 transition whitespace-nowrap ${
                  active
                    ? 'border-[#0F2442] text-[#0F2442]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* ── TAB 1: ENCENDER Y MODO ── */}
          {activeTab === 'mode' && (
            <>
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-2.5">
                  ¿Cómo quieres que trabaje el asistente en tus grupos?
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {modeCards.map((card) => {
                    const selected = draft.mode === card.value;
                    return (
                      <button
                        key={card.value}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, mode: card.value }))}
                        className={`text-left p-3.5 rounded-xl border transition flex flex-col justify-between gap-2 ${
                          selected
                            ? 'border-[#0F2442] bg-slate-50/90 ring-1 ring-[#0F2442]/15'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13.5px] font-semibold text-slate-900">
                              {card.title}
                            </span>
                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-[#0F2442] border-[#0F2442] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {selected && <Check className="w-2.5 h-2.5" />}
                            </span>
                          </div>
                          {card.badge && (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10.5px] font-medium">
                              {card.badge}
                            </span>
                          )}
                          <p className="text-[12px] text-slate-600 leading-relaxed mt-2">
                            {card.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {draft.mode === 'auto' && approvedCount === 0 && (
                  <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200/80 text-[12px] text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Todavía no tienes guías marcadas como <strong>Aprobadas para Automático</strong>. Ve a{' '}
                      <button
                        type="button"
                        onClick={() => setActiveTab('solutions')}
                        className="underline font-semibold"
                      >
                        Respuestas y Guías
                      </button>{' '}
                      para aprobar las que desees que se envíen solas.
                    </span>
                  </div>
                )}
              </div>

              {/* Specialist Name in Client Groups */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-slate-800">
                    Nombre del especialista en grupos
                  </p>
                  <p className="text-[12px] text-slate-500">
                    Así se presenta al responder a clientes en WhatsApp (nunca dice “IA” ni “bot”).
                  </p>
                </div>
                <input
                  type="text"
                  maxLength={40}
                  value={draft.assistant_name || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, assistant_name: e.target.value }))}
                  placeholder="Ej: Ari"
                  className="w-full sm:w-48 px-3.5 py-2 text-[13px] font-medium text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442] shrink-0"
                />
              </div>

              {/* Group Scope Selector */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-semibold text-slate-800">Grupos de clientes incluidos</p>
                    <p className="text-[12px] text-slate-500">
                      Elige si aplica a todos los grupos de soporte o solo a algunos.
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, group_scope: 'all_client_groups' }))}
                      className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition ${
                        draft.group_scope === 'all_client_groups'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Todos ({groups.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, group_scope: 'selected' }))}
                      className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition ${
                        draft.group_scope === 'selected'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Elegir grupos ({draft.selected_group_jids.length})
                    </button>
                  </div>
                </div>

                {draft.group_scope === 'selected' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 space-y-2.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={groupSearch}
                        onChange={(e) => setGroupSearch(e.target.value)}
                        placeholder="Buscar grupo de cliente..."
                        className="w-full pl-8 pr-3 py-1.5 text-[12.5px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F2442]"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {filteredGroups.length === 0 ? (
                        <p className="text-[12px] text-slate-400 py-2 px-1">
                          No se encontraron grupos de WhatsApp.
                        </p>
                      ) : (
                        filteredGroups.map((g) => {
                          const checked = draft.selected_group_jids.includes(g.jid);
                          return (
                            <button
                              key={g.jid}
                              type="button"
                              onClick={() => toggleGroupJid(g.jid)}
                              className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-[12.5px] border transition ${
                                checked
                                  ? 'bg-white border-[#0F2442]/40 text-slate-900 font-medium'
                                  : 'bg-white/60 border-slate-200/70 text-slate-600 hover:bg-white'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                  checked
                                    ? 'bg-[#0F2442] border-[#0F2442] text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {checked && <Check className="w-2.5 h-2.5" />}
                              </span>
                              <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{g.name}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Care & Anti-Ban Rules */}
              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center gap-2 mb-3">
                  <ShieldCheck className="w-4 h-4 text-slate-600" />
                  <p className="text-[13px] font-semibold text-slate-800">
                    Reglas de cuidado y protección de WhatsApp
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[12px] text-slate-600 mb-1.5">
                      Si un técnico ya respondió, pausar IA durante
                    </label>
                    <div className="relative">
                      <select
                        value={draft.human_pause_minutes}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, human_pause_minutes: Number(e.target.value) }))
                        }
                        className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3.5 py-2 pr-9 text-[13px] text-slate-800 focus:outline-none focus:border-[#0F2442]"
                      >
                        <option value={5}>5 minutos</option>
                        <option value={10}>10 minutos (Recomendado)</option>
                        <option value={15}>15 minutos</option>
                        <option value={30}>30 minutos</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] text-slate-600 mb-1.5">
                      Esperar antes de auto-responder (dar chance al técnico)
                    </label>
                    <div className="relative">
                      <select
                        value={draft.auto_reply_delay_seconds}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            auto_reply_delay_seconds: Number(e.target.value),
                          }))
                        }
                        className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3.5 py-2 pr-9 text-[13px] text-slate-800 focus:outline-none focus:border-[#0F2442]"
                      >
                        <option value={0}>Responder de inmediato</option>
                        <option value={20}>Esperar 20 segundos</option>
                        <option value={30}>Esperar 30 segundos (Recomendado)</option>
                        <option value={60}>Esperar 1 minuto</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] text-slate-600 mb-1.5">
                      Nivel de seguridad mínimo para responder
                    </label>
                    <div className="relative">
                      <select
                        value={draft.confidence_threshold}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, confidence_threshold: Number(e.target.value) }))
                        }
                        className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3.5 py-2 pr-9 text-[13px] text-slate-800 focus:outline-none focus:border-[#0F2442]"
                      >
                        <option value={0.85}>Alto — 85% seguro (Recomendado)</option>
                        <option value={0.9}>Muy alto — 90% seguro</option>
                        <option value={0.95}>Estricto — 95% seguro</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] text-slate-600 mb-1.5">
                      Límite anti-ban de respuestas automáticas por hora
                    </label>
                    <div className="relative">
                      <select
                        value={draft.max_auto_replies_per_hour}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            max_auto_replies_per_hour: Number(e.target.value),
                          }))
                        }
                        className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3.5 py-2 pr-9 text-[13px] text-slate-800 focus:outline-none focus:border-[#0F2442]"
                      >
                        <option value={4}>Máximo 4 por hora</option>
                        <option value={6}>Máximo 6 por hora</option>
                        <option value={8}>Máximo 8 por hora (Recomendado)</option>
                        <option value={12}>Máximo 12 por hora (Tope seguro)</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ── TAB 2: RESPUESTAS Y GUÍAS (BASE DE SOLUCIONES) ── */}
          {activeTab === 'solutions' && (
            <>
              {editingSol ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-slate-900">
                      {editingSol.id ? 'Editar respuesta guía' : 'Nueva respuesta guía'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingSol(null)}
                      className="text-[12.5px] text-slate-500 hover:text-slate-800"
                    >
                      Volver a la lista
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[12px] font-medium text-slate-700 mb-1">
                        Nombre del problema frecuente
                      </label>
                      <input
                        type="text"
                        value={editingSol.title}
                        onChange={(e) =>
                          setEditingSol((p) => (p ? { ...p, title: e.target.value } : p))
                        }
                        placeholder="Ej: Cómo reimprimir una factura o DTE"
                        className="w-full px-3 py-2 text-[13px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-slate-700 mb-1">
                        Categoría
                      </label>
                      <div className="relative">
                        <select
                          value={editingSol.category}
                          onChange={(e) =>
                            setEditingSol((p) => (p ? { ...p, category: e.target.value } : p))
                          }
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-medium text-slate-700 mb-1">
                        ¿Cuándo debe usarla la IA?
                      </label>
                      <input
                        type="text"
                        value={editingSol.symptom_summary}
                        onChange={(e) =>
                          setEditingSol((p) => (p ? { ...p, symptom_summary: e.target.value } : p))
                        }
                        placeholder="Ej: Cuando el cliente pide reenviar PDF/JSON o no le imprimió el ticket"
                        className="w-full px-3 py-2 text-[13px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-slate-700 mb-1">
                        Palabras clave (opcional, separadas por coma)
                      </label>
                      <input
                        type="text"
                        value={editingSol.symptom_keywords}
                        onChange={(e) =>
                          setEditingSol((p) => (p ? { ...p, symptom_keywords: e.target.value } : p))
                        }
                        placeholder="factura, reimprimir, DTE, PDF"
                        className="w-full px-3 py-2 text-[13px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-slate-700 mb-1">
                      Respuesta exacta paso a paso para el cliente
                    </label>
                    <textarea
                      rows={4}
                      value={editingSol.answer_text}
                      onChange={(e) =>
                        setEditingSol((p) => (p ? { ...p, answer_text: e.target.value } : p))
                      }
                      placeholder="Hola, con gusto te ayudo. Sigue estos pasos: 1) Entra a Historial de Ventas..."
                      className="w-full px-3 py-2 text-[13px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442] resize-none"
                    />
                  </div>

                  {/* Attachments (Photos / PDFs) */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[12px] font-medium text-slate-700">
                        Fotos o PDF instructivo adjunto (opcional · máx. 3)
                      </label>
                      <button
                        type="button"
                        disabled={uploadingMedia || editingSol.media_items.length >= 3}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {uploadingMedia ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Paperclip className="w-3.5 h-3.5" />
                        )}
                        <span>{uploadingMedia ? 'Subiendo...' : 'Adjuntar foto / PDF'}</span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,application/pdf,video/mp4"
                        className="hidden"
                        onChange={handleUploadAttachment}
                      />
                    </div>
                    {editingSol.media_items.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {editingSol.media_items.map((m, idx) => (
                          <div
                            key={`${m.storage_path || m.url}-${idx}`}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[12px]"
                          >
                            {m.mediatype === 'image' && m.url ? (
                              <img
                                src={m.url}
                                alt={m.file_name}
                                className="w-7 h-7 rounded object-cover border border-slate-200"
                              />
                            ) : (
                              <FileText className="w-4 h-4 text-slate-500" />
                            )}
                            <span className="max-w-[160px] truncate text-slate-700">
                              {m.file_name}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingSol((p) =>
                                  p
                                    ? {
                                        ...p,
                                        media_items: p.media_items.filter((_, i) => i !== idx),
                                      }
                                    : p,
                                )
                              }
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingSol.auto_approved}
                      onChange={(e) =>
                        setEditingSol((p) =>
                          p ? { ...p, auto_approved: e.target.checked } : p,
                        )
                      }
                      className="rounded border-slate-300 text-[#0F2442] focus:ring-[#0F2442]"
                    />
                    <div>
                      <span className="text-[12.5px] font-semibold text-slate-800 block">
                        Aprobar esta guía para envío automático
                      </span>
                      <span className="text-[11.5px] text-slate-500">
                        Si está desmarcado, solo se sugerirá en Modo Copiloto para que un técnico la revise.
                      </span>
                    </div>
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingSol(null)}
                      className="px-3.5 py-2 rounded-xl text-[13px] font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={savingSol}
                      onClick={handleSaveSolution}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[#0F2442] hover:bg-[#16325b] text-white disabled:opacity-50 transition"
                    >
                      {savingSol && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Guardar guía</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Top Bar: Search + Extract + Add */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={solSearch}
                        onChange={(e) => setSolSearch(e.target.value)}
                        placeholder="Buscar solución por problema o palabra..."
                        className="w-full pl-8 pr-3 py-2 text-[12.5px] border border-slate-200 rounded-xl focus:outline-none focus:border-[#0F2442]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={handleExtractHistory}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[12.5px] font-medium border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50 whitespace-nowrap transition"
                      title="Analiza los grupos reales de soporte y crea borradores de los problemas más repetitivos"
                    >
                      {extracting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#0F2442]" />
                      )}
                      <span>{extracting ? 'Analizando...' : 'Extraer del historial'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingSol({
                          title: '',
                          category: 'General',
                          symptom_summary: '',
                          symptom_keywords: '',
                          answer_text: '',
                          media_items: [],
                          auto_approved: false,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold bg-[#0F2442] hover:bg-[#16325b] text-white whitespace-nowrap transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nueva guía</span>
                    </button>
                  </div>

                  {/* Category Filter Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {['Todas', ...CATEGORIES].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSolCategoryFilter(cat)}
                        className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap transition ${
                          solCategoryFilter === cat
                            ? 'bg-[#0F2442] text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Solution Cards */}
                  {filteredSolutions.length === 0 ? (
                    <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/40 px-4">
                      <BookOpen className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                      <p className="text-[13.5px] font-semibold text-slate-700">
                        Aún no hay guías en esta lista
                      </p>
                      <p className="text-[12px] text-slate-500 mt-1 max-w-md mx-auto">
                        Pulsa <strong>“Extraer del historial”</strong> para detectar automáticamente los problemas que más se repiten en tus grupos, o crea tu primera guía con foto.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredSolutions.map((sol) => (
                        <div
                          key={sol.id}
                          className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center flex-wrap gap-2">
                                <span className="text-[13.5px] font-semibold text-slate-900">
                                  {sol.title}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                                  {sol.category}
                                </span>
                                {sol.media_items.length > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600 text-[11px]">
                                    <ImageIcon className="w-3 h-3" />
                                    {sol.media_items.length} adj.
                                  </span>
                                )}
                                {sol.usage_count > 0 && (
                                  <span className="text-[11px] text-slate-400">
                                    · Usada {sol.usage_count}x
                                  </span>
                                )}
                              </div>
                              {sol.symptom_summary && (
                                <p className="text-[12px] text-slate-500 mt-0.5">
                                  {sol.symptom_summary}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleToggleApproved(sol)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                                  sol.auto_approved
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                                title="Controla si esta guía puede enviarse sola en Modo Automático"
                              >
                                {sol.auto_approved ? 'Aprobada Auto' : 'Solo Copiloto'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingSol({
                                    id: sol.id,
                                    title: sol.title,
                                    category: sol.category || 'General',
                                    symptom_summary: sol.symptom_summary || '',
                                    symptom_keywords: (sol.symptom_keywords || []).join(', '),
                                    answer_text: sol.answer_text,
                                    media_items: sol.media_items || [],
                                    auto_approved: sol.auto_approved,
                                  })
                                }
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                                title="Editar"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSolution(sol)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Eliminar"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-[12.5px] text-slate-700 bg-slate-50/70 rounded-lg px-3 py-2 whitespace-pre-line line-clamp-3">
                            {sol.answer_text}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* ── TAB 3: ALARMA Y ESCALAMIENTO ── */}
          {activeTab === 'alarm' && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 text-[12.5px] text-slate-600 leading-relaxed">
                Cuando un cliente reporte un <strong className="text-slate-900">problema nuevo, confuso, captura desconocida o muestre molestia</strong>, la IA guarda silencio total, coloca el chat arriba con la etiqueta roja <strong className="text-rose-700">Requiere Técnico</strong> y enciende esta alarma hasta que un técnico pulse <strong className="text-slate-900">“Tomar caso”</strong>.
              </div>

              {/* Sound Settings */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-semibold text-slate-900">
                      Sonido de alerta en pantalla
                    </p>
                    <p className="text-[12px] text-slate-500">
                      Tono distintivo tipo despacho para que ningún caso urgente pase desapercibido.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleTestAlarm}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border transition ${
                        testingSound
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{testingSound ? 'Sonando...' : 'Probar sonido'}</span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.alarm_sound_enabled}
                      onClick={() =>
                        setDraft((p) => ({ ...p, alarm_sound_enabled: !p.alarm_sound_enabled }))
                      }
                      className={`w-10 h-6 rounded-full transition relative ${
                        draft.alarm_sound_enabled ? 'bg-[#0F2442]' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`w-4.5 h-4.5 bg-white rounded-full shadow-xs absolute top-[3px] transition-all ${
                          draft.alarm_sound_enabled ? 'left-[19px]' : 'left-[3px]'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {draft.alarm_sound_enabled && (
                  <div className="pt-3 border-t border-slate-100 max-w-xs">
                    <label className="block text-[12px] text-slate-600 mb-1.5">
                      Repetir el sonido si nadie toma el caso cada
                    </label>
                    <div className="relative">
                      <select
                        value={draft.alarm_repeat_minutes}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            alarm_repeat_minutes: Number(e.target.value),
                          }))
                        }
                        className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3.5 py-2 pr-9 text-[13px] text-slate-800 focus:outline-none focus:border-[#0F2442]"
                      >
                        <option value={1}>Cada 1 minuto</option>
                        <option value={2}>Cada 2 minutos (Recomendado)</option>
                        <option value={5}>Cada 5 minutos</option>
                        <option value={10}>Cada 10 minutos</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                )}
              </div>

              {/* Dynamic Per-Company WhatsApp SLA Escalation */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[13.5px] font-semibold text-slate-900">
                      Aviso por WhatsApp si nadie toma el caso (SLA)
                    </p>
                    <p className="text-[12px] text-slate-500">
                      Elige a qué técnicos o supervisores avisar por WhatsApp si el caso sigue pendiente.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-44 shrink-0">
                    <select
                      value={draft.sla_minutes}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, sla_minutes: Number(e.target.value) }))
                      }
                      className="w-full appearance-none bg-white border border-slate-200 rounded-xl px-3 py-2 pr-8 text-[12.5px] text-slate-800 focus:outline-none focus:border-[#0F2442]"
                    >
                      <option value={5}>Avisar a los 5 min</option>
                      <option value={10}>Avisar a los 10 min</option>
                      <option value={15}>Avisar a los 15 min</option>
                      <option value={30}>Avisar a los 30 min</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {sortedTeam.map((m) => {
                    const checked = draft.sla_notify_user_ids.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleSlaUser(m.id)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition ${
                          checked
                            ? 'bg-slate-50 border-[#0F2442]/45 text-slate-900'
                            : m.hasPhone
                            ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50/70'
                            : 'bg-slate-50/50 border-slate-200/70 text-slate-400 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              checked
                                ? 'bg-[#0F2442] border-[#0F2442] text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-medium truncate">
                              {m.full_name}
                              {m.duplicateName && m.email ? (
                                <span className="text-[11px] font-normal text-slate-400"> · {m.email}</span>
                              ) : null}
                            </p>
                            <p className={`text-[11px] truncate ${m.hasPhone ? 'text-emerald-700' : 'text-slate-400'}`}>
                              {m.hasPhone ? m.phone : m.email ? `Sin WhatsApp · ${m.email}` : 'Sin WhatsApp en Perfil'}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {draft.sla_notify_user_ids.length === 0 && (
                  <p className="text-[11.5px] text-slate-500">
                    Si no seleccionas a nadie, el sistema avisará automáticamente a los Administradores activos que tengan teléfono registrado.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer (visible on Mode & Alarm tabs, or on Solutions tab whenever unsaved config exists) */}
        {(activeTab !== 'solutions' || (hasUnsavedConfig && !editingSol)) && (
          <div className="px-6 py-3.5 border-t border-slate-200/80 bg-slate-50/60 flex items-center justify-between gap-3">
            <span className="text-[12px] text-slate-500">
              {hasUnsavedConfig ? 'Tienes cambios sin guardar.' : 'Todo sincronizado.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-[13px] font-medium text-slate-600 hover:bg-slate-200/60 transition"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={savingConfig || !hasUnsavedConfig}
                onClick={handleSaveConfig}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[#0F2442] hover:bg-[#16325b] text-white disabled:opacity-45 transition"
              >
                {savingConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Guardar cambios</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
