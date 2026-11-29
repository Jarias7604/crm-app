import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowLeft,
    Bell,
    Calendar,
    Check,
    Clock,
    ExternalLink,
    FileSpreadsheet,
    Loader2,
    MessageSquare,
    Pause,
    Play,
    Plus,
    RefreshCw,
    Save,
    Send,
    Sparkles,
    Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../auth/AuthProvider';
import { AiUsageCostCard } from '../../components/AiUsageCostCard';
import { Button } from '../../components/ui/Button';
import {
    buildDefaultQualifierConfig,
    leadQualifierService,
    type LeadDemoRoutingRule,
    type PendingSheetLead,
    type ProductOption,
    type TeamMemberOption,
} from '../../services/leadQualifierService';
import type {
    LeadQualifierConfig as QualifierConfigType,
    LeadQualifierSession,
    PainPlaybook,
} from '../../utils/leadQualifierDefaults';
import {
    DEFAULT_FOLLOWUP_PROMPT,
    normalizeFollowupDelays,
    renderFirstTouchMessage,
} from '../../utils/leadQualifierDefaults';

type ConfigTab = 'overview' | 'followups' | 'messages' | 'routing' | 'sessions';
type MessagesSubTab = 'prompts' | 'handoff' | 'playbooks';

function getZonedDateKey(isoOrDate: string | Date, timeZone: string): string {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: timeZone || 'America/El_Salvador',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate);
    } catch {
        const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
        return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    }
}

function formatSheetLeadTime(iso: string, timeZone: string, todayKey: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const tz = timeZone || 'America/El_Salvador';
    const key = getZonedDateKey(d, tz);
    try {
        const timeStr = new Intl.DateTimeFormat('es-SV', {
            timeZone: tz,
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        }).format(d);
        if (key === todayKey) return `Hoy · ${timeStr}`;
        const dateStr = new Intl.DateTimeFormat('es-SV', {
            timeZone: tz,
            day: '2-digit',
            month: 'short',
        }).format(d);
        return `${dateStr} · ${timeStr}`;
    } catch {
        return key === todayKey ? 'Hoy' : key;
    }
}

function extractSheetPainLabel(lead: PendingSheetLead): string {
    const fields = lead.raw_meta_payload?.fields;
    if (!fields || typeof fields !== 'object') return '';
    for (const [k, v] of Object.entries(fields)) {
        const nk = k
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toUpperCase()
            .replace(/\s+/g, ' ')
            .trim();
        if (nk.includes('PUNTO DE MEJORA') || nk.includes('AREA DE MEJORA') || nk === 'NECESIDAD') {
            const val = String(v ?? '').trim();
            if (val && val !== '—' && val !== '-') return val;
        }
    }
    return '';
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
    draft_pending: { label: 'Borrador pendiente', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    active: { label: 'Seguimiento activo', cls: 'bg-[#EEF2FF] text-[#1D4ED8] border-[#C7D2FE]' },
    paused: { label: 'Pausada', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
    handed_off: { label: 'En asesor', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
    demo_booked: { label: 'Demo agendada', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    human_takeover: { label: 'Atendido por equipo', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
    closed: { label: 'Cerrada', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
    closed_discarded: { label: 'Descartada / Erróneo', cls: 'bg-rose-50 text-rose-600 border-rose-200' },
    max_turns: { label: 'Tope turnos · Asesor', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
};

export default function LeadQualifierConfig() {
    const { profile, simulatedCompanyId } = useAuth();
    const companyId = simulatedCompanyId || profile?.company_id || '';

    const [activeTab, setActiveTab] = useState<ConfigTab>('overview');
    const [messagesSubTab, setMessagesSubTab] = useState<MessagesSubTab>('prompts');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [config, setConfig] = useState<QualifierConfigType | null>(null);
    const [savedConfigIsEnabled, setSavedConfigIsEnabled] = useState(false);
    const [rules, setRules] = useState<LeadDemoRoutingRule[]>([]);
    const [sessions, setSessions] = useState<LeadQualifierSession[]>([]);
    const [pendingSheetLeads, setPendingSheetLeads] = useState<PendingSheetLead[]>([]);
    const [selectedSheetLeadIds, setSelectedSheetLeadIds] = useState<string[]>([]);
    const [sheetDateFilter, setSheetDateFilter] = useState<'today' | '7d' | 'all'>('today');
    const [enrollingBatch, setEnrollingBatch] = useState(false);
    const filterInitializedRef = React.useRef(false);
    const [team, setTeam] = useState<TeamMemberOption[]>([]);
    const [products, setProducts] = useState<ProductOption[]>([]);

    const [editingRule, setEditingRule] = useState<Partial<LeadDemoRoutingRule> | null>(null);
    const [savingRule, setSavingRule] = useState(false);

    const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
    const [sendingDraftId, setSendingDraftId] = useState<string | null>(null);

    const [testAdvisorId, setTestAdvisorId] = useState<string>('');
    const [sendingTestWa, setSendingTestWa] = useState(false);
    const [runningSla, setRunningSla] = useState(false);

    const [simName, setSimName] = useState('Evany Susana Ortiz');
    const [simCompany, setSimCompany] = useState('Susana Calvo Salón');
    const [simPain, setSimPain] = useState('Inventarios y productos');
    const [simVolume] = useState('2,000 - 5,000');
    const [simUrgency] = useState('Lo antes posible');
    const [simTimeMode, setSimTimeMode] = useState<'day' | 'night'>('night');
    const [simIncoming, setSimIncoming] = useState('');
    const [simHistory, setSimHistory] = useState<string[]>([]);
    const [simOfferedSlots, setSimOfferedSlots] = useState<any[]>([]);
    const [simResult, setSimResult] = useState<any | null>(null);
    const [simRunning, setSimRunning] = useState(false);

    const [fuSimAttempt, setFuSimAttempt] = useState<number>(1);
    const [fuSimScenario, setFuSimScenario] = useState<'offer_slots' | 'first_touch_sent'>('offer_slots');
    const [fuSimLoading, setFuSimLoading] = useState(false);
    const [fuSimResult, setFuSimResult] = useState<{
        attempt_number: number;
        within_business_hours: boolean;
        will_send_now: boolean;
        reply: string;
        offers_slots: boolean;
        offered_slots: any[];
        summary: string;
        tokens: number;
        estimated_cost_usd: number;
    } | null>(null);
    const [fuSweepLoading, setFuSweepLoading] = useState(false);
    const [fuSweepResult, setFuSweepResult] = useState<{
        dry_run: boolean;
        checked: number;
        due: number;
        sent: number;
        escalated: number;
        skipped: number;
        preview?: Array<{ lead_id: string; lead_name: string; next_attempt: number; hours_silent: number }>;
    } | null>(null);

    const loadAll = useCallback(async () => {
        if (!companyId) return;
        setLoading(true);
        try {
            const [cfg, rls, sess, tm, pr] = await Promise.all([
                leadQualifierService.getConfig(companyId),
                leadQualifierService.getRoutingRules(companyId),
                leadQualifierService.getSessions(companyId),
                leadQualifierService.getTeamMembers(companyId),
                leadQualifierService.getProducts(companyId),
            ]);
            setConfig(cfg);
            setSavedConfigIsEnabled(Boolean(cfg.is_enabled));
            setRules(rls);
            setSessions(sess);
            setTeam(tm);
            setProducts(pr);

            const pending = await leadQualifierService.getPendingSheetLeads(
                companyId,
                sess.map((s) => s.lead_id),
            );
            setPendingSheetLeads(pending);
            setSelectedSheetLeadIds((prev) => prev.filter((id) => pending.some((p) => p.id === id)));

            if (!filterInitializedRef.current) {
                filterInitializedRef.current = true;
                const tz = cfg.timezone || 'America/El_Salvador';
                const todayK = getZonedDateKey(new Date(), tz);
                const sevenDaysAgoMs = Date.now() - 7 * 86_400_000;
                const todayCnt = pending.filter((p) => getZonedDateKey(p.created_at, tz) === todayK).length;
                const weekCnt = pending.filter((p) => new Date(p.created_at).getTime() >= sevenDaysAgoMs).length;
                setSheetDateFilter(todayCnt > 0 ? 'today' : weekCnt > 0 ? '7d' : 'all');
            }

            if (!testAdvisorId && tm.length > 0) {
                const withPhone = tm.find((m) => m.phone) || tm[0];
                setTestAdvisorId(withPhone.id);
            }
            const nextEdits: Record<string, string> = {};
            for (const s of sess) {
                if (s.last_ai_draft || s.first_message_draft) {
                    nextEdits[s.lead_id] = s.last_ai_draft || s.first_message_draft || '';
                }
            }
            setDraftEdits(nextEdits);
        } catch (err: any) {
            toast.error(err?.message || 'Error al cargar configuración comercial');
        } finally {
            setLoading(false);
        }
    }, [companyId, testAdvisorId]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const handleSaveConfig = async () => {
        if (!companyId || !config) return;
        setSaving(true);
        try {
            const saved = await leadQualifierService.saveConfig(companyId, profile?.id, config);
            setConfig(saved);
            setSavedConfigIsEnabled(Boolean(saved.is_enabled));
            toast.success(
                saved.is_enabled
                    ? `Configuración guardada (${saved.mode === 'draft' ? 'Borrador manual' : 'Automático 24/7'})`
                    : 'Configuración guardada (Motor en pausa)',
            );
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo guardar la configuración');
        } finally {
            setSaving(false);
        }
    };

    const handleToggleSource = (src: string) => {
        if (!config) return;
        const set = new Set(config.allowed_sources);
        if (set.has(src)) {
            if (set.size > 1) set.delete(src);
        } else {
            set.add(src);
        }
        setConfig({ ...config, allowed_sources: [...set] });
    };

    const handleUpdatePlaybook = (idx: number, patch: Partial<PainPlaybook>) => {
        if (!config) return;
        const next = config.pain_playbooks.map((pb, i) => (i === idx ? { ...pb, ...patch } : pb));
        setConfig({ ...config, pain_playbooks: next });
    };

    const handleAddPlaybook = () => {
        if (!config) return;
        const id = `custom_${Date.now()}`;
        const fresh: PainPlaybook = {
            id,
            label: 'Nuevo argumento comercial',
            product_hint: 'ERP',
            keywords: ['nueva palabra clave'],
            strong_modules: 'Módulos clave que resuelven este punto',
            value_proposition: 'Explica el beneficio tangible en 2 líneas.',
            qualifying_question: '¿Pregunta breve para avanzar a demo?',
            is_active: true,
        };
        setConfig({ ...config, pain_playbooks: [...config.pain_playbooks, fresh] });
    };

    const handleDeletePlaybook = (idx: number) => {
        if (!config) return;
        if (config.pain_playbooks.length <= 1) {
            toast.error('Debes conservar al menos un argumento activo');
            return;
        }
        setConfig({
            ...config,
            pain_playbooks: config.pain_playbooks.filter((_, i) => i !== idx),
        });
    };

    const handleSaveRule = async () => {
        if (!companyId || !editingRule?.name?.trim()) {
            toast.error('Escribe un nombre para la regla');
            return;
        }
        if (!editingRule.assignee_user_ids || editingRule.assignee_user_ids.length === 0) {
            toast.error('Selecciona al menos un asesor responsable');
            return;
        }
        setSavingRule(true);
        try {
            await leadQualifierService.upsertRoutingRule(companyId, editingRule as any);
            setEditingRule(null);
            const rls = await leadQualifierService.getRoutingRules(companyId);
            setRules(rls);
            toast.success('Regla de asignación guardada');
        } catch (err: any) {
            toast.error(err?.message || 'Error al guardar regla');
        } finally {
            setSavingRule(false);
        }
    };

    const handleDeleteRule = async (ruleId: string) => {
        try {
            await leadQualifierService.deleteRoutingRule(ruleId);
            setRules((prev) => prev.filter((r) => r.id !== ruleId));
            toast.success('Regla eliminada');
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo eliminar la regla');
        }
    };

    const handleApproveDraft = async (sess: LeadQualifierSession) => {
        if (!companyId) return;
        const msg = (draftEdits[sess.lead_id] || sess.last_ai_draft || sess.first_message_draft || '').trim();
        if (!msg) {
            toast.error('El mensaje no puede estar vacío');
            return;
        }
        setSendingDraftId(sess.lead_id);
        try {
            await leadQualifierService.approveAndSendDraft(companyId, sess.lead_id, msg);
            toast.success(`WhatsApp encolado para ${sess.leads?.name || 'el prospecto'}`);
            const fresh = await leadQualifierService.getSessions(companyId);
            setSessions(fresh);
        } catch (err: any) {
            toast.error(err?.message || 'Error al aprobar y enviar borrador');
        } finally {
            setSendingDraftId(null);
        }
    };

    const handleToggleSessionPause = async (sess: LeadQualifierSession) => {
        const nextStatus = sess.status === 'active' ? 'paused' : 'active';
        try {
            await leadQualifierService.updateSessionStatus(sess.id, nextStatus);
            setSessions((prev) => prev.map((s) => (s.id === sess.id ? { ...s, status: nextStatus } : s)));
            toast.success(nextStatus === 'paused' ? 'Seguimiento pausado para este prospecto' : 'Seguimiento reactivado');
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo actualizar estado');
        }
    };

    const handleSendTestAdvisorAlert = async () => {
        if (!companyId || !testAdvisorId) {
            toast.error('Selecciona un asesor primero');
            return;
        }
        setSendingTestWa(true);
        try {
            const res = await leadQualifierService.sendTestAdvisorAlert(companyId, testAdvisorId);
            toast.success(`Alerta de prueba encolada por WhatsApp para ${res.to_name || 'el asesor'} (${res.to_phone})`);
        } catch (err: any) {
            toast.error(err?.message || 'Error enviando WhatsApp de prueba');
        } finally {
            setSendingTestWa(false);
        }
    };

    const handleRunSlaCheck = async () => {
        if (!companyId) return;
        setRunningSla(true);
        try {
            const res = await leadQualifierService.checkSlaEscalations(companyId);
            toast.success(`Revisión SLA completada: ${res.checked || 0} evaluadas, ${res.escalated || 0} escaladas`);
            const fresh = await leadQualifierService.getSessions(companyId);
            setSessions(fresh);
        } catch (err: any) {
            toast.error(err?.message || 'Error al revisar SLA');
        } finally {
            setRunningSla(false);
        }
    };

    const handleRunSimulation = async (overrideMsg?: string) => {
        if (!companyId) return;
        setSimRunning(true);
        const msg = overrideMsg !== undefined ? overrideMsg : simIncoming;
        const simIso = simTimeMode === 'day' ? '2026-11-23T16:00:00Z' : '2026-11-24T04:00:00Z';
        try {
            const res = await leadQualifierService.simulateConversation(companyId, {
                lead_name: simName,
                company_name: simCompany,
                pain_text: simPain,
                volume_text: simVolume,
                urgency_text: simUrgency,
                role_title: 'Gerente / Propietario',
                incoming_message: msg,
                simulated_iso: simIso,
                history: simHistory,
                offered_slots: simOfferedSlots,
            });
            const sim = res.simulation;
            setSimResult(sim);
            if (Array.isArray(sim?.offered_slots) && sim.offered_slots.length > 0) {
                setSimOfferedSlots(sim.offered_slots);
            }
            if (sim?.reply) {
                setSimHistory((prev) => [
                    ...prev,
                    ...(msg ? [`Prospecto: ${msg}`] : []),
                    `Respuesta: ${sim.reply}`,
                ]);
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error al ejecutar simulación');
        } finally {
            setSimRunning(false);
        }
    };

    const firstTouchPreview = useMemo(() => {
        if (!config) return '';
        const pb = config.pain_playbooks.find((p) => p.is_active) || config.pain_playbooks[0] || null;
        return renderFirstTouchMessage(config.first_touch_template, pb, {
            name: 'Carlos Mendoza',
            companyName: 'Distribuidora Centro S.A.',
            painText: pb?.label || 'Inventarios y productos',
        });
    }, [config]);

    const pendingDraftsCount = useMemo(
        () => sessions.filter((s) => s.status === 'draft_pending').length,
        [sessions],
    );

    const demosBookedCount = useMemo(
        () => sessions.filter((s) => s.status === 'demo_booked').length,
        [sessions],
    );

    const followupStats = useMemo(() => {
        const activeSilent = sessions.filter((s) => s.status === 'active' && !s.followup_exhausted_at).length;
        const sentTotal = sessions.reduce((acc, s) => acc + Math.max(0, Number(s.followup_count) || 0), 0);
        const recovered = sessions.filter((s) => Boolean(s.recovered_after_followup)).length;
        const exhausted = sessions.filter((s) => Boolean(s.followup_exhausted_at)).length;
        return { activeSilent, sentTotal, recovered, exhausted };
    }, [sessions]);

    const handleSimulateFollowup = async () => {
        if (!companyId || !config) return;
        setFuSimLoading(true);
        try {
            const res = await leadQualifierService.simulateFollowup(companyId, {
                attempt_number: fuSimAttempt,
                lead_name: 'Frank Castellanos',
                company_name: 'Distribuidora Castellanos',
                pain_text: 'Compra, venta, facturación e inventario',
                last_ai_action: fuSimScenario,
                followup_prompt_override: config.followup_prompt,
            });
            setFuSimResult(res.simulation);
        } catch (err: any) {
            toast.error(err?.message || 'Error al simular seguimiento');
        } finally {
            setFuSimLoading(false);
        }
    };

    const handleRunFollowupSweep = async (dryRun: boolean) => {
        if (!companyId) return;
        setFuSweepLoading(true);
        try {
            const res = await leadQualifierService.runSilentFollowups(companyId, dryRun);
            setFuSweepResult(res);
            if (dryRun) {
                toast.success(`Vista previa: ${res.due} lead(s) en silencio listos para seguimiento.`);
            } else {
                toast.success(
                    `Barrido ejecutado: ${res.sent} seguimiento(s) enviados, ${res.escalated} escalados al asesor.`,
                );
                await loadAll();
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error al ejecutar barrido de seguimientos');
        } finally {
            setFuSweepLoading(false);
        }
    };

    const activeTz = config?.timezone || 'America/El_Salvador';
    const todayDateKey = useMemo(() => getZonedDateKey(new Date(), activeTz), [activeTz]);
    const sheetCounts = useMemo(() => {
        const weekAgoMs = Date.now() - 7 * 86_400_000;
        const today = pendingSheetLeads.filter((l) => getZonedDateKey(l.created_at, activeTz) === todayDateKey);
        const week = pendingSheetLeads.filter((l) => new Date(l.created_at).getTime() >= weekAgoMs);
        return { today, week, all: pendingSheetLeads };
    }, [pendingSheetLeads, activeTz, todayDateKey]);

    const filteredSheetLeads = useMemo(() => {
        if (sheetDateFilter === 'today') return sheetCounts.today;
        if (sheetDateFilter === '7d') return sheetCounts.week;
        return sheetCounts.all;
    }, [sheetDateFilter, sheetCounts]);

    const selectableFilteredIds = useMemo(
        () => filteredSheetLeads.filter((l) => Boolean(l.phone && l.phone.trim())).map((l) => l.id),
        [filteredSheetLeads],
    );

    const handleToggleSelectSheetLead = (leadId: string) => {
        setSelectedSheetLeadIds((prev) =>
            prev.includes(leadId) ? prev.filter((id) => id !== leadId) : [...prev, leadId],
        );
    };

    const handleSelectAllFilteredSheetLeads = () => {
        if (selectableFilteredIds.length === 0) return;
        const allSelected = selectableFilteredIds.every((id) => selectedSheetLeadIds.includes(id));
        if (allSelected) {
            setSelectedSheetLeadIds((prev) => prev.filter((id) => !selectableFilteredIds.includes(id)));
        } else {
            setSelectedSheetLeadIds((prev) => [...new Set([...prev, ...selectableFilteredIds])]);
        }
    };

    const handleEnrollSelectedSheetLeads = async () => {
        if (!companyId || selectedSheetLeadIds.length === 0) return;
        setEnrollingBatch(true);
        try {
            const res = await leadQualifierService.enrollBatchLeads(companyId, selectedSheetLeadIds);
            setSelectedSheetLeadIds([]);
            await loadAll();
            if (res.enrolled_count === 0) {
                toast.error('Ninguno de los leads seleccionados pudo activarse (sin teléfono válido o ya inscritos).');
            } else if (res.mode === 'auto') {
                toast.success(`Atención activada para ${res.enrolled_count} lead(s) en Chats WhatsApp`);
            } else {
                toast.success(`${res.enrolled_count} borrador(es) preparados para aprobación`);
            }
        } catch (err: any) {
            toast.error(err?.message || 'Error al activar leads de Google Sheets');
        } finally {
            setEnrollingBatch(false);
        }
    };

    const activePlaybooksCount = useMemo(
        () => (config?.pain_playbooks || []).filter((p) => p.is_active !== false).length,
        [config],
    );

    const delaysList = useMemo(
        () =>
            config
                ? normalizeFollowupDelays(config.followup_delays_hours, config.followup_max_attempts)
                : [3, 24, 48],
        [config],
    );

    const nextRecommendedStep = useMemo(() => {
        if (!config) return { tab: 'overview' as ConfigTab, text: '' };
        if (rules.length === 0) {
            return {
                tab: 'routing' as ConfigTab,
                text: 'Siguiente paso recomendado: asigna al menos un asesor responsable en Asesores y agenda.',
            };
        }
        if (!config.is_enabled) {
            return {
                tab: 'overview' as ConfigTab,
                text: 'Siguiente paso recomendado: activa el motor arriba y guarda cambios para atender prospectos.',
            };
        }
        if (config.mode === 'auto' && !config.followup_enabled) {
            return {
                tab: 'followups' as ConfigTab,
                text: 'Siguiente paso recomendado: activa Seguimiento automático para rescatar chats en silencio.',
            };
        }
        if (pendingDraftsCount > 0) {
            return {
                tab: 'sessions' as ConfigTab,
                text: `Tienes ${pendingDraftsCount} borrador(es) listos para aprobar en Cola y simulador.`,
            };
        }
        return {
            tab: 'sessions' as ConfigTab,
            text: `Operación lista: ${followupStats.activeSilent} chat(s) bajo seguimiento y ${demosBookedCount} demo(s) agendada(s).`,
        };
    }, [config, rules.length, pendingDraftsCount, followupStats.activeSilent, demosBookedCount]);

    if (loading || !config) {
        return (
            <div className="p-8 flex items-center justify-center min-h-[420px]">
                <div className="flex items-center gap-3 text-slate-500 text-sm font-medium">
                    <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8]" />
                    <span>Cargando configuración comercial…</span>
                </div>
            </div>
        );
    }

    const tabs: Array<{
        id: ConfigTab;
        label: string;
        dot?: 'green' | 'amber';
        badge?: number;
    }> = [
        { id: 'overview', label: 'Resumen y operación' },
        {
            id: 'followups',
            label: 'Seguimiento automático',
            dot: config.followup_enabled ? 'green' : undefined,
        },
        { id: 'messages', label: 'Mensajes y argumentos' },
        {
            id: 'routing',
            label: 'Asesores y agenda',
            dot: rules.length === 0 ? 'amber' : undefined,
        },
        {
            id: 'sessions',
            label: 'Cola y simulador',
            badge: pendingDraftsCount > 0 ? pendingDraftsCount : undefined,
        },
    ];

    const roadmapSteps = [
        {
            id: 'overview' as ConfigTab,
            title: '1. Operación y horario',
            detail: config.is_enabled
                ? `${config.mode === 'auto' ? 'Automático 24/7' : 'Borrador manual'} · ${config.business_hours.start}–${config.business_hours.end}`
                : 'En pausa · Activar arriba para iniciar',
            status: config.is_enabled ? ('ok' as const) : ('pending' as const),
        },
        {
            id: 'messages' as ConfigTab,
            title: '2. Mensajes y argumentos',
            detail: `${activePlaybooksCount} argumento(s) activos según dolor`,
            status: activePlaybooksCount > 0 ? ('ok' as const) : ('pending' as const),
        },
        {
            id: 'followups' as ConfigTab,
            title: '3. Seguimiento anti-silencio',
            detail: config.followup_enabled
                ? `Activo cada ${delaysList.join('h · ')}h`
                : 'Pausado · Activar para evitar chats fríos',
            status: config.followup_enabled ? ('active' as const) : ('pending' as const),
        },
        {
            id: 'routing' as ConfigTab,
            title: '4. Asesores y calendario',
            detail:
                rules.length > 0
                    ? `${rules.length} regla(s) de asignación configurada(s)`
                    : 'Pendiente: define quién atiende las demos',
            status: rules.length > 0 ? ('ok' as const) : ('warn' as const),
        },
        {
            id: 'sessions' as ConfigTab,
            title: '5. Cola Sheets y simulación',
            detail: `${pendingSheetLeads.length} pendiente(s) · ${sessions.length} conversación(es)`,
            status: pendingDraftsCount > 0 ? ('warn' as const) : ('ok' as const),
        },
    ];

    return (
        <div className="px-4 sm:px-7 py-5 max-w-7xl mx-auto space-y-5">
            {/* Clean Executive Header (no enclosing box) */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Link to="/leads" className="inline-flex items-center gap-1 hover:text-[#1D4ED8] font-medium transition">
                            <ArrowLeft className="w-3.5 h-3.5" /> Prospectos
                        </Link>
                        <span>/</span>
                        <span className="text-slate-700 font-medium">Calificador comercial</span>
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">Calificador comercial</h1>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => setConfig({ ...config, is_enabled: !config.is_enabled })}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition"
                    >
                        <span
                            className={`w-2 h-2 rounded-full ${
                                config.is_enabled ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                        />
                        <span>Motor: {config.is_enabled ? 'Activo' : 'Pausado'}</span>
                    </button>

                    <Link
                        to="/support/chat"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
                    >
                        <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                        Chats WhatsApp
                    </Link>

                    <Button
                        type="button"
                        onClick={handleSaveConfig}
                        disabled={saving}
                        className="bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold px-4 h-9 rounded-xl shadow-xs"
                    >
                        {saving ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                            <Save className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        Guardar cambios
                    </Button>
                </div>
            </div>

            {/* Clean Underline Navigation Tabs */}
            <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
                {tabs.map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`pb-3 text-sm font-medium whitespace-nowrap border-b-2 transition inline-flex items-center gap-2 ${
                                active
                                    ? 'border-[#1D4ED8] text-slate-900 font-semibold'
                                    : 'border-transparent text-slate-500 hover:text-slate-800'
                            }`}
                        >
                            <span>{tab.label}</span>
                            {tab.dot && (
                                <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                        tab.dot === 'green' ? 'bg-emerald-500' : 'bg-amber-500'
                                    }`}
                                />
                            )}
                            {tab.badge !== undefined && (
                                <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                    {tab.badge}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Unified Executive Hero Band (matches Rendimiento comercial) */}
            <AiUsageCostCard
                companyId={companyId}
                budgetUsd={config.ai_monthly_budget_usd}
                variant="hero"
                opsMetrics={{
                    activeSilent: followupStats.activeSilent,
                    sentFollowups: followupStats.sentTotal,
                    demosBooked: demosBookedCount,
                    recovered: followupStats.recovered,
                }}
            />

            {/* Quiet Operational Mode Strip (only when paused or manual draft mode) */}
            {(!config.is_enabled || config.mode === 'draft') && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span>
                        <strong className="text-slate-800">
                            {!config.is_enabled ? 'Motor en pausa:' : 'Modo borrador manual:'}
                        </strong>{' '}
                        {!config.is_enabled
                            ? 'no se enviarán mensajes automáticos a nuevos prospectos hasta activar el motor arriba y guardar.'
                            : 'cada mensaje inicial se prepara en Cola y simulador para aprobación manual antes del envío.'}
                    </span>
                    {!config.is_enabled ? (
                        <button
                            type="button"
                            onClick={() => setConfig({ ...config, is_enabled: true })}
                            className="font-semibold text-[#1D4ED8] hover:underline"
                        >
                            Activar motor
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setActiveTab('sessions')}
                            className="font-semibold text-[#1D4ED8] hover:underline"
                        >
                            Ir a Cola ({pendingDraftsCount})
                        </button>
                    )}
                </div>
            )}

            {/* TAB 1: RESUMEN Y OPERACIÓN */}
            {activeTab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left: Operación y Horario */}
                    <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Operación y horario</h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Define cómo responde el sistema y en qué jornada agenda citas por Google Meet.
                                </p>
                            </div>

                            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
                                <button
                                    type="button"
                                    onClick={() => setConfig({ ...config, mode: 'draft' })}
                                    className={`px-3 py-1.5 rounded-lg font-medium transition ${
                                        config.mode === 'draft'
                                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    Borrador manual
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfig({ ...config, mode: 'auto' })}
                                    className={`px-3 py-1.5 rounded-lg font-medium transition ${
                                        config.mode === 'auto'
                                            ? 'bg-[#EEF2FF] text-[#1D4ED8] font-semibold'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    Automático 24/7
                                </button>
                            </div>
                        </div>

                        <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3 cursor-pointer">
                            <div>
                                <p className="text-xs font-semibold text-slate-900">Atender prospectos 24/7 por WhatsApp</p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                    Responde al instante aunque escriban de noche y ofrece demos únicamente dentro del horario laboral real.
                                </p>
                            </div>
                            <input
                                type="checkbox"
                                checked={config.response_24_7}
                                onChange={(e) => setConfig({ ...config, response_24_7: e.target.checked })}
                                className="w-4 h-4 accent-[#1D4ED8] mt-0.5 shrink-0"
                            />
                        </label>

                        <div className="space-y-3 pt-1 border-t border-slate-100">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-700">Jornada habilitada para Demos</span>
                                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(config.business_hours.sat_enabled)}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                business_hours: {
                                                    ...config.business_hours,
                                                    sat_enabled: e.target.checked,
                                                },
                                            })
                                        }
                                        className="accent-[#1D4ED8]"
                                    />
                                    Incluir sábados
                                </label>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">L–V Inicio</label>
                                    <input
                                        type="time"
                                        value={config.business_hours.start}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                business_hours: { ...config.business_hours, start: e.target.value },
                                            })
                                        }
                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">L–V Fin</label>
                                    <input
                                        type="time"
                                        value={config.business_hours.end}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                business_hours: { ...config.business_hours, end: e.target.value },
                                            })
                                        }
                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">Sáb Inicio</label>
                                    <input
                                        type="time"
                                        value={config.business_hours.sat_start || '08:00'}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                business_hours: { ...config.business_hours, sat_start: e.target.value },
                                            })
                                        }
                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">Sáb Fin</label>
                                    <input
                                        type="time"
                                        value={config.business_hours.sat_end || '12:00'}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                business_hours: { ...config.business_hours, sat_end: e.target.value },
                                            })
                                        }
                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                            <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Duración demo (min)</label>
                                <input
                                    type="number"
                                    min={15}
                                    max={120}
                                    value={config.demo_duration_minutes}
                                    onChange={(e) =>
                                        setConfig({ ...config, demo_duration_minutes: Number(e.target.value) || 30 })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Margen entre citas (min)</label>
                                <input
                                    type="number"
                                    min={0}
                                    max={60}
                                    value={config.demo_buffer_minutes}
                                    onChange={(e) =>
                                        setConfig({ ...config, demo_buffer_minutes: Number(e.target.value) || 15 })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Presupuesto OpenAI / mes (USD)</label>
                                <input
                                    type="number"
                                    min={1}
                                    max={5000}
                                    step={1}
                                    value={config.ai_monthly_budget_usd}
                                    onChange={(e) =>
                                        setConfig({
                                            ...config,
                                            ai_monthly_budget_usd: Math.max(1, Number(e.target.value) || 20),
                                        })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                    Máx. respuestas automáticas antes de asesor
                                </label>
                                <input
                                    type="number"
                                    min={2}
                                    max={20}
                                    value={config.max_ai_turns}
                                    onChange={(e) => setConfig({ ...config, max_ai_turns: Number(e.target.value) || 6 })}
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] text-slate-500 mb-1">Zona horaria</label>
                                <input
                                    type="text"
                                    value={config.timezone}
                                    onChange={(e) => setConfig({ ...config, timezone: e.target.value })}
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800"
                                />
                            </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-700">Orígenes atendidos</span>
                                <span className="text-[11px] text-slate-400">
                                    Grupos y soporte técnico quedan excluidos siempre
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {[
                                    { key: 'google_sheets', label: 'Google Sheets' },
                                    { key: 'facebook_ads', label: 'Meta Ads' },
                                    { key: 'all', label: 'Todos los orígenes' },
                                ].map((item) => {
                                    const checked = config.allowed_sources.includes(item.key);
                                    return (
                                        <button
                                            key={item.key}
                                            type="button"
                                            onClick={() => handleToggleSource(item.key)}
                                            className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition ${
                                                checked
                                                    ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#1D4ED8] font-semibold'
                                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                            }`}
                                        >
                                            <Check className={`w-3.5 h-3.5 ${checked ? 'opacity-100' : 'opacity-20'}`} />
                                            {item.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                            <button
                                type="button"
                                onClick={() => setConfig(buildDefaultQualifierConfig(companyId))}
                                className="font-medium text-slate-400 hover:text-slate-700 underline"
                            >
                                Restaurar valores sugeridos
                            </button>
                            <span className="text-slate-400">WhatsApp Evolution API · $0.00/mensaje</span>
                        </div>
                    </div>

                    {/* Right: Por dónde empezar · Flujo del prospecto */}
                    <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-5">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">Por dónde empezar</h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Revisa en orden de arriba a abajo que cada paso esté listo antes de operar.
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={() => setActiveTab(nextRecommendedStep.tab)}
                            className="w-full text-left rounded-xl border border-[#C7D2FE] bg-[#F4F7FC] px-3.5 py-2.5 text-xs text-slate-800 hover:bg-[#EBF0FB] transition"
                        >
                            {nextRecommendedStep.text}
                        </button>

                        <div className="relative space-y-1">
                            {roadmapSteps.map((step, idx) => {
                                const isLast = idx === roadmapSteps.length - 1;
                                const dotColor =
                                    step.status === 'ok'
                                        ? 'bg-emerald-500 border-emerald-500'
                                        : step.status === 'active'
                                        ? 'bg-[#1D4ED8] border-[#1D4ED8]'
                                        : step.status === 'warn'
                                        ? 'bg-amber-500 border-amber-500'
                                        : 'bg-white border-slate-300';
                                return (
                                    <button
                                        key={step.id}
                                        type="button"
                                        onClick={() => setActiveTab(step.id)}
                                        className="w-full text-left group relative flex items-start justify-between gap-3 py-2.5 px-2 rounded-xl hover:bg-slate-50 transition"
                                    >
                                        {!isLast && (
                                            <span
                                                className="absolute left-[13px] top-6 bottom-[-10px] w-px bg-slate-200"
                                                aria-hidden="true"
                                            />
                                        )}
                                        <div className="flex items-start gap-3 min-w-0">
                                            <span
                                                className={`mt-1 w-2.5 h-2.5 rounded-full border-2 shrink-0 relative z-10 ${dotColor}`}
                                            />
                                            <div className="min-w-0">
                                                <p className="text-xs font-semibold text-slate-900 group-hover:text-[#1D4ED8] transition">
                                                    {step.title}
                                                </p>
                                                <p className="text-[11px] text-slate-500 truncate">{step.detail}</p>
                                            </div>
                                        </div>
                                        <span className="text-[11px] font-medium text-slate-400 group-hover:text-[#1D4ED8] shrink-0 pt-0.5">
                                            Abrir
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-4">
                            <div>
                                <p className="text-[11px] text-slate-500">Escalados sin respuesta</p>
                                <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                                    {followupStats.exhausted}
                                </p>
                            </div>
                            <div className="border-l border-slate-100 pl-4">
                                <p className="text-[11px] text-slate-500">Tope mensual OpenAI</p>
                                <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                                    ${config.ai_monthly_budget_usd} USD
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 2: SEGUIMIENTO AUTOMÁTICO */}
            {activeTab === 'followups' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left: Controls, Cadence, & Trainable Prompt */}
                    <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100">
                        <div className="p-5 sm:p-6 space-y-4">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <h2 className="text-base font-bold text-slate-900">Seguimiento automático</h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Revisa chats en silencio cada 15 min y retoma la charla para agendar demo o detectar inicio inmediato.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setConfig({ ...config, followup_enabled: !config.followup_enabled })
                                    }
                                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shrink-0 transition"
                                >
                                    <span
                                        className={`w-2 h-2 rounded-full ${
                                            config.followup_enabled ? 'bg-emerald-500' : 'bg-slate-400'
                                        }`}
                                    />
                                    {config.followup_enabled ? 'Activo' : 'Pausado'}
                                </button>
                            </div>

                            <div className="space-y-2.5">
                                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={config.followup_only_business_hours}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                followup_only_business_hours: e.target.checked,
                                            })
                                        }
                                        className="accent-[#1D4ED8] mt-0.5"
                                    />
                                    <span>
                                        <strong>Solo en horario laboral ({config.business_hours.start}–{config.business_hours.end}):</strong> evita mensajes de noche o domingos.
                                    </span>
                                </label>

                                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={config.followup_escalate_on_exhausted}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                followup_escalate_on_exhausted: e.target.checked,
                                            })
                                        }
                                        className="accent-[#1D4ED8] mt-0.5"
                                    />
                                    <span>
                                        <strong>Alertar al asesor al agotar los toques:</strong> envía aviso por WhatsApp y CRM para llamada directa.
                                    </span>
                                </label>

                                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={config.followup_enforce_budget}
                                        onChange={(e) =>
                                            setConfig({
                                                ...config,
                                                followup_enforce_budget: e.target.checked,
                                            })
                                        }
                                        className="accent-[#1D4ED8] mt-0.5"
                                    />
                                    <span>
                                        <strong>Respetar tope mensual (${config.ai_monthly_budget_usd} USD):</strong> pausa envíos automáticos si se alcanza el límite de consumo.
                                    </span>
                                </label>
                            </div>

                            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
                                Se detiene automáticamente cuando el prospecto responde, cuando interviene un asesor humano, cuando agenda demo o si cambia a Cerrado, Cliente, Perdido o Erróneo.
                            </p>
                        </div>

                        <div className="p-5 sm:p-6 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-sm font-bold text-slate-900">Cadencia de toques</h3>
                                    <p className="text-xs text-slate-500">
                                        Horas de espera tras silencio antes de enviar cada recordatorio.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <label className="text-xs font-medium text-slate-600">Máx. toques:</label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={6}
                                        value={config.followup_max_attempts}
                                        onChange={(e) => {
                                            const nextMax = Math.max(1, Math.min(6, Number(e.target.value) || 3));
                                            setConfig({
                                                ...config,
                                                followup_max_attempts: nextMax,
                                                followup_delays_hours: normalizeFollowupDelays(
                                                    config.followup_delays_hours,
                                                    nextMax,
                                                ),
                                            });
                                        }}
                                        className="w-16 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-center text-slate-900"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                {delaysList.map((hrs, idx) => (
                                    <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                            Toque {idx + 1} (horas)
                                        </label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={336}
                                            value={hrs}
                                            onChange={(e) => {
                                                const val = Math.max(1, Math.min(336, Number(e.target.value) || 1));
                                                const current = normalizeFollowupDelays(
                                                    config.followup_delays_hours,
                                                    config.followup_max_attempts,
                                                );
                                                current[idx] = val;
                                                setConfig({ ...config, followup_delays_hours: current });
                                            }}
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-900"
                                        />
                                        <p className="text-[10px] text-slate-500 mt-1">
                                            {hrs >= 24
                                                ? `≈ ${(hrs / 24).toFixed(hrs % 24 === 0 ? 0 : 1)} día(s)`
                                                : `${hrs} hora(s)`}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="p-5 sm:p-6 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-sm font-bold text-slate-900">Instrucciones de seguimiento</h3>
                                    <p className="text-xs text-slate-500">
                                        Ajusta el enfoque comercial para pedir horario de demo, día preferido o confirmar inicio.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setConfig({ ...config, followup_prompt: DEFAULT_FOLLOWUP_PROMPT })}
                                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                                >
                                    Restaurar sugerido
                                </button>
                            </div>

                            <textarea
                                rows={8}
                                value={config.followup_prompt}
                                onChange={(e) => setConfig({ ...config, followup_prompt: e.target.value })}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed focus:ring-2 focus:ring-[#1D4ED8]/15 focus:border-[#1D4ED8] outline-none"
                            />
                        </div>
                    </div>

                    {/* Right: Simulator & Manual Sweep */}
                    <div className="lg:col-span-5 space-y-4">
                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Probar mensaje (sin envío real)</h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Genera una vista previa con tu agenda real disponible y muestra el costo exacto por envío.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Escenario
                                    </label>
                                    <select
                                        value={fuSimScenario}
                                        onChange={(e) =>
                                            setFuSimScenario(
                                                e.target.value === 'first_touch_sent'
                                                    ? 'first_touch_sent'
                                                    : 'offer_slots',
                                            )
                                        }
                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                    >
                                        <option value="offer_slots">Vio horarios de demo y dejó en visto</option>
                                        <option value="first_touch_sent">Recibió primer saludo sin respuesta</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Intento a probar
                                    </label>
                                    <select
                                        value={fuSimAttempt}
                                        onChange={(e) => setFuSimAttempt(Number(e.target.value) || 1)}
                                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-800"
                                    >
                                        {Array.from(
                                            { length: config.followup_max_attempts },
                                            (_, idx) => idx + 1,
                                        ).map((n) => (
                                            <option key={n} value={n}>
                                                Toque {n} de {config.followup_max_attempts}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <Button
                                type="button"
                                onClick={handleSimulateFollowup}
                                disabled={fuSimLoading}
                                className="w-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold h-9 rounded-xl"
                            >
                                {fuSimLoading ? (
                                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                ) : (
                                    <Sparkles className="w-4 h-4 mr-1.5" />
                                )}
                                Simular mensaje de seguimiento
                            </Button>

                            {fuSimResult && (
                                <div className="space-y-2.5">
                                    <div className="p-3.5 rounded-xl bg-[#F4F7FC] border border-[#C7D2FE] text-xs text-slate-900 whitespace-pre-wrap leading-relaxed">
                                        {fuSimResult.reply}
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                                        <span>
                                            Costo simulación:{' '}
                                            <strong className="text-slate-900">
                                                ${fuSimResult.estimated_cost_usd.toFixed(5)} USD
                                            </strong>{' '}
                                            ({fuSimResult.tokens} tok)
                                        </span>
                                        <span>
                                            {fuSimResult.offers_slots
                                                ? `${fuSimResult.offered_slots.length} horario(s) reales`
                                                : 'Seguimiento conversacional'}
                                        </span>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-3">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">Barrido manual</h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Además del ciclo automático cada 15 min, puedes revisar qué leads están pendientes ahora.
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => handleRunFollowupSweep(true)}
                                    disabled={fuSweepLoading}
                                    className="text-xs font-semibold h-9 px-3.5 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
                                >
                                    {fuSweepLoading ? (
                                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                    ) : (
                                        <Clock className="w-3.5 h-3.5 mr-1.5" />
                                    )}
                                    Ver pendientes
                                </Button>

                                <Button
                                    type="button"
                                    onClick={() => handleRunFollowupSweep(false)}
                                    disabled={fuSweepLoading || !config.followup_enabled || !config.is_enabled}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold h-9 px-3.5 rounded-xl"
                                >
                                    <Send className="w-3.5 h-3.5 mr-1.5" />
                                    Ejecutar barrido ahora
                                </Button>
                            </div>

                            {fuSweepResult && (
                                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                                    <div className="font-medium text-slate-800">
                                        Evaluados: {fuSweepResult.checked} · Listos: {fuSweepResult.due}
                                        {!fuSweepResult.dry_run
                                            ? ` · Enviados: ${fuSweepResult.sent} · Escalados: ${fuSweepResult.escalated}`
                                            : ''}
                                    </div>
                                    {Array.isArray(fuSweepResult.preview) && fuSweepResult.preview.length > 0 && (
                                        <div className="space-y-1 max-h-40 overflow-y-auto">
                                            {fuSweepResult.preview.map((item) => (
                                                <div
                                                    key={item.lead_id}
                                                    className="flex items-center justify-between text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
                                                >
                                                    <span className="font-semibold text-slate-800">{item.lead_name}</span>
                                                    <span className="text-slate-500">
                                                        Toque {item.next_attempt} · {item.hours_silent}h silencio
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 3: MENSAJES Y ARGUMENTOS */}
            {activeTab === 'messages' && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
                            {(
                                [
                                    { id: 'prompts', label: 'Saludo y tono comercial' },
                                    { id: 'handoff', label: 'Traspaso a asesor' },
                                    {
                                        id: 'playbooks',
                                        label: `Argumentos por dolor (${config.pain_playbooks.length})`,
                                    },
                                ] as const
                            ).map((sub) => (
                                <button
                                    key={sub.id}
                                    type="button"
                                    onClick={() => setMessagesSubTab(sub.id)}
                                    className={`px-3.5 py-1.5 rounded-lg font-medium transition ${
                                        messagesSubTab === sub.id
                                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    {sub.label}
                                </button>
                            ))}
                        </div>

                        {messagesSubTab === 'playbooks' && (
                            <Button
                                type="button"
                                onClick={handleAddPlaybook}
                                className="bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold px-3.5 h-9 rounded-xl"
                            >
                                <Plus className="w-4 h-4 mr-1" /> Agregar argumento
                            </Button>
                        )}
                    </div>

                    {messagesSubTab === 'prompts' && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="text-base font-bold text-slate-900">Primer saludo por WhatsApp</h2>
                                    <span className="text-[11px] text-slate-400">
                                        {'{nombre}'}, {'{empresa}'}, {'{dolor}'}, {'{propuesta_dolor}'}, {'{pregunta_dolor}'}
                                    </span>
                                </div>
                                <textarea
                                    rows={5}
                                    value={config.first_touch_template}
                                    onChange={(e) => setConfig({ ...config, first_touch_template: e.target.value })}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed focus:ring-2 focus:ring-[#1D4ED8]/15 focus:border-[#1D4ED8] outline-none"
                                />
                                <div className="rounded-xl bg-[#F4F7FC] border border-slate-200 p-3.5 space-y-1">
                                    <div className="text-[11px] font-semibold text-slate-600">
                                        Vista previa en WhatsApp
                                    </div>
                                    <pre className="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                                        {firstTouchPreview}
                                    </pre>
                                </div>
                            </div>

                            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-3">
                                <div>
                                    <h2 className="text-base font-bold text-slate-900">Instrucciones maestras de conversación</h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Reglas generales para responder preguntas del prospecto y llevarlo a una Demo por Meet.
                                    </p>
                                </div>
                                <textarea
                                    rows={12}
                                    value={config.system_prompt}
                                    onChange={(e) => setConfig({ ...config, system_prompt: e.target.value })}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed focus:ring-2 focus:ring-[#1D4ED8]/15 focus:border-[#1D4ED8] outline-none"
                                />
                            </div>
                        </div>
                    )}

                    {messagesSubTab === 'handoff' && (
                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4 max-w-3xl">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Protocolo de traspaso a asesor</h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Cuando el prospecto use estas frases o confirme que desea contratar, se pausa el automatismo y se avisa al asesor asignado.
                                </p>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Frases disparadoras de traspaso (separadas por coma)
                                </label>
                                <textarea
                                    rows={3}
                                    value={config.handoff_keywords.join(', ')}
                                    onChange={(e) =>
                                        setConfig({
                                            ...config,
                                            handoff_keywords: e.target.value
                                                .split(',')
                                                .map((k) => k.trim())
                                                .filter(Boolean),
                                        })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        Respuesta en horario laboral ({'{nombre}'}, {'{asesor}'})
                                    </label>
                                    <textarea
                                        rows={3}
                                        value={config.handoff_reply_business_hours}
                                        onChange={(e) =>
                                            setConfig({ ...config, handoff_reply_business_hours: e.target.value })
                                        }
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        Respuesta fuera de horario ({'{nombre}'}, {'{asesor}'})
                                    </label>
                                    <textarea
                                        rows={3}
                                        value={config.handoff_reply_after_hours}
                                        onChange={(e) =>
                                            setConfig({ ...config, handoff_reply_after_hours: e.target.value })
                                        }
                                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {messagesSubTab === 'playbooks' && (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {config.pain_playbooks.map((pb, idx) => (
                                <div key={pb.id} className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-1">
                                            <input
                                                type="checkbox"
                                                checked={pb.is_active !== false}
                                                onChange={(e) => handleUpdatePlaybook(idx, { is_active: e.target.checked })}
                                                className="accent-[#1D4ED8]"
                                            />
                                            <input
                                                type="text"
                                                value={pb.label}
                                                onChange={(e) => handleUpdatePlaybook(idx, { label: e.target.value })}
                                                className="font-semibold text-xs text-slate-900 border border-slate-200 rounded-lg px-2.5 py-1.5 flex-1"
                                            />
                                            <input
                                                type="text"
                                                value={pb.product_hint}
                                                onChange={(e) => handleUpdatePlaybook(idx, { product_hint: e.target.value })}
                                                placeholder="ERP / SIPLE"
                                                className="w-20 text-center font-semibold text-[11px] text-[#1D4ED8] bg-[#EEF2FF] border border-[#C7D2FE] rounded-lg px-2 py-1.5"
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleDeletePlaybook(idx)}
                                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                            title="Eliminar argumento"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                            Palabras clave del formulario (separadas por coma)
                                        </label>
                                        <input
                                            type="text"
                                            value={(pb.keywords || []).join(', ')}
                                            onChange={(e) =>
                                                handleUpdatePlaybook(idx, {
                                                    keywords: e.target.value
                                                        .split(',')
                                                        .map((k) => k.trim())
                                                        .filter(Boolean),
                                                })
                                            }
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                            Módulos a destacar
                                        </label>
                                        <input
                                            type="text"
                                            value={pb.strong_modules}
                                            onChange={(e) => handleUpdatePlaybook(idx, { strong_modules: e.target.value })}
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                            Propuesta de valor
                                        </label>
                                        <textarea
                                            rows={2}
                                            value={pb.value_proposition}
                                            onChange={(e) => handleUpdatePlaybook(idx, { value_proposition: e.target.value })}
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                            Pregunta de cierre hacia demo
                                        </label>
                                        <input
                                            type="text"
                                            value={pb.qualifying_question}
                                            onChange={(e) =>
                                                handleUpdatePlaybook(idx, { qualifying_question: e.target.value })
                                            }
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* TAB 4: ASESORES Y AGENDA */}
            {activeTab === 'routing' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-7 space-y-4">
                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 className="text-base font-bold text-slate-900">Reglas de asignación</h2>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Define qué asesor recibe cada demo o traspaso según producto.
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    onClick={() =>
                                        setEditingRule({
                                            name: 'Regla comercial principal',
                                            product_id: null,
                                            strategy: 'round_robin',
                                            assignee_user_ids: [],
                                            notify_extra_user_ids: [],
                                            priority: 10,
                                            is_active: true,
                                        })
                                    }
                                    className="bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold h-9 px-3.5 rounded-xl"
                                >
                                    <Plus className="w-4 h-4 mr-1" /> Nueva regla
                                </Button>
                            </div>

                            {editingRule && (
                                <div className="border border-[#C7D2FE] bg-[#F4F7FC] rounded-2xl p-4 space-y-3">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                Nombre de regla
                                            </label>
                                            <input
                                                type="text"
                                                value={editingRule.name || ''}
                                                onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                                                placeholder="Ej. Demos ERP · Patricia / Diana"
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                Producto
                                            </label>
                                            <select
                                                value={editingRule.product_id || ''}
                                                onChange={(e) =>
                                                    setEditingRule({ ...editingRule, product_id: e.target.value || null })
                                                }
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                                            >
                                                <option value="">Todos los productos</option>
                                                {products.map((p) => (
                                                    <option key={p.id} value={p.id}>
                                                        {p.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                Estrategia
                                            </label>
                                            <select
                                                value={editingRule.strategy || 'round_robin'}
                                                onChange={(e) =>
                                                    setEditingRule({
                                                        ...editingRule,
                                                        strategy: e.target.value as 'fixed' | 'round_robin',
                                                    })
                                                }
                                                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                                            >
                                                <option value="round_robin">Rotación (Round-Robin)</option>
                                                <option value="fixed">Asesor fijo</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                Asesor(es) responsables
                                            </label>
                                            <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-xl p-2 space-y-1">
                                                {team.map((m) => {
                                                    const selected = (editingRule.assignee_user_ids || []).includes(m.id);
                                                    return (
                                                        <label
                                                            key={m.id}
                                                            className="flex items-center justify-between text-xs px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                                                        >
                                                            <span className="flex items-center gap-2">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={selected}
                                                                    onChange={() => {
                                                                        const cur = editingRule.assignee_user_ids || [];
                                                                        const next = selected
                                                                            ? cur.filter((id) => id !== m.id)
                                                                            : [...cur, m.id];
                                                                        setEditingRule({ ...editingRule, assignee_user_ids: next });
                                                                    }}
                                                                    className="accent-[#1D4ED8]"
                                                                />
                                                                <span className="font-medium text-slate-800">
                                                                    {m.full_name || m.email}
                                                                </span>
                                                            </span>
                                                            <span className="text-[10px] text-slate-400">
                                                                {m.phone || 'Sin tel.'}
                                                            </span>
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                Copia WhatsApp / Supervisión
                                            </label>
                                            <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-xl p-2 space-y-1">
                                                {team.map((m) => {
                                                    const selected = (editingRule.notify_extra_user_ids || []).includes(m.id);
                                                    return (
                                                        <label
                                                            key={m.id}
                                                            className="flex items-center justify-between text-xs px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                                                        >
                                                            <span className="flex items-center gap-2">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={selected}
                                                                    onChange={() => {
                                                                        const cur = editingRule.notify_extra_user_ids || [];
                                                                        const next = selected
                                                                            ? cur.filter((id) => id !== m.id)
                                                                            : [...cur, m.id];
                                                                        setEditingRule({ ...editingRule, notify_extra_user_ids: next });
                                                                    }}
                                                                    className="accent-[#1D4ED8]"
                                                                />
                                                                <span className="font-medium text-slate-800">
                                                                    {m.full_name || m.email}
                                                                </span>
                                                            </span>
                                                            <span className="text-[10px] text-slate-400">
                                                                {m.phone || 'Sin tel.'}
                                                            </span>
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-end gap-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setEditingRule(null)}
                                            className="text-xs h-8 px-3 rounded-xl"
                                        >
                                            Cancelar
                                        </Button>
                                        <Button
                                            type="button"
                                            onClick={handleSaveRule}
                                            disabled={savingRule}
                                            className="bg-[#1D4ED8] text-white text-xs font-semibold h-8 px-4 rounded-xl"
                                        >
                                            {savingRule ? 'Guardando...' : 'Guardar regla'}
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {rules.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                                    Aún no hay reglas creadas. Agrega una regla arriba para asignar demos y traspasos automáticamente.
                                </div>
                            ) : (
                                <div className="space-y-2.5">
                                    {rules.map((r) => {
                                        const prod = products.find((p) => p.id === r.product_id);
                                        const assignees = (r.assignee_user_ids || [])
                                            .map((id) => team.find((t) => t.id === id)?.full_name || id.slice(0, 6))
                                            .join(', ');
                                        const extras = (r.notify_extra_user_ids || [])
                                            .map((id) => team.find((t) => t.id === id)?.full_name || id.slice(0, 6))
                                            .join(', ');
                                        return (
                                            <div
                                                key={r.id}
                                                className="border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50"
                                            >
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span className="text-xs font-bold text-slate-900">{r.name}</span>
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EEF2FF] text-[#1D4ED8] border border-[#C7D2FE]">
                                                            {prod ? prod.name : 'Todos los productos'}
                                                        </span>
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                                                            {r.strategy === 'fixed' ? 'Asesor fijo' : 'Round-Robin'}
                                                        </span>
                                                    </div>
                                                    <div className="text-[11px] text-slate-600">
                                                        <strong>Responsables:</strong> {assignees || 'Sin asignar'}
                                                        {extras ? ` · Copia WhatsApp: ${extras}` : ''}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingRule(r)}
                                                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-white"
                                                    >
                                                        Editar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteRule(r.id)}
                                                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                                    <Calendar className="w-4 h-4 text-[#1D4ED8]" />
                                    Reglas de Google Calendar y prioridad de demos
                                </div>
                                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Demos tienen prioridad
                                </span>
                            </div>

                            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={config.sync_google_calendar_busy}
                                    onChange={(e) =>
                                        setConfig({ ...config, sync_google_calendar_busy: e.target.checked })
                                    }
                                    className="accent-[#1D4ED8] mt-0.5"
                                />
                                <span>
                                    <strong>Sincronizar Google Calendar del asesor asignado:</strong> bloquea solo eventos ocupados de su calendario principal.
                                </span>
                            </label>

                            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={config.ignore_unaccepted_calendar_invites}
                                    onChange={(e) =>
                                        setConfig({
                                            ...config,
                                            ignore_unaccepted_calendar_invites: e.target.checked,
                                        })
                                    }
                                    className="accent-[#1D4ED8] mt-0.5"
                                />
                                <span>
                                    <strong>Ignorar invitaciones &quot;en la lupa&quot; y calendarios compartidos:</strong> eventos opcionales o sin aceptar no bloquean la agenda.
                                </span>
                            </label>

                            <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
                                Los seguimientos secundarios (llamadas, WhatsApp, email o cotizaciones) no bloquean espacios disponibles para Demos.
                            </p>
                        </div>
                    </div>

                    <div className="lg:col-span-5 space-y-4">
                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-3">
                            <div className="flex items-center gap-2">
                                <Bell className="w-4 h-4 text-[#1D4ED8]" />
                                <h2 className="text-base font-bold text-slate-900">Alertas WhatsApp al equipo</h2>
                            </div>

                            <div className="space-y-2 text-xs">
                                {[
                                    { key: 'notify_on_demo_booked' as const, label: 'Al agendar demo (con enlace Google Meet)' },
                                    { key: 'notify_on_handoff' as const, label: 'Al pedir hablar con un asesor humano' },
                                    { key: 'notify_on_urgent_intake' as const, label: 'Al entrar lead de urgencia alta desde Sheet' },
                                    { key: 'notify_advisors_24_7' as const, label: 'Enviar alerta al asesor también de noche (24/7)' },
                                ].map((item) => (
                                    <label key={item.key} className="flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={Boolean(config[item.key])}
                                            onChange={(e) => setConfig({ ...config, [item.key]: e.target.checked })}
                                            className="accent-[#1D4ED8]"
                                        />
                                        <span>{item.label}</span>
                                    </label>
                                ))}
                            </div>

                            <div className="pt-2 border-t border-slate-100 space-y-2">
                                <label className="block text-[11px] font-semibold text-slate-700">
                                    Canales de notificación
                                </label>
                                <div className="flex flex-wrap gap-3 text-xs">
                                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={config.notify_channels.whatsapp}
                                            onChange={(e) =>
                                                setConfig({
                                                    ...config,
                                                    notify_channels: { ...config.notify_channels, whatsapp: e.target.checked },
                                                })
                                            }
                                            className="accent-[#1D4ED8]"
                                        />
                                        <span>WhatsApp directo</span>
                                    </label>
                                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={config.notify_channels.crm_alert}
                                            onChange={(e) =>
                                                setConfig({
                                                    ...config,
                                                    notify_channels: { ...config.notify_channels, crm_alert: e.target.checked },
                                                })
                                            }
                                            className="accent-[#1D4ED8]"
                                        />
                                        <span>Campana CRM</span>
                                    </label>
                                </div>
                            </div>

                            <div className="pt-3 border-t border-slate-100 space-y-2">
                                <label className="block text-[11px] font-semibold text-slate-700">
                                    Probar alerta por WhatsApp
                                </label>
                                <select
                                    value={testAdvisorId}
                                    onChange={(e) => setTestAdvisorId(e.target.value)}
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium"
                                >
                                    {team.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.full_name || m.email} {m.phone ? `(${m.phone})` : '— Sin teléfono'}
                                        </option>
                                    ))}
                                </select>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleSendTestAdvisorAlert}
                                    disabled={sendingTestWa || !testAdvisorId}
                                    className="w-full text-xs font-semibold h-9 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
                                >
                                    {sendingTestWa ? (
                                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                    ) : (
                                        <Send className="w-3.5 h-3.5 mr-1.5" />
                                    )}
                                    Enviar WhatsApp de prueba al asesor
                                </Button>
                            </div>
                        </div>

                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-3">
                            <div className="flex items-center gap-2">
                                <Clock className="w-4 h-4 text-rose-600" />
                                <h2 className="text-base font-bold text-slate-900">Escalamiento SLA (anti-fuga)</h2>
                            </div>
                            <p className="text-xs text-slate-500">
                                Si un prospecto pide asesor y nadie le escribe en este tiempo, se alerta al supervisor de respaldo.
                            </p>
                            <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                    Tiempo máximo sin respuesta (minutos)
                                </label>
                                <input
                                    type="number"
                                    min={5}
                                    max={240}
                                    value={config.sla_escalation_minutes}
                                    onChange={(e) =>
                                        setConfig({ ...config, sla_escalation_minutes: Number(e.target.value) || 15 })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                    Supervisor de respaldo
                                </label>
                                <select
                                    value={config.sla_backup_user_id || ''}
                                    onChange={(e) =>
                                        setConfig({ ...config, sla_backup_user_id: e.target.value || null })
                                    }
                                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium"
                                >
                                    <option value="">Administrador principal automático</option>
                                    {team.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.full_name || m.email} {m.phone ? `(${m.phone})` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleRunSlaCheck}
                                disabled={runningSla}
                                className="w-full text-xs font-semibold h-9 rounded-xl"
                            >
                                {runningSla ? (
                                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                                ) : (
                                    <RefreshCw className="w-3.5 h-3.5 mr-1" />
                                )}
                                Revisar SLA vencidos ahora
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 5: COLA Y SIMULADOR */}
            {activeTab === 'sessions' && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                    <div className="xl:col-span-7 space-y-4">
                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                                        <FileSpreadsheet className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-bold text-slate-900">
                                            Leads de Google Sheets sin atención iniciada
                                        </h2>
                                        <p className="text-[11px] text-slate-500">
                                            Activa por lote los leads que ingresaron antes de encender el motor.
                                        </p>
                                    </div>
                                </div>

                                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                                    {(
                                        [
                                            { id: 'today', label: `Hoy (${sheetCounts.today.length})` },
                                            { id: '7d', label: `7 días (${sheetCounts.week.length})` },
                                            { id: 'all', label: `Todos (${sheetCounts.all.length})` },
                                        ] as const
                                    ).map((pill) => (
                                        <button
                                            key={pill.id}
                                            type="button"
                                            onClick={() => setSheetDateFilter(pill.id)}
                                            className={`px-2.5 py-1 rounded-lg font-medium transition ${
                                                sheetDateFilter === pill.id
                                                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                                                    : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                        >
                                            {pill.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {filteredSheetLeads.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                                    No hay leads pendientes de Google Sheets en este rango de fechas.
                                </div>
                            ) : (
                                <>
                                    <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5">
                                        <span>Mostrando {filteredSheetLeads.length} lead(s) sin sesión</span>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={handleSelectAllFilteredSheetLeads}
                                                className="font-semibold text-[#1D4ED8] hover:underline"
                                            >
                                                {selectableFilteredIds.length > 0 &&
                                                selectableFilteredIds.every((id) => selectedSheetLeadIds.includes(id))
                                                    ? 'Limpiar selección'
                                                    : 'Seleccionar todos'}
                                            </button>
                                            {selectedSheetLeadIds.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedSheetLeadIds([])}
                                                    className="text-slate-400 hover:text-slate-700"
                                                >
                                                    Limpiar
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                                        {filteredSheetLeads.map((lead) => {
                                            const hasPhone = Boolean(lead.phone && lead.phone.trim());
                                            const checked = selectedSheetLeadIds.includes(lead.id);
                                            const painLabel = extractSheetPainLabel(lead);
                                            return (
                                                <label
                                                    key={lead.id}
                                                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition ${
                                                        !hasPhone
                                                            ? 'opacity-55 bg-slate-50 border-slate-200 cursor-not-allowed'
                                                            : checked
                                                            ? 'bg-[#EEF2FF]/60 border-[#1D4ED8]/40 cursor-pointer'
                                                            : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                                                    }`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        disabled={!hasPhone}
                                                        checked={checked}
                                                        onChange={() => handleToggleSelectSheetLead(lead.id)}
                                                        className="mt-0.5 w-3.5 h-3.5 accent-[#1D4ED8]"
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                            <div className="font-semibold text-slate-900 truncate">
                                                                {lead.name}
                                                                {lead.company_name ? (
                                                                    <span className="font-normal text-slate-500">
                                                                        {' '}
                                                                        · {lead.company_name}
                                                                    </span>
                                                                ) : null}
                                                            </div>
                                                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                                                                {formatSheetLeadTime(lead.created_at, activeTz, todayDateKey)}
                                                            </span>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                                                            <span>{lead.phone || 'Sin teléfono válido'}</span>
                                                            {painLabel && (
                                                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium">
                                                                    {painLabel}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </>
                            )}

                            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                <p className="text-[11px] text-slate-500 leading-snug">
                                    {!config.is_enabled
                                        ? 'Activa el motor arriba y guarda cambios primero.'
                                        : !savedConfigIsEnabled
                                        ? 'Pulsa "Guardar cambios" arriba para confirmar antes de enviar.'
                                        : config.mode === 'auto'
                                        ? 'Modo Automático: enviará el primer WhatsApp al instante.'
                                        : 'Modo Borrador: preparará los mensajes abajo para aprobación.'}
                                </p>
                                <Button
                                    type="button"
                                    onClick={handleEnrollSelectedSheetLeads}
                                    disabled={
                                        enrollingBatch ||
                                        selectedSheetLeadIds.length === 0 ||
                                        !config.is_enabled ||
                                        !savedConfigIsEnabled
                                    }
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold h-8 px-3.5 rounded-xl shrink-0"
                                >
                                    {enrollingBatch ? (
                                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                    ) : (
                                        <Send className="w-3.5 h-3.5 mr-1.5" />
                                    )}
                                    Iniciar en seleccionados ({selectedSheetLeadIds.length})
                                </Button>
                            </div>
                        </div>

                        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 space-y-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h2 className="text-sm font-bold text-slate-900">Borradores y conversaciones activas</h2>
                                    <p className="text-xs text-slate-500">
                                        Aprueba borradores pendientes, pausa o reactiva el seguimiento individual o abre la ficha del lead.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={loadAll}
                                    className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600"
                                    title="Actualizar cola"
                                >
                                    <RefreshCw className="w-4 h-4" />
                                </button>
                            </div>

                            {sessions.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
                                    Aún no hay conversaciones registradas.
                                </div>
                            ) : (
                                <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                                    {sessions.map((s) => {
                                        const badge = STATUS_BADGE[s.status] || {
                                            label: s.status,
                                            cls: 'bg-slate-100 text-slate-600 border-slate-200',
                                        };
                                        const advisor = team.find((m) => m.id === s.assigned_advisor_id);
                                        const draftText =
                                            draftEdits[s.lead_id] ?? s.last_ai_draft ?? s.first_message_draft ?? '';
                                        return (
                                            <div key={s.id} className="border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-bold text-slate-900">
                                                                {s.leads?.name || 'Prospecto'}
                                                            </span>
                                                            {s.leads?.company_name && (
                                                                <span className="text-[11px] text-slate-500">
                                                                    · {s.leads.company_name}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-[11px] text-slate-400">
                                                            {s.leads?.phone || 'Sin teléfono'} · Turnos: {s.turn_count}
                                                            {s.matched_playbook_id ? ` · ${s.matched_playbook_id}` : ''}
                                                            {advisor ? ` · Asesor: ${advisor.full_name}` : ''}
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {s.recovered_after_followup && (
                                                            <span className="px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">
                                                                Rescatado
                                                            </span>
                                                        )}
                                                        {(Number(s.followup_count) || 0) > 0 && (
                                                            <span className="px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-[#EEF2FF] text-[#1D4ED8] border-[#C7D2FE]">
                                                                Seguimientos: {s.followup_count}/{config.followup_max_attempts}
                                                            </span>
                                                        )}
                                                        {s.followup_exhausted_at && (
                                                            <span className="px-2 py-0.5 rounded-full border text-[10px] font-semibold bg-amber-50 text-amber-700 border-amber-200">
                                                                Sin resp. tras {config.followup_max_attempts} toques
                                                            </span>
                                                        )}
                                                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.cls}`}>
                                                            {badge.label}
                                                        </span>
                                                        <Link
                                                            to={`/leads?lead=${s.lead_id}`}
                                                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-[#1D4ED8]"
                                                            title="Abrir ficha CRM"
                                                        >
                                                            <ExternalLink className="w-3.5 h-3.5" />
                                                        </Link>
                                                        {(s.status === 'active' || s.status === 'paused') && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleToggleSessionPause(s)}
                                                                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                                                                title={
                                                                    s.status === 'active'
                                                                        ? 'Pausar seguimiento en este chat'
                                                                        : 'Reactivar seguimiento'
                                                                }
                                                            >
                                                                {s.status === 'active' ? (
                                                                    <Pause className="w-3.5 h-3.5" />
                                                                ) : (
                                                                    <Play className="w-3.5 h-3.5" />
                                                                )}
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {s.status === 'draft_pending' && (
                                                    <div className="space-y-2 pt-1">
                                                        <textarea
                                                            rows={3}
                                                            value={draftText}
                                                            onChange={(e) =>
                                                                setDraftEdits((prev) => ({
                                                                    ...prev,
                                                                    [s.lead_id]: e.target.value,
                                                                }))
                                                            }
                                                            className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/30 text-xs text-slate-800"
                                                        />
                                                        <Button
                                                            type="button"
                                                            onClick={() => handleApproveDraft(s)}
                                                            disabled={sendingDraftId === s.lead_id}
                                                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold h-8 px-3.5 rounded-xl"
                                                        >
                                                            {sendingDraftId === s.lead_id ? (
                                                                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                                                            ) : (
                                                                <Send className="w-3.5 h-3.5 mr-1.5" />
                                                            )}
                                                            Aprobar y enviar por WhatsApp
                                                        </Button>
                                                    </div>
                                                )}

                                                {s.booked_meet_link && (
                                                    <div className="flex items-center gap-2 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5">
                                                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                                                        <span>
                                                            Demo:{' '}
                                                            {s.booked_start_time
                                                                ? new Date(s.booked_start_time).toLocaleString('es-SV')
                                                                : ''}{' '}
                                                            ·{' '}
                                                            <a
                                                                href={s.booked_meet_link}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="underline font-semibold"
                                                            >
                                                                Abrir Meet
                                                            </a>
                                                        </span>
                                                    </div>
                                                )}

                                                {s.handoff_reason && (
                                                    <div className="text-[11px] text-slate-600 bg-slate-50 rounded-xl px-3 py-1.5">
                                                        <strong>Motivo:</strong> {s.handoff_reason}
                                                        {s.handoff_summary ? ` — ${s.handoff_summary}` : ''}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right: Safe Conversation Simulator */}
                    <div className="xl:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Simulador (sin envíos reales)</h2>
                                <p className="text-xs text-slate-500">
                                    Prueba mensajes, horario nocturno y traspaso a asesor antes de enviar a clientes.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setSimHistory([]);
                                    setSimOfferedSlots([]);
                                    setSimResult(null);
                                }}
                                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                            >
                                Limpiar chat
                            </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                                type="text"
                                value={simName}
                                onChange={(e) => setSimName(e.target.value)}
                                placeholder="Nombre"
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
                            />
                            <input
                                type="text"
                                value={simCompany}
                                onChange={(e) => setSimCompany(e.target.value)}
                                placeholder="Empresa"
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
                            />
                            <input
                                type="text"
                                value={simPain}
                                onChange={(e) => setSimPain(e.target.value)}
                                placeholder="Punto de mejora"
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-600">Horario simulado:</span>
                            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                                <button
                                    type="button"
                                    onClick={() => setSimTimeMode('day')}
                                    className={`px-2.5 py-1 rounded-lg font-medium transition ${
                                        simTimeMode === 'day'
                                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                                            : 'text-slate-500'
                                    }`}
                                >
                                    10:00 AM (Laboral)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSimTimeMode('night')}
                                    className={`px-2.5 py-1 rounded-lg font-medium transition ${
                                        simTimeMode === 'night'
                                            ? 'bg-[#EEF2FF] text-[#1D4ED8] font-semibold'
                                            : 'text-slate-500'
                                    }`}
                                >
                                    10:00 PM (Nocturno)
                                </button>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                            <button
                                type="button"
                                onClick={() => handleRunSimulation('')}
                                disabled={simRunning}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-medium text-slate-700"
                            >
                                1. Simular 1er saludo
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const q = 'Sí me interesa ver cómo manejan las bodegas y el DTE, qué horarios tienen para una demo?';
                                    setSimIncoming(q);
                                    handleRunSimulation(q);
                                }}
                                disabled={simRunning}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-medium text-slate-700"
                            >
                                2. Pedir demo
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const q = 'Quiero hablar con alguien en persona ahorita';
                                    setSimIncoming(q);
                                    handleRunSimulation(q);
                                }}
                                disabled={simRunning}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-[11px] font-medium text-rose-700"
                            >
                                3. Pedir asesor
                            </button>
                        </div>

                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={simIncoming}
                                onChange={(e) => setSimIncoming(e.target.value)}
                                placeholder="Escribe una respuesta simulada del prospecto…"
                                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !simRunning) handleRunSimulation();
                                }}
                            />
                            <Button
                                type="button"
                                onClick={() => handleRunSimulation()}
                                disabled={simRunning}
                                className="bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold h-9 px-3.5 rounded-xl"
                            >
                                {simRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Probar'}
                            </Button>
                        </div>

                        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 min-h-[200px] max-h-[340px] overflow-y-auto space-y-2 text-xs">
                            {simHistory.length === 0 ? (
                                <p className="text-slate-400 text-center py-8">
                                    Pulsa &quot;1. Simular 1er saludo&quot; o escribe un mensaje para probar la respuesta.
                                </p>
                            ) : (
                                simHistory.map((line, i) => (
                                    <div
                                        key={i}
                                        className={`p-2.5 rounded-xl whitespace-pre-wrap ${
                                            line.startsWith('Prospecto:')
                                                ? 'bg-white border border-slate-200 text-slate-800 ml-6'
                                                : 'bg-[#EEF2FF] border border-[#C7D2FE] text-slate-900 mr-6'
                                        }`}
                                    >
                                        {line}
                                    </div>
                                ))
                            )}
                        </div>

                        {simResult && (
                            <div className="rounded-xl border border-slate-200 bg-white p-3 text-[11px] space-y-1 text-slate-600">
                                <div>
                                    <strong>Acción detectada:</strong> {simResult.action} ·{' '}
                                    <strong>Argumento:</strong> {simResult.matched_playbook || 'General'} ·{' '}
                                    <strong>Responde en este horario:</strong>{' '}
                                    {simResult.will_respond_at_this_hour ? 'Sí' : 'No (24/7 apagado)'}
                                </div>
                                {simResult.advisor_alert_preview && (
                                    <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-slate-800 whitespace-pre-wrap">
                                        <div className="font-semibold text-emerald-800 mb-1 flex items-center gap-1">
                                            <AlertTriangle className="w-3.5 h-3.5" /> Vista previa alerta WhatsApp al asesor:
                                        </div>
                                        {simResult.advisor_alert_preview}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
